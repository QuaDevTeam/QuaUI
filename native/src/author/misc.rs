//! Element metadata and transitions that are neither layout nor paint.
use super::animation::{delay, duration};
use super::Element;
use crate::{
    UiSurfaceTransitionEasingProjection as Easing, UiSurfaceTransitionProjection,
    UiSurfaceTransitionPropertyProjection as TransitionProperty,
};

/// Semantics and transitions.
impl Element {
    /// An ARIA role such as `"dialog"`, as the TSX `role` prop, or a `ui-*`
    /// hint for the host. The DOM backend outputs only known ARIA roles.
    pub fn role(mut self, role: impl Into<String>) -> Self {
        self.node.role = Some(role.into());
        self
    }

    /// Interpolate a property when a state style changes it, as CSS
    /// `transition: opacity 200ms ease-out`. Call once per property for a
    /// comma-separated list; a property set again replaces its earlier entry.
    pub fn transition(
        self,
        property: TransitionProperty,
        duration_ms: impl Into<f64>,
        easing: Easing,
    ) -> Self {
        self.transition_delayed(property, duration_ms, easing, 0.0)
    }

    /// [`transition`](Self::transition) after a delay, as CSS
    /// `transition: opacity 200ms ease-out 50ms`. A negative delay starts part-way.
    pub fn transition_delayed(
        mut self,
        property: TransitionProperty,
        duration_ms: impl Into<f64>,
        easing: Easing,
        delay_ms: impl Into<f64>,
    ) -> Self {
        let transition = UiSurfaceTransitionProjection {
            property,
            duration_ms: duration(duration_ms),
            easing,
            delay_ms: delay(delay_ms),
        };
        let transitions = &mut self.node.transitions;
        // The last entry for a property applies, so drop the ones this covers.
        transitions.retain(|t| match property {
            TransitionProperty::All => false,
            TransitionProperty::Transform => !matches!(
                t.property,
                TransitionProperty::Translate
                    | TransitionProperty::Rotate
                    | TransitionProperty::Scale
            ),
            _ => true,
        });
        match transitions.iter_mut().find(|t| t.property == property) {
            Some(existing) => *existing = transition,
            None => transitions.push(transition),
        }
        self
    }
}
