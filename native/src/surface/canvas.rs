use serde::{Deserialize, Serialize};

use crate::common::{FontFamilyProjection, FontWeightProjection};
use crate::{
    default_one_f64, is_false, is_zero_f64, UiSurfaceFontStyleProjection,
    UiSurfaceGradientStopProjection, UiSurfaceNodeRect,
};

/// Declarative 2D vector drawing attached to a [`crate::UiSurfaceNodeKind::Canvas`] node.
///
/// Commands paint in local logical pixels starting at the node's `content_box()`
/// top-left corner, or mapped from `view_box` into `content_box()` when set.
/// Backends clip the vector drawing to `content_box()`, while child UI nodes
/// (such as overlaid labels or tooltips) keep ordinary CSS `overflow` rules.
#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceCanvasProjection {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub view_box: Option<UiSurfaceNodeRect>,
    /// Monotonic cache token for host GPU/texture reuse. Automatically bumped
    /// by [`crate::renderer::PreparedSurface::set_canvas`].
    #[serde(default, skip_serializing_if = "is_zero_u64")]
    pub revision: u64,
    #[serde(default)]
    pub commands: Vec<UiSurfaceDrawCommand>,
}

impl UiSurfaceCanvasProjection {
    pub fn new(commands: Vec<UiSurfaceDrawCommand>) -> Self {
        Self {
            view_box: None,
            revision: 0,
            commands,
        }
    }

    pub fn with_view_box(mut self, view_box: UiSurfaceNodeRect) -> Self {
        self.view_box = Some(view_box);
        self
    }

    pub fn with_revision(mut self, revision: u64) -> Self {
        self.revision = revision;
        self
    }
}

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceLineCap {
    #[default]
    Butt,
    Round,
    Square,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceLineJoin {
    #[default]
    Miter,
    Round,
    Bevel,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum UiSurfaceFillRule {
    #[default]
    NonZero,
    EvenOdd,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceCanvasTextAlign {
    #[default]
    Left,
    Center,
    Right,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceCanvasTextBaseline {
    Top,
    Middle,
    #[default]
    Alphabetic,
    Bottom,
}

/// Fill or stroke paint in canvas coordinate space.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum UiSurfaceCanvasPaint {
    Solid {
        color: String,
    },
    LinearGradient {
        x0: f64,
        y0: f64,
        x1: f64,
        y1: f64,
        stops: Vec<UiSurfaceGradientStopProjection>,
    },
    RadialGradient {
        x0: f64,
        y0: f64,
        r0: f64,
        x1: f64,
        y1: f64,
        r1: f64,
        stops: Vec<UiSurfaceGradientStopProjection>,
    },
    ConicGradient {
        x: f64,
        y: f64,
        #[serde(default, skip_serializing_if = "is_zero_f64")]
        start_angle_deg: f64,
        stops: Vec<UiSurfaceGradientStopProjection>,
    },
}

impl UiSurfaceCanvasPaint {
    pub fn solid(color: impl Into<String>) -> Self {
        Self::Solid {
            color: color.into(),
        }
    }

    pub fn linear_gradient(
        x0: f64,
        y0: f64,
        x1: f64,
        y1: f64,
        stops: Vec<UiSurfaceGradientStopProjection>,
    ) -> Self {
        Self::LinearGradient {
            x0,
            y0,
            x1,
            y1,
            stops,
        }
    }

    pub fn radial_gradient(
        x0: f64,
        y0: f64,
        r0: f64,
        x1: f64,
        y1: f64,
        r1: f64,
        stops: Vec<UiSurfaceGradientStopProjection>,
    ) -> Self {
        Self::RadialGradient {
            x0,
            y0,
            r0,
            x1,
            y1,
            r1,
            stops,
        }
    }

    pub fn conic_gradient(
        x: f64,
        y: f64,
        start_angle_deg: f64,
        stops: Vec<UiSurfaceGradientStopProjection>,
    ) -> Self {
        Self::ConicGradient {
            x,
            y,
            start_angle_deg,
            stops,
        }
    }
}

impl From<&str> for UiSurfaceCanvasPaint {
    fn from(color: &str) -> Self {
        Self::solid(color)
    }
}

impl From<String> for UiSurfaceCanvasPaint {
    fn from(color: String) -> Self {
        Self::solid(color)
    }
}

/// Stroke configuration for a vector primitive.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceCanvasStroke {
    pub paint: UiSurfaceCanvasPaint,
    #[serde(default = "default_one_f64")]
    pub width: f64,
    #[serde(default, skip_serializing_if = "is_default_line_cap")]
    pub cap: UiSurfaceLineCap,
    #[serde(default, skip_serializing_if = "is_default_line_join")]
    pub join: UiSurfaceLineJoin,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub miter_limit: Option<f64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub dash: Vec<f64>,
    #[serde(default, skip_serializing_if = "is_zero_f64")]
    pub dash_offset: f64,
}

impl UiSurfaceCanvasStroke {
    pub fn new(paint: impl Into<UiSurfaceCanvasPaint>, width: f64) -> Self {
        Self {
            paint: paint.into(),
            width,
            cap: UiSurfaceLineCap::Butt,
            join: UiSurfaceLineJoin::Miter,
            miter_limit: None,
            dash: Vec::new(),
            dash_offset: 0.0,
        }
    }

    pub fn cap(mut self, cap: UiSurfaceLineCap) -> Self {
        self.cap = cap;
        self
    }

    pub fn join(mut self, join: UiSurfaceLineJoin) -> Self {
        self.join = join;
        self
    }

    pub fn miter_limit(mut self, limit: f64) -> Self {
        self.miter_limit = Some(limit);
        self
    }

    pub fn dash(mut self, pattern: impl Into<Vec<f64>>) -> Self {
        self.dash = pattern.into();
        self
    }

    pub fn dash_offset(mut self, offset: f64) -> Self {
        self.dash_offset = offset;
        self
    }
}

/// Path segment in canvas coordinates. Angles are in degrees clockwise from +X
/// (0° is 3 o'clock, 90° is 6 o'clock, -90° is 12 o'clock).
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(
    tag = "op",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum UiSurfacePathCommand {
    MoveTo {
        x: f64,
        y: f64,
    },
    LineTo {
        x: f64,
        y: f64,
    },
    QuadTo {
        cx: f64,
        cy: f64,
        x: f64,
        y: f64,
    },
    CubicTo {
        c1x: f64,
        c1y: f64,
        c2x: f64,
        c2y: f64,
        x: f64,
        y: f64,
    },
    Arc {
        cx: f64,
        cy: f64,
        radius: f64,
        start_angle_deg: f64,
        end_angle_deg: f64,
        #[serde(default, skip_serializing_if = "is_false")]
        counterclockwise: bool,
    },
    Close,
}

/// A single 2D vector draw or graphics-state command inside a `Canvas` node.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum UiSurfaceDrawCommand {
    Rect {
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        #[serde(default, skip_serializing_if = "is_zero_f64")]
        radius: f64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fill: Option<UiSurfaceCanvasPaint>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        stroke: Option<UiSurfaceCanvasStroke>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        hit_id: Option<String>,
    },
    Circle {
        cx: f64,
        cy: f64,
        radius: f64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fill: Option<UiSurfaceCanvasPaint>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        stroke: Option<UiSurfaceCanvasStroke>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        hit_id: Option<String>,
    },
    Ellipse {
        cx: f64,
        cy: f64,
        rx: f64,
        ry: f64,
        #[serde(default, skip_serializing_if = "is_zero_f64")]
        rotation_deg: f64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fill: Option<UiSurfaceCanvasPaint>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        stroke: Option<UiSurfaceCanvasStroke>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        hit_id: Option<String>,
    },
    Line {
        x1: f64,
        y1: f64,
        x2: f64,
        y2: f64,
        stroke: UiSurfaceCanvasStroke,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        hit_id: Option<String>,
    },
    Polyline {
        points: Vec<[f64; 2]>,
        #[serde(default, skip_serializing_if = "is_false")]
        closed: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fill: Option<UiSurfaceCanvasPaint>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        stroke: Option<UiSurfaceCanvasStroke>,
        #[serde(default, skip_serializing_if = "is_default_fill_rule")]
        fill_rule: UiSurfaceFillRule,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        hit_id: Option<String>,
    },
    /// A circular arc, pie wedge (`inner_radius == 0` with fill), or annular
    /// donut sector (`inner_radius > 0`). Angles are in degrees clockwise from +X.
    Arc {
        cx: f64,
        cy: f64,
        radius: f64,
        #[serde(default, skip_serializing_if = "is_zero_f64")]
        inner_radius: f64,
        start_angle_deg: f64,
        end_angle_deg: f64,
        #[serde(default, skip_serializing_if = "is_false")]
        counterclockwise: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fill: Option<UiSurfaceCanvasPaint>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        stroke: Option<UiSurfaceCanvasStroke>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        hit_id: Option<String>,
    },
    Path {
        commands: Vec<UiSurfacePathCommand>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fill: Option<UiSurfaceCanvasPaint>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        stroke: Option<UiSurfaceCanvasStroke>,
        #[serde(default, skip_serializing_if = "is_default_fill_rule")]
        fill_rule: UiSurfaceFillRule,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        hit_id: Option<String>,
    },
    Text {
        x: f64,
        y: f64,
        text: String,
        color: String,
        #[serde(default = "default_canvas_font_size")]
        font_size: f64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        font_family: Option<FontFamilyProjection>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        font_weight: Option<FontWeightProjection>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        font_style: Option<UiSurfaceFontStyleProjection>,
        #[serde(default, skip_serializing_if = "is_default_text_align")]
        align: UiSurfaceCanvasTextAlign,
        #[serde(default, skip_serializing_if = "is_default_text_baseline")]
        baseline: UiSurfaceCanvasTextBaseline,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        max_width: Option<f64>,
    },
    Save,
    Restore,
    Opacity {
        value: f32,
    },
    /// 2D affine matrix `[a, b, c, d, e, f]` composed onto the current transform
    /// (`x' = a*x + c*y + e`, `y' = b*x + d*y + f`), matching Canvas2D `transform`.
    Transform {
        matrix: [f64; 6],
    },
    ClipRect {
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        #[serde(default, skip_serializing_if = "is_zero_f64")]
        radius: f64,
    },
    ClipPath {
        commands: Vec<UiSurfacePathCommand>,
        #[serde(default, skip_serializing_if = "is_default_fill_rule")]
        fill_rule: UiSurfaceFillRule,
    },
}

fn is_zero_u64(value: &u64) -> bool {
    *value == 0
}

fn is_default_line_cap(value: &UiSurfaceLineCap) -> bool {
    *value == UiSurfaceLineCap::Butt
}

fn is_default_line_join(value: &UiSurfaceLineJoin) -> bool {
    *value == UiSurfaceLineJoin::Miter
}

fn is_default_fill_rule(value: &UiSurfaceFillRule) -> bool {
    *value == UiSurfaceFillRule::NonZero
}

fn is_default_text_align(value: &UiSurfaceCanvasTextAlign) -> bool {
    *value == UiSurfaceCanvasTextAlign::Left
}

fn is_default_text_baseline(value: &UiSurfaceCanvasTextBaseline) -> bool {
    *value == UiSurfaceCanvasTextBaseline::Alphabetic
}

fn default_canvas_font_size() -> f64 {
    14.0
}
