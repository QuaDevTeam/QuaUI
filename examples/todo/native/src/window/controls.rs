//! Sliders, switches and selects. QuaUI decides what input does to a control;
//! this host only finds the control under the pointer and draws the popup.
use quaui::controls::{RangeDrag, SelectKey, SelectPopup};
use quaui::{UiSurfaceControlProjection as Control, UiSurfaceNodeRect};

use super::input::{App, Host, Key};
use super::scene::{disabled, Rect};

/// Transient state of the controls the application does not see.
#[derive(Default)]
pub struct Controls {
    pub popup: SelectPopup,
    /// The option the pointer went down on.
    pressed_row: Option<usize>,
    drag: Option<(String, RangeDrag)>,
}

/// The open select as painted, topmost.
pub struct PopupView {
    pub bounds: Rect,
    pub rows: Vec<(usize, Rect)>,
}

impl PopupView {
    fn row_at(&self, x: f32, y: f32) -> Option<usize> {
        let mut rows = self.rows.iter();
        rows.find(|(_, rect)| rect.contains(x, y))
            .map(|(index, _)| *index)
    }
}

impl From<Rect> for UiSurfaceNodeRect {
    fn from(rect: Rect) -> Self {
        let [x, y, width, height] = [rect.x, rect.y, rect.w, rect.h].map(f64::from);
        Self {
            x,
            y,
            width,
            height,
        }
    }
}

/// The DOM name of a key, which the shared rules use.
pub(super) fn dom_key(key: Key) -> &'static str {
    match key {
        Key::Tab { .. } => "Tab",
        Key::Enter => "Enter",
        Key::Space => " ",
        Key::Escape => "Escape",
        Key::Left => "ArrowLeft",
        Key::Right => "ArrowRight",
        Key::Up => "ArrowUp",
        Key::Down => "ArrowDown",
        Key::Home => "Home",
        Key::End => "End",
        Key::PageUp => "PageUp",
        Key::PageDown => "PageDown",
        Key::Backspace => "Backspace",
        Key::Delete => "Delete",
        Key::Menu => "ContextMenu",
    }
}

impl<A: App> Host<A> {
    /// The control of a node that can take input now.
    pub(super) fn enabled_control(&self, id: &str) -> Option<&Control> {
        // The old page can stay mounted while a modal owns input.
        if self.state.focus.scope().is_some()
            && !self.state.focus.focusable().any(|item| item == id)
        {
            return None;
        }
        let node = self.node(id).filter(|node| !disabled(node))?;
        node.control.as_ref()
    }

    pub(super) fn popup_open(&self) -> bool {
        self.state.controls.popup.id().is_some()
    }

    /// Follow a new surface: a popup or drag ends with its control.
    pub(super) fn follow_controls(&mut self) {
        let mut controls = std::mem::take(&mut self.state.controls);
        let control = controls.popup.id().and_then(|id| self.enabled_control(id));
        controls.popup.commit(control);
        if controls.popup.id().is_none() {
            controls.pressed_row = None;
        }
        if let Some((id, _)) = &controls.drag {
            if !matches!(self.enabled_control(id), Some(Control::Range { .. })) {
                if self.state.pressed.as_ref() == Some(id) {
                    self.state.pressed = None;
                }
                controls.drag = None;
            }
        }
        self.state.controls = controls;
    }

    pub(super) fn toggle_popup(&mut self, id: &str) {
        let control = self.enabled_control(id).cloned();
        self.state.controls.pressed_row = None;
        self.state.controls.popup.toggle(id, control.as_ref());
        self.rebuild();
    }

    /// Start dragging `id` if it is a slider, moving it to the pointer.
    pub(super) fn start_drag(&mut self, id: &str) {
        let drag = self.enabled_control(id).and_then(RangeDrag::new);
        self.state.controls.drag = drag.map(|drag| (id.to_owned(), drag));
        self.drag_to_pointer();
    }

    /// Returns whether a slider is being dragged.
    pub(super) fn drag_to_pointer(&mut self) -> bool {
        let Some((id, mut drag)) = self.state.controls.drag.take() else {
            return false;
        };
        let rect = self.scene.target(&id).map(|target| target.rect);
        let intent = match (rect, self.pointer, self.enabled_control(&id)) {
            (Some(rect), Some((x, _)), Some(control)) if rect.w > 0.0 => {
                drag.move_to(control, f64::from((x - rect.x) / rect.w))
            }
            _ => None,
        };
        self.state.controls.drag = Some((id, drag));
        if let Some(intent) = intent {
            self.dispatch(&intent);
        }
        true
    }

    pub(super) fn end_drag(&mut self) {
        let Some((id, drag)) = self.state.controls.drag.take() else {
            return;
        };
        let intent = self
            .enabled_control(&id)
            .and_then(|control| drag.end(control));
        if let Some(intent) = intent {
            self.dispatch(&intent);
        }
    }

    /// Highlight the option under the pointer. Returns whether that changed.
    pub(super) fn hover_popup(&mut self, x: f32, y: f32) -> bool {
        let row = self.scene.popup.as_ref().and_then(|view| view.row_at(x, y));
        let popup = &mut self.state.controls.popup;
        let Some(row) = row.filter(|row| *row != popup.highlighted()) else {
            return false;
        };
        popup.highlight(row);
        self.rebuild();
        true
    }

    /// An open popup takes every press. One beside it closes it.
    pub(super) fn press_popup(&mut self) -> bool {
        if !self.popup_open() {
            return false;
        }
        let view = self.scene.popup.as_ref();
        let inside = |view: &&PopupView| {
            self.pointer
                .is_some_and(|(x, y)| view.bounds.contains(x, y))
        };
        match view.filter(inside) {
            Some(view) => {
                self.state.controls.pressed_row = self.pointer.and_then(|(x, y)| view.row_at(x, y));
            }
            None => {
                self.state.controls.popup.close();
                self.state.controls.pressed_row = None;
            }
        }
        self.rebuild();
        true
    }

    pub(super) fn release_popup(&mut self) -> bool {
        if !self.popup_open() {
            return false;
        }
        let pressed = self.state.controls.pressed_row.take();
        let view = self.scene.popup.as_ref();
        let row = view
            .zip(self.pointer)
            .and_then(|(view, (x, y))| view.row_at(x, y));
        if let Some(row) = row.filter(|_| row == pressed) {
            let intent = self.state.controls.popup.choose(row);
            self.rebuild();
            if let Some(intent) = intent {
                self.dispatch(&intent);
            }
        }
        true
    }

    /// The wheel moves through the options of an open popup.
    pub(super) fn wheel_popup(&mut self, dy: f32) -> bool {
        if !dy.is_finite() || dy == 0.0 {
            return true;
        }
        let popup = &mut self.state.controls.popup;
        let at = popup.highlighted();
        popup.highlight(if dy > 0.0 {
            at.saturating_sub(1)
        } else {
            at + 1
        });
        self.rebuild();
        true
    }

    /// Returns whether an open popup used the key.
    pub(super) fn popup_key(&mut self, key: Key) -> bool {
        let key = self.state.controls.popup.key(dom_key(key));
        if !self.popup_open() {
            self.state.controls.pressed_row = None;
        }
        let Some(SelectKey::Handled(intent)) = key else {
            return false;
        };
        self.rebuild();
        if let Some(intent) = intent {
            self.dispatch(&intent);
        }
        true
    }

    /// Returns whether the focused slider or select used the key.
    pub(super) fn control_key(&mut self, id: &str, key: Key) -> bool {
        match self.enabled_control(id) {
            Some(control @ Control::Range { .. }) => {
                let Some(intents) = control.range_key_intents(dom_key(key)) else {
                    return false;
                };
                for intent in intents {
                    self.dispatch(&intent);
                }
                true
            }
            Some(Control::Select { .. })
                if matches!(key, Key::Enter | Key::Space | Key::Up | Key::Down) =>
            {
                self.toggle_popup(id);
                true
            }
            _ => false,
        }
    }

    /// Close the popup and let go of the slider.
    pub(super) fn release_controls(&mut self) {
        self.state.controls.popup.close();
        self.state.controls.pressed_row = None;
        self.end_drag();
    }
}

#[cfg(test)]
mod tests {
    use quaui::prelude::*;
    use quaui::Surface;
    use quaui_todo::{Sort, Todos};

    use super::*;

    /// Every control the todo list itself does not use.
    struct Form {
        volume: f64,
        modal: bool,
        speed: usize,
        music: usize,
        quality: usize,
        pin: String,
        amount: String,
        log: Vec<String>,
    }

    const LEVELS: usize = 12;

    impl App for Form {
        fn surface(&self, width: f32, height: f32) -> Surface {
            let speeds = [("Slow", "slow"), ("Normal", "normal"), ("Fast", "fast")];
            let levels = (0..LEVELS).map(|level| {
                (
                    format!("Level {level}"),
                    action("quality").param("level", level),
                )
            });
            let line = class(|e| e.size(200, 24).text_sm());
            column()
                .id("form")
                .size(width, height)
                .child(
                    range(self.volume, 0..=100)
                        .id("volume")
                        .step(10)
                        .size(200, 20)
                        .on_change("volume")
                        .on_commit("saved"),
                )
                .child(slider(self.speed, speeds).id("speed").size(200, 20))
                .child(
                    switch(self.music, [("Off", "music-off"), ("On", "music-on")])
                        .id("music")
                        .size(40, 20),
                )
                .child(select(self.quality, levels).id("quality").size(120, 24))
                .child(
                    text_field(self.pin.as_str())
                        .id("pin")
                        .password()
                        .max_length(4)
                        .on_change("pin")
                        .class(&line),
                )
                .child(
                    text_field(self.amount.as_str())
                        .id("amount")
                        .number()
                        .min(0)
                        .max(3)
                        .on_change("amount")
                        .class(&line),
                )
                .child(
                    text_field("QUA-1")
                        .id("serial")
                        .read_only(true)
                        .on_change("serial")
                        .on_submit("copy")
                        .class(&line),
                )
                .child(
                    label("Quality")
                        .id("quality-label")
                        .for_id("quality")
                        .class(&line),
                )
                .when(self.modal, |form| {
                    form.child(
                        dialog("settings", (width, height), (200, 120), "close").child(
                            select(0, [("Yes", "yes"), ("No", "no")])
                                .id("answer")
                                .size(120, 24),
                        ),
                    )
                })
                .compile()
                .unwrap()
        }

        fn update(&mut self, intent: &Intent) -> bool {
            let name = intent.action.as_deref().unwrap_or_default();
            let value = intent
                .metadata
                .get("value")
                .or(intent.metadata.get("level"));
            self.log.push(match value {
                Some(value) => format!("{name} {}", value.to_string().replace(".0", "")),
                None => name.to_owned(),
            });
            match name {
                "volume" => self.volume = intent.number().unwrap(),
                "open" => self.modal = true,
                "close" => self.modal = false,
                "slow" => self.speed = 0,
                "normal" => self.speed = 1,
                "fast" => self.speed = 2,
                "music-off" => self.music = 0,
                "music-on" => self.music = 1,
                "quality" => {
                    self.quality = intent.metadata["level"].as_u64().unwrap() as usize;
                }
                "pin" => self.pin = intent.value().unwrap().to_owned(),
                "amount" => self.amount = intent.value().unwrap().to_owned(),
                _ => {}
            }
            true
        }
    }

    fn form(height: f32) -> Host<Form> {
        let form = Form {
            volume: 20.0,
            modal: false,
            speed: 1,
            music: 0,
            quality: 0,
            pin: String::new(),
            amount: "1".to_owned(),
            log: Vec::new(),
        };
        Host::new(form, 300.0, height, false).unwrap()
    }

    fn sent(host: &mut Host<Form>) -> Vec<String> {
        // Reading the log does not change what the form shows.
        std::mem::take(&mut host.app_mut().log)
    }

    /// Press at a share of a control's width.
    fn press<A: App>(host: &mut Host<A>, id: &str, at: f32) {
        let rect = host.scene.target(id).expect("the control is painted").rect;
        host.pointer_moved(rect.x + rect.w * at, rect.y + rect.h / 2.0);
        host.pointer_down();
    }

    fn click<A: App>(host: &mut Host<A>, id: &str) {
        press(host, id, 0.5);
        host.pointer_up();
    }

    fn click_row<A: App>(host: &mut Host<A>, index: usize) {
        let view = host.scene.popup.as_ref().expect("the popup is painted");
        let (_, rect) = view.rows.iter().find(|(row, _)| *row == index).unwrap();
        let (x, y) = (rect.x + 5.0, rect.y + rect.h / 2.0);
        host.pointer_moved(x, y);
        host.pointer_down();
        host.pointer_up();
    }

    #[test]
    fn sliders_follow_the_pointer_and_the_keys() {
        let mut host = form(600.0);
        press(&mut host, "volume", 0.5);
        host.pointer_moved(102.0, 5.0);
        // The drag goes on past the control's edges.
        host.pointer_moved(290.0, 400.0);
        host.pointer_up();
        assert_eq!(sent(&mut host), ["volume 50", "volume 100", "saved 100"]);
        host.pointer_moved(20.0, 5.0);
        assert_eq!(sent(&mut host), [""; 0]);
        assert!(host.key(Key::Left));
        assert!(host.key(Key::PageDown));
        assert_eq!(
            sent(&mut host),
            ["volume 90", "saved 90", "volume 80", "saved 80"]
        );
        press(&mut host, "speed", 0.95);
        host.pointer_up();
        host.key(Key::Home);
        assert_eq!(sent(&mut host), ["fast", "slow"]);
    }

    #[test]
    fn a_switch_toggles_with_pointer_and_keyboard() {
        let mut host = form(600.0);
        click(&mut host, "music");
        host.key(Key::Space);
        assert_eq!(sent(&mut host), ["music-on", "music-off"]);
    }

    #[test]
    fn a_select_opens_a_list_over_everything_else() {
        let mut host = form(600.0);
        click(&mut host, "quality");
        assert_eq!(host.scene.popup.as_ref().unwrap().rows.len(), 8);
        // What is behind the list takes no input.
        click_row(&mut host, 2);
        assert_eq!(sent(&mut host), ["quality 2"]);
        assert!(host.scene.popup.is_none());

        // The keyboard moves the highlight, and only choosing reports.
        host.key(Key::Down);
        host.key(Key::End);
        assert_eq!(host.scene.popup.as_ref().unwrap().rows[0].0, LEVELS - 8);
        assert_eq!(sent(&mut host), [""; 0]);
        host.key(Key::Enter);
        assert_eq!(sent(&mut host), ["quality 11"]);

        // A press beside the list only closes it. Escape does too.
        click(&mut host, "quality");
        click(&mut host, "music");
        assert!(host.scene.popup.is_none());
        host.key(Key::Enter);
        host.key(Key::Escape);
        assert!(host.scene.popup.is_none());
        assert_eq!(sent(&mut host), [""; 0]);
        // A label focuses its select without opening it.
        host.keyboard_focus("pin");
        click(&mut host, "quality-label");
        assert!(host.scene.popup.is_none());
        assert_eq!(host.state.focus.current(), Some("quality"));
        // Losing the window closes it.
        host.key(Key::Space);
        host.window_blurred();
        assert!(host.scene.popup.is_none());
    }

    #[test]
    fn a_modal_releases_background_popups_and_slider_drags() {
        let mut host = form(600.0);
        click(&mut host, "quality");
        let (_, row) = host.scene.popup.as_ref().unwrap().rows[1];
        host.pointer_moved(row.x + 5.0, row.y + 5.0);
        assert_eq!(host.cursor(), Cursor::Default);
        host.pointer_down();
        assert_eq!(host.state.controls.pressed_row, Some(1));
        host.dispatch(&action("open"));
        assert_eq!(host.state.focus.scope(), Some("settings"));
        assert!(!host.popup_open());
        assert!(host.scene.popup.is_none());
        assert_eq!(host.state.controls.pressed_row, None);
        host.pointer_up();
        assert_eq!(sent(&mut host), ["open"]);

        click(&mut host, "answer");
        assert!(host.popup_open());
        host.key(Key::Escape);
        host.dispatch(&action("close"));
        press(&mut host, "volume", 0.5);
        assert!(host.state.controls.drag.is_some());
        host.dispatch(&action("open"));
        assert!(host.state.controls.drag.is_none());
        host.pointer_moved(50.0, 5.0);
        host.pointer_up();
        assert_eq!(sent(&mut host), ["close", "volume 50", "open"]);
    }

    #[test]
    fn a_short_window_shows_fewer_options() {
        let mut host = form(200.0);
        click(&mut host, "quality");
        let view = host.scene.popup.as_ref().unwrap();
        assert!(view.rows.len() < 8);
        assert!(view.bounds.y >= 0.0 && view.bounds.bottom() <= 200.0);
        host.wheel(1.0, 0.0);
        assert_eq!(host.state.controls.popup.highlighted(), 0);
        host.wheel(0.0, -1.0);
        assert_eq!(host.state.controls.popup.highlighted(), 1);
    }

    #[test]
    fn fields_keep_to_their_type() {
        let mut host = form(600.0);
        host.keyboard_focus("pin");
        host.insert("12345");
        assert_eq!(host.model().pin, "1234");
        // Four equal marks: each caret stop is one mark further.
        let stops = &host.scene.field.as_ref().unwrap().stops;
        assert_eq!(stops.len(), 5);
        let widths: Vec<_> = stops.windows(2).map(|pair| pair[1] - pair[0]).collect();
        assert!(widths.iter().all(|width| (width - widths[0]).abs() < 0.01));
        host.key(Key::Left);
        host.key(Key::Backspace);
        assert_eq!(host.model().pin, "124");

        host.keyboard_focus("amount");
        assert!(!host.insert("x"));
        host.key(Key::Up);
        host.key(Key::Up);
        assert!(!host.key(Key::Up));
        assert_eq!(host.model().amount, "3");

        sent(&mut host);
        host.keyboard_focus("serial");
        assert!(!host.insert("x"));
        assert!(!host.preedit("x".to_owned(), None));
        assert!(!host.key(Key::Backspace));
        host.key(Key::Enter);
        assert_eq!(sent(&mut host), ["copy \"QUA-1\""]);
    }

    #[test]
    fn revealing_a_password_keeps_the_value_caret_and_composition() {
        use crate::window::scene::Item;

        #[derive(Default)]
        struct Login {
            value: String,
            visible: bool,
            submitted: Option<String>,
        }

        impl App for Login {
            fn surface(&self, width: f32, height: f32) -> Surface {
                column()
                    .size(width, height)
                    .child(
                        text_field(&self.value)
                            .id("pass")
                            .password()
                            .password_visible(self.visible)
                            .placeholder("Password")
                            .on_key_down("key")
                            .on_change("edit")
                            .on_submit("submit")
                            .size(180, 32),
                    )
                    .child(
                        button(if self.visible { "Hide" } else { "Show" })
                            .id("show")
                            .on_click("toggle")
                            .size(80, 32),
                    )
                    .compile()
                    .unwrap()
            }

            fn update(&mut self, intent: &Intent) -> bool {
                match intent.action.as_deref() {
                    Some("edit") => self.value = intent.value().unwrap().into(),
                    Some("submit") => self.submitted = intent.value().map(str::to_owned),
                    Some("key") if intent.key() == Some("Escape") => self.visible = false,
                    Some("toggle") => self.visible = !self.visible,
                    _ => return false,
                }
                true
            }
        }

        fn painted(host: &Host<Login>) -> &str {
            host.scene
                .items
                .iter()
                .find_map(|item| match item {
                    Item::Text(run) => Some(run.buffer.lines[0].text()),
                    _ => None,
                })
                .unwrap()
        }

        let mut host = Host::new(Login::default(), 240., 100., false).unwrap();
        assert_eq!(painted(&host), "Password");
        host.keyboard_focus("pass");
        assert!(host.insert("é🔐字"));
        assert!(host.key(Key::Left));
        assert_eq!(painted(&host), "•••");
        let caret = host.ime_area();
        assert!(host.preedit("你好".into(), Some(3)));
        assert_eq!(painted(&host), "•••••");
        host.dispatch(&action("toggle"));
        assert_eq!(painted(&host), "é🔐你好字");
        assert_eq!(host.model().value, "é🔐字");
        host.dispatch(&action("toggle"));
        assert_eq!(painted(&host), "•••••");
        assert!(host.preedit(String::new(), None));
        assert_eq!(host.ime_area(), caret);
        assert!(host.insert("中国"));
        assert!(host.key(Key::Enter));
        assert_eq!(host.model().submitted.as_deref(), Some("é🔐中国字"));
        assert!(host.key(Key::Tab { back: false }));
        assert!(host.key(Key::Space));
        assert_eq!(painted(&host), "é🔐中国字");
        assert!(host.key(Key::Tab { back: true }));
        assert!(host.key(Key::Escape));
        assert_eq!(host.state.focus.current(), Some("pass"));
        assert_eq!(painted(&host), "•••••");
        click(&mut host, "show");
        assert_eq!(painted(&host), "é🔐中国字");
    }

    #[test]
    fn the_todo_list_changes_order() {
        let mut host = Host::new(Todos::new(), 480.0, 640.0, false).unwrap();
        for title in ["One", "Two"] {
            host.dispatch(&action("add").param("value", title));
        }
        let top = |host: &Host, id: &str| host.scene.target(id).unwrap().rect.y;
        assert!(top(&host, "toggle-1") < top(&host, "toggle-2"));
        click(&mut host, "sort");
        click_row(&mut host, 1);
        assert_eq!(host.model().sort, Sort::Newest);
        host.settle();
        assert!(top(&host, "toggle-1") > top(&host, "toggle-2"));
    }
}
