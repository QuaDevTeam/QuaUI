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
    pub use crate::author::{dialog, drawer, popup, DrawerSide, Overlay};
    pub use crate::author::{list, list_item, virtual_list, ListWindow};
    pub use crate::author::{
        audio, auto, black, button, canvas, checkbox, class, column, div, embed, file_picker, fr,
        grid, image, label, max_content, min_content, minmax, panel, progress, px, radio, relative, rgb, rgba,
        row, scroll, span, keyframes, table, table_cell, table_row, text, text_area, text_field, transparent,
        video, white, CanvasBuilder,
        CanvasText, Class, Color, Element, GridTrack, IntoContent, IntoElement, LayoutError, PathBuilder,
        StateStyle, Styled, Transformable, Animatable, Animation, Keyframe, Keyframes,
    };
    pub use crate::author::{
        backdrop, divider, layer, range, rich_text, safe_area, select, slider, spacer, stack,
        switch,
    };
    pub use crate::text::{EstimatedText, TextLayout, TextMeasure, TextSize};
    pub use crate::{
        action, Actions, ImageLoading, KeyModifiers, LayerShader, Surface,
        UiIntentProjection as Intent, UiSurfaceAnimationFill as AnimationFill,
        UiSurfaceBackgroundRepeatProjection as BackgroundRepeat,
        UiSurfaceCursor as Cursor, UiSurfaceDragProjection as Drag,
        UiSurfaceCanvasPaint as CanvasPaint, UiSurfaceCanvasProjection as CanvasDrawing,
        UiSurfaceCanvasStroke as CanvasStroke, UiSurfaceCanvasTextAlign as CanvasTextAlign,
        UiSurfaceCanvasTextBaseline as CanvasTextBaseline, UiSurfaceDrawCommand as DrawCommand,
        UiSurfaceEvent as Event, UiSurfaceFillRule as FillRule, UiSurfaceLineCap as LineCap,
        UiSurfaceLineJoin as LineJoin, UiSurfaceObjectFitProjection as ObjectFit,
        UiSurfacePathCommand as PathCommand, UiSurfaceResolvedStyle as Paint,
        UiSurfaceSortProjection as Sort, UiSurfaceStepPosition as StepPosition,
        UiSurfaceTextFieldType as InputType, UiSurfaceTransitionEasingProjection as Easing,
        UiSurfaceTransitionPropertyProjection as TransitionProperty,
    };
}
pub mod canvas;
mod common;
pub mod controls;
pub mod focus;
mod intent;
pub mod lifecycle;
pub mod motion;
pub mod page;
pub mod paint;
pub mod pointer;
pub mod renderer;
mod space;
#[cfg(feature = "wgpu")]
pub mod shader_pipeline;
pub mod window;

/// Maximum number of float elements carried in [`LayerShader::data`].
pub const MAX_LAYER_SHADER_DATA_LEN: usize = 65_536;

/// Single-input shader over an isolated, premultiplied RGBA subtree.
#[derive(Clone, Debug, Default, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct LayerShader {
    pub wgsl: String,
    #[serde(default)]
    pub progress: f32,
    #[serde(default)]
    pub params: [f32; 4],
    /// Optional read-only float buffer bound to WGSL `quaData` (`dataLen()`,
    /// `readData(i)`, `sampleData(t)`). Empty when unused.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub data: Vec<f32>,
}

impl LayerShader {
    pub fn new(wgsl: impl Into<String>) -> Self {
        Self {
            wgsl: wgsl.into(),
            progress: 0.0,
            params: [0.0; 4],
            data: Vec::new(),
        }
    }

    pub fn with_progress(mut self, progress: f32) -> Self {
        self.progress = progress;
        self
    }

    pub fn with_params(mut self, params: [f32; 4]) -> Self {
        self.params = params;
        self
    }

    pub fn with_data(mut self, data: impl Into<Vec<f32>>) -> Self {
        self.data = data.into();
        self
    }
}
pub mod query;
pub mod stacking;
pub mod text;
mod text_layout;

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
pub use space::{scrolled_view, sticky_shift};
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
