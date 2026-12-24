//! Keyboard, pointer, scroll and focus intents a node asks its host to send.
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
    /// in logical pixels, and `button` (0 is the primary button).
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
}

impl UiSurfaceEvent {
    pub const ALL: [Self; 9] = [
        Self::KeyDown,
        Self::PointerDown,
        Self::PointerUp,
        Self::PointerMove,
        Self::PointerEnter,
        Self::PointerLeave,
        Self::Scroll,
        Self::Focus,
        Self::Blur,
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
}

impl UiSurfaceEventsProjection {
    pub fn is_empty(&self) -> bool {
        UiSurfaceEvent::ALL
            .iter()
            .all(|event| self.get(*event).is_none())
    }

    pub fn get(&self, event: UiSurfaceEvent) -> Option<&UiIntentProjection> {
        self.slot_ref(event).as_ref()
    }

    pub fn set(&mut self, event: UiSurfaceEvent, intent: Option<UiIntentProjection>) {
        *self.slot(event) = intent;
    }

    /// Whether the host must deliver pointer input to this node.
    pub fn wants_pointer(&self) -> bool {
        self.pointer_down.is_some()
            || self.pointer_up.is_some()
            || self.pointer_move.is_some()
            || self.pointer_enter.is_some()
            || self.pointer_leave.is_some()
    }

    fn slot_ref(&self, event: UiSurfaceEvent) -> &Option<UiIntentProjection> {
        match event {
            UiSurfaceEvent::KeyDown => &self.key_down,
            UiSurfaceEvent::PointerDown => &self.pointer_down,
            UiSurfaceEvent::PointerUp => &self.pointer_up,
            UiSurfaceEvent::PointerMove => &self.pointer_move,
            UiSurfaceEvent::PointerEnter => &self.pointer_enter,
            UiSurfaceEvent::PointerLeave => &self.pointer_leave,
            UiSurfaceEvent::Scroll => &self.scroll,
            UiSurfaceEvent::Focus => &self.focus,
            UiSurfaceEvent::Blur => &self.blur,
        }
    }

    fn slot(&mut self, event: UiSurfaceEvent) -> &mut Option<UiIntentProjection> {
        match event {
            UiSurfaceEvent::KeyDown => &mut self.key_down,
            UiSurfaceEvent::PointerDown => &mut self.pointer_down,
            UiSurfaceEvent::PointerUp => &mut self.pointer_up,
            UiSurfaceEvent::PointerMove => &mut self.pointer_move,
            UiSurfaceEvent::PointerEnter => &mut self.pointer_enter,
            UiSurfaceEvent::PointerLeave => &mut self.pointer_leave,
            UiSurfaceEvent::Scroll => &mut self.scroll,
            UiSurfaceEvent::Focus => &mut self.focus,
            UiSurfaceEvent::Blur => &mut self.blur,
        }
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

    /// A pointer position relative to the node's border box, in logical pixels.
    pub fn with_pointer(mut self, x: f64, y: f64, button: u8) -> Self {
        self.metadata.insert("x".into(), x.into());
        self.metadata.insert("y".into(), y.into());
        self.metadata.insert("button".into(), button.into());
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
        let get = |name: &str| self.metadata.get(name).and_then(Value::as_f64);
        Some((get("x")?, get("y")?))
    }

    /// A scroll viewport's offsets.
    pub fn scroll_offset(&self) -> Option<(f64, f64)> {
        let get = |name: &str| self.metadata.get(name).and_then(Value::as_f64);
        Some((get("scrollX")?, get("scrollY")?))
    }
}
