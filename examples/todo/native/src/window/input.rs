//! Host-owned interaction state: hover, press, the focused field's edit buffer
//! and scroll offsets. QuaUI's [`Focus`] session decides which node has focus,
//! and its [`Pointer`] what the wheel, menus and drags do.
//! The application only ever sees intents.
//! Behavior mirrors the DOM backend in `src/web/surface.ts`.
use std::collections::HashMap;
use std::ops::Range;
use std::path::PathBuf;

use quaui::focus::{Focus, NodeIntent, Step};
use quaui::motion::Motion;
use quaui::pointer::{Pointer, PointerHost, PointerInput, WheelInput};
use quaui::{
    KeyModifiers, Surface, UiIntentProjection as Intent, UiSurfaceControlProjection as Control,
    UiSurfaceCursor as Cursor, UiSurfaceNodeKind as Kind, UiSurfaceNodeProjection as Node,
    UiSurfaceTextFieldType as InputType,
};
use quaui_todo::Todos;

use super::controls::{dom_key, Controls};
use super::scene::{disabled, scroll_extent, Field, Rect, Scene};
use super::text::Text;

/// Pixels per wheel line, close to what browsers scroll.
pub const LINE_HEIGHT: f32 = 40.0;
/// Space kept around a node that keyboard focus scrolls into view.
const REVEAL_MARGIN: f32 = 12.0;

/// The focused text field. The application owns the value; the host owns the
/// caret, the uncommitted IME composition and the scroll offsets.
pub struct Edit {
    pub id: String,
    pub text: String,
    /// In characters.
    pub caret: usize,
    /// Composition text and its cursor, a byte offset into it.
    pub preedit: Option<(String, Option<usize>)>,
    pub scroll_x: f32,
    pub scroll_y: f32,
    /// At a soft wrap, show the caret at the end of the preceding line.
    pub wrap_end: bool,
    /// Keep the horizontal position when moving across shorter lines.
    preferred_x: Option<f32>,
}

/// The field's text as painted, with any composition spliced in at the caret.
pub struct Display {
    pub text: String,
    /// Byte offset of the caret in `text`.
    pub caret: usize,
    /// Byte range of the composition in `text`.
    pub preedit: Option<Range<usize>>,
}

impl Display {
    /// Paint a password as marks. The caret keeps its character.
    pub fn hide_as(&mut self, control: Option<&Control>) {
        let Some(
            hidden @ Control::TextField {
                input_type: InputType::Password,
                ..
            },
        ) = control
        else {
            return;
        };
        self.caret = hidden.field_text(&self.text[..self.caret]).len();
        self.text = hidden.field_text(&self.text).into_owned();
        self.preedit = None;
    }
}

impl Edit {
    fn new(id: String, text: String) -> Self {
        let caret = text.chars().count();
        Self {
            id,
            text,
            caret,
            preedit: None,
            scroll_x: 0.0,
            scroll_y: 0.0,
            wrap_end: false,
            preferred_x: None,
        }
    }

    fn byte(&self, caret: usize) -> usize {
        self.text
            .char_indices()
            .nth(caret)
            .map_or(self.text.len(), |(index, _)| index)
    }

    fn len(&self) -> usize {
        self.text.chars().count()
    }

    fn move_to(&mut self, index: usize, wrap_end: bool) {
        self.caret = index;
        self.wrap_end = wrap_end;
        self.preferred_x = None;
    }

    pub fn display(&self) -> Display {
        let at = self.byte(self.caret);
        match &self.preedit {
            Some((preedit, cursor)) => {
                let mut text = self.text.clone();
                text.insert_str(at, preedit);
                Display {
                    text,
                    caret: at + preedit.floor_char_boundary(cursor.unwrap_or(preedit.len())),
                    preedit: Some(at..at + preedit.len()),
                }
            }
            None => Display {
                text: self.text.clone(),
                caret: at,
                preedit: None,
            },
        }
    }
}

impl Field {
    fn nearest(&self, row: usize, x: f32) -> Option<(usize, bool)> {
        let line = self.lines.get(row)?;
        let slot = line.slots.clone().min_by(|&a, &b| {
            (self.stops[a] - x)
                .abs()
                .total_cmp(&(self.stops[b] - x).abs())
        })?;
        let index = line.first + slot - line.slots.start;
        Some((index, index == line.last()))
    }
}

#[derive(Default)]
pub struct Interaction {
    pub hover: Option<String>,
    pub pressed: Option<String>,
    pub focus: Focus,
    pub pointer: Pointer,
    pub edit: Option<Edit>,
    pub controls: Controls,
    /// CSS transitions between committed surfaces and interaction states.
    pub motion: Motion,
    /// The host clock in milliseconds.
    pub now: f64,
    /// Vertical scroll offsets by node id. They survive recompiles.
    pub scroll: HashMap<String, f32>,
    /// The offset each scroll node's surface last asked for. A changed request
    /// moves the viewport, as a controlled `scrollTop` does in the DOM backend;
    /// between changes the wheel and keyboard focus own the position.
    requested_scroll: HashMap<String, f32>,
}

/// Keys the host interprets. Printable input arrives separately as text.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Key {
    Tab { back: bool },
    Enter,
    Space,
    Escape,
    Left,
    Right,
    Up,
    Down,
    Home,
    End,
    PageUp,
    PageDown,
    Backspace,
    Delete,
    Menu,
}

/// Finds nodes for the pointer session. The surface knows everything but where
/// links are, which depends on how this host laid out their text.
struct Stage<'a> {
    surface: &'a Surface,
    scene: &'a Scene,
}

impl PointerHost for Stage<'_> {
    fn hit(&self, x: f64, y: f64, skip: &dyn Fn(&str) -> bool) -> Option<String> {
        let hit = self.surface.hit(x, y, skip)?;
        let link = self.scene.target_at(x as f32, y as f32);
        let link = link.filter(|link| {
            let run = self.surface.run(&link.id);
            run.is_some_and(|(owner, _)| owner.id == hit)
        });
        Some(link.map_or(hit, |link| link.id.clone()))
    }

    fn local(&self, id: &str, x: f64, y: f64) -> Option<(f64, f64)> {
        self.surface.local(id, x, y)
    }

    fn can_scroll(&self, id: &str, delta_x: f64, delta_y: f64) -> bool {
        self.surface.can_scroll(id, delta_x, delta_y)
    }
}

/// What the host shows: it describes each frame and handles every intent.
pub trait App {
    fn surface(&self, width: f32, height: f32) -> Surface;
    /// Returns false for an unknown action.
    fn update(&mut self, intent: &Intent) -> bool;

    /// Route an ordinary button's click to a mounted file picker by id.
    /// Returning `None` leaves the click on the regular update path.
    fn file_picker_for(&self, _intent: &Intent) -> Option<&str> {
        None
    }

    /// Local paths never travel with the serializable change intent.
    fn files_selected(&mut self, _id: &str, _files: Vec<PathBuf>, change: Option<&Intent>) -> bool {
        change.is_some_and(|intent| self.update(intent))
    }
}

type ChooseFiles = Box<dyn FnMut(&Control) -> Vec<PathBuf>>;

impl App for Todos {
    fn surface(&self, width: f32, height: f32) -> Surface {
        Todos::surface(self, width, height)
    }

    fn update(&mut self, intent: &Intent) -> bool {
        Todos::update(self, intent)
    }
}

pub struct Host<A: App = Todos> {
    app: A,
    choose_files: Option<ChooseFiles>,
    transparent: bool,
    pub model_changed: bool,
    text: Text,
    size: (f32, f32),
    surface: Surface,
    pub(super) scene: Scene,
    pub(super) state: Interaction,
    pub(super) pointer: Option<(f32, f32)>,
    /// The scene shows a transition in progress.
    animating: bool,
}

impl<A: App> Host<A> {
    pub fn new(app: A, width: f32, height: f32, transparent: bool) -> Result<Self, &'static str> {
        let mut host = Self {
            app,
            choose_files: None,
            transparent,
            model_changed: false,
            text: Text::new()?,
            size: (width, height),
            surface: Surface::default(),
            scene: Scene::default(),
            state: Interaction::default(),
            pointer: None,
            animating: false,
        };
        host.recompile();
        Ok(host)
    }

    /// What the renderer needs: the fonts to rasterize with and the display list.
    pub fn frame(&mut self) -> (&mut glyphon::FontSystem, &Scene) {
        (&mut self.text.fonts, &self.scene)
    }

    /// Move the host clock. Input and frames both happen at this time.
    pub fn set_time(&mut self, now_ms: f64) {
        self.state.now = now_ms;
    }

    /// Bring a running transition up to the host clock.
    pub fn animate(&mut self) {
        if self.animating {
            self.rebuild();
        }
    }

    /// Finish every transition at once, for a host that shows a single frame.
    pub fn settle(&mut self) {
        self.state.motion.reset();
        self.rebuild();
    }

    /// Whether to request another frame after this one.
    pub fn animating(&self) -> bool {
        self.animating
    }

    /// Lay out for a new logical stage size.
    pub fn resize(&mut self, width: f32, height: f32) {
        if self.size != (width, height) {
            self.size = (width, height);
            // Boxes follow the window's edge at once.
            self.state.motion.reset();
            self.recompile();
        }
    }

    /// Report an intent to the application and show the frame it describes next.
    pub fn dispatch(&mut self, intent: &Intent) {
        if self.app.update(intent) {
            self.model_changed = true;
            self.recompile();
        }
    }

    /// A headless host never opens a system dialog.
    pub fn set_file_picker(&mut self, pick: impl FnMut(&Control) -> Vec<PathBuf> + 'static) {
        self.choose_files = Some(Box::new(pick));
    }

    /// Open an enabled picker in the active modal or page, even if the picker
    /// is hidden. Focus stays on the trigger. Returns true when a chooser ran,
    /// including cancellation.
    pub fn open_file_picker(&mut self, id: &str) -> bool {
        let Some(control @ Control::File { multiple, .. }) =
            self.surface.file_picker(id, self.state.focus.scope())
        else {
            return false;
        };
        let Some(pick) = self.choose_files.as_mut() else {
            return false;
        };
        let mut files = pick(control);
        if !multiple {
            files.truncate(1);
        }
        let intent = control.file_intent(&files);
        let changed = if files.is_empty() {
            intent.is_some_and(|cancel| self.app.update(&cancel))
        } else {
            self.app.files_selected(id, files, intent.as_ref())
        };
        if changed {
            self.model_changed = true;
            self.recompile();
        } else {
            self.rebuild();
        }
        true
    }

    pub fn model(&self) -> &A {
        &self.app
    }

    #[cfg(test)]
    pub(super) fn app_mut(&mut self) -> &mut A {
        &mut self.app
    }

    pub fn adopt(&mut self, model: A) {
        self.app = model;
        self.recompile();
    }

    fn recompile(&mut self) {
        let (width, height) = self.size;
        loop {
            let mut next = self.app.surface(width, height);
            if self.transparent {
                if let Some(root) = &mut next.root {
                    root.style.background_color =
                        Some(quaui::prelude::rgb(quaui_todo::PAPER).alpha(0.88).into());
                }
            }
            let mut intents = next.lifecycle_intents(&self.surface);
            self.surface = next;
            self.state.pointer.commit(&self.surface);
            let focus = self.state.focus.commit(&self.surface);
            intents.extend(focus.into_iter().map(|change| change.intent));
            let mut changed = false;
            for intent in intents {
                changed |= self.app.update(&intent);
            }
            if !changed {
                break;
            }
            self.model_changed = true;
        }
        self.follow_focus();
        self.follow_controls();
        self.adopt_requested_scroll();
        self.apply_scroll();
        self.rebuild();
    }

    /// Adopt each scroll node's authored offset when it differs from the
    /// offset the previous surface asked for.
    fn adopt_requested_scroll(&mut self) {
        fn visit(node: &Node, requests: &mut HashMap<String, f32>, state: &mut Interaction) {
            if node.kind == Kind::Scroll {
                let requested = node.scroll_offset_y as f32;
                if state.requested_scroll.get(&node.id) != Some(&requested) {
                    state.scroll.insert(node.id.clone(), requested);
                }
                requests.insert(node.id.clone(), requested);
            }
            for child in &node.children {
                visit(child, requests, state);
            }
        }
        let mut requests = HashMap::new();
        if let Some(root) = &self.surface.root {
            visit(root, &mut requests, &mut self.state);
        }
        // Forget viewports that left the surface, so a returning one starts fresh.
        self.state.requested_scroll = requests;
    }

    /// Clamp the host's offsets to the new content and write them into the surface.
    fn apply_scroll(&mut self) {
        fn visit(node: &mut Node, offsets: &mut HashMap<String, f32>) {
            if node.kind == Kind::Scroll {
                let max = scroll_extent(node);
                let offset = offsets
                    .get(&node.id)
                    .copied()
                    .unwrap_or(0.0)
                    .clamp(0.0, max);
                if offset > 0.0 {
                    offsets.insert(node.id.clone(), offset);
                } else {
                    offsets.remove(&node.id);
                }
                node.scroll_offset_y = f64::from(offset);
            }
            for child in &mut node.children {
                visit(child, offsets);
            }
        }
        if let Some(root) = &mut self.surface.root {
            visit(root, &mut self.state.scroll);
        }
    }

    /// Repaint for the current state. Hover depends on the painted geometry,
    /// so a changed hover target paints once more with its variant.
    pub(super) fn rebuild(&mut self) {
        let stage = Rect::new(0.0, 0.0, self.size.0, self.size.1);
        self.scene = Scene::build(&self.surface, &mut self.state, &mut self.text, stage);
        // An open popup keeps the pointer from what is behind it, and so does a drag.
        let hover = match self.state.pointer.dragging() {
            Some(dragged) => Some(dragged.to_owned()),
            None => self
                .pointer
                .filter(|_| !self.popup_open())
                .and_then(|(x, y)| self.scene.target_at(x, y))
                .map(|target| target.id.clone()),
        };
        if hover != self.state.hover {
            self.state.hover = hover;
            self.scene = Scene::build(&self.surface, &mut self.state, &mut self.text, stage);
        }
        self.animating = self.state.motion.is_active(self.state.now);
    }

    pub(super) fn node(&self, id: &str) -> Option<&Node> {
        fn find<'a>(node: &'a Node, id: &str) -> Option<&'a Node> {
            if !node.visible {
                return None;
            }
            if node.id == id {
                return Some(node);
            }
            node.children.iter().find_map(|child| find(child, id))
        }
        self.surface.root.as_ref().and_then(|root| find(root, id))
    }

    /// Returns whether the hovered node changed, which needs a repaint.
    pub fn pointer_moved(&mut self, x: f32, y: f32) -> bool {
        self.pointer = Some((x, y));
        if self.drag_to_pointer() {
            self.rebuild();
            return true;
        }
        if self.popup_open() {
            return self.hover_popup(x, y);
        }
        if self.point(|session, stage, input| session.move_to(stage, input), 0) || self.state.pointer.dragging().is_some() {
            return true;
        }
        let hover = self.scene.target_at(x, y).map(|target| target.id.as_str());
        if hover == self.state.hover.as_deref() {
            return false;
        }
        self.rebuild();
        true
    }

    /// Report the pointer to the session. Returns whether it sent anything.
    fn point(
        &mut self,
        report: impl Fn(&mut Pointer, &Stage, PointerInput) -> Vec<NodeIntent>,
        button: u8,
    ) -> bool {
        let Some((x, y)) = self.pointer else {
            return false;
        };
        let stage = Stage {
            surface: &self.surface,
            scene: &self.scene,
        };
        let input = PointerInput::new(x, y, self.state.now).button(button);
        let intents = report(&mut self.state.pointer, &stage, input);
        let sent = !intents.is_empty();
        self.report(intents);
        sent
    }

    /// The right button went down: focus as a press does, and open a menu.
    pub fn pointer_menu(&mut self) {
        if self.press_popup() {
            return;
        }
        self.focus_pressed();
        self.point(|session, stage, input| session.press(stage, input), 2);
        self.rebuild();
    }

    /// End a drag without a drop.
    fn cancel_drag(&mut self) {
        let stage = Stage {
            surface: &self.surface,
            scene: &self.scene,
        };
        let intents = self.state.pointer.cancel(&stage);
        self.state.pressed = None;
        self.report(intents);
    }

    /// The window lost its keyboard focus.
    pub fn window_blurred(&mut self) {
        self.release_controls();
        self.cancel_drag();
        self.rebuild();
    }

    pub fn pointer_left(&mut self) -> bool {
        // The system keeps reporting a pointer that went down in the window.
        if self.state.pointer.dragging().is_some() {
            return false;
        }
        self.pointer = None;
        self.state.pressed = None;
        let changed = self.state.hover.is_some();
        self.rebuild();
        changed
    }

    pub fn pointer_down(&mut self) {
        let Some((x, y)) = self.pointer else { return };
        if self.press_popup() {
            return;
        }
        let target = self
            .scene
            .target_at(x, y)
            .map(|target| (target.id.clone(), target.disabled, target.field));
        let focused = self.state.focus.current() == target.as_ref().map(|t| t.0.as_str());
        self.focus_pressed();
        self.point(|session, stage, input| session.press(stage, input), 0);
        if let Some((id, false, field)) = target {
            if field {
                self.place_caret(&id, x, y, focused);
            }
            self.start_drag(&id);
            self.state.pressed = Some(id);
        }
        self.rebuild();
    }

    /// A press beside the controls of a list focuses the list, to scroll it
    /// with the keyboard.
    fn focus_pressed(&mut self) {
        let Some((x, y)) = self.pointer else { return };
        let target = self.scene.target_at(x, y).map(|target| target.id.as_str());
        let around = self.scene.scroller_at(x, y).map(|list| list.id.as_str());
        let intents = self.state.focus.press(target.or(around));
        self.report(intents);
    }

    pub fn pointer_up(&mut self) {
        if self.release_popup() {
            return;
        }
        self.end_drag();
        self.point(|session, stage, input| session.release(stage, input), 0);
        let Some(pressed) = self.state.pressed.take() else {
            return;
        };
        // It was a drag, not a click.
        if self.state.pointer.claimed(0) {
            return self.rebuild();
        }
        if self.state.hover.as_deref() == Some(pressed.as_str()) {
            self.activate(&pressed);
        } else {
            self.rebuild();
        }
    }

    /// Give the wheel to the innermost node under the pointer that listens to
    /// it, or viewport that can still move that way. Positive `dy` moves the
    /// content down, as winit reports it.
    pub fn wheel(&mut self, dx: f32, dy: f32) -> bool {
        if self.popup_open() {
            return self.wheel_popup(dy);
        }
        let Some((x, y)) = self.pointer else {
            return false;
        };
        let stage = Stage {
            surface: &self.surface,
            scene: &self.scene,
        };
        let input = WheelInput {
            x: x.into(),
            y: y.into(),
            delta_x: (-dx).into(),
            delta_y: (-dy).into(),
            modifiers: KeyModifiers::default(),
        };
        let outcome = self.state.pointer.wheel(&stage, input);
        if !outcome.intents.is_empty() {
            self.report(outcome.intents);
            return true;
        }
        let scroller = outcome.scroll.and_then(|id| self.scene.scroller(&id));
        let Some(scroller) = scroller else {
            return false;
        };
        let current = self.state.scroll.get(&scroller.id).copied().unwrap_or(0.0);
        let next = (current - dy / scroller.scale).clamp(0.0, scroller.max);
        self.scroll_to(scroller.id.clone(), next)
    }

    /// Report only input-driven moves. A handler may replace the visible rows
    /// or request a different offset. Recompiling that surface stays silent.
    fn scroll_to(&mut self, id: String, next: f32) -> bool {
        let Some(node) = self.node(&id) else {
            return false;
        };
        if !next.is_finite() || node.scroll_offset_y == f64::from(next) {
            return false;
        }
        let intent = node
            .events
            .scroll
            .clone()
            .map(|intent| intent.with_scroll(node.scroll_offset_x, next.into()));
        self.state.scroll.insert(id, next);
        if intent.is_some_and(|intent| self.app.update(&intent)) {
            self.model_changed = true;
            self.recompile();
        } else {
            self.apply_scroll();
            self.rebuild();
        }
        true
    }

    /// Handle a key. Returns false when the key means nothing in this state.
    pub fn key(&mut self, key: Key) -> bool {
        // Let the IME consume keys before shortcuts, Tab and modal dismissal.
        if self.state.edit.as_ref().is_some_and(|edit| edit.preedit.is_some()) {
            return false;
        }
        self.state.focus.set_keyboard(true);
        if self.popup_key(key) || self.pointer_key(key) {
            return true;
        }
        if key == Key::Escape {
            if let Some((_, intent)) = self.state.focus.dismiss() {
                self.dispatch(&intent.clone());
                return true;
            }
        }
        // The application hears of a key before the host acts on it.
        let bound = self.state.focus.key_binding();
        if let Some(intent) = bound.map(|(_, intent)| intent.clone()) {
            let modifiers = KeyModifiers {
                shift: matches!(key, Key::Tab { back: true }),
                ..Default::default()
            };
            self.dispatch(&intent.with_key(dom_key(key), "", modifiers, false));
            if key == Key::Escape {
                return true;
            }
        }
        if let Key::Tab { back } = key {
            self.cycle_focus(back);
            return true;
        }
        if self.state.edit.is_some() {
            return self.edit_key(key);
        }
        match (key, self.state.focus.current().map(str::to_owned)) {
            (_, Some(focus)) if self.control_key(&focus, key) => true,
            (
                Key::Up | Key::Down | Key::Home | Key::End | Key::PageUp | Key::PageDown,
                Some(focus),
            ) if self.scene.scroller(&focus).is_some() => self.scroll_list(&focus, key),
            // Arrow keys move the selection within a radio group, as in browsers.
            (Key::Left | Key::Up | Key::Right | Key::Down, Some(focus)) => {
                self.step_radio(&focus, matches!(key, Key::Right | Key::Down))
            }
            // As in browsers, Space does not follow a link.
            (Key::Space, Some(focus)) if self.is_link(&focus) => false,
            (Key::Enter | Key::Space, Some(focus)) => {
                self.activate(&focus);
                true
            }
            (Key::Escape, Some(_)) => {
                self.focus(None);
                self.rebuild();
                true
            }
            _ => false,
        }
    }

    /// Escape ends a drag, the menu key opens a menu, and arrows move a splitter.
    fn pointer_key(&mut self, key: Key) -> bool {
        let stage = Stage {
            surface: &self.surface,
            scene: &self.scene,
        };
        let focused = self.state.focus.current();
        let modifiers = KeyModifiers::default();
        let intents = self
            .state
            .pointer
            .key(&stage, focused, dom_key(key), modifiers);
        let Some(intents) = intents else {
            return false;
        };
        if key == Key::Escape {
            self.state.pressed = None;
        }
        self.report(intents);
        self.rebuild();
        true
    }

    /// Insert committed text at the caret of the focused field.
    pub fn insert(&mut self, text: &str) -> bool {
        let Some(edit) = self.state.edit.as_mut() else {
            return false;
        };
        edit.preedit = None;
        let edited = self.edit_with(|control, edit| {
            control.insert_text(&edit.text, edit.caret, edit.caret, text)
        });
        if !edited {
            self.rebuild();
        }
        edited
    }

    /// Apply a change the field accepts and report it.
    fn edit_with(
        &mut self,
        change: impl FnOnce(&Control, &Edit) -> Option<(String, usize)>,
    ) -> bool {
        let changed = self.state.edit.as_ref().and_then(|edit| {
            let control = self.enabled_control(&edit.id)?;
            change(control, edit)
        });
        let (Some((text, caret)), Some(edit)) = (changed, self.state.edit.as_mut()) else {
            return false;
        };
        edit.text = text;
        edit.move_to(caret, true);
        self.send(false);
        true
    }

    /// Show an uncommitted IME composition at the caret.
    pub fn preedit(&mut self, text: String, cursor: Option<usize>) -> bool {
        let edit = self.state.edit.as_ref();
        let control = edit.and_then(|edit| self.enabled_control(&edit.id));
        let editable = control.is_some_and(Control::is_editable);
        let Some(edit) = self.state.edit.as_mut().filter(|_| editable) else {
            return false;
        };
        edit.preedit = (!text.is_empty()).then_some((text, cursor));
        self.rebuild();
        true
    }

    pub fn cursor(&self) -> Cursor {
        let Some((x, y)) = self.pointer.filter(|_| !self.popup_open()) else {
            return Cursor::Default;
        };
        let stage = Stage {
            surface: &self.surface,
            scene: &self.scene,
        };
        self.state.pointer.cursor(&stage, x.into(), y.into())
    }

    /// The caret of the focused field, which places the IME candidate window.
    pub fn ime_area(&self) -> Option<Rect> {
        let edit = self.state.edit.as_ref()?;
        self.scene
            .field
            .as_ref()
            .filter(|field| field.id == edit.id)
            .map(|field| field.caret)
    }

    pub fn editing(&self) -> bool {
        self.state.edit.is_some()
    }

    /// Focus a node as Tab would, showing `:focus-visible`.
    pub fn keyboard_focus(&mut self, id: &str) {
        self.state.focus.set_keyboard(true);
        self.focus(Some(id));
        self.rebuild();
    }

    /// Move focus, starting or ending a text edit as needed.
    fn focus(&mut self, id: Option<&str>) {
        let intents = self.state.focus.focus(id);
        self.report(intents);
    }

    /// Tell the application where focus went. The session has already moved it.
    fn report(&mut self, changes: Vec<NodeIntent>) {
        self.follow_focus();
        for change in changes {
            self.dispatch(&change.intent);
        }
    }

    /// Edit the text of the focused field. Focus and the edit buffer follow
    /// node ids across frames.
    fn follow_focus(&mut self) {
        let field = self
            .state
            .focus
            .current()
            .and_then(|id| Some((id.to_owned(), field_value(self.node(id)?)?)));
        match (field, self.state.edit.as_mut()) {
            (Some((id, value)), Some(edit)) if edit.id == id => {
                // The application decided a different value, e.g. it cleared
                // the draft after a submit.
                if edit.text != value {
                    edit.text = value;
                    edit.move_to(edit.caret.min(edit.len()), false);
                }
            }
            (field, _) => self.state.edit = field.map(|(id, value)| Edit::new(id, value)),
        }
    }

    fn is_link(&self, id: &str) -> bool {
        self.surface
            .run(id)
            .is_some_and(|(_, run)| run.role.as_deref() != Some("button"))
    }

    fn activate(&mut self, id: &str) {
        if let Some((_, run)) = self.surface.run(id) {
            return match run.intent.clone() {
                Some(intent) => self.dispatch(&intent),
                None => self.rebuild(),
            };
        }
        let Some(node) = self.node(id).filter(|node| !disabled(node)) else {
            return self.rebuild();
        };
        // Focus::press already forwarded focus. A label only activates a
        // button or toggle that still has that focus after the app updated.
        let node = if let Some(target) = node.label_for.as_deref() {
            let Some(control) = self.node(target).filter(|node| {
                self.state.focus.current() == Some(target)
                    && node.label_for.is_none()
                    && (node.kind == Kind::Button
                        || matches!(
                            node.control,
                            Some(Control::Checkbox { .. } | Control::Radio { .. } | Control::Switch { .. })
                        ))
            }) else {
                return self.rebuild();
            };
            control
        } else {
            node
        };
        let picker = match &node.control {
            Some(Control::File { .. }) => Some(node.id.as_str()),
            None if node.kind == Kind::Button => node
                .intent
                .as_ref()
                .and_then(|intent| self.app.file_picker_for(intent)),
            _ => None,
        };
        if let Some(picker) = picker.map(str::to_owned) {
            if self.state.focus.current() != Some(&node.id) || !self.open_file_picker(&picker) {
                self.rebuild();
            }
            return;
        }
        let intent = match &node.control {
            Some(Control::Select { .. }) => return self.toggle_popup(id),
            Some(control) => control.toggle_intent(),
            None => node.intent.clone(),
        };
        match intent {
            Some(intent) => self.dispatch(&intent),
            None => self.rebuild(),
        }
    }

    /// Focus and select the next or previous enabled radio sharing a name.
    fn step_radio(&mut self, id: &str, forward: bool) -> bool {
        let group = |node: &Node| match &node.control {
            Some(Control::Radio {
                name: Some(name), ..
            }) if !disabled(node) => Some(name.clone()),
            _ => None,
        };
        let Some(name) = self.node(id).and_then(group) else {
            return false;
        };
        let radios: Vec<String> = self
            .state
            .focus
            .focusable()
            .filter(|id| self.node(id).and_then(group).as_ref() == Some(&name))
            .map(str::to_owned)
            .collect();
        let Some(index) = radios.iter().position(|radio| radio == id) else {
            return false;
        };
        let next =
            radios[(index + if forward { 1 } else { radios.len() - 1 }) % radios.len()].clone();
        self.focus(Some(&next));
        self.activate(&next);
        self.reveal(&next);
        true
    }

    /// Tab order is document order, as in the DOM backend.
    fn cycle_focus(&mut self, back: bool) {
        let intents = self
            .state
            .focus
            .step(if back { Step::Previous } else { Step::Next });
        self.report(intents);
        self.rebuild();
        if let Some(id) = self.state.focus.current().map(str::to_owned) {
            self.reveal(&id);
        }
    }

    /// Scroll the focused list with the keyboard. Returns false at its ends.
    fn scroll_list(&mut self, id: &str, key: Key) -> bool {
        let Some(scroller) = self.scene.scroller(id) else {
            return false;
        };
        let current = self.state.scroll.get(id).copied().unwrap_or(0.0);
        // Browsers keep an eighth of the view when they page.
        let page = scroller.viewport.h / scroller.scale * 0.875;
        let next = match key {
            Key::Up => current - LINE_HEIGHT,
            Key::Down => current + LINE_HEIGHT,
            Key::PageUp => current - page,
            Key::PageDown => current + page,
            Key::Home => 0.0,
            _ => scroller.max,
        }
        .clamp(0.0, scroller.max);
        self.scroll_to(id.to_owned(), next)
    }

    /// Scroll the nearest scroll container so a focused node is fully visible.
    fn reveal(&mut self, id: &str) {
        let Some(target) = self.scene.target(id) else {
            return;
        };
        let Some(scroller) = target
            .scroller
            .as_deref()
            .and_then(|scroller| self.scene.scroller(scroller))
        else {
            return;
        };
        let (rect, view) = (target.rect, scroller.viewport);
        let current = self.state.scroll.get(&scroller.id).copied().unwrap_or(0.0);
        // A short viewport may have room for the focused row alone.
        let margin = REVEAL_MARGIN.min((view.h - rect.h).max(0.) / 2.);
        let delta = if rect.y - margin < view.y {
            rect.y - margin - view.y
        } else if rect.bottom() + margin > view.bottom() {
            rect.bottom() + margin - view.bottom()
        } else {
            return;
        };
        let next = (current + delta / scroller.scale).clamp(0.0, scroller.max);
        self.scroll_to(scroller.id.clone(), next);
    }

    fn edit_key(&mut self, key: Key) -> bool {
        let multiline = self.state.edit.as_ref().is_some_and(|edit| {
            matches!(
                self.enabled_control(&edit.id),
                Some(Control::TextField {
                    multiline: true,
                    ..
                })
            )
        });
        let Some(edit) = self.state.edit.as_mut() else {
            return false;
        };
        let len = edit.len();
        match key {
            Key::Enter if multiline => return self.insert("\n"),
            Key::Enter => {
                self.send(true);
                return true;
            }
            Key::Escape => {
                self.focus(None);
            }
            Key::Left => edit.move_to(edit.caret.saturating_sub(1), false),
            Key::Right => edit.move_to((edit.caret + 1).min(len), true),
            Key::Home | Key::End | Key::Up | Key::Down if multiline => {
                let Some(field) = self
                    .scene
                    .field
                    .as_ref()
                    .filter(|field| field.id == edit.id)
                else {
                    return false;
                };
                let Some(line) = field.lines.get(field.current) else {
                    return false;
                };
                if key == Key::Home {
                    edit.move_to(line.first, false);
                } else if key == Key::End {
                    edit.move_to(line.last(), true);
                } else {
                    let x = *edit.preferred_x.get_or_insert(field.caret.x);
                    let next = if key == Key::Up {
                        field.current.saturating_sub(1)
                    } else {
                        (field.current + 1).min(field.lines.len() - 1)
                    };
                    if let Some((index, wrap_end)) = field.nearest(next, x) {
                        edit.caret = index;
                        edit.wrap_end = wrap_end;
                    }
                }
            }
            Key::Home => edit.move_to(0, false),
            Key::End => edit.move_to(len, true),
            Key::Backspace if edit.caret > 0 => {
                return self.edit_with(|control, edit| {
                    control.delete_text(&edit.text, edit.caret - 1, edit.caret)
                });
            }
            Key::Delete => {
                return self.edit_with(|control, edit| {
                    control.delete_text(&edit.text, edit.caret, edit.caret + 1)
                });
            }
            Key::Up | Key::Down => {
                return self.edit_with(|control, edit| {
                    let text = control.step_number(&edit.text, key == Key::Up)?;
                    let caret = text.chars().count();
                    Some((text, caret))
                });
            }
            // Space arrives as text; other keys at the ends do nothing.
            _ => return false,
        }
        self.rebuild();
        true
    }

    /// Report the edited text as the field's change or submit intent.
    fn send(&mut self, submit: bool) {
        let intent = self.state.edit.as_ref().and_then(|edit| {
            let node = self.node(&edit.id).filter(|node| !disabled(node))?;
            node.control.as_ref()?.text_field_intent(submit, &edit.text)
        });
        match intent {
            Some(intent) => self.dispatch(&intent),
            None => self.rebuild(),
        }
    }

    /// Hit the text as it appeared before the click. A newly focused field
    /// starts at the end, which would otherwise scroll a long value first.
    fn place_caret(&mut self, id: &str, x: f32, y: f32, focused: bool) {
        if !focused {
            if let Some(edit) = self.state.edit.as_mut().filter(|edit| edit.id == id) {
                edit.move_to(0, false);
            }
        }
        self.rebuild();
        let Some(field) = self.scene.field.as_ref().filter(|field| field.id == id) else {
            return;
        };
        let nearest = field
            .lines
            .iter()
            .enumerate()
            .min_by(|(_, a), (_, b)| {
                (a.top + a.height / 2. - y)
                    .abs()
                    .total_cmp(&(b.top + b.height / 2. - y).abs())
            })
            .and_then(|(row, _)| field.nearest(row, x));
        if let (Some((index, wrap_end)), Some(edit)) = (nearest, self.state.edit.as_mut()) {
            edit.move_to(index, wrap_end);
        }
    }
}

fn field_value(node: &Node) -> Option<String> {
    match &node.control {
        Some(Control::TextField { value, .. }) => Some(value.clone()),
        _ => None,
    }
}

impl<A: App> Drop for Host<A> {
    fn drop(&mut self) {
        for intent in Surface::default().lifecycle_intents(&self.surface) {
            self.app.update(&intent);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn composition_splices_at_the_caret() {
        let mut edit = Edit::new("draft".into(), "ab".into());
        edit.caret = 1;
        edit.preedit = Some(("中文".into(), Some(3)));
        let display = edit.display();
        assert_eq!(display.text, "a中文b");
        assert_eq!(display.caret, 4);
        assert_eq!(display.preedit, Some(1..7));
        // A cursor within a multibyte character cannot be used as a byte
        // boundary when converting the composed password to marks.
        edit.preedit = Some(("中文".into(), Some(4)));
        assert_eq!(edit.display().caret, 4);
    }

    fn host() -> Host {
        Host::new(Todos::new(), quaui_todo::WIDTH, quaui_todo::HEIGHT, false).unwrap()
    }

    fn click(host: &mut Host<impl App>, id: &str) {
        let rect = host.scene.target(id).expect("target is painted").rect;
        host.pointer_moved(rect.x + rect.w / 2.0, rect.y + rect.h / 2.0);
        host.pointer_down();
        host.pointer_up();
    }

    #[test]
    fn file_picker_keeps_paths_local_and_cancellation_preserves_the_selection() {
        #[derive(Default)]
        struct Attachments {
            files: Vec<PathBuf>,
            events: Vec<Intent>,
        }
        impl App for Attachments {
            fn surface(&self, width: f32, height: f32) -> Surface {
                use quaui::prelude::*;
                column()
                    .size(width, height)
                    .child(label("From disk").id("label").for_id("files").size(160, 32))
                    .child(
                        file_picker("Choose")
                            .id("files")
                            .accept(".png")
                            .multiple(true)
                            .on_change("picked")
                            .on_cancel("cancel")
                            .size(160, 32),
                    )
                    .child(
                        file_picker("Locked")
                            .id("locked")
                            .disabled(true)
                            .size(160, 32),
                    )
                    .child(button("Next").id("next").on_click("next").size(160, 32))
                    .compile()
                    .unwrap()
            }
            fn update(&mut self, intent: &Intent) -> bool {
                self.events.push(intent.clone());
                true
            }
            fn files_selected(
                &mut self,
                id: &str,
                files: Vec<PathBuf>,
                change: Option<&Intent>,
            ) -> bool {
                assert_eq!(id, "files");
                self.files = files;
                self.update(change.unwrap())
            }
        }
        let mut host = Host::new(Attachments::default(), 200., 160., false).unwrap();
        let paths = vec![PathBuf::from("/tmp/图.png"), PathBuf::from("/tmp/b.png")];
        let mut responses = [paths.clone(), Vec::new(), paths.clone()].into_iter();
        host.set_file_picker(move |control| {
            assert!(matches!(control, Control::File { accept: Some(a), multiple: true, .. } if a == ".png"));
            responses.next().unwrap()
        });
        click(&mut host, "locked");
        assert!(host.app.events.is_empty());
        click(&mut host, "label");
        assert_eq!(host.app.files, paths);
        assert_eq!(
            host.app.events,
            [Intent::new("picked")
                .param("name", "图.png")
                .param("count", 2)]
        );
        assert_eq!(host.state.focus.current(), Some("files"));
        host.key(Key::Enter);
        assert_eq!(host.app.events.last(), Some(&Intent::new("cancel")));
        assert_eq!(host.app.files, paths);
        host.key(Key::Tab { back: false });
        assert_eq!(host.state.focus.current(), Some("next"));
        click(&mut host, "files");
        assert_eq!(host.app.events.len(), 3);
        assert_eq!(host.app.events[0], host.app.events[2]);
    }

    #[test]
    fn a_button_can_open_a_hidden_file_picker_in_its_own_scope() {
        #[derive(Default)]
        struct Documents {
            modal: bool,
            selected: Vec<(String, Vec<PathBuf>)>,
            events: Vec<Intent>,
        }
        impl App for Documents {
            fn surface(&self, width: f32, height: f32) -> Surface {
                use quaui::prelude::*;
                let picker = |id: &str| {
                    file_picker("")
                        .id(id)
                        .accept(".txt")
                        .on_change("picked")
                        .on_cancel("cancel")
                };
                column()
                    .size(width, height)
                    .child(picker("files").hidden())
                    .child(picker("disabled").disabled(true).hidden())
                    .child(button("Browse").id("browse").on_click("open").size(160, 32))
                    .child(button("Other").id("other").on_click("normal").size(160, 32))
                    .when(self.modal, |page| {
                        page.child(
                            dialog("dialog", (width, height), (180, 100), "dismiss")
                                .child(picker("inside").invisible())
                                .child(
                                    button("Browse")
                                        .id("modal-button")
                                        .on_click("modal-open")
                                        .size(160, 32),
                                ),
                        )
                    })
                    .compile()
                    .unwrap()
            }

            fn file_picker_for(&self, intent: &Intent) -> Option<&str> {
                match intent.action.as_deref()? {
                    "open" => Some("files"),
                    "modal-open" => Some("inside"),
                    _ => None,
                }
            }

            fn files_selected(
                &mut self,
                id: &str,
                paths: Vec<PathBuf>,
                change: Option<&Intent>,
            ) -> bool {
                self.selected.push((id.to_owned(), paths));
                self.update(change.unwrap())
            }

            fn update(&mut self, intent: &Intent) -> bool {
                self.events.push(intent.clone());
                true
            }
        }
        let mut host = Host::new(Documents::default(), 280., 180., false).unwrap();
        assert!(
            !host.open_file_picker("files"),
            "no system picker installed"
        );
        assert!(host.scene.target("files").is_none());
        let path = PathBuf::from("/tmp/local/notes.txt");
        let selected = vec![path.clone(), PathBuf::from("/tmp/extra.txt")];
        let mut answers = [selected.clone(), vec![], selected, vec![]].into_iter();
        host.set_file_picker(move |control| {
            assert!(matches!(control, Control::File { accept: Some(a), multiple: false, .. } if a == ".txt"));
            answers.next().unwrap()
        });
        for id in ["disabled", "other", "missing"] {
            assert!(!host.open_file_picker(id));
        }
        click(&mut host, "browse");
        assert_eq!(host.state.focus.current(), Some("browse"));
        assert_eq!(host.app.selected, [("files".into(), vec![path.clone()])]);
        assert_eq!(
            host.app.events,
            [Intent::new("picked")
                .param("count", 1)
                .param("name", "notes.txt")]
        );
        assert!(host.key(Key::Space));
        assert_eq!(host.app.events.last(), Some(&Intent::new("cancel")));
        assert_eq!(host.app.selected.len(), 1);
        assert_eq!(host.state.focus.current(), Some("browse"));
        click(&mut host, "other");
        assert_eq!(host.app.events.last(), Some(&Intent::new("normal")));

        host.app.modal = true;
        host.recompile();
        assert!(!host.open_file_picker("files"));
        assert!(host.scene.target("inside").is_none());
        click(&mut host, "modal-button");
        assert_eq!(host.state.focus.current(), Some("modal-button"));
        assert_eq!(host.app.selected[1], ("inside".into(), vec![path]));
        assert!(host.open_file_picker("inside"));
        assert_eq!(host.app.events.last(), Some(&Intent::new("cancel")));
        assert_eq!(host.state.focus.current(), Some("modal-button"));
    }

    #[test]
    fn a_file_picker_with_a_custom_icon_and_caption_has_one_hit_target() {
        use crate::window::scene::Item;

        #[derive(Default)]
        struct Upload(usize);
        impl App for Upload {
            fn surface(&self, _: f32, _: f32) -> Surface {
                use quaui::prelude::*;
                file_picker("")
                    .id("upload")
                    .label("Upload file")
                    .size(140, 36)
                    .bg("#eeeeee")
                    .on_change("upload")
                    .child(
                        row()
                            .size(100, 24)
                            .child(text("+").size(24, 24).text_color("#ff0000"))
                            .child(text("Upload").size(76, 24).text_color("#0000ff")),
                    )
                    .compile()
                    .unwrap()
            }

            fn update(&mut self, intent: &Intent) -> bool {
                assert_eq!(intent.action.as_deref(), Some("upload"));
                self.0 += 1;
                true
            }
        }
        let mut host = Host::new(Upload::default(), 180., 60., false).unwrap();
        host.set_file_picker(|_| vec![PathBuf::from("file")]);
        for (text, color) in [("+", [1., 0., 0., 1.]), ("Upload", [0., 0., 1., 1.])] {
            assert!(host.scene.items.iter().any(|item| {
                matches!(item, Item::Text(run) if run.color == color
                    && run.buffer.layout_runs().any(|line| line.text == text && !line.glyphs.is_empty()))
            }));
        }
        for (x, y) in [(8., 12.), (42., 12.), (138., 34.)] {
            assert_eq!(host.scene.target_at(x, y).unwrap().id, "upload");
            host.pointer_moved(x, y);
            host.pointer_down();
            host.pointer_up();
        }
        assert_eq!(host.app.0, 3);
        assert_eq!(host.state.focus.current(), Some("upload"));
    }

    #[derive(Default)]
    struct Editor {
        open: bool,
        value: String,
        log: Vec<String>,
    }

    impl App for Editor {
        fn surface(&self, width: f32, height: f32) -> Surface {
            use quaui::prelude::*;
            stack()
                .size(width, height)
                .on_key_down("outer")
                .child(button("Edit").id("open").size(80, 32).on_click("edit"))
                .child(
                    radio(true)
                        .id("under")
                        .name("size")
                        .on_change("wrong")
                        .size(20, 20),
                )
                .when(self.open, |page| {
                    page.child(
                        dialog("editor", (width, height), (280, 220), "cancel")
                            .label("Settings")
                            .panel(|p| p.p(12))
                            .child(
                                text_field(&self.value)
                                    .id("field")
                                    .on_change("type")
                                    .size(100, 32)
                                    .auto_focus(true),
                            )
                            .child(
                                button("Locked")
                                    .disabled(true)
                                    .on_click("wrong")
                                    .size(100, 32),
                            )
                            .child(
                                select(0, [("Low", "low"), ("High", "high")])
                                    .id("pick")
                                    .size(120, 32),
                            )
                            .child(
                                radio(true)
                                    .id("inside")
                                    .name("size")
                                    .on_change("wrong")
                                    .size(20, 20),
                            )
                            .child(label("A").id("a").for_id("b").size(80, 24))
                            .child(label("B").id("b").for_id("a").size(80, 24))
                            .child(label("Bad").id("bad").for_id("under").size(80, 24)),
                    )
                })
                .compile()
                .unwrap()
        }

        fn update(&mut self, intent: &Intent) -> bool {
            let name = intent.action.as_deref().unwrap();
            self.log.push(name.to_owned());
            match name {
                "edit" => self.open = true,
                "type" => self.value = intent.value().unwrap().into(),
                "cancel" => self.open = false,
                _ => return false,
            }
            true
        }
    }

    #[test]
    fn dialog_routes_input_to_its_form_then_restores_the_opener() {
        let mut host = Host::new(Editor::default(), 400., 300., false).unwrap();
        host.keyboard_focus("open");
        host.key(Key::Enter);
        assert_eq!(host.state.focus.current(), Some("field"));
        assert!(host.preedit("中".into(), None));
        assert!(!host.key(Key::Escape));
        assert!(!host.key(Key::Tab { back: false }));
        assert!(host.insert("中文"));
        assert_eq!(host.model().value, "中文");
        host.key(Key::Tab { back: true });
        assert_eq!(host.state.focus.current(), Some("inside"));
        host.key(Key::Right);
        assert_eq!(host.state.focus.current(), Some("inside"));
        host.key(Key::Tab { back: false });
        host.key(Key::Tab { back: false });
        assert_eq!(host.state.focus.current(), Some("pick"));
        host.key(Key::Space);
        assert!(host.popup_open());
        host.key(Key::Escape);
        assert!(!host.popup_open());
        assert_eq!(host.state.focus.current(), Some("pick"));
        host.key(Key::Escape);
        assert_eq!(host.state.focus.current(), Some("open"));
        assert_eq!(host.model().log, ["outer", "edit", "type", "cancel"]);

        click(&mut host, "open");
        click(&mut host, "a");
        click(&mut host, "bad");
        // An empty area inside the panel must block the backdrop.
        host.pointer_moved(320., 240.);
        host.pointer_down();
        host.pointer_up();
        assert!(host.model().open);
        assert_eq!(host.state.focus.holder(), Some("editor"));
        host.pointer_moved(40., 16.);
        assert_eq!(host.cursor(), Cursor::Default);
        host.pointer_down();
        host.pointer_up();
        assert_eq!(host.state.focus.current(), Some("open"));
        assert_eq!(
            host.model().log,
            ["outer", "edit", "type", "cancel", "edit", "cancel"]
        );
    }

    #[test]
    fn typing_reports_changes_and_submit_adopts_the_cleared_value() {
        let mut host = host();
        host.keyboard_focus("draft");
        host.insert("Plan");
        host.key(Key::Left);
        host.insert("x\u{7}");
        assert_eq!(host.app.draft, "Plaxn");
        host.key(Key::Backspace);
        host.key(Key::End);
        host.key(Key::Delete);
        assert_eq!(host.app.draft, "Plan");

        host.key(Key::Enter);
        assert_eq!(host.app.items.len(), 1);
        let edit = host.state.edit.as_ref().expect("the field keeps focus");
        assert_eq!((edit.text.as_str(), edit.caret), ("", 0));
    }

    #[test]
    fn checkboxes_and_their_labels_toggle_through_the_control() {
        let mut host = host();
        host.keyboard_focus("draft");
        host.insert("Milk");
        host.key(Key::Enter);
        click(&mut host, "toggle-1");
        assert!(host.app.items[0].done);
        // The title forwards both focus and activation to the checkbox.
        click(&mut host, "title-1");
        assert!(!host.app.items[0].done);
        assert_eq!(host.state.focus.current(), Some("toggle-1"));
        host.key(Key::Space);
        assert!(host.app.items[0].done);
        // Labels keep the default cursor; the checkbox shows a pointer.
        assert_eq!(host.cursor(), Cursor::Default);
        let rect = host.scene.target("toggle-1").unwrap().rect;
        host.pointer_moved(rect.x + 1.0, rect.y + rect.h / 2.0);
        assert_eq!(host.cursor(), Cursor::Pointer);
    }

    #[test]
    fn a_link_in_a_sentence_takes_clicks_and_keys_where_it_is_drawn() {
        let mut host = host();
        host.keyboard_focus("draft");
        host.insert("Milk");
        host.key(Key::Enter);
        let show_done = |host: &mut Host| {
            click(host, "filter-done");
            assert_eq!(host.app.filter, quaui_todo::Filter::Done);
        };
        show_done(&mut host);
        let sentence = Rect::from(host.node("empty").unwrap().bounds);
        let link = host.scene.target("show-all").expect("the link is drawn").rect;
        // It ends the centered line, no taller than its own text.
        assert!(link.x > sentence.x + sentence.w / 2.0 && link.right() < sentence.right());
        assert!(link.h < 30.0 && (link.y + link.h / 2.0 - sentence.h / 2.0 - sentence.y).abs() < 4.0);
        host.pointer_moved(link.x - 20.0, link.y + 5.0);
        assert_eq!(host.cursor(), Cursor::Default);
        host.pointer_moved(link.x + 5.0, link.y + 5.0);
        assert_eq!(host.cursor(), Cursor::Pointer);
        click(&mut host, "show-all");
        assert_eq!(host.app.filter, quaui_todo::Filter::All);

        show_done(&mut host);
        host.keyboard_focus("list");
        host.key(Key::Tab { back: false });
        assert_eq!(host.state.focus.current(), Some("show-all"));
        assert!(!host.key(Key::Space));
        assert_eq!(host.app.filter, quaui_todo::Filter::Done);
        host.key(Key::Enter);
        assert_eq!(host.app.filter, quaui_todo::Filter::All);
    }

    #[test]
    fn a_hovered_button_fades_on_the_host_clock() {
        use crate::window::scene::{Item, Scene};
        let mut host = host();
        host.dispatch(&quaui::action("draft").param("value", "Water the plants"));
        host.set_time(0.0);
        let target = host.scene.target("add").unwrap().rect;
        let fill = |scene: &Scene| {
            scene.items.iter().find_map(|item| match item {
                Item::Quad(quad) if quad.rect == target => Some(quad.fill),
                _ => None,
            })
        };
        let resting = fill(&host.scene).unwrap();
        host.set_time(1000.0);
        assert!(host.pointer_moved(target.x + 5.0, target.y + 5.0));
        assert!(host.animating());
        assert_eq!(fill(&host.scene), Some(resting));
        host.set_time(1060.0);
        host.animate();
        let half = fill(&host.scene).unwrap();
        host.set_time(1120.0);
        host.animate();
        let hovered = fill(&host.scene).unwrap();
        assert!(!host.animating());
        assert!(
            resting[0] > half[0] && half[0] > hovered[0],
            "{resting:?} {half:?} {hovered:?}"
        );
    }

    #[test]
    fn a_scaled_list_scales_its_text_and_takes_input_where_it_is_painted() {
        use crate::window::scene::{Item, Scene};
        let mut host = host();
        for index in 0..12 {
            host.dispatch(&quaui::action("add").param("value", format!("Task {index}")));
        }
        // Lines of text as (left, top, glyph scale, wrapped line count).
        let lines = |scene: &Scene| -> Vec<(f32, f32, f32, usize)> {
            let run = |item: &Item| match item {
                Item::Text(run) => {
                    Some((run.x, run.y, run.scale, run.buffer.layout_runs().count()))
                }
                _ => None,
            };
            scene.items.iter().filter_map(run).collect()
        };
        let plain = lines(&host.scene);
        let row = host.scene.target("toggle-1").unwrap().rect;
        let (list, max) = {
            let list = host.scene.scroller("list").unwrap();
            (list.viewport, list.max)
        };

        // Halve the list about its top-left corner, as `transform-origin: 0 0`
        // and `scale: 0.5` compile.
        fn halve(host: &mut Host) -> (f32, f32) {
            let root = host.surface.root.as_mut().unwrap();
            let node = root.children.iter_mut().find(|n| n.id == "list").unwrap();
            node.bounds.width /= 2.0;
            node.bounds.height /= 2.0;
            node.style.scale = Some(quaui::UiSurfaceScaleProjection::new(0.5, 0.5));
            let origin = (node.bounds.x as f32, node.bounds.y as f32);
            host.state.motion = Default::default();
            host.rebuild();
            origin
        }
        let origin = halve(&mut host);
        let halved = |x: f32, y: f32| {
            (
                origin.0 + (x - origin.0) / 2.0,
                origin.1 + (y - origin.1) / 2.0,
            )
        };
        let near = |a: f32, b: f32| (a - b).abs() < 0.01;
        let scaled = lines(&host.scene);
        let small: Vec<_> = scaled.iter().filter(|line| line.2 == 0.5).collect();
        assert!(small.len() >= 6, "{scaled:?}");
        for line in small {
            assert!(
                plain.iter().any(|&(x, y, _, wrapped)| {
                    let (x, y) = halved(x, y);
                    near(line.0, x) && near(line.1, y) && line.3 == wrapped
                }),
                "{line:?} is not half of any of {plain:?}"
            );
        }

        let small = host.scene.target("toggle-1").unwrap().rect;
        let (x, y) = halved(row.x, row.y);
        assert!(near(small.x, x) && near(small.y, y) && near(small.w, row.w / 2.0));
        click(&mut host, "toggle-1");
        assert!(host.app.items[0].done);

        // The click recompiled the view, so scale the list again to scroll it.
        halve(&mut host);
        let scroller = host.scene.scroller("list").unwrap();
        assert_eq!(scroller.max, max);
        assert!(near(scroller.viewport.w, list.w / 2.0));
        let before = host.scene.target("toggle-1").unwrap().rect.y;
        host.pointer_moved(list.x + 20.0, list.y + 20.0);
        assert!(host.wheel(0.0, -10.0));
        // Ten stage pixels of wheel move the painted content ten stage pixels.
        assert_eq!(host.state.scroll.get("list"), Some(&20.0));
        let after = host.scene.target("toggle-1").unwrap().rect.y;
        assert!(near(before - after, 10.0), "{before} {after}");
    }

    fn tasks(titles: &[&str]) -> Host {
        let mut host = host();
        for title in titles {
            host.dispatch(&quaui::action("add").param("value", *title));
        }
        host
    }

    fn order(host: &Host) -> Vec<&str> {
        host.app.items.iter().map(|todo| todo.title.as_str()).collect()
    }

    fn move_to(host: &mut Host, id: &str) {
        let bounds = host.node(id).expect("the node is shown").bounds;
        let (x, y) = (bounds.x + bounds.width / 2.0, bounds.y + bounds.height / 2.0);
        host.pointer_moved(x as f32, y as f32);
    }

    #[test]
    fn dragging_a_handle_reorders_tasks() {
        let mut host = tasks(&["Milk", "Plants", "Dentist"]);
        move_to(&mut host, "grip-1");
        assert_eq!(host.cursor(), Cursor::Grab);
        host.pointer_down();
        move_to(&mut host, "task-3");
        assert_eq!(host.cursor(), Cursor::Grabbing);
        assert_eq!(
            host.app.drag,
            Some(quaui_todo::Lifted { id: 1, over: Some(3) })
        );
        // Nothing else is hovered, also outside the window.
        assert_eq!(host.state.hover.as_deref(), Some("grip-1"));
        assert!(!host.pointer_left());
        host.pointer_up();
        assert_eq!(order(&host), ["Plants", "Dentist", "Milk"]);
        assert_eq!(host.app.drag, None);

        // Escape puts it back, and the release that follows does nothing.
        move_to(&mut host, "grip-3");
        host.pointer_down();
        move_to(&mut host, "title-2");
        assert!(host.key(Key::Escape));
        assert_eq!(host.app.drag, None);
        host.pointer_up();
        assert_eq!(order(&host), ["Plants", "Dentist", "Milk"]);
        assert!(host.app.items.iter().all(|todo| !todo.done));
        // So does another window taking over.
        move_to(&mut host, "grip-3");
        host.pointer_down();
        move_to(&mut host, "task-2");
        host.window_blurred();
        assert_eq!((host.app.drag, order(&host)[0]), (None, "Plants"));
    }

    #[test]
    fn a_right_press_or_the_menu_key_opens_the_menu_of_a_task() {
        let mut host = tasks(&["Milk", "Plants"]);
        move_to(&mut host, "title-2");
        host.pointer_menu();
        let menu = host.node("menu").expect("the menu is open").bounds;
        let (x, y) = host.pointer.unwrap();
        assert_eq!((menu.x as f32, menu.y as f32), (x, y));
        assert!(host.app.items.iter().all(|todo| !todo.done), "a right press clicks nothing");
        assert_eq!(host.state.focus.current(), Some("menu-toggle"));
        click(&mut host, "menu-up");
        assert_eq!(order(&host), ["Plants", "Milk"]);
        assert!(host.node("menu").is_none());

        // From the keyboard it opens at the row and gives focus back.
        host.keyboard_focus("remove-1");
        assert!(host.key(Key::Menu));
        assert_eq!(host.app.menu.unwrap().id, 1);
        assert!(host.key(Key::Escape));
        assert_eq!(host.state.focus.current(), Some("remove-1"));

        // A press beside the menu only closes it.
        host.key(Key::Menu);
        host.pointer_moved(5.0, 5.0);
        host.pointer_down();
        host.pointer_up();
        assert!(host.app.menu.is_none());
        assert_eq!(host.app.items.len(), 2);
    }

    #[test]
    fn respects_max_length_in_characters() {
        let mut host = host();
        host.keyboard_focus("draft");
        host.insert(&"é".repeat(200));
        assert_eq!(
            host.app.draft.chars().count(),
            quaui_todo::MAX_TITLE as usize
        );
    }

    #[test]
    fn clicks_activate_enabled_buttons_only() {
        let mut host = host();
        click(&mut host, "add");
        assert!(
            host.app.items.is_empty(),
            "Add is disabled for an empty draft"
        );

        click(&mut host, "draft");
        assert_eq!(host.state.focus.current(), Some("draft"));
        assert!(
            host.state.focus.focus_visible(),
            "text fields always show focus"
        );
        host.insert("Milk");
        click(&mut host, "add");
        assert_eq!(host.app.items.len(), 1);
        // The cleared draft disables Add again.
        assert_eq!(host.cursor(), Cursor::Default);

        click(&mut host, "toggle-1");
        assert!(host.app.items[0].done);
        assert_eq!(host.cursor(), Cursor::Pointer);
        assert_eq!(host.state.focus.current(), Some("toggle-1"));
    }

    #[test]
    fn tab_cycles_enabled_stops_in_document_order() {
        let mut host = host();
        host.key(Key::Tab { back: false });
        // "Complete all" is disabled while the list is empty.
        assert_eq!(host.state.focus.current(), Some("draft"));
        host.key(Key::Tab { back: false });
        assert_eq!(host.state.focus.current(), Some("filter-all"));
        assert!(host.state.edit.is_none());
        host.key(Key::Tab { back: true });
        host.key(Key::Tab { back: true });
        // The list is a stop so that keys can scroll it, as in the DOM backend.
        assert_eq!(host.state.focus.current(), Some("list"));
        host.key(Key::Tab { back: true });
        assert_eq!(host.state.focus.current(), Some("sort"));
        host.key(Key::Tab { back: true });
        assert_eq!(host.state.focus.current(), Some("filter-done"));
        assert!(host.state.focus.focus_visible());
        host.key(Key::Enter);
        assert_eq!(host.app.filter, quaui_todo::Filter::Done);
    }

    #[derive(Default)]
    struct ScrollingRows {
        offset: f64,
        moves: Vec<(f64, f64)>,
        observe_only: bool,
    }

    impl App for ScrollingRows {
        fn surface(&self, _: f32, height: f32) -> Surface {
            use quaui::prelude::*;

            let window = ListWindow::new(20, 20, height, self.offset).overscan(1);
            virtual_list("rows", window, |i| {
                list_item(
                    button(i.to_string())
                        .id(format!("row-{i}"))
                        .size(140, 20)
                        .on_click("pick"),
                )
                .w(140)
            })
            .w(120)
            .scroll_x(5)
            .on_scroll(action("moved").param("list", "rows"))
            .compile()
            .unwrap()
        }

        fn update(&mut self, intent: &Intent) -> bool {
            match intent.action.as_deref() {
                Some("jump") => self.offset = 80.,
                Some("moved") => {
                    assert_eq!(intent.metadata["list"], "rows");
                    let position = intent.scroll_offset().unwrap();
                    self.moves.push(position);
                    if self.observe_only {
                        return false;
                    }
                    self.offset = position.1;
                }
                _ => return false,
            }
            true
        }
    }

    #[test]
    fn wheel_and_keys_report_only_user_scrolls_and_replace_visible_rows() {
        let mut host = Host::new(ScrollingRows::default(), 180., 80., false).unwrap();
        host.keyboard_focus("rows");
        host.pointer_moved(8., 8.);
        assert_eq!(host.state.hover.as_deref(), Some("row-0"));
        assert!(host.wheel(0., -110.5));
        assert_eq!(host.model().moves, [(5., 110.5)]);
        assert_eq!(host.surface.node("rows").unwrap().scroll_offset_y, 110.5);
        assert!(host.scene.target("row-0").is_none());
        assert_eq!(host.state.hover.as_deref(), Some("row-5"));
        assert_eq!(host.state.focus.current(), Some("rows"));
        assert!(host.key(Key::Down));
        assert!(host.key(Key::PageDown));
        assert!(host.key(Key::End));
        assert!(!host.key(Key::End));
        assert!(!host.wheel(0., -1.));
        assert_eq!(host.state.hover.as_deref(), Some("row-16"));
        assert!(host.key(Key::Home));
        assert_eq!(
            host.model().moves,
            [(5., 110.5), (5., 150.5), (5., 220.5), (5., 320.), (5., 0.)]
        );
    }

    #[test]
    fn scrolling_rows_accept_new_offsets_and_resize_without_echoing_requests() {
        let mut host = Host::new(ScrollingRows::default(), 180., 80., false).unwrap();
        host.pointer_moved(8., 8.);
        assert!(host.wheel(0., -200.));
        assert_eq!(host.state.hover.as_deref(), Some("row-10"));
        host.dispatch(&quaui::action("jump"));
        assert_eq!(host.state.scroll["rows"], 80.);
        assert_eq!(host.state.hover.as_deref(), Some("row-4"));
        host.resize(180., 360.);
        assert_eq!(host.state.scroll["rows"], 40.);
        assert_eq!(host.state.hover.as_deref(), Some("row-2"));
        host.resize(180., 80.);
        assert_eq!(host.state.scroll["rows"], 80.);
        assert_eq!(host.state.hover.as_deref(), Some("row-4"));
        assert_eq!(host.model().moves, [(5., 200.)]);
    }

    #[test]
    fn tab_keeps_a_whole_row_visible_in_a_one_row_viewport() {
        let mut host = Host::new(ScrollingRows::default(), 180., 20., false).unwrap();
        host.keyboard_focus("row-0");
        for (back, row) in [(false, "row-1"), (false, "row-2"), (true, "row-1")] {
            assert!(host.key(Key::Tab { back }));
            assert_eq!(host.state.focus.current(), Some(row));
            assert_eq!(host.scene.target_at(8., 1.).unwrap().id, row);
            assert_eq!(host.scene.target_at(8., 19.).unwrap().id, row);
        }
        assert_eq!(host.model().moves, [(5., 20.), (5., 40.), (5., 20.)]);
    }

    #[test]
    fn tab_reveals_a_row_once_and_keeps_its_focus_after_recompile() {
        let mut host = Host::new(ScrollingRows::default(), 180., 80., false).unwrap();
        host.keyboard_focus("row-3");
        assert!(host.key(Key::Tab { back: false }));
        assert_eq!(host.model().moves, [(5., 32.)]);
        assert_eq!(host.state.focus.current(), Some("row-4"));
        assert_eq!(host.scene.target_at(8., 50.).unwrap().id, "row-4");
        assert!(host.key(Key::Tab { back: false }));
        assert_eq!(host.state.focus.current(), Some("row-5"));
        assert_eq!(host.model().moves, [(5., 32.), (5., 52.)]);
        assert!(host.key(Key::Tab { back: true }));
        assert_eq!(host.model().moves.len(), 2);
        // An observer can decline to render. The host still moves the viewport.
        host.app_mut().observe_only = true;
        host.pointer_moved(8., 50.);
        assert!(host.wheel(0., 20.));
        assert_eq!(host.model().moves.last(), Some(&(5., 32.)));
        assert_eq!(host.state.hover.as_deref(), Some("row-4"));
    }

    #[test]
    fn wheel_scrolls_within_the_content_and_moves_targets() {
        let mut host = host();
        for index in 0..12 {
            host.dispatch(&quaui::action("add").param("value", format!("Task {index}")));
        }
        let before = host.scene.target("toggle-1").expect("painted").rect.y;
        let list = host.scene.scroller("list").expect("list scrolls").viewport;
        host.pointer_moved(list.x + 20.0, list.y + 20.0);
        assert!(host.wheel(0.0, -10_000.0));
        let max = host.scene.scroller("list").expect("list scrolls").max;
        assert!(max > 0.0);
        assert_eq!(host.state.scroll.get("list"), Some(&max));
        let after = host.scene.target("toggle-1").expect("painted").rect.y;
        assert_eq!(before - after, max);
        assert!(!host.wheel(0.0, -10.0), "already at the end");

        // The offset survives a recompile and clamps when content shrinks.
        host.dispatch(&quaui::action("clear-done"));
        assert_eq!(host.state.scroll.get("list"), Some(&max));
        host.dispatch(&quaui::action("toggle-all"));
        host.dispatch(&quaui::action("clear-done"));
        assert_eq!(host.state.scroll.get("list"), None);
    }

    #[test]
    fn a_changed_authored_offset_moves_the_viewport() {
        let mut host = host();
        for index in 0..12 {
            host.dispatch(&quaui::action("add").param("value", format!("Task {index}")));
        }
        fn list(host: &mut Host) -> &mut Node {
            let root = host.surface.root.as_mut().unwrap();
            root.children.iter_mut().find(|n| n.id == "list").unwrap()
        }
        // The application asks for 30 px, as `scroll_y(30)` or TSX `scrollY` would.
        list(&mut host).scroll_offset_y = 30.0;
        host.adopt_requested_scroll();
        host.apply_scroll();
        assert_eq!(host.state.scroll.get("list"), Some(&30.0));
        // Asking for more than the content allows clamps to the end.
        list(&mut host).scroll_offset_y = 1e6;
        host.adopt_requested_scroll();
        host.apply_scroll();
        let max = host.scene.scroller("list").unwrap().max;
        assert_eq!(host.state.scroll.get("list"), Some(&max));
        // The todo view authors 0, which differs from the last request, so it is adopted.
        host.dispatch(&quaui::action("filter").param("filter", "all"));
        assert_eq!(host.state.scroll.get("list"), None);
    }

    #[test]
    fn keys_scroll_a_focused_list() {
        let mut host = host();
        for index in 0..12 {
            host.dispatch(&quaui::action("add").param("value", format!("Task {index}")));
        }
        host.keyboard_focus("list");
        assert!(host.key(Key::Down));
        assert_eq!(host.state.scroll.get("list"), Some(&LINE_HEIGHT));
        assert!(host.key(Key::End));
        let max = host.scene.scroller("list").unwrap().max;
        assert_eq!(host.state.scroll.get("list"), Some(&max));
        assert!(!host.key(Key::Down), "already at the end");
        assert!(host.key(Key::Home));
        assert_eq!(host.state.scroll.get("list"), None);
    }

    #[test]
    fn keyboard_focus_reveals_scrolled_out_rows() {
        let mut host = host();
        for index in 0..12 {
            host.dispatch(&quaui::action("add").param("value", format!("Task {index}")));
        }
        host.keyboard_focus("clear-done");
        // Back from the footer lands on the last row's remove button.
        host.key(Key::Tab { back: true });
        assert_eq!(host.state.focus.current(), Some("remove-12"));
        let target = host.scene.target("remove-12").expect("painted");
        let list = host.scene.scroller("list").expect("list scrolls").viewport;
        assert!(target.rect.bottom() <= list.bottom());
    }

    #[test]
    fn resizing_reflows_hit_targets_and_preserves_editing_and_scroll() {
        let mut host = host();
        for i in 0..14 {
            host.dispatch(&quaui::action("add").param("value", format!("Task {i}")));
        }
        host.keyboard_focus("draft");
        host.insert("abc");
        host.key(Key::Left);
        let list = host.scene.scroller("list").unwrap().viewport;
        host.pointer_moved(list.x + 20., list.y + 20.);
        assert!(host.wheel(0.0, -90.));
        for (width, height) in [(320.5, 568.25), (640., 288.), (480., 640.)] {
            host.resize(width, height);
            assert_eq!(host.state.focus.current(), Some("draft"));
            let edit = host.state.edit.as_ref().unwrap();
            assert_eq!((edit.text.as_str(), edit.caret), ("abc", 2));
            assert_eq!(host.state.scroll.get("list"), Some(&90.));
            let add = host.scene.target("add").unwrap().rect;
            assert_eq!(
                host.scene
                    .target_at(add.x + add.w / 2., add.y + add.h / 2.)
                    .unwrap()
                    .id,
                "add"
            );
            assert!(add.x + add.w <= width);
        }
    }

    #[test]
    fn caret_counts_characters() {
        let edit = Edit::new("draft".into(), "é✓x".into());
        assert_eq!(edit.caret, 3);
        assert_eq!(edit.byte(2), "é✓".len());
    }

    struct Notes(String);

    impl App for Notes {
        fn surface(&self, width: f32, height: f32) -> Surface {
            use quaui::prelude::*;
            column()
                .size(width, height)
                .child(
                    text_area(&self.0)
                        .id("notes")
                        .size(width - 8., 40)
                        .p(4)
                        .text_size(14)
                        .line_height(20)
                        .max_length(16)
                        .on_change("write")
                        .on_submit("wrong"),
                )
                .child(button("Save").id("save").on_click("save").size(80, 24))
                .compile()
                .unwrap()
        }

        fn update(&mut self, intent: &Intent) -> bool {
            assert_eq!(intent.action.as_deref(), Some("write"));
            self.0 = intent.value().unwrap().into();
            true
        }
    }

    #[test]
    fn a_text_area_accepts_newlines_scrolls_the_caret_and_tabs_out() {
        let mut host = Host::new(Notes("é✓".into()), 160., 100., false).unwrap();
        host.keyboard_focus("notes");
        assert!(host.key(Key::Enter));
        assert_eq!(host.model().0, "é✓\n");
        let second = host.ime_area().unwrap();
        assert_eq!(second.x, 4.);
        assert!(second.y >= 24. && second.bottom() <= 44., "{second:?}");
        assert!(host.insert("é✓\né✓"));
        assert_eq!(host.ime_area().unwrap().y, second.y);
        for expected in [5, 2] {
            assert!(host.key(Key::Up));
            assert_eq!(host.state.edit.as_ref().unwrap().caret, expected);
        }
        assert!(host.ime_area().unwrap().y < 24.);
        assert!(host.key(Key::Down));
        assert!(host.key(Key::Home));
        assert_eq!(host.state.edit.as_ref().unwrap().caret, 3);
        assert!(host.key(Key::End));
        assert_eq!(host.state.edit.as_ref().unwrap().caret, 5);
        assert!(host.preedit("中文".into(), Some(3)));
        let composing = host.ime_area().unwrap();
        assert!(composing.x > second.x && composing.y == second.y);
        assert!(!host.key(Key::Enter));
        assert!(host.insert("中文"));
        assert_eq!(host.model().0, "é✓\né✓中文\né✓");
        assert!(host.key(Key::Tab { back: false }));
        assert_eq!(host.state.focus.current(), Some("save"));
        assert!(!host.editing());
    }

    #[test]
    fn text_area_clicks_and_line_keys_follow_soft_wraps_and_blank_lines() {
        let mut host = Host::new(Notes("WWWWWWWWWWWWWWWW".into()), 64., 100., false).unwrap();
        host.pointer_moved(4., 32.);
        host.pointer_down();
        host.pointer_up();
        let start = host.state.edit.as_ref().unwrap().caret;
        assert!(start > 0 && start < host.model().0.len());
        let second = host.ime_area().unwrap();
        assert!(second.y >= 24. && second.bottom() <= 44., "{second:?}");
        assert!(host.key(Key::Up));
        assert_eq!(host.state.edit.as_ref().unwrap().caret, 0);
        assert!(host.key(Key::End));
        assert_eq!(host.state.edit.as_ref().unwrap().caret, start);
        assert!(host.ime_area().unwrap().y < 24.);
        assert!(!host.key(Key::Enter), "the field is full");
        assert!(host.key(Key::Tab { back: false }));
        host.adopt(Notes("é✓\n\nlast".into()));
        host.pointer_moved(48., 32.);
        host.pointer_down();
        host.pointer_up();
        assert!(host.insert("字"));
        assert_eq!(host.model().0, "é✓\n字\nlast");
    }
}
