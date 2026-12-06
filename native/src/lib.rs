//! Serializable QuaUI surface trees and native paint calculations.
pub mod author;
/// Construct a surface entirely in Rust. Dimensions use logical pixels.
///
/// ```
/// use quaui::prelude::*;
///
/// let surface = row()
///     .gap(8)
///     .child(button("Save").size(96, 44).bg(rgb(0x2b6cb0)).on_click("save"))
///     .child(button("Close").size(96, 44).hover(|s| s.bg(black().alpha(0.1))).on_click("close"))
///     .compile()?;
/// let tools = surface.root.unwrap();
/// assert_eq!(tools.children[1].bounds.x, 104.0);
/// assert_eq!(tools.children[1].id, "Button:2");
/// # Ok::<(), LayoutError>(())
/// ```
pub mod prelude {
    pub use crate::author::{
        audio, auto, black, button, checkbox, class, column, div, embed, fr, grid, image, label,
        max_content, min_content, minmax, panel, progress, px, radio, relative, rgb, rgba, row,
        scroll, text, text_area, text_field, transparent, video, white, Class, Color, Element,
        GridTrack, IntoElement, LayoutError, StateStyle, Styled, Transformable,
    };
    pub use crate::author::{
        backdrop, divider, layer, rich_text, safe_area, select, slider, spacer, stack, switch,
    };
    pub use crate::text::{EstimatedText, TextMeasure, TextSize};
    pub use crate::{
        action, Actions, ImageLoading, KeyModifiers, Surface, UiIntentProjection as Intent,
        UiSurfaceBackgroundRepeatProjection as BackgroundRepeat, UiSurfaceEvent as Event,
        UiSurfaceObjectFitProjection as ObjectFit, UiSurfaceResolvedStyle as Paint,
        UiSurfaceTransitionEasingProjection as Easing,
        UiSurfaceTransitionPropertyProjection as TransitionProperty,
    };
}
mod common;
mod intent;
pub mod lifecycle;
pub mod paint;
pub mod renderer;
#[cfg(feature = "wgpu")]
pub mod shader_pipeline;
pub mod window;

/// Single-input shader over an isolated, premultiplied RGBA subtree.
#[derive(Clone, Debug, Default, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct LayerShader {
    pub wgsl: String,
    #[serde(default)]
    pub progress: f32,
    #[serde(default)]
    pub params: [f32; 4],
}
pub mod query;
pub mod stacking;
pub mod text;

/// Compiled TSX and Rust-authored elements produce the same render input.
#[derive(Clone, Debug, Default, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct Surface {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub root: Option<UiSurfaceNodeProjection>,
}

impl Surface {
    /// Paint at the stage origin. An empty surface produces no host calls.
    pub fn paint(&self, host: &mut impl renderer::NativePaintHost) {
        if let Some(root) = &self.root {
            renderer::paint_surface(root, renderer::Offset::default(), host);
        }
    }
}

impl From<UiSurfaceNodeProjection> for Surface {
    fn from(root: UiSurfaceNodeProjection) -> Self {
        Self { root: Some(root) }
    }
}
mod surface;

pub use common::{
    is_safe_native_package_id, FontFamilyProjection, FontWeightProjection, PackageProvenance,
};
pub use intent::{action, Actions, UiIntentProjection};
pub use query::{LayoutChange, LayoutChangeKind, ScrollAlign, ScrollMetrics};
pub use surface::*;

fn default_one_f32() -> f32 {
    1.0
}
fn default_true() -> bool {
    true
}

fn default_image_asset_type() -> String {
    "images".to_string()
}

fn default_ui_intent_event() -> String {
    "ui/intent".to_string()
}

fn is_false(value: &bool) -> bool {
    !*value
}

fn is_zero_f64(value: &f64) -> bool {
    *value == 0.0
}

fn default_one_f64() -> f64 {
    1.0
}

fn is_one_f64_ref(value: &f64) -> bool {
    *value == 1.0
}
