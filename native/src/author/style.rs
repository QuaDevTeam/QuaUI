use super::Element;
use crate::{
    UiSurfaceNodeStateProjection, UiSurfacePseudoStateProjection as State,
    UiSurfaceResolvedStyle as Paint,
};

impl Element {
    /// Apply a reusable element style, including layout and interactive variants.
    pub fn style(self, apply: impl FnOnce(Self) -> Self) -> Self {
        apply(self)
    }

    /// Apply a modifier only when its condition holds.
    pub fn when(self, condition: bool, apply: impl FnOnce(Self) -> Self) -> Self {
        if condition {
            apply(self)
        } else {
            self
        }
    }

    fn state(mut self, state: State, apply: impl FnOnce(Paint) -> Paint) -> Self {
        let variant =
            self.node
                .state_styles
                .entry(state)
                .or_insert_with(|| UiSurfaceNodeStateProjection {
                    bounds: self.node.bounds,
                    style: Paint::default(),
                });
        variant.style = apply(std::mem::take(&mut variant.style));
        self
    }

    /// Repaint while the pointer is over this element.
    pub fn hover(self, apply: impl FnOnce(Paint) -> Paint) -> Self {
        self.state(State::Hover, apply)
    }

    /// Repaint while this element is pressed.
    pub fn active(self, apply: impl FnOnce(Paint) -> Paint) -> Self {
        self.state(State::Active, apply)
    }

    pub fn focus(self, apply: impl FnOnce(Paint) -> Paint) -> Self {
        self.state(State::Focus, apply)
    }

    /// Repaint when the host shows keyboard focus.
    pub fn focus_visible(self, apply: impl FnOnce(Paint) -> Paint) -> Self {
        self.state(State::FocusVisible, apply)
    }
}

impl Paint {
    pub fn bg(mut self, color: impl Into<String>) -> Self {
        self.background_color = Some(color.into());
        self
    }

    pub fn color(mut self, color: impl Into<String>) -> Self {
        self.color = Some(color.into());
        self
    }

    pub fn rounded(mut self, radius: f64) -> Self {
        self.border_radius = Some(radius);
        self
    }

    pub fn border_color(mut self, color: impl Into<String>) -> Self {
        self.border_color = Some(color.into());
        self
    }

    pub fn font_size(mut self, size: f64) -> Self {
        self.font_size = Some(size);
        self
    }

    pub fn opacity(mut self, opacity: f32) -> Self {
        self.opacity = Some(opacity.clamp(0.0, 1.0));
        self
    }
}
