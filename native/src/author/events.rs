//! Keyboard, pointer and scroll bindings. The host adds the event's data to
//! the intent's metadata; read it with `intent.key()`, `intent.pointer()` or
//! `intent.scroll_offset()`.
use super::Element;
use crate::{Actions, UiIntentProjection, UiSurfaceEvent};

impl Element {
    /// Emit an intent for `event`. A string names a `ui/intent` action.
    pub fn on(mut self, event: UiSurfaceEvent, intent: impl Into<UiIntentProjection>) -> Self {
        self.node.events.set(event, Some(intent.into()));
        self
    }

    /// Bind a local callback for `event`, named `{id}:{event}` (for example
    /// `editor:keyDown`). An element without an id receives one from `actions`.
    pub fn on_with<'a>(
        mut self,
        actions: &mut Actions<'a>,
        event: UiSurfaceEvent,
        handler: impl FnMut(&UiIntentProjection) + 'a,
    ) -> Self {
        if self.node.id.is_empty() {
            self.node.id = actions.next_name();
        }
        let intent = actions.bind(format!("{}:{}", self.node.id, event.name()), handler);
        self.on(event, intent)
    }

    /// A key pressed while this element or a descendant has focus. The
    /// innermost element with a key binding receives it; the host makes the
    /// element focusable.
    pub fn on_key_down(self, intent: impl Into<UiIntentProjection>) -> Self {
        self.on(UiSurfaceEvent::KeyDown, intent)
    }

    /// A pointer button pressed over this element, with its position in the element.
    pub fn on_pointer_down(self, intent: impl Into<UiIntentProjection>) -> Self {
        self.on(UiSurfaceEvent::PointerDown, intent)
    }

    pub fn on_pointer_up(self, intent: impl Into<UiIntentProjection>) -> Self {
        self.on(UiSurfaceEvent::PointerUp, intent)
    }

    /// The pointer moved over this element. Hosts may send many per frame.
    pub fn on_pointer_move(self, intent: impl Into<UiIntentProjection>) -> Self {
        self.on(UiSurfaceEvent::PointerMove, intent)
    }

    pub fn on_pointer_enter(self, intent: impl Into<UiIntentProjection>) -> Self {
        self.on(UiSurfaceEvent::PointerEnter, intent)
    }

    pub fn on_pointer_leave(self, intent: impl Into<UiIntentProjection>) -> Self {
        self.on(UiSurfaceEvent::PointerLeave, intent)
    }

    /// The host scrolled this [`scroll`](super::scroll) viewport, with its new offsets.
    pub fn on_scroll(self, intent: impl Into<UiIntentProjection>) -> Self {
        self.on(UiSurfaceEvent::Scroll, intent)
    }
}
