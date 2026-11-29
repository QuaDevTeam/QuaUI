//! Serializable QuaUI surface trees and native paint calculations.
pub mod author;
/// Construct a surface entirely in Rust. Dimensions use logical pixels.
///
/// ```
/// use quaui::prelude::*;
///
/// let surface = row("tools")
///     .gap(8.0)
///     .child(button("save", "Save").size(96.0, 44.0).on_click("save"))
///     .child(button("close", "Close").size(96.0, 44.0).on_click("close"))
///     .compile(240.0, 64.0)?;
/// assert_eq!(surface.root.unwrap().children[1].bounds.x, 104.0);
/// # Ok::<(), LayoutError>(())
/// ```
pub mod prelude {
    pub use crate::author::{
        audio, button, column, div, grid, image, panel, row, text, video, Element, LayoutError,
    };
    pub use crate::{
        action, Actions, Surface, UiIntentProjection as Intent, UiSurfaceResolvedStyle as Paint,
    };
}
mod common;
mod intent;
pub mod paint;
pub mod renderer;
#[cfg(feature = "wgpu")]
pub mod shader_pipeline;

/// Single-input shader over an isolated, premultiplied RGBA subtree.
#[derive(Clone, Debug, Default, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct LayerShader {
    pub wgsl: String,
    #[serde(default)]
    pub progress: f32,
    #[serde(default)]
    pub params: [f32; 4],
}
pub mod stacking;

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
