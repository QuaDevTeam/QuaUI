//! Double-clicks, context menus, the wheel and drags, for hosts that receive
//! pointer input themselves.
//!
//! [`commit`](Pointer::commit) the surface whenever it changes, and report every
//! press, move and release. A host still sends clicks and the plain pointer
//! events itself, before the intents returned here, but no click for a release
//! once the pointer is [`claimed`](Pointer::claimed). While something is
//! [`dragging`](Pointer::dragging), no other node is hovered. Mirrors the
//! TypeScript `SurfacePointer`.
//!
//! ```
//! use quaui::pointer::{Pointer, PointerInput};
//! use quaui::prelude::*;
//!
//! let split = Drag::new().size(100).limits(60..=160);
//! let surface = row()
//!     .child(div().size(8, 40).id("split").drag(split).on_drag("resize"))
//!     .compile()?;
//! let mut pointer = Pointer::new();
//! pointer.commit(&surface);
//! pointer.press(&surface, PointerInput::new(4, 20, 0));
//! let sent = pointer.move_to(&surface, PointerInput::new(34, 20, 16));
//! assert_eq!(sent[0].intent.drag_size(), Some(130.0));
//! # Ok::<(), LayoutError>(())
//! ```
use std::collections::HashMap;

use serde_json::Value;

use crate::focus::NodeIntent;
use crate::{
    KeyModifiers, Surface, UiSurfaceControlProjection as Control, UiSurfaceCursor as Cursor,
    UiSurfaceDragAxis as Axis, UiSurfaceDragProjection as Drag, UiSurfaceEvent as Event,
    UiSurfaceEventsProjection as Events, UiSurfaceNodeKind as Kind,
    UiSurfaceNodeProjection as Node, UiSurfacePseudoStateProjection as State,
};

type Point = (f64, f64);

/// Where things are on the stage. Ids have the prefix of their surface.
///
/// A [`Surface`] finds its own nodes, and so does a slice of prefixes and
/// surfaces, the topmost last.
pub trait PointerHost {
    /// The topmost node at a stage point that takes the pointer, leaving out
    /// the nodes that `skip` accepts.
    fn hit(&self, x: f64, y: f64, skip: &dyn Fn(&str) -> bool) -> Option<String>;
    /// A stage point in logical pixels from the top left corner of a node,
    /// before it and its ancestors are transformed.
    fn local(&self, id: &str, x: f64, y: f64) -> Option<Point>;
    /// Whether a `Scroll` can still move by some of this distance.
    fn can_scroll(&self, id: &str, delta_x: f64, delta_y: f64) -> bool;
}

impl PointerHost for Surface {
    fn hit(&self, x: f64, y: f64, skip: &dyn Fn(&str) -> bool) -> Option<String> {
        self.pointer_target(x, y, skip).map(|node| node.id.clone())
    }

    fn local(&self, id: &str, x: f64, y: f64) -> Option<Point> {
        self.local_point(id, x, y)
    }

    fn can_scroll(&self, id: &str, delta_x: f64, delta_y: f64) -> bool {
        let room =
            |delta: f64, at: f64, max: f64| (delta < 0.0 && at > 0.0) || (delta > 0.0 && at < max);
        self.scroll_metrics(id).is_some_and(|m| {
            room(delta_x, m.scroll_x, m.max_scroll_x) || room(delta_y, m.scroll_y, m.max_scroll_y)
        })
    }
}

impl<P: AsRef<str>> PointerHost for [(P, &Surface)] {
    fn hit(&self, x: f64, y: f64, skip: &dyn Fn(&str) -> bool) -> Option<String> {
        self.iter().rev().find_map(|(prefix, surface)| {
            let prefix = prefix.as_ref();
            let id = surface.hit(x, y, &|id| skip(&format!("{prefix}{id}")))?;
            Some(format!("{prefix}{id}"))
        })
    }

    fn local(&self, id: &str, x: f64, y: f64) -> Option<Point> {
        self.iter()
            .find_map(|(prefix, surface)| surface.local(id.strip_prefix(prefix.as_ref())?, x, y))
    }

    fn can_scroll(&self, id: &str, delta_x: f64, delta_y: f64) -> bool {
        self.iter().any(|(prefix, surface)| {
            id.strip_prefix(prefix.as_ref())
                .is_some_and(|id| surface.can_scroll(id, delta_x, delta_y))
        })
    }
}

/// A press, move or release at a stage point.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct PointerInput {
    pub x: f64,
    pub y: f64,
    /// Milliseconds from any start.
    pub time: f64,
    /// 0 for the primary button, 1 for the middle and 2 for the right one.
    pub button: u8,
    /// Tells fingers apart.
    pub pointer: u64,
    pub touch: bool,
}

impl PointerInput {
    /// The primary button of a mouse, with the time in milliseconds.
    pub fn new(x: impl Into<f64>, y: impl Into<f64>, time: impl Into<f64>) -> Self {
        Self {
            x: x.into(),
            y: y.into(),
            time: time.into(),
            ..Self::default()
        }
    }

    pub fn button(mut self, button: u8) -> Self {
        self.button = button;
        self
    }

    /// A finger.
    pub fn touch(mut self, pointer: u64) -> Self {
        self.pointer = pointer;
        self.touch = true;
        self
    }
}

/// A turn of the wheel at a stage point, in logical pixels to the right and down.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct WheelInput {
    pub x: f64,
    pub y: f64,
    pub delta_x: f64,
    pub delta_y: f64,
    pub modifiers: KeyModifiers,
}

/// What the wheel does. The host moves the viewport `scroll`.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct WheelOutcome {
    pub scroll: Option<String>,
    pub intents: Vec<NodeIntent>,
}

/// Milliseconds between the presses of a double-click.
const DOUBLE_CLICK_TIME: f64 = 500.0;
/// How far apart the presses of a double-click may be.
const DOUBLE_CLICK_DISTANCE: f64 = 5.0;
/// Milliseconds before a resting finger opens a menu.
const LONG_PRESS_TIME: f64 = 500.0;
/// How far a press moves before it is no click any more. A finger is less steady.
const MOUSE_SLOP: f64 = 4.0;
const TOUCH_SLOP: f64 = 10.0;
const KEY_STEP: f64 = 10.0;

#[derive(Clone, Debug)]
struct Entry {
    id: String,
    /// The id without the prefix of its surface.
    name: String,
    /// `None` for a link in a text.
    kind: Option<Kind>,
    parent: Option<usize>,
    size: Point,
    disabled: bool,
    /// A control that uses presses and moves itself.
    control: bool,
    events: Events,
    /// Set on a node that can be dragged.
    drag: Option<Drag>,
    cursor: Option<Cursor>,
    /// While it is dragged.
    drag_cursor: Option<Cursor>,
}

#[derive(Clone, Debug, Default)]
struct Entries {
    list: Vec<Entry>,
    index: HashMap<String, usize>,
}

impl Entries {
    fn push(&mut self, entry: Entry) {
        self.index.insert(entry.id.clone(), self.list.len());
        self.list.push(entry);
    }

    fn add(&mut self, prefix: &str, node: &Node, parent: Option<usize>) {
        if !node.visible {
            return;
        }
        let index = self.list.len();
        let disabled = node.accessibility.as_ref().is_some_and(|a| a.disabled);
        let events = &node.events;
        let control = node
            .control
            .as_ref()
            .filter(|control| !matches!(control, Control::Progress { .. }));
        let own_cursor = |state| node.state_styles.get(&state)?.style.cursor;
        let cursor = own_cursor(State::Hover).or(node.style.cursor).or_else(|| {
            if disabled
                || node.label_for.is_some()
                || matches!(node.control, Some(Control::Progress { .. }))
            {
                Some(Cursor::Default)
            } else if matches!(control, Some(Control::TextField { .. })) {
                Some(Cursor::Text)
            } else if node.intent.is_some() || control.is_some() {
                Some(Cursor::Pointer)
            } else {
                (node.kind == Kind::Button).then_some(Cursor::Default)
            }
        });
        let dragged = [Event::DragStart, Event::Drag, Event::DragEnd]
            .into_iter()
            .any(|event| events.get(event).is_some());
        let layout_box = node.layout_box();
        self.push(Entry {
            id: format!("{prefix}{}", node.id),
            name: node.id.clone(),
            kind: Some(node.kind),
            parent,
            size: (layout_box.width, layout_box.height),
            disabled,
            control: control.is_some(),
            events: events.clone(),
            drag: node
                .drag
                .as_deref()
                .cloned()
                .or_else(|| dragged.then(Drag::default))
                .filter(|_| !disabled),
            cursor,
            drag_cursor: own_cursor(State::Active).or(cursor),
        });
        // Links in the text belong to it.
        for run in &node.runs {
            let (Some(id), Some(_)) = (&run.id, &run.intent) else {
                continue;
            };
            let disabled = run.accessibility.as_ref().is_some_and(|a| a.disabled);
            let cursor = Some(if disabled {
                Cursor::Default
            } else {
                Cursor::Pointer
            });
            self.push(Entry {
                id: format!("{prefix}{id}"),
                name: id.clone(),
                kind: None,
                parent: Some(index),
                size: (0.0, 0.0),
                disabled: false,
                control: false,
                events: Events::default(),
                drag: None,
                cursor,
                drag_cursor: cursor,
            });
        }
        for child in &node.children {
            self.add(prefix, child, Some(index));
        }
    }

    fn get(&self, id: &str) -> Option<&Entry> {
        self.index.get(id).map(|index| &self.list[*index])
    }

    /// A node and everything around it, from the inside out.
    fn around(&self, id: Option<&str>) -> impl Iterator<Item = &Entry> {
        std::iter::successors(id.and_then(|id| self.get(id)), |entry| {
            entry.parent.map(|parent| &self.list[parent])
        })
    }

    /// The innermost enabled node with this binding, at or around a node.
    fn bound(&self, id: Option<&str>, event: Event) -> Option<&Entry> {
        self.around(id)
            .find(|entry| !entry.disabled && entry.events.get(event).is_some())
    }

    /// The middle of a node on the stage.
    fn center(&self, host: &(impl PointerHost + ?Sized), entry: &Entry) -> Point {
        let entry = self
            .around(Some(&entry.id))
            .find(|entry| entry.kind.is_some())
            .unwrap_or(entry);
        let Some((origin, right, down)) = basis(host, &entry.id) else {
            return (0.0, 0.0);
        };
        let (x, y) = (entry.size.0 / 2.0 - origin.0, entry.size.1 / 2.0 - origin.1);
        let area = right.0 * down.1 - right.1 * down.0;
        if area == 0.0 {
            return (0.0, 0.0);
        }
        (
            (down.1 * x - down.0 * y) / area,
            (right.0 * y - right.1 * x) / area,
        )
    }
}

/// Where the stage's corner is in a node, and what moving one pixel right or
/// down on the stage means there.
fn basis(host: &(impl PointerHost + ?Sized), id: &str) -> Option<(Point, Point, Point)> {
    // Far apart, so that a node small on the stage is measured exactly.
    let origin = host.local(id, 0.0, 0.0)?;
    let unit = |(x, y): Point| ((x - origin.0) / 1024.0, (y - origin.1) / 1024.0);
    let right = unit(host.local(id, 1024.0, 0.0)?);
    let down = unit(host.local(id, 0.0, 1024.0)?);
    Some((origin, right, down))
}

fn send(
    host: &(impl PointerHost + ?Sized),
    entry: Option<&Entry>,
    event: Event,
    (stage_x, stage_y): Point,
    button: i32,
    data: impl IntoIterator<Item = (&'static str, Value)>,
) -> Option<NodeIntent> {
    let entry = entry?;
    let (x, y) = host
        .local(&entry.id, stage_x, stage_y)
        .unwrap_or((0.0, 0.0));
    let mut intent = entry
        .events
        .get(event)?
        .clone()
        .with_pointer(x, y, button)
        .with_stage_point(stage_x, stage_y);
    intent
        .metadata
        .extend(data.into_iter().map(|(name, value)| (name.into(), value)));
    Some(NodeIntent {
        id: entry.id.clone(),
        intent,
    })
}

#[derive(Clone, Debug)]
struct Source {
    id: String,
    name: String,
    drag: Drag,
    /// What moving one pixel right or down on the stage means in the node, at the press.
    right: Point,
    down: Point,
}

impl Source {
    fn size(&self, (dx, dy): Point) -> Option<f64> {
        let size = self.drag.size?;
        let along = if self.drag.axis == Some(Axis::Y) {
            dy
        } else {
            dx
        };
        Some(size.clamp(size.value + along))
    }
}

#[derive(Clone, Debug)]
struct Contact {
    pointer: u64,
    touch: bool,
    time: f64,
    /// The press, and the last place.
    start: Point,
    at: Point,
    hit: Option<String>,
    source: Option<Source>,
    /// The source vanished. Keep it just long enough to send dragLeave.
    retired: bool,
    dragging: bool,
    target: Option<String>,
    /// When it opens a context menu.
    menu_at: Option<f64>,
    /// It was cancelled or opened a menu, and does nothing until it ends.
    spent: bool,
}

impl Contact {
    /// How far the pointer moved since the press, in the source's own pixels and along its axis.
    fn travel(&self, source: &Source) -> Point {
        let (x, y) = (self.at.0 - self.start.0, self.at.1 - self.start.1);
        let (right, down) = (source.right, source.down);
        let axis = source.drag.axis;
        // Adding 0 turns -0 into 0.
        (
            if axis == Some(Axis::Y) {
                0.0
            } else {
                right.0 * x + down.0 * y + 0.0
            },
            if axis == Some(Axis::X) {
                0.0
            } else {
                right.1 * x + down.1 * y + 0.0
            },
        )
    }

    fn send_drag(
        &self,
        host: &(impl PointerHost + ?Sized),
        entries: &Entries,
        event: Event,
        cancelled: Option<bool>,
    ) -> Option<NodeIntent> {
        let source = self.source.as_ref()?;
        let (dx, dy) = self.travel(source);
        let data = [
            Some(("dx", dx.into())),
            Some(("dy", dy.into())),
            source.size((dx, dy)).map(|size| ("size", size.into())),
            cancelled.map(|cancelled| ("cancelled", cancelled.into())),
        ];
        let entry = entries.get(&source.id);
        send(host, entry, event, self.at, 0, data.into_iter().flatten())
    }

    fn send_target(
        &self,
        host: &(impl PointerHost + ?Sized),
        entries: &Entries,
        event: Event,
    ) -> Option<NodeIntent> {
        let source = self.source.as_ref()?;
        let data = [
            Some(("source", source.name.as_str().into())),
            source
                .drag
                .data
                .as_deref()
                .map(|data| ("data", data.into())),
        ];
        let entry = entries.get(self.target.as_deref()?);
        send(host, entry, event, self.at, 0, data.into_iter().flatten())
    }
}

#[derive(Clone, Debug)]
struct Click {
    id: String,
    time: f64,
    at: Point,
}

fn length((x, y): Point) -> f64 {
    (x * x + y * y).sqrt()
}

fn distance(a: Point, b: Point) -> f64 {
    length((a.0 - b.0, a.1 - b.1))
}

/// The pointer over the surfaces a host shows together.
#[derive(Clone, Debug, Default)]
pub struct Pointer {
    entries: Entries,
    contact: Option<Contact>,
    claim: Option<u64>,
    click: Option<Click>,
}

impl Pointer {
    pub fn new() -> Self {
        Self::default()
    }

    /// The node that is being dragged.
    pub fn dragging(&self) -> Option<&str> {
        let contact = self.contact.as_ref().filter(|c| c.dragging && !c.retired)?;
        Some(contact.source.as_ref()?.id.as_str())
    }

    /// When to call [`tick`](Self::tick), for a finger that rests on a node
    /// with a context menu.
    pub fn deadline(&self) -> Option<f64> {
        self.contact.as_ref()?.menu_at
    }

    /// The press of this pointer became a drag or a context menu, or was
    /// cancelled, so its release is no click.
    pub fn claimed(&self, pointer: u64) -> bool {
        self.claim == Some(pointer)
    }

    /// Whether moving a finger this way drags a node. Otherwise it may scroll,
    /// after which the host calls [`cancel`](Self::cancel).
    pub fn captures(&self, delta_x: f64, delta_y: f64) -> bool {
        let Some(contact) = self.contact.as_ref().filter(|c| !c.spent && !c.retired) else {
            return false;
        };
        contact.source.as_ref().is_some_and(|source| {
            contact.dragging
                || source
                    .drag
                    .axis
                    .is_none_or(|axis| (axis == Axis::X) == (delta_x.abs() > delta_y.abs()))
        })
    }

    /// Adopt a new surface. A drag follows its node by id, and ends silently without it.
    pub fn commit(&mut self, surface: &Surface) {
        self.commit_all(surface.root.iter().map(|root| ("", root)));
    }

    /// Adopt several surfaces that are shown together, each with a prefix for
    /// its node ids. Every id here then has that prefix.
    pub fn commit_all<'a>(
        &mut self,
        surfaces: impl IntoIterator<Item = (impl AsRef<str>, &'a Node)>,
    ) {
        let before = std::mem::take(&mut self.entries);
        for (prefix, root) in surfaces {
            self.entries.add(prefix.as_ref(), root, None);
        }
        let retained = |id: &str| {
            let old = before.get(id)?;
            self.entries
                .get(id)
                .filter(|entry| !entry.disabled && entry.kind == old.kind)
        };
        self.click = self.click.take().filter(|click| {
            retained(&click.id).is_some_and(|entry| entry.events.double_click.is_some())
        });
        if let Some(contact) = &mut self.contact {
            contact.target = contact
                .target
                .take()
                .filter(|target| retained(target).is_some_and(|entry| entry.events.drop.is_some()));
            contact.hit = contact.hit.take().filter(|id| retained(id).is_some());
            if contact.menu_at.is_some()
                && self
                    .entries
                    .bound(contact.hit.as_deref(), Event::ContextMenu)
                    .is_none()
            {
                contact.menu_at = None;
            }
            if let Some(source) = &contact.source {
                contact.retired |= !retained(&source.id).is_some_and(|entry| entry.drag.is_some());
            }
        }
    }

    pub fn press(
        &mut self,
        host: &(impl PointerHost + ?Sized),
        input: PointerInput,
    ) -> Vec<NodeIntent> {
        let at = (input.x, input.y);
        let mut intents = Vec::new();
        if let Some(contact) = self.contact.as_mut().filter(|contact| !contact.spent) {
            // Another finger or button. The same one again means its release was lost.
            contact.menu_at = None;
            if contact.pointer != input.pointer || input.button != 0 {
                return intents;
            }
            intents = self.cancel(host);
        }
        let hit = host.hit(at.0, at.1, &|_| false);
        if input.button == 2 {
            self.click = None;
            let entry = self.entries.bound(hit.as_deref(), Event::ContextMenu);
            intents.extend(send(host, entry, Event::ContextMenu, at, 2, []));
            return intents;
        }
        if input.button != 0 {
            return intents;
        }
        self.claim = None;
        let menu = input.touch
            && self
                .entries
                .bound(hit.as_deref(), Event::ContextMenu)
                .is_some();
        self.contact = Some(Contact {
            pointer: input.pointer,
            touch: input.touch,
            time: input.time,
            start: at,
            at,
            source: self.source(host, hit.as_deref()),
            hit,
            retired: false,
            dragging: false,
            target: None,
            menu_at: menu.then_some(input.time + LONG_PRESS_TIME),
            spent: false,
        });
        intents
    }

    /// The pointer moved.
    pub fn move_to(
        &mut self,
        host: &(impl PointerHost + ?Sized),
        input: PointerInput,
    ) -> Vec<NodeIntent> {
        if self.contact.as_ref().map(|contact| contact.pointer) != Some(input.pointer) {
            return Vec::new();
        }
        let mut intents = self.tick(host, input.time);
        let entries = &self.entries;
        let Some(contact) = self.contact.as_mut().filter(|contact| !contact.spent) else {
            return intents;
        };
        let at = (input.x, input.y);
        let slop = if contact.touch {
            TOUCH_SLOP
        } else {
            MOUSE_SLOP
        };
        if distance(contact.start, at) > slop {
            contact.menu_at = None;
        }
        let moved = distance(contact.at, at) > 0.0;
        contact.at = at;
        let Some(source) = &contact.source else {
            return intents;
        };
        if contact.retired {
            // It is gone or cannot be dragged any more.
            intents.extend(contact.send_target(host, entries, Event::DragLeave));
            contact.spent = contact.dragging;
            contact.source = None;
            contact.dragging = false;
            contact.target = None;
            return intents;
        }
        if !moved {
            return intents;
        }
        if !contact.dragging {
            if length(contact.travel(source)) <= slop {
                return intents;
            }
            contact.dragging = true;
            contact.menu_at = None;
            self.claim = Some(contact.pointer);
            intents.extend(contact.send_drag(host, entries, Event::DragStart, None));
        }
        intents.extend(contact.send_drag(host, entries, Event::Drag, None));
        let source = contact.source.as_ref().expect("checked above");
        if source.drag.size.is_some() {
            return intents;
        }
        // Nothing in the dragged node is a target.
        let inside = |id: &str| entries.around(Some(id)).any(|entry| entry.id == source.id);
        let next = host.hit(at.0, at.1, &inside);
        let next = entries
            .bound(next.as_deref(), Event::Drop)
            .map(|entry| entry.id.clone());
        if next != contact.target {
            intents.extend(contact.send_target(host, entries, Event::DragLeave));
            contact.target = next;
            intents.extend(contact.send_target(host, entries, Event::DragEnter));
        }
        intents
    }

    pub fn release(
        &mut self,
        host: &(impl PointerHost + ?Sized),
        input: PointerInput,
    ) -> Vec<NodeIntent> {
        if input.button != 0
            || self.contact.as_ref().map(|contact| contact.pointer) != Some(input.pointer)
        {
            return Vec::new();
        }
        let mut intents = self.move_to(host, input);
        let entries = &self.entries;
        let Some(contact) = self.contact.take() else {
            return intents;
        };
        if contact.dragging {
            intents.extend(contact.send_target(host, entries, Event::Drop));
            intents.extend(contact.send_drag(host, entries, Event::DragEnd, Some(false)));
            return intents;
        }
        let last = self.click.take();
        if contact.spent {
            return intents;
        }
        let Some(pressed) = entries.bound(contact.hit.as_deref(), Event::DoubleClick) else {
            return intents;
        };
        let hit = host.hit(contact.at.0, contact.at.1, &|_| false);
        let released = entries.bound(hit.as_deref(), Event::DoubleClick);
        if released.map(|entry| &entry.id) != Some(&pressed.id) {
            return intents;
        }
        if last.is_some_and(|last| {
            last.id == pressed.id
                && contact.time - last.time <= DOUBLE_CLICK_TIME
                && distance(last.at, contact.start) <= DOUBLE_CLICK_DISTANCE
        }) {
            intents.extend(send(
                host,
                Some(pressed),
                Event::DoubleClick,
                contact.at,
                0,
                [],
            ));
        } else {
            self.click = Some(Click {
                id: pressed.id.clone(),
                time: contact.time,
                at: contact.start,
            });
        }
        intents
    }

    /// End a drag without a drop: the system took the pointer, the window lost
    /// it or the finger scrolls instead. A changed size goes back to its start.
    pub fn cancel(&mut self, host: &(impl PointerHost + ?Sized)) -> Vec<NodeIntent> {
        self.click = None;
        let entries = &self.entries;
        let Some(contact) = self.contact.as_mut().filter(|contact| !contact.spent) else {
            return Vec::new();
        };
        contact.menu_at = None;
        contact.spent = true;
        self.claim = Some(contact.pointer);
        let mut intents = Vec::new();
        if !std::mem::take(&mut contact.dragging) {
            return intents;
        }
        let Some(source) = &contact.source else {
            return intents;
        };
        intents.extend(contact.send_target(host, entries, Event::DragLeave));
        contact.target = None;
        if contact.retired {
            return intents;
        }
        if source.drag.size.is_some() {
            let changed = source.size(contact.travel(source)) != source.size((0.0, 0.0));
            contact.start = contact.at;
            if changed {
                intents.extend(contact.send_drag(host, entries, Event::Drag, None));
            }
        }
        intents.extend(contact.send_drag(host, entries, Event::DragEnd, Some(true)));
        intents
    }

    /// Time passed without input. Call it at [`deadline`](Self::deadline).
    pub fn tick(&mut self, host: &(impl PointerHost + ?Sized), time: f64) -> Vec<NodeIntent> {
        let Some(contact) = self
            .contact
            .as_mut()
            .filter(|contact| contact.menu_at.is_some_and(|at| time >= at))
        else {
            return Vec::new();
        };
        contact.menu_at = None;
        contact.spent = true;
        self.claim = Some(contact.pointer);
        let entry = self
            .entries
            .bound(contact.hit.as_deref(), Event::ContextMenu);
        send(host, entry, Event::ContextMenu, contact.start, 0, [])
            .into_iter()
            .collect()
    }

    /// What the wheel does: the innermost node there with `on_wheel`, or
    /// viewport that can still move that way, takes it.
    pub fn wheel(&self, host: &(impl PointerHost + ?Sized), input: WheelInput) -> WheelOutcome {
        let hit = host.hit(input.x, input.y, &|_| false);
        for entry in self.entries.around(hit.as_deref()) {
            if entry.events.wheel.is_some() && !entry.disabled {
                let KeyModifiers {
                    shift,
                    ctrl,
                    alt,
                    meta,
                } = input.modifiers;
                let data = [
                    ("deltaX", input.delta_x.into()),
                    ("deltaY", input.delta_y.into()),
                    ("shift", shift.into()),
                    ("ctrl", ctrl.into()),
                    ("alt", alt.into()),
                    ("meta", meta.into()),
                ];
                let at = (input.x, input.y);
                return WheelOutcome {
                    scroll: None,
                    intents: send(host, Some(entry), Event::Wheel, at, 0, data)
                        .into_iter()
                        .collect(),
                };
            }
            if entry.kind == Some(Kind::Scroll)
                && host.can_scroll(&entry.id, input.delta_x, input.delta_y)
            {
                return WheelOutcome {
                    scroll: Some(entry.id.clone()),
                    intents: Vec::new(),
                };
            }
        }
        WheelOutcome::default()
    }

    /// A key, named as in the DOM, with the focused node. Escape cancels a
    /// drag, the menu key or Shift+F10 opens a context menu, and arrows, Home
    /// and End change a size. `None` when it does none of these.
    pub fn key(
        &mut self,
        host: &(impl PointerHost + ?Sized),
        focused: Option<&str>,
        key: &str,
        modifiers: KeyModifiers,
    ) -> Option<Vec<NodeIntent>> {
        if key == "Escape" {
            return self.dragging().is_some().then(|| self.cancel(host));
        }
        let entry = self.entries.get(focused?)?;
        if key == "ContextMenu" || (key == "F10" && modifiers.shift) {
            let bound = self.entries.bound(Some(&entry.id), Event::ContextMenu)?;
            let center = self.entries.center(host, entry);
            let intent = send(host, Some(bound), Event::ContextMenu, center, -1, []);
            return Some(intent.into_iter().collect());
        }
        let drag = entry.drag.as_ref()?;
        let size = drag.size?;
        if modifiers.ctrl || modifiers.alt || modifiers.meta {
            return None;
        }
        let vertical = drag.axis == Some(Axis::Y);
        let next = match key {
            "ArrowUp" if vertical => size.clamp(size.value - KEY_STEP),
            "ArrowDown" if vertical => size.clamp(size.value + KEY_STEP),
            "ArrowLeft" if !vertical => size.clamp(size.value - KEY_STEP),
            "ArrowRight" if !vertical => size.clamp(size.value + KEY_STEP),
            "Home" => size.min.unwrap_or(0.0),
            "End" => size.clamp(size.max?),
            _ => return None,
        };
        if next == size.value {
            return Some(Vec::new());
        }
        let change = next - size.value;
        let (dx, dy) = if vertical {
            (0.0, change)
        } else {
            (change, 0.0)
        };
        let center = self.entries.center(host, entry);
        let data: [(&str, Value); 3] =
            [("dx", dx.into()), ("dy", dy.into()), ("size", next.into())];
        let ended = data
            .clone()
            .into_iter()
            .chain([("cancelled", false.into())]);
        Some(
            [
                send(host, Some(entry), Event::Drag, center, -1, data),
                send(host, Some(entry), Event::DragEnd, center, -1, ended),
            ]
            .into_iter()
            .flatten()
            .collect(),
        )
    }

    /// The pointer shape at a stage point: the dragged node's, or that of the
    /// innermost node there with one.
    pub fn cursor(&self, host: &(impl PointerHost + ?Sized), x: f64, y: f64) -> Cursor {
        if let Some(dragged) = self.dragging() {
            return self
                .entries
                .around(Some(dragged))
                .find_map(|entry| entry.drag_cursor)
                .unwrap_or_default();
        }
        let hit = host.hit(x, y, &|_| false);
        self.entries
            .around(hit.as_deref())
            .find_map(|entry| entry.cursor)
            .unwrap_or_default()
    }

    fn source(&self, host: &(impl PointerHost + ?Sized), id: Option<&str>) -> Option<Source> {
        let entry = self
            .entries
            .around(id)
            .find(|entry| entry.drag.is_some() || (entry.control && !entry.disabled))?;
        let drag = entry.drag.clone()?;
        let (_, right, down) = basis(host, &entry.id)?;
        Some(Source {
            id: entry.id.clone(),
            name: entry.name.clone(),
            drag,
            right,
            down,
        })
    }
}
