//! Keyboard, pointer, scroll and focus intents a node asks its host to send.
use std::ops::{Bound, RangeBounds};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::UiIntentProjection;

/// An input a node can bind to an intent.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum UiSurfaceEvent {
    /// A key pressed while focus is on the node or a descendant. The innermost
    /// node with a binding receives it. Metadata: `key`, `code`, `shift`,
    /// `ctrl`, `alt`, `meta`, `repeat`.
    KeyDown,
    /// Metadata for pointer events: `x`, `y` relative to the node's border box
    /// and `stageX`, `stageY` on the stage in logical pixels, and `button` (0
    /// is the primary button).
    PointerDown,
    PointerUp,
    PointerMove,
    PointerEnter,
    PointerLeave,
    /// The host scrolled a scroll viewport. Metadata: `scrollX`, `scrollY`.
    Scroll,
    /// This node gained keyboard focus. Metadata: `focusVisible`. Focus and
    /// blur go to the exact node, not its ancestors. See [`crate::focus`].
    Focus,
    /// This node lost focus. A removed or disabled node does not send it.
    Blur,
    /// The wheel turned over the node, which takes it from the viewports
    /// around it. Metadata: pointer data, `deltaX`, `deltaY` and modifiers.
    /// [`crate::pointer`] decides this and the events below.
    Wheel,
    /// A right press, a long press or the menu key, whose `button` is -1.
    ContextMenu,
    /// The second of two quick clicks, after their intents.
    DoubleClick,
    /// The three drag events of a dragged node carry `dx`, `dy` and, for a
    /// resized one, `size`.
    DragStart,
    Drag,
    /// Also carries `cancelled`.
    DragEnd,
    /// The three events of a drop target carry the `source` id and its `data`.
    DragEnter,
    DragLeave,
    Drop,
}

impl UiSurfaceEvent {
    pub const ALL: [Self; 18] = [
        Self::KeyDown,
        Self::PointerDown,
        Self::PointerUp,
        Self::PointerMove,
        Self::PointerEnter,
        Self::PointerLeave,
        Self::Scroll,
        Self::Focus,
        Self::Blur,
        Self::Wheel,
        Self::ContextMenu,
        Self::DoubleClick,
        Self::DragStart,
        Self::Drag,
        Self::DragEnd,
        Self::DragEnter,
        Self::DragLeave,
        Self::Drop,
    ];

    /// The wire and TSX name without the `on` prefix, such as `"keyDown"`.
    pub fn name(self) -> &'static str {
        match self {
            Self::KeyDown => "keyDown",
            Self::PointerDown => "pointerDown",
            Self::PointerUp => "pointerUp",
            Self::PointerMove => "pointerMove",
            Self::PointerEnter => "pointerEnter",
            Self::PointerLeave => "pointerLeave",
            Self::Scroll => "scroll",
            Self::Focus => "focus",
            Self::Blur => "blur",
            Self::Wheel => "wheel",
            Self::ContextMenu => "contextMenu",
            Self::DoubleClick => "doubleClick",
            Self::DragStart => "dragStart",
            Self::Drag => "drag",
            Self::DragEnd => "dragEnd",
            Self::DragEnter => "dragEnter",
            Self::DragLeave => "dragLeave",
            Self::Drop => "drop",
        }
    }
}

/// Intents a host sends for input on this node, beyond activation (`intent`).
/// A disabled node sends none of them.
#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceEventsProjection {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub key_down: Option<UiIntentProjection>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pointer_down: Option<UiIntentProjection>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pointer_up: Option<UiIntentProjection>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pointer_move: Option<UiIntentProjection>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pointer_enter: Option<UiIntentProjection>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pointer_leave: Option<UiIntentProjection>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scroll: Option<UiIntentProjection>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub focus: Option<UiIntentProjection>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub blur: Option<UiIntentProjection>,
    // Few nodes bind these, so they are boxed to keep a node small.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wheel: Option<Box<UiIntentProjection>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub context_menu: Option<Box<UiIntentProjection>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub double_click: Option<Box<UiIntentProjection>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drag_start: Option<Box<UiIntentProjection>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drag: Option<Box<UiIntentProjection>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drag_end: Option<Box<UiIntentProjection>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drag_enter: Option<Box<UiIntentProjection>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drag_leave: Option<Box<UiIntentProjection>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drop: Option<Box<UiIntentProjection>>,
}

impl UiSurfaceEventsProjection {
    pub fn is_empty(&self) -> bool {
        UiSurfaceEvent::ALL
            .iter()
            .all(|event| self.get(*event).is_none())
    }

    pub fn get(&self, event: UiSurfaceEvent) -> Option<&UiIntentProjection> {
        match event {
            UiSurfaceEvent::KeyDown => self.key_down.as_ref(),
            UiSurfaceEvent::PointerDown => self.pointer_down.as_ref(),
            UiSurfaceEvent::PointerUp => self.pointer_up.as_ref(),
            UiSurfaceEvent::PointerMove => self.pointer_move.as_ref(),
            UiSurfaceEvent::PointerEnter => self.pointer_enter.as_ref(),
            UiSurfaceEvent::PointerLeave => self.pointer_leave.as_ref(),
            UiSurfaceEvent::Scroll => self.scroll.as_ref(),
            UiSurfaceEvent::Focus => self.focus.as_ref(),
            UiSurfaceEvent::Blur => self.blur.as_ref(),
            UiSurfaceEvent::Wheel => self.wheel.as_deref(),
            UiSurfaceEvent::ContextMenu => self.context_menu.as_deref(),
            UiSurfaceEvent::DoubleClick => self.double_click.as_deref(),
            UiSurfaceEvent::DragStart => self.drag_start.as_deref(),
            UiSurfaceEvent::Drag => self.drag.as_deref(),
            UiSurfaceEvent::DragEnd => self.drag_end.as_deref(),
            UiSurfaceEvent::DragEnter => self.drag_enter.as_deref(),
            UiSurfaceEvent::DragLeave => self.drag_leave.as_deref(),
            UiSurfaceEvent::Drop => self.drop.as_deref(),
        }
    }

    pub fn set(&mut self, event: UiSurfaceEvent, intent: Option<UiIntentProjection>) {
        let boxed = match event {
            UiSurfaceEvent::KeyDown => return self.key_down = intent,
            UiSurfaceEvent::PointerDown => return self.pointer_down = intent,
            UiSurfaceEvent::PointerUp => return self.pointer_up = intent,
            UiSurfaceEvent::PointerMove => return self.pointer_move = intent,
            UiSurfaceEvent::PointerEnter => return self.pointer_enter = intent,
            UiSurfaceEvent::PointerLeave => return self.pointer_leave = intent,
            UiSurfaceEvent::Scroll => return self.scroll = intent,
            UiSurfaceEvent::Focus => return self.focus = intent,
            UiSurfaceEvent::Blur => return self.blur = intent,
            UiSurfaceEvent::Wheel => &mut self.wheel,
            UiSurfaceEvent::ContextMenu => &mut self.context_menu,
            UiSurfaceEvent::DoubleClick => &mut self.double_click,
            UiSurfaceEvent::DragStart => &mut self.drag_start,
            UiSurfaceEvent::Drag => &mut self.drag,
            UiSurfaceEvent::DragEnd => &mut self.drag_end,
            UiSurfaceEvent::DragEnter => &mut self.drag_enter,
            UiSurfaceEvent::DragLeave => &mut self.drag_leave,
            UiSurfaceEvent::Drop => &mut self.drop,
        };
        *boxed = intent.map(Box::new);
    }

    /// Whether the host must deliver pointer input to this node.
    pub fn wants_pointer(&self) -> bool {
        use UiSurfaceEvent::{Blur, Focus, KeyDown, Scroll};
        UiSurfaceEvent::ALL
            .into_iter()
            .filter(|event| !matches!(event, KeyDown | Scroll | Focus | Blur))
            .any(|event| self.get(event).is_some())
    }
}

/// How a node is dragged. One with a drag event and without this moves freely.
///
/// ```
/// use quaui::prelude::*;
///
/// let card = div().drag(Drag::new().data("task-3")).on_drag("carry");
/// let splitter = div().drag(Drag::new().size(240).limits(160..=480)).on_drag("resize");
/// # let _ = (card, splitter);
/// ```
#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceDragProjection {
    /// The only direction it is dragged in.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub axis: Option<UiSurfaceDragAxis>,
    /// What a drop target receives as `data`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub data: Option<String>,
    /// A size the drag changes along its `axis`, which then has no drop targets.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size: Option<UiSurfaceDragSizeProjection>,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum UiSurfaceDragAxis {
    X,
    Y,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Serialize)]
pub struct UiSurfaceDragSizeProjection {
    pub value: f64,
    /// Defaults to 0.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max: Option<f64>,
}

impl UiSurfaceDragSizeProjection {
    /// A size within the limits. The smallest one wins, as in CSS.
    pub fn clamp(self, size: f64) -> f64 {
        size.min(self.max.unwrap_or(f64::INFINITY))
            .max(self.min.unwrap_or(0.0))
    }
}

impl UiSurfaceDragProjection {
    pub fn new() -> Self {
        Self::default()
    }

    /// Drag only sideways.
    pub fn axis_x(mut self) -> Self {
        self.axis = Some(UiSurfaceDragAxis::X);
        self
    }

    /// Drag only up and down.
    pub fn axis_y(mut self) -> Self {
        self.axis = Some(UiSurfaceDragAxis::Y);
        self
    }

    /// What a drop target receives as [`drag_data`](UiIntentProjection::drag_data).
    pub fn data(mut self, data: impl Into<String>) -> Self {
        self.data = Some(data.into());
        self
    }

    /// Change this size, as a splitter does: sideways, unless
    /// [`axis_y`](Self::axis_y) is set. Arrow keys, Home and End change it too.
    pub fn size(mut self, value: impl Into<f64>) -> Self {
        self.axis.get_or_insert(UiSurfaceDragAxis::X);
        self.size.get_or_insert_with(Default::default).value = value.into();
        self
    }

    /// The smallest and largest [`size`](Self::size), such as `160..=480` or `160..`.
    pub fn limits<T: Copy + Into<f64>>(mut self, limits: impl RangeBounds<T>) -> Self {
        let limit = |bound: Bound<&T>| match bound {
            Bound::Included(limit) | Bound::Excluded(limit) => Some((*limit).into()),
            Bound::Unbounded => None,
        };
        let size = self.size.get_or_insert_with(Default::default);
        size.min = limit(limits.start_bound());
        size.max = limit(limits.end_bound());
        self
    }
}

/// Modifier keys held during a key or pointer event.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct KeyModifiers {
    pub shift: bool,
    pub ctrl: bool,
    pub alt: bool,
    pub meta: bool,
}

/// Event metadata. Hosts write it with the `with_*` methods; applications read
/// it with the accessors. Names match the DOM backend.
impl UiIntentProjection {
    /// A key event: `key` is the DOM `KeyboardEvent.key` value (`"Enter"`,
    /// `"a"`), `code` the physical key (`"KeyA"`).
    pub fn with_key(
        mut self,
        key: &str,
        code: &str,
        modifiers: KeyModifiers,
        repeat: bool,
    ) -> Self {
        for (name, value) in [
            ("key", Value::from(key)),
            ("code", Value::from(code)),
            ("shift", modifiers.shift.into()),
            ("ctrl", modifiers.ctrl.into()),
            ("alt", modifiers.alt.into()),
            ("meta", modifiers.meta.into()),
            ("repeat", repeat.into()),
        ] {
            self.metadata.insert(name.into(), value);
        }
        self
    }

    /// A pointer position relative to the node's border box, in logical
    /// pixels. The button is -1 for a context menu opened with a key.
    pub fn with_pointer(mut self, x: f64, y: f64, button: impl Into<i32>) -> Self {
        self.metadata.insert("x".into(), x.into());
        self.metadata.insert("y".into(), y.into());
        self.metadata.insert("button".into(), button.into().into());
        self
    }

    /// The same position on the stage.
    pub fn with_stage_point(mut self, x: f64, y: f64) -> Self {
        self.metadata.insert("stageX".into(), x.into());
        self.metadata.insert("stageY".into(), y.into());
        self
    }

    /// A scroll viewport's offsets after the host scrolled it.
    pub fn with_scroll(mut self, x: f64, y: f64) -> Self {
        self.metadata.insert("scrollX".into(), x.into());
        self.metadata.insert("scrollY".into(), y.into());
        self
    }

    /// Whether focus arrived in a way that shows a focus ring.
    pub fn with_focus_visible(mut self, visible: bool) -> Self {
        self.metadata.insert("focusVisible".into(), visible.into());
        self
    }

    /// Whether a focus event shows a focus ring, as CSS `:focus-visible`.
    pub fn focus_visible(&self) -> Option<bool> {
        self.metadata.get("focusVisible").and_then(Value::as_bool)
    }

    /// The `KeyboardEvent.key` value of a key event.
    pub fn key(&self) -> Option<&str> {
        self.metadata.get("key").and_then(Value::as_str)
    }

    /// The physical key of a key event, such as `"KeyA"`.
    pub fn key_code(&self) -> Option<&str> {
        self.metadata.get("code").and_then(Value::as_str)
    }

    pub fn modifiers(&self) -> KeyModifiers {
        let held = |name: &str| self.metadata.get(name).and_then(Value::as_bool) == Some(true);
        KeyModifiers {
            shift: held("shift"),
            ctrl: held("ctrl"),
            alt: held("alt"),
            meta: held("meta"),
        }
    }

    /// The pointer position relative to the node, in logical pixels.
    pub fn pointer(&self) -> Option<(f64, f64)> {
        Some((self.read("x")?, self.read("y")?))
    }

    /// The pointer position on the stage, for example to open a menu with
    /// [`at`](crate::author::Element::at).
    pub fn stage_point(&self) -> Option<(f64, f64)> {
        Some((self.read("stageX")?, self.read("stageY")?))
    }

    /// The button of a pointer event: 0 for the primary button, 2 for the
    /// right one, and -1 for a context menu opened with a key.
    pub fn button(&self) -> Option<i64> {
        self.metadata.get("button").and_then(Value::as_i64)
    }

    /// How far a wheel event scrolls, positive to the right and down.
    pub fn wheel_delta(&self) -> Option<(f64, f64)> {
        Some((self.read("deltaX")?, self.read("deltaY")?))
    }

    /// How far a drag moved since the press, in the dragged node's own pixels.
    pub fn drag_distance(&self) -> Option<(f64, f64)> {
        Some((self.read("dx")?, self.read("dy")?))
    }

    /// The new size, for a node or table column that is resized.
    pub fn drag_size(&self) -> Option<f64> {
        self.read("size")
    }

    /// Whether a drag ended without a drop.
    pub fn drag_cancelled(&self) -> bool {
        self.metadata.get("cancelled").and_then(Value::as_bool) == Some(true)
    }

    /// The id of the node dragged over or dropped on this one.
    pub fn drag_source(&self) -> Option<&str> {
        self.metadata.get("source").and_then(Value::as_str)
    }

    /// The `data` of the node dragged over or dropped on this one.
    pub fn drag_data(&self) -> Option<&str> {
        self.metadata.get("data").and_then(Value::as_str)
    }

    /// The column of a resized table column, from 0.
    pub fn column(&self) -> Option<usize> {
        self.metadata.get("column")?.as_u64().map(|at| at as usize)
    }

    fn read(&self, name: &str) -> Option<f64> {
        self.metadata.get(name).and_then(Value::as_f64)
    }

    /// A scroll viewport's offsets.
    pub fn scroll_offset(&self) -> Option<(f64, f64)> {
        Some((self.read("scrollX")?, self.read("scrollY")?))
    }
}
