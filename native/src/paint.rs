use crate::{
    UiSurfaceBorderStyleProjection, UiSurfaceControlProjection as Control, UiSurfaceNodeProjection,
    UiSurfaceNodeRect as Rect, UiSurfaceResolvedStyle,
};

/// The mark a base control paints over its box, in stage coordinates. Every
/// backend draws the same geometry in the node's `color`, so a checkbox or
/// radio is styled like any other box and padding sizes its mark. Mirrors
/// `nativeUiSurfaceIndicator` in TypeScript.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Indicator {
    /// A checked checkbox: a polyline with round caps and joins.
    Check {
        points: [(f64, f64); 3],
        stroke_width: f64,
    },
    /// An indeterminate checkbox: a bar with fully rounded ends.
    Dash(Rect),
    /// A checked radio: a circle inscribed in this square.
    Dot(Rect),
    /// A progress fill from the start edge of the content box.
    Fill { rect: Rect, radius: f64 },
}

/// Check-mark vertices in a unit square centered in the content box.
pub const CHECK_MARK_POINTS: [(f64, f64); 3] = [(0.18, 0.52), (0.42, 0.74), (0.82, 0.28)];
/// Stroke width of the check and height of the dash, as a fraction of the square.
pub const MARK_STROKE: f64 = 0.14;

/// The mark for a checkbox, radio or progress node painted at `bounds` with
/// `style`, which may be an interaction state's variant.
pub fn indicator(
    node: &UiSurfaceNodeProjection,
    bounds: Rect,
    style: &UiSurfaceResolvedStyle,
) -> Option<Indicator> {
    let border = |side: Option<f64>| {
        if style.border_style == Some(UiSurfaceBorderStyleProjection::None) {
            0.0
        } else {
            side.or(style.border_width).unwrap_or(0.0)
        }
    };
    let padding = style.padding.unwrap_or_default();
    let content = bounds
        .inset(
            border(style.border_left_width),
            border(style.border_top_width),
            border(style.border_right_width),
            border(style.border_bottom_width),
        )
        .inset(padding.left, padding.top, padding.right, padding.bottom);
    let side = content.width.min(content.height);
    let square = Rect {
        x: content.x + (content.width - side) / 2.0,
        y: content.y + (content.height - side) / 2.0,
        width: side,
        height: side,
    };
    let stroke = (side * MARK_STROKE).max(1.5);
    match node.control.as_ref()? {
        Control::Progress {
            value: Some(value),
            max,
        } if *max > 0.0 => Some(Indicator::Fill {
            rect: Rect {
                width: content.width * (value / max).clamp(0.0, 1.0),
                ..content
            },
            radius: (style.border_radius.unwrap_or(0.0) - border(None))
                .max(0.0)
                .min(content.height / 2.0),
        }),
        _ if side <= 0.0 => None,
        Control::Radio { checked: true, .. } => Some(Indicator::Dot(square)),
        Control::Checkbox {
            indeterminate: true,
            ..
        } => {
            let width = side * 0.64;
            Some(Indicator::Dash(Rect {
                x: square.x + (side - width) / 2.0,
                y: square.y + (side - stroke) / 2.0,
                width,
                height: stroke,
            }))
        }
        Control::Checkbox { checked: true, .. } => Some(Indicator::Check {
            points: CHECK_MARK_POINTS.map(|(x, y)| (square.x + x * side, square.y + y * side)),
            stroke_width: stroke,
        }),
        _ => None,
    }
}

pub const MAX_NATIVE_UI_STYLE_LOGICAL_VALUE: f64 = 1_000_000.0;

pub fn is_safe_native_ui_style_logical_value(value: f64) -> bool {
    value.is_finite() && (0.0..=MAX_NATIVE_UI_STYLE_LOGICAL_VALUE).contains(&value)
}

/// Returns `(brightness, saturation, contrast, grayscale, sepia, hue_rotate_radians, invert)`.
/// All values are clamped to sensible CSS ranges.
pub fn resolve_image_filter(style: &UiSurfaceResolvedStyle) -> (f64, f64, f64, f64, f64, f64, f64) {
    style
        .filter
        .map(|filter| {
            (
                filter.brightness.clamp(0.0, 8.0),
                filter.saturate.clamp(0.0, 8.0),
                filter.contrast.clamp(0.0, 8.0),
                filter.grayscale.clamp(0.0, 1.0),
                filter.sepia.clamp(0.0, 1.0),
                filter.hue_rotate.to_radians(),
                filter.invert.clamp(0.0, 1.0),
            )
        })
        .unwrap_or((1.0, 1.0, 1.0, 0.0, 0.0, 0.0, 0.0))
}

/// Collapses the four corners to the single radius the GPU params currently
/// carry. Per-corner radii are preserved by [`resolve_corner_radii`]; until the
/// shader consumes them, the largest corner keeps rounded shapes from silently
/// squaring off. `fallback` applies only when no radius is specified at all.
pub fn resolve_border_radius(style: &UiSurfaceResolvedStyle, fallback: f64) -> f64 {
    corner_radii_with_base(
        style,
        resolve_positive_number(style.border_radius, fallback),
    )
    .into_iter()
    .fold(f64::NEG_INFINITY, f64::max)
}

/// Returns `[top_left, top_right, bottom_right, bottom_left]` in logical
/// pixels. Each corner falls back to `border-radius`, then `0.0`.
pub fn resolve_corner_radii(style: &UiSurfaceResolvedStyle) -> [f64; 4] {
    corner_radii_with_base(style, resolve_positive_number(style.border_radius, 0.0))
}

/// Resolves the CSS `rotate()` angle applied to a node's draw quad.
///
/// The value arrives from untrusted projection JSON, so non-finite angles are
/// dropped rather than forwarded to vertex math. Finite angles are wrapped into
/// `-360.0..360.0` so a runaway animated value cannot grow without bound.
pub fn resolve_rotate_deg(style: &UiSurfaceResolvedStyle) -> f64 {
    style
        .rotate_deg
        .filter(|degrees| degrees.is_finite())
        .map(|degrees| degrees % 360.0)
        .unwrap_or(0.0)
}

fn corner_radii_with_base(style: &UiSurfaceResolvedStyle, base: f64) -> [f64; 4] {
    [
        resolve_positive_number(style.border_top_left_radius, base),
        resolve_positive_number(style.border_top_right_radius, base),
        resolve_positive_number(style.border_bottom_right_radius, base),
        resolve_positive_number(style.border_bottom_left_radius, base),
    ]
}

pub fn resolve_border_width(style: &UiSurfaceResolvedStyle, fallback: f64) -> f64 {
    if matches!(
        style.border_style,
        Some(UiSurfaceBorderStyleProjection::None)
    ) {
        return 0.0;
    }

    resolve_positive_number(style.border_width, fallback)
}

pub fn resolve_font_size(style: &UiSurfaceResolvedStyle, fallback: f64) -> f64 {
    resolve_positive_number(style.font_size, fallback)
}

pub fn resolve_letter_spacing(style: &UiSurfaceResolvedStyle) -> f64 {
    style
        .letter_spacing
        .filter(|number| {
            number.is_finite()
                && (-MAX_NATIVE_UI_STYLE_LOGICAL_VALUE..=MAX_NATIVE_UI_STYLE_LOGICAL_VALUE)
                    .contains(number)
        })
        .unwrap_or(0.0)
}

pub fn resolve_line_height(style: &UiSurfaceResolvedStyle, fallback: f64) -> f64 {
    resolve_positive_number(style.line_height, fallback)
}

pub fn resolve_positive_number(value: Option<f64>, fallback: f64) -> f64 {
    value
        .filter(|number| is_safe_native_ui_style_logical_value(*number))
        .unwrap_or(fallback)
}

#[cfg(test)]
mod corner_and_rotation_tests {
    use super::*;

    fn style() -> UiSurfaceResolvedStyle {
        UiSurfaceResolvedStyle::default()
    }

    #[test]
    fn corner_radii_fall_back_to_uniform_border_radius() {
        let mut style = style();
        style.border_radius = Some(12.0);
        assert_eq!(resolve_corner_radii(&style), [12.0, 12.0, 12.0, 12.0]);
        assert_eq!(resolve_border_radius(&style, 0.0), 12.0);
    }

    #[test]
    fn per_corner_radii_override_uniform_in_css_order() {
        let mut style = style();
        style.border_radius = Some(4.0);
        style.border_top_left_radius = Some(1.0);
        style.border_top_right_radius = Some(2.0);
        style.border_bottom_right_radius = Some(3.0);
        style.border_bottom_left_radius = Some(8.0);
        // `[top_left, top_right, bottom_right, bottom_left]`.
        assert_eq!(resolve_corner_radii(&style), [1.0, 2.0, 3.0, 8.0]);
        // The collapsed GPU value keeps the largest corner so a rounded shape
        // does not silently square off before the shader reads all four.
        assert_eq!(resolve_border_radius(&style, 0.0), 8.0);
    }

    #[test]
    fn unspecified_radius_uses_caller_fallback() {
        assert_eq!(resolve_border_radius(&style(), 9.0), 9.0);
        assert_eq!(resolve_corner_radii(&style()), [0.0, 0.0, 0.0, 0.0]);
    }

    #[test]
    fn a_single_corner_leaves_the_others_square() {
        let mut style = style();
        style.border_top_left_radius = Some(6.0);
        assert_eq!(resolve_corner_radii(&style), [6.0, 0.0, 0.0, 0.0]);
    }

    #[test]
    fn rotation_normalizes_and_rejects_unsafe_values() {
        let mut style = style();
        assert_eq!(resolve_rotate_deg(&style), 0.0);

        style.rotate_deg = Some(30.0);
        assert_eq!(resolve_rotate_deg(&style), 30.0);

        style.rotate_deg = Some(-45.0);
        assert_eq!(resolve_rotate_deg(&style), -45.0);

        // Wraps into a single turn rather than accumulating unbounded spin.
        style.rotate_deg = Some(450.0);
        assert_eq!(resolve_rotate_deg(&style), 90.0);

        for unsafe_value in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            style.rotate_deg = Some(unsafe_value);
            assert_eq!(resolve_rotate_deg(&style), 0.0);
        }
    }
}
