//! Encode QuaUI [`UiSurfaceCanvasProjection`] 2D vector draw lists into a [`vello::Scene`].
use std::f64::consts::TAU;

use quaui::canvas::{normalized_arc_sweep_deg, CanvasTransform};
use quaui::{
    UiSurfaceCanvasPaint, UiSurfaceCanvasProjection, UiSurfaceCanvasStroke, UiSurfaceDrawCommand,
    UiSurfaceFillRule, UiSurfaceGradientStopProjection, UiSurfaceLineCap, UiSurfaceLineJoin,
    UiSurfaceNodeRect, UiSurfacePathCommand,
};
use vello::kurbo::{Affine, Arc, BezPath, Cap, Circle, Ellipse, Join, Line, Point, Rect, RoundedRect, Stroke};
use vello::peniko::color::DynamicColor;
use vello::peniko::{Brush, Color, ColorStop, Fill, Gradient};
use vello::Scene;

#[derive(Clone, Copy)]
struct SavedState {
    transform: Affine,
    opacity: f32,
    clip_layers: usize,
}

/// Encode a QuaUI `Canvas` node's vector commands into `scene`, mapped into
/// `content_box` (in logical pixels) and scaled by `scale_factor`.
pub fn append_canvas_to_scene(
    scene: &mut Scene,
    drawing: &UiSurfaceCanvasProjection,
    content_box: UiSurfaceNodeRect,
    scale_factor: f64,
) {
    append_scaled_canvas(scene, drawing, content_box, (scale_factor, scale_factor));
}

/// Standalone textures round each dimension to whole pixels. Fit both edges
/// to that backing size, as paintDomCanvas does, without changing live scenes.
pub(crate) fn append_scaled_canvas(
    scene: &mut Scene,
    drawing: &UiSurfaceCanvasProjection,
    content_box: UiSurfaceNodeRect,
    scale: (f64, f64),
) {
    if ![content_box.width, content_box.height, scale.0, scale.1]
        .into_iter()
        .all(|v| v.is_finite() && v > 0.0)
    {
        return;
    }

    let base_scale = Affine::scale_non_uniform(scale.0, scale.1);
    let content_origin = Affine::translate((content_box.x, content_box.y));
    let vb = CanvasTransform::for_view_box(
        drawing.view_box,
        UiSurfaceNodeRect {
            x: 0.0,
            y: 0.0,
            width: content_box.width,
            height: content_box.height,
        },
    );
    // Vello encodes geometry and transforms separately as f32. Apply the
    // common view-box scale to lengths while they are still f64, as on Web.
    // Keep only the residual axis scaling and translation on the transform.
    let [sx, _, _, sy, tx, ty] = vb.0;
    let unit = 1.0_f64.clamp(sx.min(sy), sx.max(sy));
    let vb_affine = Affine::new([sx / unit, 0., 0., sy / unit, tx, ty]);
    let point = |x: f64, y: f64| (x * unit, y * unit);

    // Clip all vector draw commands to the node's content box, matching DOM canvas behavior.
    let clip_rect = Rect::from_origin_size(
        (content_box.x * scale.0, content_box.y * scale.1),
        (content_box.width * scale.0, content_box.height * scale.1),
    );
    scene.push_clip_layer(Fill::NonZero, Affine::IDENTITY, &clip_rect);

    let mut current_transform = base_scale * content_origin * vb_affine;
    let mut current_opacity = 1.0_f32;
    let mut current_clip_layers = 0usize;
    let mut stack: Vec<SavedState> = Vec::new();

    for cmd in &drawing.commands {
        match cmd {
            UiSurfaceDrawCommand::Rect {
                x,
                y,
                width,
                height,
                radius,
                fill,
                stroke,
                ..
            } => {
                if *width <= 0.0 || *height <= 0.0 {
                    continue;
                }
                let r = radius.clamp(0.0, width.min(*height) * 0.5);
                let rect = Rect::from_origin_size(point(*x, *y), point(*width, *height));
                if r > 0.0 {
                    let shape = RoundedRect::from_rect(rect, r * unit);
                    paint_shape(
                        scene,
                        current_transform,
                        unit,
                        current_opacity,
                        Fill::NonZero,
                        fill.as_ref(),
                        stroke.as_ref(),
                        &shape,
                    );
                } else {
                    paint_shape(
                        scene,
                        current_transform,
                        unit,
                        current_opacity,
                        Fill::NonZero,
                        fill.as_ref(),
                        stroke.as_ref(),
                        &rect,
                    );
                }
            }
            UiSurfaceDrawCommand::Circle {
                cx,
                cy,
                radius,
                fill,
                stroke,
                ..
            } => {
                if *radius <= 0.0 {
                    continue;
                }
                let shape = Circle::new(point(*cx, *cy), *radius * unit);
                paint_shape(
                    scene,
                    current_transform,
                    unit,
                    current_opacity,
                    Fill::NonZero,
                    fill.as_ref(),
                    stroke.as_ref(),
                    &shape,
                );
            }
            UiSurfaceDrawCommand::Ellipse {
                cx,
                cy,
                rx,
                ry,
                rotation_deg,
                fill,
                stroke,
                ..
            } => {
                if *rx <= 0.0 || *ry <= 0.0 {
                    continue;
                }
                let shape =
                    Ellipse::new(point(*cx, *cy), point(*rx, *ry), rotation_deg.to_radians());
                paint_shape(
                    scene,
                    current_transform,
                    unit,
                    current_opacity,
                    Fill::NonZero,
                    fill.as_ref(),
                    stroke.as_ref(),
                    &shape,
                );
            }
            UiSurfaceDrawCommand::Line {
                x1,
                y1,
                x2,
                y2,
                stroke,
                ..
            } => {
                let shape = Line::new(point(*x1, *y1), point(*x2, *y2));
                paint_shape(
                    scene,
                    current_transform,
                    unit,
                    current_opacity,
                    Fill::NonZero,
                    None,
                    Some(stroke),
                    &shape,
                );
            }
            UiSurfaceDrawCommand::Polyline {
                points,
                closed,
                fill,
                stroke,
                fill_rule,
                ..
            } => {
                if points.is_empty() {
                    continue;
                }
                let mut path = BezPath::new();
                path.move_to(point(points[0][0], points[0][1]));
                for &[px, py] in &points[1..] {
                    path.line_to(point(px, py));
                }
                if *closed {
                    path.close_path();
                }
                paint_shape(
                    scene,
                    current_transform,
                    unit,
                    current_opacity,
                    to_fill_rule(*fill_rule),
                    fill.as_ref(),
                    stroke.as_ref(),
                    &path,
                );
            }
            UiSurfaceDrawCommand::Arc {
                cx,
                cy,
                radius,
                inner_radius,
                start_angle_deg,
                end_angle_deg,
                counterclockwise,
                fill,
                stroke,
                ..
            } => {
                if *radius <= 0.0 {
                    continue;
                }
                let path = build_arc_path(
                    *cx * unit,
                    *cy * unit,
                    *radius * unit,
                    inner_radius.clamp(0.0, *radius) * unit,
                    *start_angle_deg,
                    *end_angle_deg,
                    *counterclockwise,
                    fill.is_some(),
                );
                paint_shape(
                    scene,
                    current_transform,
                    unit,
                    current_opacity,
                    Fill::NonZero,
                    fill.as_ref(),
                    stroke.as_ref(),
                    &path,
                );
            }
            UiSurfaceDrawCommand::Path {
                commands,
                fill,
                stroke,
                fill_rule,
                ..
            } => {
                if commands.is_empty() {
                    continue;
                }
                let path = build_bez_path(commands, unit);
                paint_shape(
                    scene,
                    current_transform,
                    unit,
                    current_opacity,
                    to_fill_rule(*fill_rule),
                    fill.as_ref(),
                    stroke.as_ref(),
                    &path,
                );
            }
            UiSurfaceDrawCommand::Text { .. } => {
                // Canvas vector text uses the host's font system (e.g. glyphon or
                // skrifa/parley); hosts that need canvas text can overlay glyphs in
                // the same pass.
            }
            UiSurfaceDrawCommand::Save => {
                stack.push(SavedState {
                    transform: current_transform,
                    opacity: current_opacity,
                    clip_layers: current_clip_layers,
                });
                current_clip_layers = 0;
            }
            UiSurfaceDrawCommand::Restore => {
                // Restoring an empty stack leaves the current clip in place.
                if let Some(prev) = stack.pop() {
                    for _ in 0..current_clip_layers {
                        scene.pop_layer();
                    }
                    current_transform = prev.transform;
                    current_opacity = prev.opacity;
                    current_clip_layers = prev.clip_layers;
                }
            }
            UiSurfaceDrawCommand::Opacity { value } => {
                if value.is_finite() {
                    current_opacity = (current_opacity * value.clamp(0.0, 1.0)).clamp(0.0, 1.0);
                }
            }
            UiSurfaceDrawCommand::Transform { matrix } => {
                let [a, b, c, d, e, f] = *matrix;
                current_transform *= Affine::new([a, b, c, d, e * unit, f * unit]);
            }
            UiSurfaceDrawCommand::ClipRect {
                x,
                y,
                width,
                height,
                radius,
            } => {
                let w = width.max(0.0);
                let h = height.max(0.0);
                let r = radius.clamp(0.0, w.min(h) * 0.5);
                let rect = Rect::from_origin_size(point(*x, *y), point(w, h));
                if r > 0.0 {
                    let shape = RoundedRect::from_rect(rect, r * unit);
                    scene.push_clip_layer(Fill::NonZero, current_transform, &shape);
                } else {
                    scene.push_clip_layer(Fill::NonZero, current_transform, &rect);
                }
                current_clip_layers += 1;
            }
            UiSurfaceDrawCommand::ClipPath {
                commands,
                fill_rule,
            } => {
                let path = build_bez_path(commands, unit);
                scene.push_clip_layer(to_fill_rule(*fill_rule), current_transform, &path);
                current_clip_layers += 1;
            }
        }
    }

    for _ in 0..current_clip_layers {
        scene.pop_layer();
    }
    while let Some(saved) = stack.pop() {
        for _ in 0..saved.clip_layers {
            scene.pop_layer();
        }
    }
    // Pop root content-box clip layer.
    scene.pop_layer();
}

#[allow(clippy::too_many_arguments)]
fn paint_shape(
    scene: &mut Scene,
    transform: Affine,
    unit: f64,
    opacity: f32,
    fill_rule: Fill,
    fill: Option<&UiSurfaceCanvasPaint>,
    stroke: Option<&UiSurfaceCanvasStroke>,
    shape: &impl vello::kurbo::Shape,
) {
    if opacity <= 0.0 {
        return;
    }
    if let Some(fill_paint) = fill {
        if let Some(brush) = to_brush(fill_paint, opacity, unit) {
            scene.fill(fill_rule, transform, &brush, None, shape);
        }
    }
    if let Some(stroke_cfg) = stroke {
        if stroke_cfg.width > 0.0 {
            if let Some(brush) = to_brush(&stroke_cfg.paint, opacity, unit) {
                let s = to_stroke(stroke_cfg, unit);
                scene.stroke(&s, transform, &brush, None, shape);
            }
        }
    }
}

fn to_fill_rule(rule: UiSurfaceFillRule) -> Fill {
    match rule {
        UiSurfaceFillRule::NonZero => Fill::NonZero,
        UiSurfaceFillRule::EvenOdd => Fill::EvenOdd,
    }
}

fn to_stroke(cfg: &UiSurfaceCanvasStroke, unit: f64) -> Stroke {
    let mut stroke = Stroke::new(cfg.width * unit)
        .with_caps(match cfg.cap {
            UiSurfaceLineCap::Butt => Cap::Butt,
            UiSurfaceLineCap::Round => Cap::Round,
            UiSurfaceLineCap::Square => Cap::Square,
        })
        .with_join(match cfg.join {
            UiSurfaceLineJoin::Miter => Join::Miter,
            UiSurfaceLineJoin::Round => Join::Round,
            UiSurfaceLineJoin::Bevel => Join::Bevel,
        })
        .with_miter_limit(cfg.miter_limit.unwrap_or(10.0));
    if !cfg.dash.is_empty() {
        stroke = stroke.with_dashes(cfg.dash_offset * unit, cfg.dash.iter().map(|d| d * unit));
    }
    stroke
}

fn to_stops(stops: &[UiSurfaceGradientStopProjection], opacity: f32) -> Vec<ColorStop> {
    stops
        .iter()
        .map(|stop| {
            let color = parse_css_color(&stop.color)
                .unwrap_or(Color::TRANSPARENT)
                .multiply_alpha(opacity);
            ColorStop {
                offset: stop.position.clamp(0.0, 1.0) as f32,
                color: DynamicColor::from_alpha_color(color),
            }
        })
        .collect()
}

fn to_brush(paint: &UiSurfaceCanvasPaint, opacity: f32, unit: f64) -> Option<Brush> {
    let point = |x: f64, y: f64| (x * unit, y * unit);
    match paint {
        UiSurfaceCanvasPaint::Solid { color } => {
            Some(Brush::Solid(parse_css_color(color)?.multiply_alpha(opacity)))
        }
        UiSurfaceCanvasPaint::LinearGradient {
            x0,
            y0,
            x1,
            y1,
            stops,
        } => {
            if stops.is_empty() {
                return None;
            }
            let stops = to_stops(stops, opacity);
            Some(Brush::Gradient(
                Gradient::new_linear(point(*x0, *y0), point(*x1, *y1)).with_stops(stops.as_slice()),
            ))
        }
        UiSurfaceCanvasPaint::RadialGradient {
            x0,
            y0,
            r0,
            x1,
            y1,
            r1,
            stops,
        } => {
            if stops.is_empty() {
                return None;
            }
            let stops = to_stops(stops, opacity);
            Some(Brush::Gradient(
                Gradient::new_two_point_radial(
                    point(*x0, *y0),
                    (*r0 * unit) as f32,
                    point(*x1, *y1),
                    (*r1 * unit) as f32,
                )
                .with_stops(stops.as_slice()),
            ))
        }
        UiSurfaceCanvasPaint::ConicGradient {
            x,
            y,
            start_angle_deg,
            stops,
        } => {
            if stops.is_empty() {
                return None;
            }
            let stops = to_stops(stops, opacity);
            let start = start_angle_deg.to_radians() as f32;
            Some(Brush::Gradient(
                Gradient::new_sweep(point(*x, *y), start, start + TAU as f32)
                    .with_stops(stops.as_slice()),
            ))
        }
    }
}

fn append_arc_to_path(
    path: &mut BezPath,
    cx: f64,
    cy: f64,
    radius: f64,
    start_angle_rad: f64,
    sweep_rad: f64,
    move_to_start: bool,
) {
    let start = Point::new(
        cx + radius * start_angle_rad.cos(),
        cy + radius * start_angle_rad.sin(),
    );
    if move_to_start {
        path.move_to(start);
    } else {
        path.line_to(start);
    }
    let arc = Arc::new((cx, cy), (radius, radius), start_angle_rad, sweep_rad, 0.0);
    arc.to_cubic_beziers(0.1, |p1, p2, p3| {
        path.curve_to(p1, p2, p3);
    });
}

#[allow(clippy::too_many_arguments)]
fn build_arc_path(
    cx: f64,
    cy: f64,
    radius: f64,
    inner_radius: f64,
    start_angle_deg: f64,
    end_angle_deg: f64,
    counterclockwise: bool,
    is_filled: bool,
) -> BezPath {
    let sweep_deg = normalized_arc_sweep_deg(start_angle_deg, end_angle_deg, counterclockwise);
    let full_circle = sweep_deg.abs() >= 360.0 - 1e-9;
    let start_rad = start_angle_deg.to_radians();
    let sweep_rad = sweep_deg.to_radians();
    let mut path = BezPath::new();

    if inner_radius > 0.0 {
        if full_circle {
            append_arc_to_path(&mut path, cx, cy, radius, 0.0, TAU, true);
            path.close_path();
            append_arc_to_path(&mut path, cx, cy, inner_radius, 0.0, -TAU, true);
            path.close_path();
        } else {
            append_arc_to_path(&mut path, cx, cy, radius, start_rad, sweep_rad, true);
            let end_rad = start_rad + sweep_rad;
            append_arc_to_path(&mut path, cx, cy, inner_radius, end_rad, -sweep_rad, false);
            path.close_path();
        }
    } else if is_filled && !full_circle {
        path.move_to((cx, cy));
        append_arc_to_path(&mut path, cx, cy, radius, start_rad, sweep_rad, false);
        path.close_path();
    } else {
        append_arc_to_path(
            &mut path,
            cx,
            cy,
            radius,
            start_rad,
            if full_circle {
                if counterclockwise { -TAU } else { TAU }
            } else {
                sweep_rad
            },
            true,
        );
        if full_circle {
            path.close_path();
        }
    }
    path
}

fn build_bez_path(commands: &[UiSurfacePathCommand], unit: f64) -> BezPath {
    let point = |x: f64, y: f64| (x * unit, y * unit);
    let mut path = BezPath::new();
    let mut has_subpath = false;
    for cmd in commands {
        match *cmd {
            UiSurfacePathCommand::MoveTo { x, y } => {
                path.move_to(point(x, y));
                has_subpath = true;
            }
            UiSurfacePathCommand::LineTo { x, y } => {
                if !has_subpath {
                    path.move_to(point(x, y));
                    has_subpath = true;
                } else {
                    path.line_to(point(x, y));
                }
            }
            UiSurfacePathCommand::QuadTo { cx, cy, x, y } => {
                if !has_subpath {
                    path.move_to(point(cx, cy));
                    has_subpath = true;
                }
                path.quad_to(point(cx, cy), point(x, y));
            }
            UiSurfacePathCommand::CubicTo {
                c1x,
                c1y,
                c2x,
                c2y,
                x,
                y,
            } => {
                if !has_subpath {
                    path.move_to(point(c1x, c1y));
                    has_subpath = true;
                }
                path.curve_to(point(c1x, c1y), point(c2x, c2y), point(x, y));
            }
            UiSurfacePathCommand::Arc {
                cx,
                cy,
                radius,
                start_angle_deg,
                end_angle_deg,
                counterclockwise,
            } => {
                if radius <= 0.0 {
                    continue;
                }
                let sweep_deg =
                    normalized_arc_sweep_deg(start_angle_deg, end_angle_deg, counterclockwise);
                let sweep_rad = if sweep_deg.abs() >= 360.0 - 1e-9 {
                    if counterclockwise { -TAU } else { TAU }
                } else {
                    sweep_deg.to_radians()
                };
                append_arc_to_path(
                    &mut path,
                    cx * unit,
                    cy * unit,
                    radius * unit,
                    start_angle_deg.to_radians(),
                    sweep_rad,
                    !has_subpath,
                );
                has_subpath = true;
            }
            UiSurfacePathCommand::Close => {
                if has_subpath {
                    path.close_path();
                    has_subpath = false;
                }
            }
        }
    }
    path
}

/// Parse common CSS color strings (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`,
/// `rgb(...)`, `rgba(...)`, `transparent`, and standard named colors).
pub fn parse_css_color(input: &str) -> Option<Color> {
    let input = input.trim();
    let css = if input.eq_ignore_ascii_case("grey") {
        "gray"
    } else {
        input
    };
    let [r, g, b, a] = quaui::paint::parse_color(css)?.map(|v| (v * 255.).round() as u8);
    Some(Color::from_rgba8(r, g, b, a))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_hex_rgb_rgba_and_named_colors() {
        assert_eq!(parse_css_color("#f08"), Some(Color::from_rgba8(255, 0, 136, 255)));
        assert_eq!(parse_css_color("#11223380"), Some(Color::from_rgba8(17, 34, 51, 128)));
        assert_eq!(
            parse_css_color("rgba(56, 189, 248, 0.5)"),
            Some(Color::from_rgba8(56, 189, 248, 128))
        );
        assert_eq!(
            parse_css_color("rgb(255 0 0 / 50%)"),
            Some(Color::from_rgba8(255, 0, 0, 128))
        );
        assert_eq!(parse_css_color("transparent"), Some(Color::TRANSPARENT));
        for name in ["navy", "maroon", "olive", "teal", "grey", "gray"] {
            assert!(parse_css_color(name).is_some(), "{name}");
        }
        assert_eq!(parse_css_color("rgb(NaN 0 0)"), None);
    }
}
