//! Keyboard, pointer, scroll and focus bindings. The host adds the event's
//! data to the intent's metadata; read it with `intent.key()`,
//! `intent.pointer()`, `intent.scroll_offset()` or `intent.focus_visible()`.
use super::Element;
use crate::{Actions, UiIntentProjection, UiSurfaceDragProjection, UiSurfaceEvent};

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

    /// This element gained keyboard focus. Focus inside a child is not reported.
    pub fn on_focus(self, intent: impl Into<UiIntentProjection>) -> Self {
        self.on(UiSurfaceEvent::Focus, intent)
    }

    /// This element lost focus. A removed or disabled element does not report it.
    pub fn on_blur(self, intent: impl Into<UiIntentProjection>) -> Self {
        self.on(UiSurfaceEvent::Blur, intent)
    }

    /// The wheel turned over this element, which then takes it from the
    /// viewports around it.
    pub fn on_wheel(self, intent: impl Into<UiIntentProjection>) -> Self {
        self.on(UiSurfaceEvent::Wheel, intent)
    }

    /// A right press, a long press or the menu key. Place a menu with
    /// [`at`](Self::at) the intent's
    /// [`stage_point`](UiIntentProjection::stage_point).
    pub fn on_context_menu(self, intent: impl Into<UiIntentProjection>) -> Self {
        self.on(UiSurfaceEvent::ContextMenu, intent)
    }

    /// The second of two quick clicks, after their `on_click`.
    pub fn on_double_click(self, intent: impl Into<UiIntentProjection>) -> Self {
        self.on(UiSurfaceEvent::DoubleClick, intent)
    }

    /// This element started to be dragged. Any of the three drag events makes
    /// it draggable; [`drag`](Self::drag) says how.
    pub fn on_drag_start(self, intent: impl Into<UiIntentProjection>) -> Self {
        self.on(UiSurfaceEvent::DragStart, intent)
    }

    /// It moved, with its
    /// [`drag_distance`](UiIntentProjection::drag_distance) since the press.
    pub fn on_drag(self, intent: impl Into<UiIntentProjection>) -> Self {
        self.on(UiSurfaceEvent::Drag, intent)
    }

    /// The drag ended, after the target's [`on_drop`](Self::on_drop), or was
    /// [cancelled](UiIntentProjection::drag_cancelled).
    pub fn on_drag_end(self, intent: impl Into<UiIntentProjection>) -> Self {
        self.on(UiSurfaceEvent::DragEnd, intent)
    }

    /// A dragged element came over this drop target.
    pub fn on_drag_enter(self, intent: impl Into<UiIntentProjection>) -> Self {
        self.on(UiSurfaceEvent::DragEnter, intent)
    }

    /// It left this drop target without a drop.
    pub fn on_drag_leave(self, intent: impl Into<UiIntentProjection>) -> Self {
        self.on(UiSurfaceEvent::DragLeave, intent)
    }

    /// Something can be dropped on this element. The intent has the id and
    /// `data` of what was.
    pub fn on_drop(self, intent: impl Into<UiIntentProjection>) -> Self {
        self.on(UiSurfaceEvent::Drop, intent)
    }

    /// How this element is dragged: along one axis, with `data` for the drop
    /// target, or to change a size.
    pub fn drag(mut self, drag: UiSurfaceDragProjection) -> Self {
        self.node.drag = Some(Box::new(drag));
        self
    }

    /// Take focus when this element is first shown.
    pub fn auto_focus(mut self, auto_focus: bool) -> Self {
        self.node.auto_focus = auto_focus;
        self
    }

    /// Keep focus inside this container while it is shown, and give it back
    /// when it closes. Put it on the element that contains the dialog's
    /// [`backdrop`](super::backdrop).
    pub fn modal(mut self, modal: bool) -> Self {
        self.node.modal = modal;
        self
    }
}
