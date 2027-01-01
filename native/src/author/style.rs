use super::{Element, StateStyle};
use crate::{
    UiSurfaceNodeStateProjection, UiSurfacePseudoStateProjection as State,
    UiSurfaceResolvedStyle as Paint,
};
use std::sync::Arc;

/// A reusable group of modifiers, including layout and `hover`, `active` or
/// `focus` paint. Clone it cheaply, keep it in a theme and apply it to any
/// number of elements with [`Element::class`].
///
/// ```
/// use quaui::prelude::*;
///
/// let primary = class(|e| e.h(44).px(16).rounded(10).bg(rgb(0xa34161)).hover(|s| s.bg(rgb(0x85344f))));
/// let wide = primary.with(|e| e.w_full());
/// let save = button("Save").class(&wide);
/// ```
#[derive(Clone)]
pub struct Class(Arc<dyn Fn(Element) -> Element + Send + Sync>);

/// Group modifiers into a [`Class`].
pub fn class(apply: impl Fn(Element) -> Element + Send + Sync + 'static) -> Class {
    Class(Arc::new(apply))
}

impl Class {
    /// A new class that applies this one, then `apply`.
    pub fn with(&self, apply: impl Fn(Element) -> Element + Send + Sync + 'static) -> Class {
        let base = self.clone();
        class(move |e| apply(e.class(&base)))
    }
}

/// A [`Class`], a reference to one, or a function such as `fn primary(e: Element) -> Element`.
pub trait ApplyClass {
    fn apply(self, element: Element) -> Element;
}

impl ApplyClass for &Class {
    fn apply(self, element: Element) -> Element {
        (self.0)(element)
    }
}

impl ApplyClass for Class {
    fn apply(self, element: Element) -> Element {
        (self.0)(element)
    }
}

impl<F: FnOnce(Element) -> Element> ApplyClass for F {
    fn apply(self, element: Element) -> Element {
        self(element)
    }
}

impl Element {
    /// Apply a reusable class. Later modifiers and classes override earlier ones.
    pub fn class(self, class: impl ApplyClass) -> Self {
        class.apply(self)
    }

    /// Apply a modifier only when its condition holds.
    pub fn when(self, condition: bool, apply: impl FnOnce(Self) -> Self) -> Self {
        if condition {
            apply(self)
        } else {
            self
        }
    }

    /// Apply a modifier with the value when an option holds one.
    pub fn when_some<T>(self, value: Option<T>, apply: impl FnOnce(Self, T) -> Self) -> Self {
        match value {
            Some(value) => apply(self, value),
            None => self,
        }
    }

    fn state(mut self, state: State, apply: impl FnOnce(StateStyle) -> StateStyle) -> Self {
        let (transform, animations) = self
            .placement
            .as_mut()
            .and_then(|p| p.states.remove(&state))
            .unwrap_or_default();
        let variant =
            self.node
                .state_styles
                .entry(state)
                .or_insert_with(|| UiSurfaceNodeStateProjection {
                    bounds: self.node.bounds,
                    style: Paint::default(),
                    animations: None,
                });
        let applied = apply(StateStyle {
            paint: std::mem::take(&mut variant.style),
            transform,
            animations,
        });
        variant.style = applied.paint;
        if applied.transform.is_set() || applied.animations != Default::default() {
            let authored = (applied.transform, applied.animations);
            self.placement_mut().states.insert(state, authored);
        }
        self
    }

    /// Paint a checked checkbox or radio, as CSS `:checked`. The application
    /// owns the state, so this applies when compiled and interaction states
    /// still override it. Elements that are not checked ignore it.
    pub fn checked(mut self, apply: impl FnOnce(Paint) -> Paint) -> Self {
        let paint = self.checked_paint.get_or_insert_with(Default::default);
        **paint = apply(std::mem::take(paint));
        self
    }

    /// Repaint while the pointer is over this element. The closure takes any
    /// paint modifier and `translate`, `scale` or `origin`.
    pub fn hover(self, apply: impl FnOnce(StateStyle) -> StateStyle) -> Self {
        self.state(State::Hover, apply)
    }

    /// Repaint while this element is pressed.
    pub fn active(self, apply: impl FnOnce(StateStyle) -> StateStyle) -> Self {
        self.state(State::Active, apply)
    }

    /// Repaint while this element has focus from any input.
    pub fn focus(self, apply: impl FnOnce(StateStyle) -> StateStyle) -> Self {
        self.state(State::Focus, apply)
    }

    /// Repaint when the host shows keyboard focus.
    pub fn focus_visible(self, apply: impl FnOnce(StateStyle) -> StateStyle) -> Self {
        self.state(State::FocusVisible, apply)
    }
}
