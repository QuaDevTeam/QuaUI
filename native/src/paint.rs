use crate::{
    UiSurfaceBackgroundPositionProjection, UiSurfaceBackgroundRepeatProjection,
    UiSurfaceBorderStyleProjection, UiSurfaceControlProjection as Control, UiSurfaceFilterFunction,
    UiSurfaceNodeProjection, UiSurfaceNodeRect as Rect, UiSurfaceObjectFitProjection,
    UiSurfaceResolvedStyle,
};

/// The mark a base control paints over its box, in the coordinates of its
/// children's `bounds`. With stage bounds and a
/// [`magnified`](UiSurfaceResolvedStyle::magnified) style, it is in stage
/// coordinates. Every backend draws the same geometry in the node's `color`, so a checkbox or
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
    // Marks are laid out before `scale`, so a scaled box gets a scaled mark.
    let scale = style.painted_scale();
    let content = bounds
        .unscaled(scale)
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
        } if value.is_finite() && max.is_finite() && *max > 0.0 => Some(Indicator::Fill {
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

/// Resolved placement for a foreground or background image inside a node's
/// local coordinates (`0, 0` at the node's border-box top-left, before its
/// `scale`). Mirrors `sceneMediaBox` in TypeScript so raster and SVG hosts
/// agree on `object-fit` and `object-position`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct MediaBox {
    /// Clip rectangle in node-local logical pixels (`padding_box` for
    /// backgrounds, `content_box` for foreground media).
    pub clip: Rect,
    /// The image, or the tile the others are placed from, in node-local
    /// logical pixels.
    pub rect: Rect,
    /// Whether a background needs more tiles beside `rect` to cover `clip`.
    pub repeat_x: bool,
    pub repeat_y: bool,
}

impl MediaBox {
    /// Place an image of a known natural size in `clip`. [`media_box`] reads
    /// the arguments from a node, with CSS defaults.
    ///
    /// `repeat` is `None` for foreground media, which is never tiled.
    fn place(
        clip: Rect,
        intrinsic_width: f64,
        intrinsic_height: f64,
        fit: UiSurfaceObjectFitProjection,
        position: UiSurfaceBackgroundPositionProjection,
        repeat: Option<UiSurfaceBackgroundRepeatProjection>,
    ) -> Self {
        if fit == UiSurfaceObjectFitProjection::Fill
            || !intrinsic_width.is_finite()
            || !intrinsic_height.is_finite()
            || intrinsic_width <= 0.0
            || intrinsic_height <= 0.0
        {
            return MediaBox {
                clip,
                rect: clip,
                repeat_x: false,
                repeat_y: false,
            };
        }
        let contain = (clip.width / intrinsic_width).min(clip.height / intrinsic_height);
        let scale = match fit {
            UiSurfaceObjectFitProjection::Cover => {
                (clip.width / intrinsic_width).max(clip.height / intrinsic_height)
            }
            UiSurfaceObjectFitProjection::None => 1.0,
            UiSurfaceObjectFitProjection::ScaleDown => contain.min(1.0),
            UiSurfaceObjectFitProjection::Contain | UiSurfaceObjectFitProjection::Fill => contain,
        };
        let drawn_w = intrinsic_width * scale;
        let drawn_h = intrinsic_height * scale;
        let rect = Rect {
            x: clip.x + (clip.width - drawn_w) * position.x,
            y: clip.y + (clip.height - drawn_h) * position.y,
            width: drawn_w,
            height: drawn_h,
        };
        use UiSurfaceBackgroundRepeatProjection as Repeat;
        let uncovered = |start: f64, size: f64, clip: f64, clip_size: f64| {
            size > 0.0
                && (start > clip + TILE_SLACK || start + size < clip + clip_size - TILE_SLACK)
        };
        MediaBox {
            clip,
            rect,
            repeat_x: matches!(repeat, Some(Repeat::Repeat | Repeat::RepeatX))
                && uncovered(rect.x, rect.width, clip.x, clip.width),
            repeat_y: matches!(repeat, Some(Repeat::Repeat | Repeat::RepeatY))
                && uncovered(rect.y, rect.height, clip.y, clip.height),
        }
    }

    /// The whole tiles that cover `clip`, starting at a tile's corner. It is
    /// `rect` for an image that does not repeat.
    pub fn tiled_rect(&self) -> Rect {
        let axis = |repeats: bool, start: f64, size: f64, edge: f64, extent: f64| {
            if !repeats {
                return (start, size);
            }
            let first = start - ((start - edge) / size).ceil() * size;
            (first, ((edge + extent - first) / size).ceil() * size)
        };
        let (rect, clip) = (self.rect, self.clip);
        let (x, width) = axis(self.repeat_x, rect.x, rect.width, clip.x, clip.width);
        let (y, height) = axis(self.repeat_y, rect.y, rect.height, clip.y, clip.height);
        Rect {
            x,
            y,
            width,
            height,
        }
    }
}

/// Compute the clip and destination rectangles for an image or SVG rendered
/// inside `node`, matching CSS `object-fit` / `background-size` and
/// `object-position` / `background-position`.
///
/// Foreground media fills its box by default. A background keeps its natural
/// size at the top left and repeats, as in CSS.
pub fn media_box(
    node: &UiSurfaceNodeProjection,
    intrinsic_width: f64,
    intrinsic_height: f64,
    background: bool,
) -> MediaBox {
    let style = &node.style;
    let bounds = if background {
        node.padding_box()
    } else {
        node.content_box()
    };
    let clip = Rect {
        x: bounds.x - node.bounds.x,
        y: bounds.y - node.bounds.y,
        width: bounds.width,
        height: bounds.height,
    };
    let fit = if background {
        style
            .background_size
            .unwrap_or(UiSurfaceObjectFitProjection::None)
    } else {
        style
            .object_fit
            .or_else(|| node.video.as_ref().and_then(|video| video.object_fit))
            .unwrap_or(UiSurfaceObjectFitProjection::Fill)
    };
    let position = if background {
        style
            .background_position
            .unwrap_or(UiSurfaceBackgroundPositionProjection { x: 0.0, y: 0.0 })
    } else {
        style
            .object_position
            .unwrap_or(UiSurfaceBackgroundPositionProjection { x: 0.5, y: 0.5 })
    };
    let repeat = background.then(|| {
        style
            .background_repeat
            .unwrap_or(UiSurfaceBackgroundRepeatProjection::Repeat)
    });
    MediaBox::place(clip, intrinsic_width, intrinsic_height, fit, position, repeat)
}

/// Rounding in `cover` and `contain` must not add a hairline tile.
const TILE_SLACK: f64 = 1e-6;

/// CSS1 color keywords, which the QSS compiler passes through unchanged. It
/// rewrites every other CSS color to hex or `rgba()`.
const COLOR_KEYWORDS: [(&str, u32); 19] = [
    ("aqua", 0x00ffff),
    ("black", 0x000000),
    ("blue", 0x0000ff),
    ("cyan", 0x00ffff),
    ("fuchsia", 0xff00ff),
    ("gray", 0x808080),
    ("green", 0x008000),
    ("lime", 0x00ff00),
    ("maroon", 0x800000),
    ("navy", 0x000080),
    ("olive", 0x808000),
    ("orange", 0xffa500),
    ("purple", 0x800080),
    ("red", 0xff0000),
    ("silver", 0xc0c0c0),
    ("teal", 0x008080),
    ("white", 0xffffff),
    ("yellow", 0xffff00),
    ("magenta", 0xff00ff),
];

/// Parse a resolved surface color to straight-alpha sRGB in `0..=1`. Accepts
/// every form a compiled surface carries: hex, `rgb()` / `rgba()`,
/// `transparent` and the CSS1 keywords. `currentColor` returns `None`, because
/// it depends on the node.
pub fn parse_color(css: &str) -> Option<[f64; 4]> {
    let css = css.trim();
    if let Some(hex) = css.strip_prefix('#') {
        let nibbles: Vec<u32> = hex.chars().map(|c| c.to_digit(16)).collect::<Option<_>>()?;
        let channel = |i: usize| match nibbles.len() {
            3 | 4 => nibbles.get(i).map(|n| n * 17),
            _ => nibbles.get(2 * i).map(|high| high * 16 + nibbles[2 * i + 1]),
        };
        return matches!(nibbles.len(), 3 | 4 | 6 | 8).then(|| {
            std::array::from_fn(|i| channel(i).map_or(1.0, |value| f64::from(value) / 255.0))
        });
    }
    let lower = css.to_ascii_lowercase();
    if lower == "transparent" {
        return Some([0.0; 4]);
    }
    if let Some((_, rgb)) = COLOR_KEYWORDS.iter().find(|(name, _)| *name == lower) {
        let channel = |shift: u32| f64::from((rgb >> shift) & 0xff) / 255.0;
        return Some([channel(16), channel(8), channel(0), 1.0]);
    }
    let body = lower
        .strip_prefix("rgba(")
        .or_else(|| lower.strip_prefix("rgb("))?
        .strip_suffix(')')?;
    let mut rgba = [0.0, 0.0, 0.0, 1.0];
    let mut count = 0;
    for part in body
        .split(|c: char| c == ',' || c == '/' || c.is_whitespace())
        .filter(|part| !part.is_empty())
    {
        let (number, unit) = match part.strip_suffix('%') {
            Some(percent) => (percent, 100.0),
            None => (part, if count < 3 { 255.0 } else { 1.0 }),
        };
        let value: f64 = number.parse().ok().filter(|v: &f64| v.is_finite())?;
        *rgba.get_mut(count)? = (value / unit).clamp(0.0, 1.0);
        count += 1;
    }
    (count >= 3).then_some(rgba)
}

/// Write straight-alpha sRGB as `#rrggbb`, or `rgba()` when translucent. Mirrors
/// `formatSrgbColor` in TypeScript.
pub fn format_color(rgba: [f64; 4]) -> String {
    let [r, g, b] = [rgba[0], rgba[1], rgba[2]].map(|v| (v.clamp(0.0, 1.0) * 255.0).round() as u8);
    let alpha = (rgba[3].clamp(0.0, 1.0) * 10_000.0).round() / 10_000.0;
    if alpha >= 1.0 {
        format!("#{r:02x}{g:02x}{b:02x}")
    } else {
        format!("rgba({r}, {g}, {b}, {alpha})")
    }
}

pub const MAX_NATIVE_UI_STYLE_LOGICAL_VALUE: f64 = 1_000_000.0;

pub fn is_safe_native_ui_style_logical_value(value: f64) -> bool {
    value.is_finite() && (0.0..=MAX_NATIVE_UI_STYLE_LOGICAL_VALUE).contains(&value)
}

/// One step of a CSS `filter`, applied to the result of the step before it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum FilterStep {
    /// Gaussian standard deviation in logical pixels, on premultiplied color.
    Blur(f64),
    /// `[red, green, blue]` rows of `[r, g, b, offset]` for straight-alpha
    /// sRGB. Clamp each result to `0..=1` before the next step.
    Color([[f64; 4]; 3]),
}

/// Hosts evaluate a bounded number of filter functions.
pub const MAX_FILTER_FUNCTIONS: usize = 8;

/// The steps of a style's `filter` in order, without the ones that change
/// nothing. Mirrors `nativeUiFilterSteps` in TypeScript.
pub fn resolve_filter(style: &UiSurfaceResolvedStyle) -> Vec<FilterStep> {
    filter_steps(style).collect()
}

/// Let culling inspect the steps without allocating a draw list per frame.
pub(crate) fn filter_steps(
    style: &UiSurfaceResolvedStyle,
) -> impl Iterator<Item = FilterStep> + '_ {
    style
        .filter
        .iter()
        .flatten()
        .take(MAX_FILTER_FUNCTIONS)
        .filter_map(|function| filter_step(*function))
}

/// The [Filter Effects](https://www.w3.org/TR/filter-effects-1/#ShorthandEquivalents)
/// definition of one function, or `None` when it changes nothing.
fn filter_step(function: UiSurfaceFilterFunction) -> Option<FilterStep> {
    use UiSurfaceFilterFunction as F;
    let amount = |v: f64, neutral: f64| {
        let v = if v.is_finite() { v.clamp(0.0, 8.0) } else { neutral };
        (v != neutral).then_some(v)
    };
    let per_channel = |gain: f64, offset: f64| {
        [
            [gain, 0.0, 0.0, offset],
            [0.0, gain, 0.0, offset],
            [0.0, 0.0, gain, offset],
        ]
    };
    let matrix = match function {
        F::Blur(radius) => {
            return (radius.is_finite() && radius > 0.0)
                .then(|| FilterStep::Blur(radius.min(256.0)));
        }
        F::Brightness(v) => per_channel(amount(v, 1.0)?, 0.0),
        F::Contrast(v) => {
            let gain = amount(v, 1.0)?;
            per_channel(gain, 0.5 - 0.5 * gain)
        }
        F::Invert(v) => {
            let v = amount(v, 0.0)?.min(1.0);
            per_channel(1.0 - 2.0 * v, v)
        }
        F::Grayscale(v) => {
            let keep = 1.0 - amount(v, 0.0)?.min(1.0);
            let (r, g, b) = (0.2126, 0.7152, 0.0722);
            [
                [r + (1.0 - r) * keep, g - g * keep, b - b * keep, 0.0],
                [r - r * keep, g + (1.0 - g) * keep, b - b * keep, 0.0],
                [r - r * keep, g - g * keep, b + (1.0 - b) * keep, 0.0],
            ]
        }
        F::Saturate(v) => {
            let v = amount(v, 1.0)?;
            let (r, g, b) = (0.213, 0.715, 0.072);
            [
                [r + (1.0 - r) * v, g - g * v, b - b * v, 0.0],
                [r - r * v, g + (1.0 - g) * v, b - b * v, 0.0],
                [r - r * v, g - g * v, b + (1.0 - b) * v, 0.0],
            ]
        }
        F::Sepia(v) => {
            let keep = 1.0 - amount(v, 0.0)?.min(1.0);
            [
                [
                    0.393 + 0.607 * keep,
                    0.769 - 0.769 * keep,
                    0.189 - 0.189 * keep,
                    0.0,
                ],
                [
                    0.349 - 0.349 * keep,
                    0.686 + 0.314 * keep,
                    0.168 - 0.168 * keep,
                    0.0,
                ],
                [
                    0.272 - 0.272 * keep,
                    0.534 - 0.534 * keep,
                    0.131 + 0.869 * keep,
                    0.0,
                ],
            ]
        }
        F::HueRotate(degrees) => {
            if !degrees.is_finite() || degrees % 360.0 == 0.0 {
                return None;
            }
            let (sin, cos) = degrees.to_radians().sin_cos();
            [
                [
                    0.213 + cos * 0.787 - sin * 0.213,
                    0.715 - cos * 0.715 - sin * 0.715,
                    0.072 - cos * 0.072 + sin * 0.928,
                    0.0,
                ],
                [
                    0.213 - cos * 0.213 + sin * 0.143,
                    0.715 + cos * 0.285 + sin * 0.140,
                    0.072 - cos * 0.072 - sin * 0.283,
                    0.0,
                ],
                [
                    0.213 - cos * 0.213 - sin * 0.787,
                    0.715 - cos * 0.715 + sin * 0.715,
                    0.072 + cos * 0.928 + sin * 0.072,
                    0.0,
                ],
            ]
        }
    };
    Some(FilterStep::Color(matrix))
}

/// Largest corner radius for hosts with a single-radius primitive. Use
/// [`resolve_corner_radii`] for independent corners.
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

    #[test]
    fn svg_asset_detection_handles_case_suffixes_and_unicode() {
        use crate::{is_svg_asset_name, UiSurfaceImageProjection};

        assert!(is_svg_asset_name("icons/play.svg"));
        assert!(is_svg_asset_name("icons/PLAY.SVG?v=2#icon"));
        assert!(is_svg_asset_name("icons/图标.svgz"));
        assert!(!is_svg_asset_name("icons/图标"));
        assert!(!is_svg_asset_name("icons/photo.png"));
        assert!(!is_svg_asset_name("icons/svg.webp"));
        assert!(UiSurfaceImageProjection::new("ui/logo.svg").is_svg());
        assert!(!UiSurfaceImageProjection::new("ui/logo.png").is_svg());
    }

    #[test]
    fn media_box_matches_object_fit_and_position() {
        use crate::{
            UiSurfaceBackgroundPositionProjection, UiSurfaceEdgeInsetsProjection,
            UiSurfaceNodeKind, UiSurfaceObjectFitProjection,
        };

        let mut node = UiSurfaceNodeProjection::new(
            "img",
            UiSurfaceNodeKind::Image,
            Rect {
                x: 10.0,
                y: 20.0,
                width: 200.0,
                height: 100.0,
            },
        );
        node.style.padding = Some(UiSurfaceEdgeInsetsProjection {
            top: 10.0,
            right: 10.0,
            bottom: 10.0,
            left: 10.0,
        });
        node.style.object_fit = Some(UiSurfaceObjectFitProjection::Contain);
        node.style.object_position = Some(UiSurfaceBackgroundPositionProjection { x: 0.0, y: 0.5 });

        let box_contain = media_box(&node, 50.0, 50.0, false);
        assert_eq!(
            box_contain.clip,
            Rect {
                x: 10.0,
                y: 10.0,
                width: 180.0,
                height: 80.0
            }
        );
        assert_eq!(
            box_contain.rect,
            Rect {
                x: 10.0,
                y: 10.0,
                width: 80.0,
                height: 80.0
            }
        );
        assert!(!box_contain.repeat_x && !box_contain.repeat_y);

        node.style.object_fit = Some(UiSurfaceObjectFitProjection::Cover);
        node.style.object_position = Some(UiSurfaceBackgroundPositionProjection { x: 0.5, y: 0.5 });
        let box_cover = media_box(&node, 50.0, 50.0, false);
        assert_eq!(
            box_cover.rect,
            Rect {
                x: 10.0,
                y: -40.0,
                width: 180.0,
                height: 180.0
            }
        );

        node.style.object_fit = Some(UiSurfaceObjectFitProjection::ScaleDown);
        let box_scale_down = media_box(&node, 32.0, 32.0, false);
        assert_eq!(
            box_scale_down.rect,
            Rect {
                x: 10.0 + (180.0 - 32.0) / 2.0,
                y: 10.0 + (80.0 - 32.0) / 2.0,
                width: 32.0,
                height: 32.0
            }
        );
    }

    #[test]
    fn a_background_keeps_its_size_and_repeats_by_default() {
        use crate::prelude::*;
        let place = |e: Element| {
            let node = e.compile().unwrap().root.unwrap();
            media_box(&node, 40.0, 30.0, true)
        };
        let rect = |x, y, width, height| Rect {
            x,
            y,
            width,
            height,
        };
        let framed = || div().size(100, 60).border(2).border_solid();
        let default = place(framed());
        assert_eq!(default.clip, rect(2.0, 2.0, 100.0, 60.0));
        assert_eq!(default.rect, rect(2.0, 2.0, 40.0, 30.0));
        assert!(default.repeat_x && default.repeat_y);
        assert_eq!(default.tiled_rect(), rect(2.0, 2.0, 120.0, 60.0));

        // The other tiles start from the positioned one.
        let centered = place(
            framed()
                .bg_position(0.5, 0.5)
                .bg_repeat(BackgroundRepeat::RepeatX),
        );
        assert_eq!(centered.rect, rect(32.0, 17.0, 40.0, 30.0));
        assert_eq!(centered.tiled_rect(), rect(-8.0, 17.0, 120.0, 30.0));

        // One tile already covers the box.
        let filled = place(framed().bg_size(ObjectFit::Fill));
        assert_eq!(filled.rect, filled.clip);
        assert!(!filled.repeat_x && !filled.repeat_y);
        let contained = place(framed().bg_size(ObjectFit::Contain));
        assert_eq!(contained.rect, rect(2.0, 2.0, 80.0, 60.0));
        assert!(contained.repeat_x && !contained.repeat_y);
    }

    #[test]
    fn scale_magnifies_marks_and_media() {
        use crate::prelude::*;
        let unscaled = checkbox(true).size(40, 40).compile().unwrap().root.unwrap();
        let node = checkbox(true)
            .size(40, 40)
            .origin(0, 0)
            .scale(2)
            .compile()
            .unwrap()
            .root
            .unwrap();
        assert_eq!(node.bounds.width, 80.0);
        assert_eq!(node.content_box().width, 40.0);
        let mark = |node: &UiSurfaceNodeProjection, bounds, style| indicator(node, bounds, style);
        // Before scaling it is the unscaled mark; with a magnified style it is
        // the mark at its size on the stage.
        assert_eq!(
            mark(&node, node.bounds, &node.style),
            mark(&unscaled, unscaled.bounds, &unscaled.style)
        );
        let stage = node.style.magnified(node.style.painted_scale());
        assert_eq!(stage.scale, None);
        let Some(Indicator::Check { stroke_width, .. }) = mark(&node, node.bounds, &stage) else {
            panic!("a checked checkbox has a mark");
        };
        assert_eq!(stroke_width, 80.0 * MARK_STROKE);
    }

    #[test]
    fn filters_apply_in_their_written_order() {
        use crate::prelude::*;
        let apply = |paint: &Paint, mut rgb: [f64; 3]| {
            for step in resolve_filter(paint) {
                let FilterStep::Color(rows) = step else {
                    continue;
                };
                rgb = rows.map(|[r, g, b, offset]| {
                    (r * rgb[0] + g * rgb[1] + b * rgb[2] + offset).clamp(0.0, 1.0)
                });
            }
            rgb.map(|v| (v * 255.0).round())
        };
        let red = [1.0, 0.0, 0.0];
        let gray_first = Paint::default().grayscale(1).sepia(1);
        let sepia_first = Paint::default().sepia(1).grayscale(1);
        assert_eq!(apply(&gray_first, red), [73.0, 65.0, 51.0]);
        assert_eq!(apply(&sepia_first, red), [90.0, 90.0, 90.0]);
        // Neutral functions are dropped, and a repeated one applies twice.
        let twice = Paint::default().blur(0).brightness(0.5).brightness(0.5);
        assert_eq!(resolve_filter(&twice).len(), 2);
        assert_eq!(apply(&twice, red), [64.0, 0.0, 0.0]);
        assert!(resolve_filter(&Paint::default().invert(1).filter_none()).is_empty());
    }
}
