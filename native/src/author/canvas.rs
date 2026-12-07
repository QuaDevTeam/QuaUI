//! Pure-Rust authoring builders for `Canvas` nodes and 2D vector draw lists.
use super::{Color, Element, Kind};
use crate::common::{FontFamilyProjection, FontWeightProjection};
use crate::{
    UiSurfaceCanvasPaint, UiSurfaceCanvasProjection, UiSurfaceCanvasStroke,
    UiSurfaceCanvasTextAlign, UiSurfaceCanvasTextBaseline, UiSurfaceDrawCommand,
    UiSurfaceFillRule, UiSurfaceFontStyleProjection, UiSurfaceNodeRect, UiSurfacePathCommand,
};

impl From<Color> for UiSurfaceCanvasPaint {
    fn from(color: Color) -> Self {
        Self::solid(color)
    }
}

/// A 2D vector canvas surface, as TSX `<Canvas>`. Drawing commands paint inside
/// the node's `content_box()` (or mapped from [`Element::view_box`]) and clip
/// to it, while child UI nodes overlay above it like ordinary children.
pub fn canvas() -> Element {
    let mut element = Element::new(Kind::Canvas);
    element.node.canvas = Some(UiSurfaceCanvasProjection::default());
    element
}

/// Fluent builder for [`UiSurfacePathCommand`] sequences.
#[derive(Clone, Debug, Default)]
pub struct PathBuilder {
    commands: Vec<UiSurfacePathCommand>,
}

impl PathBuilder {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn move_to(&mut self, x: f64, y: f64) -> &mut Self {
        self.commands.push(UiSurfacePathCommand::MoveTo { x, y });
        self
    }

    pub fn line_to(&mut self, x: f64, y: f64) -> &mut Self {
        self.commands.push(UiSurfacePathCommand::LineTo { x, y });
        self
    }

    pub fn quad_to(&mut self, cx: f64, cy: f64, x: f64, y: f64) -> &mut Self {
        self.commands
            .push(UiSurfacePathCommand::QuadTo { cx, cy, x, y });
        self
    }

    pub fn cubic_to(
        &mut self,
        c1x: f64,
        c1y: f64,
        c2x: f64,
        c2y: f64,
        x: f64,
        y: f64,
    ) -> &mut Self {
        self.commands.push(UiSurfacePathCommand::CubicTo {
            c1x,
            c1y,
            c2x,
            c2y,
            x,
            y,
        });
        self
    }

    pub fn arc(
        &mut self,
        cx: f64,
        cy: f64,
        radius: f64,
        start_angle_deg: f64,
        end_angle_deg: f64,
        counterclockwise: bool,
    ) -> &mut Self {
        self.commands.push(UiSurfacePathCommand::Arc {
            cx,
            cy,
            radius,
            start_angle_deg,
            end_angle_deg,
            counterclockwise,
        });
        self
    }

    pub fn close(&mut self) -> &mut Self {
        self.commands.push(UiSurfacePathCommand::Close);
        self
    }

    pub fn build(self) -> Vec<UiSurfacePathCommand> {
        self.commands
    }
}

/// Style options for a vector text command drawn on a [`CanvasBuilder`].
#[derive(Clone, Debug)]
pub struct CanvasText {
    pub color: String,
    pub font_size: f64,
    pub font_family: Option<FontFamilyProjection>,
    pub font_weight: Option<FontWeightProjection>,
    pub font_style: Option<UiSurfaceFontStyleProjection>,
    pub align: UiSurfaceCanvasTextAlign,
    pub baseline: UiSurfaceCanvasTextBaseline,
    pub max_width: Option<f64>,
}

impl Default for CanvasText {
    fn default() -> Self {
        Self {
            color: "#ffffff".into(),
            font_size: 14.0,
            font_family: None,
            font_weight: None,
            font_style: None,
            align: UiSurfaceCanvasTextAlign::Left,
            baseline: UiSurfaceCanvasTextBaseline::Alphabetic,
            max_width: None,
        }
    }
}

impl CanvasText {
    pub fn new(color: impl Into<String>, font_size: f64) -> Self {
        Self {
            color: color.into(),
            font_size,
            ..Self::default()
        }
    }

    pub fn family(mut self, families: impl Into<FontFamilyProjection>) -> Self {
        self.font_family = Some(families.into());
        self
    }

    pub fn weight(mut self, weight: FontWeightProjection) -> Self {
        self.font_weight = Some(weight);
        self
    }

    pub fn italic(mut self) -> Self {
        self.font_style = Some(UiSurfaceFontStyleProjection::Italic);
        self
    }

    pub fn align(mut self, align: UiSurfaceCanvasTextAlign) -> Self {
        self.align = align;
        self
    }

    pub fn baseline(mut self, baseline: UiSurfaceCanvasTextBaseline) -> Self {
        self.baseline = baseline;
        self
    }

    pub fn max_width(mut self, max_width: f64) -> Self {
        self.max_width = Some(max_width);
        self
    }
}

/// Fluent builder for [`UiSurfaceCanvasProjection`] command lists, usable both
/// during authoring (`.draw(|c| ...)`) and retained updates
/// (`PreparedSurface::update_canvas`).
#[derive(Clone, Debug, Default)]
pub struct CanvasBuilder {
    projection: UiSurfaceCanvasProjection,
}

impl CanvasBuilder {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn view_box(&mut self, x: f64, y: f64, width: f64, height: f64) -> &mut Self {
        self.projection.view_box = Some(UiSurfaceNodeRect {
            x,
            y,
            width,
            height,
        });
        self
    }

    pub fn revision(&mut self, revision: u64) -> &mut Self {
        self.projection.revision = revision;
        self
    }

    pub fn command(&mut self, cmd: UiSurfaceDrawCommand) -> &mut Self {
        self.projection.commands.push(cmd);
        self
    }

    pub fn fill_rect(
        &mut self,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        fill: impl Into<UiSurfaceCanvasPaint>,
    ) -> &mut Self {
        self.rect(x, y, width, height, 0.0, Some(fill.into()), None)
    }

    pub fn stroke_rect(
        &mut self,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        stroke: UiSurfaceCanvasStroke,
    ) -> &mut Self {
        self.rect(x, y, width, height, 0.0, None, Some(stroke))
    }

    #[allow(clippy::too_many_arguments)]
    pub fn rect(
        &mut self,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        radius: f64,
        fill: Option<UiSurfaceCanvasPaint>,
        stroke: Option<UiSurfaceCanvasStroke>,
    ) -> &mut Self {
        self.command(UiSurfaceDrawCommand::Rect {
            x,
            y,
            width,
            height,
            radius,
            fill,
            stroke,
            hit_id: None,
        })
    }

    pub fn fill_circle(
        &mut self,
        cx: f64,
        cy: f64,
        radius: f64,
        fill: impl Into<UiSurfaceCanvasPaint>,
    ) -> &mut Self {
        self.circle(cx, cy, radius, Some(fill.into()), None)
    }

    pub fn stroke_circle(
        &mut self,
        cx: f64,
        cy: f64,
        radius: f64,
        stroke: UiSurfaceCanvasStroke,
    ) -> &mut Self {
        self.circle(cx, cy, radius, None, Some(stroke))
    }

    pub fn circle(
        &mut self,
        cx: f64,
        cy: f64,
        radius: f64,
        fill: Option<UiSurfaceCanvasPaint>,
        stroke: Option<UiSurfaceCanvasStroke>,
    ) -> &mut Self {
        self.command(UiSurfaceDrawCommand::Circle {
            cx,
            cy,
            radius,
            fill,
            stroke,
            hit_id: None,
        })
    }

    #[allow(clippy::too_many_arguments)]
    pub fn ellipse(
        &mut self,
        cx: f64,
        cy: f64,
        rx: f64,
        ry: f64,
        rotation_deg: f64,
        fill: Option<UiSurfaceCanvasPaint>,
        stroke: Option<UiSurfaceCanvasStroke>,
    ) -> &mut Self {
        self.command(UiSurfaceDrawCommand::Ellipse {
            cx,
            cy,
            rx,
            ry,
            rotation_deg,
            fill,
            stroke,
            hit_id: None,
        })
    }

    pub fn line(
        &mut self,
        x1: f64,
        y1: f64,
        x2: f64,
        y2: f64,
        stroke: UiSurfaceCanvasStroke,
    ) -> &mut Self {
        self.command(UiSurfaceDrawCommand::Line {
            x1,
            y1,
            x2,
            y2,
            stroke,
            hit_id: None,
        })
    }

    pub fn polyline(
        &mut self,
        points: impl Into<Vec<[f64; 2]>>,
        stroke: UiSurfaceCanvasStroke,
    ) -> &mut Self {
        self.command(UiSurfaceDrawCommand::Polyline {
            points: points.into(),
            closed: false,
            fill: None,
            stroke: Some(stroke),
            fill_rule: UiSurfaceFillRule::NonZero,
            hit_id: None,
        })
    }

    pub fn polygon(
        &mut self,
        points: impl Into<Vec<[f64; 2]>>,
        fill: Option<UiSurfaceCanvasPaint>,
        stroke: Option<UiSurfaceCanvasStroke>,
    ) -> &mut Self {
        self.command(UiSurfaceDrawCommand::Polyline {
            points: points.into(),
            closed: true,
            fill,
            stroke,
            fill_rule: UiSurfaceFillRule::NonZero,
            hit_id: None,
        })
    }

    #[allow(clippy::too_many_arguments)]
    pub fn arc(
        &mut self,
        cx: f64,
        cy: f64,
        radius: f64,
        inner_radius: f64,
        start_angle_deg: f64,
        end_angle_deg: f64,
        counterclockwise: bool,
        fill: Option<UiSurfaceCanvasPaint>,
        stroke: Option<UiSurfaceCanvasStroke>,
    ) -> &mut Self {
        self.command(UiSurfaceDrawCommand::Arc {
            cx,
            cy,
            radius,
            inner_radius,
            start_angle_deg,
            end_angle_deg,
            counterclockwise,
            fill,
            stroke,
            hit_id: None,
        })
    }

    pub fn path(
        &mut self,
        build: impl FnOnce(&mut PathBuilder),
        fill: Option<UiSurfaceCanvasPaint>,
        stroke: Option<UiSurfaceCanvasStroke>,
    ) -> &mut Self {
        self.path_with_rule(build, fill, stroke, UiSurfaceFillRule::NonZero)
    }

    pub fn path_with_rule(
        &mut self,
        build: impl FnOnce(&mut PathBuilder),
        fill: Option<UiSurfaceCanvasPaint>,
        stroke: Option<UiSurfaceCanvasStroke>,
        fill_rule: UiSurfaceFillRule,
    ) -> &mut Self {
        let mut path = PathBuilder::new();
        build(&mut path);
        self.command(UiSurfaceDrawCommand::Path {
            commands: path.build(),
            fill,
            stroke,
            fill_rule,
            hit_id: None,
        })
    }

    pub fn text(&mut self, x: f64, y: f64, text: impl Into<String>, style: CanvasText) -> &mut Self {
        self.command(UiSurfaceDrawCommand::Text {
            x,
            y,
            text: text.into(),
            color: style.color,
            font_size: style.font_size,
            font_family: style.font_family,
            font_weight: style.font_weight,
            font_style: style.font_style,
            align: style.align,
            baseline: style.baseline,
            max_width: style.max_width,
        })
    }

    pub fn save(&mut self) -> &mut Self {
        self.command(UiSurfaceDrawCommand::Save)
    }

    pub fn restore(&mut self) -> &mut Self {
        self.command(UiSurfaceDrawCommand::Restore)
    }

    pub fn opacity(&mut self, value: f32) -> &mut Self {
        self.command(UiSurfaceDrawCommand::Opacity {
            value: value.clamp(0.0, 1.0),
        })
    }

    pub fn transform(&mut self, matrix: [f64; 6]) -> &mut Self {
        self.command(UiSurfaceDrawCommand::Transform { matrix })
    }

    pub fn translate(&mut self, tx: f64, ty: f64) -> &mut Self {
        self.transform([1.0, 0.0, 0.0, 1.0, tx, ty])
    }

    pub fn scale(&mut self, sx: f64, sy: f64) -> &mut Self {
        self.transform([sx, 0.0, 0.0, sy, 0.0, 0.0])
    }

    pub fn rotate(&mut self, degrees: f64) -> &mut Self {
        let (sin, cos) = degrees.to_radians().sin_cos();
        self.transform([cos, sin, -sin, cos, 0.0, 0.0])
    }

    pub fn clip_rect(&mut self, x: f64, y: f64, width: f64, height: f64) -> &mut Self {
        self.clip_rounded_rect(x, y, width, height, 0.0)
    }

    pub fn clip_rounded_rect(
        &mut self,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        radius: f64,
    ) -> &mut Self {
        self.command(UiSurfaceDrawCommand::ClipRect {
            x,
            y,
            width,
            height,
            radius,
        })
    }

    pub fn clip_path(
        &mut self,
        build: impl FnOnce(&mut PathBuilder),
        fill_rule: UiSurfaceFillRule,
    ) -> &mut Self {
        let mut path = PathBuilder::new();
        build(&mut path);
        self.command(UiSurfaceDrawCommand::ClipPath {
            commands: path.build(),
            fill_rule,
        })
    }

    /// Attach a `hit_id` to the most recently emitted shape command.
    pub fn hit(&mut self, id: impl Into<String>) -> &mut Self {
        if let Some(last) = self.projection.commands.last_mut() {
            let slot = match last {
                UiSurfaceDrawCommand::Rect { hit_id, .. }
                | UiSurfaceDrawCommand::Circle { hit_id, .. }
                | UiSurfaceDrawCommand::Ellipse { hit_id, .. }
                | UiSurfaceDrawCommand::Line { hit_id, .. }
                | UiSurfaceDrawCommand::Polyline { hit_id, .. }
                | UiSurfaceDrawCommand::Arc { hit_id, .. }
                | UiSurfaceDrawCommand::Path { hit_id, .. } => Some(hit_id),
                _ => None,
            };
            if let Some(slot) = slot {
                *slot = Some(id.into());
            }
        }
        self
    }

    pub fn build(self) -> UiSurfaceCanvasProjection {
        self.projection
    }
}

/// Canvas authoring modifiers on [`Element`].
impl Element {
    /// Append vector draw commands to a [`canvas`] element.
    pub fn draw(mut self, draw: impl FnOnce(&mut CanvasBuilder)) -> Self {
        let mut builder = CanvasBuilder {
            projection: self.node.canvas.take().unwrap_or_default(),
        };
        draw(&mut builder);
        self.node.canvas = Some(builder.build());
        self
    }

    /// Replace the element's compiled canvas drawing payload.
    pub fn canvas_drawing(mut self, drawing: UiSurfaceCanvasProjection) -> Self {
        self.node.canvas = Some(drawing);
        self
    }

    /// Map canvas draw coordinates from `view_box` into the node's content box.
    pub fn view_box(mut self, x: f64, y: f64, width: f64, height: f64) -> Self {
        self.node
            .canvas
            .get_or_insert_with(UiSurfaceCanvasProjection::default)
            .view_box = Some(UiSurfaceNodeRect {
            x,
            y,
            width,
            height,
        });
        self
    }

    /// Set the initial cache revision token on a [`canvas`] element.
    pub fn canvas_revision(mut self, revision: u64) -> Self {
        self.node
            .canvas
            .get_or_insert_with(UiSurfaceCanvasProjection::default)
            .revision = revision;
        self
    }
}
