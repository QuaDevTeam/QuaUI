//! Pure-math geometry, bounds, curve flattening and hit testing for [`UiSurfaceCanvasProjection`].
//! Mirrors `src/compiler/shared/canvas.ts` so Rust and TypeScript backends agree.
use std::f64::consts::PI;

use crate::{
    UiSurfaceCanvasProjection, UiSurfaceDrawCommand, UiSurfaceFillRule, UiSurfaceNodeRect,
    UiSurfacePathCommand,
};

/// 2D affine matrix `[a, b, c, d, e, f]` matching HTML Canvas2D and SVG:
/// `x' = a * x + c * y + e`, `y' = b * x + d * y + f`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct CanvasTransform(pub [f64; 6]);

impl Default for CanvasTransform {
    fn default() -> Self {
        Self::IDENTITY
    }
}

impl CanvasTransform {
    pub const IDENTITY: Self = Self([1.0, 0.0, 0.0, 1.0, 0.0, 0.0]);

    pub fn from_matrix(matrix: [f64; 6]) -> Self {
        Self(matrix)
    }

    pub fn translate(tx: f64, ty: f64) -> Self {
        Self([1.0, 0.0, 0.0, 1.0, tx, ty])
    }

    pub fn scale(sx: f64, sy: f64) -> Self {
        Self([sx, 0.0, 0.0, sy, 0.0, 0.0])
    }

    pub fn rotate_deg(degrees: f64) -> Self {
        let rad = degrees.to_radians();
        let (sin, cos) = rad.sin_cos();
        Self([cos, sin, -sin, cos, 0.0, 0.0])
    }

    /// Map `view_box` into `content` box's local `[0..width, 0..height]` space.
    pub fn for_view_box(view_box: Option<UiSurfaceNodeRect>, content: UiSurfaceNodeRect) -> Self {
        let Some(vb) = view_box else {
            return Self::IDENTITY;
        };
        if !vb.width.is_finite()
            || !vb.height.is_finite()
            || vb.width <= 0.0
            || vb.height <= 0.0
            || content.width <= 0.0
            || content.height <= 0.0
        {
            return Self::IDENTITY;
        }
        let sx = content.width / vb.width;
        let sy = content.height / vb.height;
        Self([sx, 0.0, 0.0, sy, -vb.x * sx, -vb.y * sy])
    }

    pub fn then(self, rhs: Self) -> Self {
        let [a1, b1, c1, d1, e1, f1] = self.0;
        let [a2, b2, c2, d2, e2, f2] = rhs.0;
        Self([
            a1 * a2 + c1 * b2,
            b1 * a2 + d1 * b2,
            a1 * c2 + c1 * d2,
            b1 * c2 + d1 * d2,
            a1 * e2 + c1 * f2 + e1,
            b1 * e2 + d1 * f2 + f1,
        ])
    }

    pub fn apply(self, x: f64, y: f64) -> (f64, f64) {
        let [a, b, c, d, e, f] = self.0;
        (a * x + c * y + e, b * x + d * y + f)
    }

    pub fn invert(self) -> Option<Self> {
        let [a, b, c, d, e, f] = self.0;
        // Normalize each column so that a large view box cannot underflow
        // the determinant of an otherwise invertible scale.
        let sx = a.abs().max(b.abs());
        let sy = c.abs().max(d.abs());
        if sx == 0.0 || sy == 0.0 {
            return None;
        }
        let (ax, bx, cy, dy) = (a / sx, b / sx, c / sy, d / sy);
        let det = ax * dy - bx * cy;
        if !det.is_finite() || det == 0.0 {
            return None;
        }
        let (ia, ib) = (dy / det / sx, -bx / det / sy);
        let (ic, id) = (-cy / det / sx, ax / det / sy);
        let inverse = [ia, ib, ic, id, -(ia * e + ic * f), -(ib * e + id * f)];
        inverse
            .iter()
            .all(|v| v.is_finite())
            .then_some(Self(inverse))
    }

    /// Cap extra hit tolerance in logical pixels using the largest singular
    /// value (maximum stretch), including shear and unequal scales.
    fn stroke_half_width(self, width: f64, minimum: f64) -> f64 {
        if width >= 2.0 * minimum {
            return width / 2.0;
        }
        let [a, b, c, d, _, _] = self.0;
        let stretch = (a + d).hypot(b - c) / 2.0 + (a - d).hypot(b + c) / 2.0;
        (width / 2.0).max(minimum / stretch.max(1.0))
    }
}

/// Flattened subpath of line segments.
#[derive(Clone, Debug)]
pub struct FlattenedSubpath {
    pub points: Vec<[f64; 2]>,
    pub closed: bool,
}

/// Flatten vector path commands into piecewise-linear subpaths for hit testing,
/// bounds estimation, or simple host tessellation.
pub fn flatten_path(commands: &[UiSurfacePathCommand]) -> Vec<FlattenedSubpath> {
    let mut subpaths: Vec<FlattenedSubpath> = Vec::new();
    let mut current: Option<FlattenedSubpath> = None;
    let mut pen = [0.0f64, 0.0f64];

    for cmd in commands {
        match *cmd {
            UiSurfacePathCommand::MoveTo { x, y } => {
                if let Some(sub) = current.take() {
                    if !sub.points.is_empty() {
                        subpaths.push(sub);
                    }
                }
                pen = [x, y];
                current = Some(FlattenedSubpath {
                    points: vec![pen],
                    closed: false,
                });
            }
            UiSurfacePathCommand::LineTo { x, y } => {
                let sub = current.get_or_insert_with(|| FlattenedSubpath {
                    points: vec![pen],
                    closed: false,
                });
                pen = [x, y];
                sub.points.push(pen);
            }
            UiSurfacePathCommand::QuadTo { cx, cy, x, y } => {
                let sub = current.get_or_insert_with(|| FlattenedSubpath {
                    points: vec![pen],
                    closed: false,
                });
                let [x0, y0] = pen;
                const STEPS: usize = 16;
                for i in 1..=STEPS {
                    let t = i as f64 / STEPS as f64;
                    let mt = 1.0 - t;
                    let px = mt * mt * x0 + 2.0 * mt * t * cx + t * t * x;
                    let py = mt * mt * y0 + 2.0 * mt * t * cy + t * t * y;
                    sub.points.push([px, py]);
                }
                pen = [x, y];
            }
            UiSurfacePathCommand::CubicTo {
                c1x,
                c1y,
                c2x,
                c2y,
                x,
                y,
            } => {
                let sub = current.get_or_insert_with(|| FlattenedSubpath {
                    points: vec![pen],
                    closed: false,
                });
                let [x0, y0] = pen;
                const STEPS: usize = 24;
                for i in 1..=STEPS {
                    let t = i as f64 / STEPS as f64;
                    let mt = 1.0 - t;
                    let px = mt * mt * mt * x0
                        + 3.0 * mt * mt * t * c1x
                        + 3.0 * mt * t * t * c2x
                        + t * t * t * x;
                    let py = mt * mt * mt * y0
                        + 3.0 * mt * mt * t * c1y
                        + 3.0 * mt * t * t * c2y
                        + t * t * t * y;
                    sub.points.push([px, py]);
                }
                pen = [x, y];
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
                let sweep = normalized_arc_sweep_deg(start_angle_deg, end_angle_deg, counterclockwise);
                let steps = ((sweep.abs() / 10.0).ceil() as usize).clamp(4, 144);
                let sub = current.get_or_insert_with(|| FlattenedSubpath {
                    points: Vec::new(),
                    closed: false,
                });
                for i in 0..=steps {
                    let angle = (start_angle_deg + sweep * (i as f64 / steps as f64)).to_radians();
                    let pt = [cx + radius * angle.cos(), cy + radius * angle.sin()];
                    if i == 0 && sub.points.last() == Some(&pt) {
                        continue;
                    }
                    sub.points.push(pt);
                    pen = pt;
                }
            }
            UiSurfacePathCommand::Close => {
                if let Some(mut sub) = current.take() {
                    if let Some(&first) = sub.points.first() {
                        pen = first;
                    }
                    sub.closed = true;
                    if !sub.points.is_empty() {
                        subpaths.push(sub);
                    }
                }
            }
        }
    }
    if let Some(sub) = current {
        if !sub.points.is_empty() {
            subpaths.push(sub);
        }
    }
    subpaths
}

/// Signed angular sweep in degrees matching Canvas2D `ctx.arc` semantics:
/// clockwise sweeps positive, counterclockwise sweeps negative, clamped to ±360°.
pub fn normalized_arc_sweep_deg(start_deg: f64, end_deg: f64, counterclockwise: bool) -> f64 {
    let raw = end_deg - start_deg;
    if raw == 0.0 {
        return 0.0;
    }
    if !counterclockwise {
        if raw >= 360.0 {
            360.0
        } else if raw > 0.0 {
            raw
        } else {
            let rem = raw.rem_euclid(360.0);
            if rem == 0.0 {
                360.0
            } else {
                rem
            }
        }
    } else if raw <= -360.0 {
        -360.0
    } else if raw < 0.0 {
        raw
    } else {
        let rem = (-raw).rem_euclid(360.0);
        if rem == 0.0 {
            -360.0
        } else {
            -rem
        }
    }
}

/// Compute a conservative axis-aligned bounding box of all draw commands in
/// content-box-local logical pixels (applying `view_box` and state transforms).
pub fn canvas_bounds(
    canvas: &UiSurfaceCanvasProjection,
    content: UiSurfaceNodeRect,
) -> Option<UiSurfaceNodeRect> {
    let mut min_x = f64::INFINITY;
    let mut min_y = f64::INFINITY;
    let mut max_x = f64::NEG_INFINITY;
    let mut max_y = f64::NEG_INFINITY;

    let mut include = |x: f64, y: f64, pad: f64| {
        if x.is_finite() && y.is_finite() {
            min_x = min_x.min(x - pad);
            min_y = min_y.min(y - pad);
            max_x = max_x.max(x + pad);
            max_y = max_y.max(y + pad);
        }
    };

    let mut transform = CanvasTransform::for_view_box(canvas.view_box, content);
    let mut stack: Vec<CanvasTransform> = Vec::new();

    for cmd in &canvas.commands {
        // A single transformed diagonal can lose one axis of the stroke
        // padding. Project all four corners about the transformed point.
        let mut include_stroke = |px, py, pad: f64| {
            let (x, y) = transform.apply(px, py);
            let [a, b, c, d, _, _] = transform.0;
            let dx = (a * pad).abs() + (c * pad).abs();
            let dy = (b * pad).abs() + (d * pad).abs();
            include(x - dx, y - dy, 0.0);
            include(x + dx, y + dy, 0.0);
        };
        match cmd {
            UiSurfaceDrawCommand::Save => stack.push(transform),
            UiSurfaceDrawCommand::Restore => {
                if let Some(prev) = stack.pop() {
                    transform = prev;
                }
            }
            UiSurfaceDrawCommand::Transform { matrix } => {
                transform = transform.then(CanvasTransform(*matrix));
            }
            UiSurfaceDrawCommand::Rect {
                x,
                y,
                width,
                height,
                stroke,
                ..
            } => {
                let pad = stroke.as_ref().map_or(0.0, |s| s.width.max(0.0) * 0.5);
                for (px, py) in [
                    (*x - pad, *y - pad),
                    (*x + *width + pad, *y - pad),
                    (*x + *width + pad, *y + *height + pad),
                    (*x - pad, *y + *height + pad),
                ] {
                    let (tx, ty) = transform.apply(px, py);
                    include(tx, ty, 0.0);
                }
            }
            UiSurfaceDrawCommand::Circle {
                cx,
                cy,
                radius,
                stroke,
                ..
            } => {
                let r = radius.max(0.0) + stroke.as_ref().map_or(0.0, |s| s.width.max(0.0) * 0.5);
                for (px, py) in [
                    (*cx - r, *cy - r),
                    (*cx + r, *cy - r),
                    (*cx + r, *cy + r),
                    (*cx - r, *cy + r),
                ] {
                    let (tx, ty) = transform.apply(px, py);
                    include(tx, ty, 0.0);
                }
            }
            UiSurfaceDrawCommand::Ellipse {
                cx,
                cy,
                rx,
                ry,
                stroke,
                ..
            } => {
                let pad = stroke.as_ref().map_or(0.0, |s| s.width.max(0.0) * 0.5);
                let r = rx.abs().max(ry.abs()) + pad;
                for (px, py) in [
                    (*cx - r, *cy - r),
                    (*cx + r, *cy - r),
                    (*cx + r, *cy + r),
                    (*cx - r, *cy + r),
                ] {
                    let (tx, ty) = transform.apply(px, py);
                    include(tx, ty, 0.0);
                }
            }
            UiSurfaceDrawCommand::Line {
                x1,
                y1,
                x2,
                y2,
                stroke,
                ..
            } => {
                let pad = stroke.width.max(0.0) * 0.5;
                include_stroke(*x1, *y1, pad);
                include_stroke(*x2, *y2, pad);
            }
            UiSurfaceDrawCommand::Polyline { points, stroke, .. } => {
                let pad = stroke.as_ref().map_or(0.0, |s| s.width.max(0.0) * 0.5);
                for &[px, py] in points {
                    include_stroke(px, py, pad);
                }
            }
            UiSurfaceDrawCommand::Arc {
                cx,
                cy,
                radius,
                stroke,
                ..
            } => {
                let r = radius.max(0.0) + stroke.as_ref().map_or(0.0, |s| s.width.max(0.0) * 0.5);
                for (px, py) in [
                    (*cx - r, *cy - r),
                    (*cx + r, *cy - r),
                    (*cx + r, *cy + r),
                    (*cx - r, *cy + r),
                ] {
                    let (tx, ty) = transform.apply(px, py);
                    include(tx, ty, 0.0);
                }
            }
            UiSurfaceDrawCommand::Path {
                commands, stroke, ..
            } => {
                let pad = stroke.as_ref().map_or(0.0, |s| s.width.max(0.0) * 0.5);
                for sub in flatten_path(commands) {
                    for [px, py] in sub.points {
                        include_stroke(px, py, pad);
                    }
                }
            }
            UiSurfaceDrawCommand::Text {
                x, y, font_size, ..
            } => {
                let (tx, ty) = transform.apply(*x, *y);
                include(tx, ty, font_size.max(0.0));
            }
            UiSurfaceDrawCommand::Opacity { .. }
            | UiSurfaceDrawCommand::ClipRect { .. }
            | UiSurfaceDrawCommand::ClipPath { .. } => {}
        }
    }

    if min_x <= max_x && min_y <= max_y {
        Some(UiSurfaceNodeRect {
            x: min_x,
            y: min_y,
            width: (max_x - min_x).max(0.0),
            height: (max_y - min_y).max(0.0),
        })
    } else {
        None
    }
}

#[derive(Clone)]
enum ActiveClip<'a> {
    Rect {
        transform: CanvasTransform,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        radius: f64,
    },
    Path {
        transform: CanvasTransform,
        commands: &'a [UiSurfacePathCommand],
        fill_rule: UiSurfaceFillRule,
    },
}

/// Hit-test a point in stage coordinates against a `Canvas` node's vector
/// commands that carry `hit_id`. Respects `content_box` clipping, `view_box`,
/// `Save`/`Restore`, `Transform`, `ClipRect`, `ClipPath`, and reverse paint order.
pub fn hit_test<'a>(
    canvas: &'a UiSurfaceCanvasProjection,
    content_box: UiSurfaceNodeRect,
    stage_x: f64,
    stage_y: f64,
) -> Option<&'a str> {
    let local_x = stage_x - content_box.x;
    let local_y = stage_y - content_box.y;
    if local_x < 0.0
        || local_y < 0.0
        || local_x > content_box.width
        || local_y > content_box.height
    {
        return None;
    }
    hit_test_local(canvas, content_box, local_x, local_y)
}

/// Hit-test a point already in content-box-local coordinates `(0..width, 0..height)`.
pub fn hit_test_local<'a>(
    canvas: &'a UiSurfaceCanvasProjection,
    content_box: UiSurfaceNodeRect,
    local_x: f64,
    local_y: f64,
) -> Option<&'a str> {
    struct Candidate<'a> {
        hit_id: &'a str,
        cmd: &'a UiSurfaceDrawCommand,
        transform: CanvasTransform,
        clips: Vec<ActiveClip<'a>>,
    }

    let mut transform = CanvasTransform::for_view_box(canvas.view_box, content_box);
    let mut clips: Vec<ActiveClip<'a>> = Vec::new();
    let mut state_stack: Vec<(CanvasTransform, usize)> = Vec::new();
    let mut candidates: Vec<Candidate<'a>> = Vec::new();

    for cmd in &canvas.commands {
        match cmd {
            UiSurfaceDrawCommand::Save => {
                state_stack.push((transform, clips.len()));
            }
            UiSurfaceDrawCommand::Restore => {
                if let Some((prev_tf, prev_clips)) = state_stack.pop() {
                    transform = prev_tf;
                    clips.truncate(prev_clips);
                }
            }
            UiSurfaceDrawCommand::Transform { matrix } => {
                transform = transform.then(CanvasTransform(*matrix));
            }
            UiSurfaceDrawCommand::ClipRect {
                x,
                y,
                width,
                height,
                radius,
            } => {
                clips.push(ActiveClip::Rect {
                    transform,
                    x: *x,
                    y: *y,
                    width: *width,
                    height: *height,
                    radius: *radius,
                });
            }
            UiSurfaceDrawCommand::ClipPath {
                commands,
                fill_rule,
            } => {
                clips.push(ActiveClip::Path {
                    transform,
                    commands,
                    fill_rule: *fill_rule,
                });
            }
            _ => {
                if let Some(hit_id) = command_hit_id(cmd) {
                    candidates.push(Candidate {
                        hit_id,
                        cmd,
                        transform,
                        clips: clips.clone(),
                    });
                }
            }
        }
    }

    for candidate in candidates.into_iter().rev() {
        if !passes_clips(&candidate.clips, local_x, local_y) {
            continue;
        }
        let Some(inv) = candidate.transform.invert() else {
            continue;
        };
        let (px, py) = inv.apply(local_x, local_y);
        if command_contains_point(candidate.cmd, px, py, candidate.transform) {
            return Some(candidate.hit_id);
        }
    }
    None
}

fn command_hit_id(cmd: &UiSurfaceDrawCommand) -> Option<&str> {
    match cmd {
        UiSurfaceDrawCommand::Rect { hit_id, .. }
        | UiSurfaceDrawCommand::Circle { hit_id, .. }
        | UiSurfaceDrawCommand::Ellipse { hit_id, .. }
        | UiSurfaceDrawCommand::Line { hit_id, .. }
        | UiSurfaceDrawCommand::Polyline { hit_id, .. }
        | UiSurfaceDrawCommand::Arc { hit_id, .. }
        | UiSurfaceDrawCommand::Path { hit_id, .. } => hit_id.as_deref(),
        _ => None,
    }
}

fn passes_clips(clips: &[ActiveClip<'_>], local_x: f64, local_y: f64) -> bool {
    for clip in clips {
        match clip {
            ActiveClip::Rect {
                transform,
                x,
                y,
                width,
                height,
                radius,
            } => {
                if *width <= 0.0 || *height <= 0.0 {
                    return false;
                }
                let Some(inv) = transform.invert() else {
                    return false;
                };
                let (px, py) = inv.apply(local_x, local_y);
                if rounded_rect_sdf(px, py, *x, *y, *width, *height, *radius) > 0.0 {
                    return false;
                }
            }
            ActiveClip::Path {
                transform,
                commands,
                fill_rule,
            } => {
                let Some(inv) = transform.invert() else {
                    return false;
                };
                let (px, py) = inv.apply(local_x, local_y);
                let subpaths = flatten_path(commands);
                if !subpaths_contain_point(&subpaths, px, py, *fill_rule) {
                    return false;
                }
            }
        }
    }
    true
}

fn command_contains_point(
    cmd: &UiSurfaceDrawCommand,
    px: f64,
    py: f64,
    transform: CanvasTransform,
) -> bool {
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
                return false;
            }
            let d = rounded_rect_sdf(px, py, *x, *y, *width, *height, *radius);
            if fill.is_some() && d <= 0.0 {
                return true;
            }
            if let Some(stroke) = stroke.as_ref().filter(|s| s.width > 0.0) {
                let half = transform.stroke_half_width(stroke.width, 0.5);
                if d.abs() <= half {
                    return true;
                }
            }
            false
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
                return false;
            }
            let dist = (px - cx).hypot(py - cy);
            if fill.is_some() && dist <= *radius {
                return true;
            }
            if let Some(stroke) = stroke.as_ref().filter(|s| s.width > 0.0) {
                let half = transform.stroke_half_width(stroke.width, 0.5);
                if (dist - *radius).abs() <= half {
                    return true;
                }
            }
            false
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
                return false;
            }
            let rad = -rotation_deg.to_radians();
            let (sin, cos) = rad.sin_cos();
            let dx = px - cx;
            let dy = py - cy;
            let lx = dx * cos - dy * sin;
            let ly = dx * sin + dy * cos;
            let norm = (lx / rx).hypot(ly / ry);
            if fill.is_some() && norm <= 1.0 {
                return true;
            }
            if let Some(stroke) = stroke.as_ref().filter(|s| s.width > 0.0) {
                let half = transform.stroke_half_width(stroke.width, 0.5);
                let outer = (lx / (rx + half)).hypot(ly / (ry + half));
                let inner_rx = (rx - half).max(0.0);
                let inner_ry = (ry - half).max(0.0);
                let inside_inner = inner_rx > 0.0
                    && inner_ry > 0.0
                    && (lx / inner_rx).hypot(ly / inner_ry) < 1.0;
                if outer <= 1.0 && !inside_inner {
                    return true;
                }
            }
            false
        }
        UiSurfaceDrawCommand::Line {
            x1,
            y1,
            x2,
            y2,
            stroke,
            ..
        } => {
            if stroke.width <= 0.0 {
                return false;
            }
            let half = transform.stroke_half_width(stroke.width, 1.0);
            point_segment_distance(px, py, *x1, *y1, *x2, *y2) <= half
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
                return false;
            }
            let sub = FlattenedSubpath {
                points: points.clone(),
                closed: *closed || fill.is_some(),
            };
            if fill.is_some() && subpaths_contain_point(std::slice::from_ref(&sub), px, py, *fill_rule)
            {
                return true;
            }
            if let Some(stroke) = stroke.as_ref().filter(|s| s.width > 0.0) {
                let half = transform.stroke_half_width(stroke.width, 1.0);
                if min_polyline_distance(points, *closed, px, py) <= half {
                    return true;
                }
            }
            false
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
                return false;
            }
            let inner = inner_radius.clamp(0.0, *radius);
            let sweep = normalized_arc_sweep_deg(*start_angle_deg, *end_angle_deg, *counterclockwise);
            let full_circle = sweep.abs() >= 360.0 - 1e-9;
            let dx = px - cx;
            let dy = py - cy;
            let dist = dx.hypot(dy);
            let angle_deg = dy.atan2(dx) * 180.0 / PI;
            let in_angle = full_circle || angle_in_sweep(angle_deg, *start_angle_deg, sweep);

            if fill.is_some() && in_angle && dist >= inner && dist <= *radius {
                return true;
            }
            if let Some(stroke) = stroke.as_ref().filter(|s| s.width > 0.0) {
                let half = transform.stroke_half_width(stroke.width, 1.0);
                if in_angle && (dist - *radius).abs() <= half {
                    return true;
                }
                if inner > 0.0 && in_angle && (dist - inner).abs() <= half {
                    return true;
                }
                if !full_circle && (fill.is_some() || inner > 0.0) {
                    for edge_deg in [*start_angle_deg, *start_angle_deg + sweep] {
                        let rad = edge_deg.to_radians();
                        let (s, c) = rad.sin_cos();
                        if point_segment_distance(
                            px,
                            py,
                            cx + inner * c,
                            cy + inner * s,
                            cx + radius * c,
                            cy + radius * s,
                        ) <= half
                        {
                            return true;
                        }
                    }
                } else if !full_circle {
                    // Open arc endpoints.
                    for edge_deg in [*start_angle_deg, *start_angle_deg + sweep] {
                        let rad = edge_deg.to_radians();
                        let (s, c) = rad.sin_cos();
                        if (px - (cx + radius * c)).hypot(py - (cy + radius * s)) <= half {
                            return true;
                        }
                    }
                }
            }
            false
        }
        UiSurfaceDrawCommand::Path {
            commands,
            fill,
            stroke,
            fill_rule,
            ..
        } => {
            let subpaths = flatten_path(commands);
            if fill.is_some() && subpaths_contain_point(&subpaths, px, py, *fill_rule) {
                return true;
            }
            if let Some(stroke) = stroke.as_ref().filter(|s| s.width > 0.0) {
                let half = transform.stroke_half_width(stroke.width, 1.0);
                for sub in &subpaths {
                    if min_polyline_distance(&sub.points, sub.closed, px, py) <= half {
                        return true;
                    }
                }
            }
            false
        }
        _ => false,
    }
}

fn rounded_rect_sdf(px: f64, py: f64, x: f64, y: f64, w: f64, h: f64, radius: f64) -> f64 {
    let half_w = w * 0.5;
    let half_h = h * 0.5;
    let r = radius.clamp(0.0, half_w.min(half_h));
    let qx = (px - (x + half_w)).abs() - (half_w - r);
    let qy = (py - (y + half_h)).abs() - (half_h - r);
    qx.max(0.0).hypot(qy.max(0.0)) + qx.max(qy).min(0.0) - r
}

fn point_segment_distance(px: f64, py: f64, x1: f64, y1: f64, x2: f64, y2: f64) -> f64 {
    let dx = x2 - x1;
    let dy = y2 - y1;
    let length = dx.hypot(dy);
    if length == 0.0 {
        return (px - x1).hypot(py - y1);
    }
    let along = (px - x1) * (dx / length) + (py - y1) * (dy / length);
    let t = (along / length).clamp(0.0, 1.0);
    (px - (x1 + t * dx)).hypot(py - (y1 + t * dy))
}

fn min_polyline_distance(points: &[[f64; 2]], closed: bool, px: f64, py: f64) -> f64 {
    if points.is_empty() {
        return f64::INFINITY;
    }
    if points.len() == 1 {
        return (px - points[0][0]).hypot(py - points[0][1]);
    }
    let mut best = f64::INFINITY;
    for pair in points.windows(2) {
        best = best.min(point_segment_distance(
            px, py, pair[0][0], pair[0][1], pair[1][0], pair[1][1],
        ));
    }
    if closed && points.len() >= 2 {
        let first = points[0];
        let last = points[points.len() - 1];
        best = best.min(point_segment_distance(
            px, py, last[0], last[1], first[0], first[1],
        ));
    }
    best
}

fn angle_in_sweep(angle_deg: f64, start_deg: f64, sweep_deg: f64) -> bool {
    if sweep_deg >= 0.0 {
        let delta = (angle_deg - start_deg).rem_euclid(360.0);
        delta <= sweep_deg + 1e-9
    } else {
        let delta = (start_deg - angle_deg).rem_euclid(360.0);
        delta <= (-sweep_deg) + 1e-9
    }
}

fn subpaths_contain_point(
    subpaths: &[FlattenedSubpath],
    px: f64,
    py: f64,
    rule: UiSurfaceFillRule,
) -> bool {
    match rule {
        UiSurfaceFillRule::EvenOdd => {
            let mut inside = false;
            for sub in subpaths {
                let pts = &sub.points;
                if pts.len() < 3 {
                    continue;
                }
                let mut j = pts.len() - 1;
                for i in 0..pts.len() {
                    let [xi, yi] = pts[i];
                    let [xj, yj] = pts[j];
                    let intersects = ((yi > py) != (yj > py))
                        && (px < (xj - xi) * (py - yi) / (yj - yi) + xi);
                    if intersects {
                        inside = !inside;
                    }
                    j = i;
                }
            }
            inside
        }
        UiSurfaceFillRule::NonZero => {
            let mut winding = 0i32;
            for sub in subpaths {
                let pts = &sub.points;
                if pts.len() < 3 {
                    continue;
                }
                let mut j = pts.len() - 1;
                for i in 0..pts.len() {
                    let [x1, y1] = pts[j];
                    let [x2, y2] = pts[i];
                    if y1 <= py {
                        if y2 > py && cross(x1, y1, x2, y2, px, py) > 0.0 {
                            winding += 1;
                        }
                    } else if y2 <= py && cross(x1, y1, x2, y2, px, py) < 0.0 {
                        winding -= 1;
                    }
                    j = i;
                }
            }
            winding != 0
        }
    }
}

fn cross(x1: f64, y1: f64, x2: f64, y2: f64, px: f64, py: f64) -> f64 {
    (x2 - x1) * (py - y1) - (px - x1) * (y2 - y1)
}
