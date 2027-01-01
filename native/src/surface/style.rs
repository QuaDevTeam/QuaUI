use std::borrow::Cow;

use serde::{Deserialize, Serialize};

use crate::common::{FontFamilyProjection, FontWeightProjection};
use crate::is_zero_f64;

use super::{UiSurfaceImageProjection, UiSurfaceNodeRect};

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceTextAlignProjection {
    Left,
    Center,
    Right,
    Justify,
}

/// A CSS `cursor`.
#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceCursor {
    #[default]
    Default,
    Pointer,
    Text,
    Grab,
    Grabbing,
    Move,
    ColResize,
    RowResize,
    NotAllowed,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceTextDecorationProjection {
    None,
    Underline,
    LineThrough,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceTextOverflowProjection {
    Clip,
    Ellipsis,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceTextTransformProjection {
    None,
    Uppercase,
    Lowercase,
    Capitalize,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceWhiteSpaceProjection {
    Normal,
    Nowrap,
    Pre,
    PreLine,
    PreWrap,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceFontStyleProjection {
    Normal,
    Italic,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceObjectFitProjection {
    Cover,
    Contain,
    Fill,
    None,
    ScaleDown,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceBackgroundRepeatProjection {
    NoRepeat,
    Repeat,
    RepeatX,
    RepeatY,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceBorderStyleProjection {
    None,
    Solid,
    Dashed,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceBackgroundPositionProjection {
    pub x: f64,
    pub y: f64,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceEdgeInsetsProjection {
    #[serde(default)]
    pub top: f64,
    #[serde(default)]
    pub right: f64,
    #[serde(default)]
    pub bottom: f64,
    #[serde(default)]
    pub left: f64,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceBorderImageProjection {
    pub source: UiSurfaceImageProjection,
    pub slice: UiSurfaceEdgeInsetsProjection,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub width: Option<UiSurfaceEdgeInsetsProjection>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repeat: Option<String>,
    #[serde(default)]
    pub fill: bool,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceShadowProjection {
    pub offset_x: f64,
    pub offset_y: f64,
    #[serde(default)]
    pub blur_radius: f64,
    #[serde(default)]
    pub spread_radius: f64,
    pub color: String,
    #[serde(default)]
    pub inset: bool,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceGradientKindProjection {
    Linear,
    Radial,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceRadialGradientShapeProjection {
    Circle,
    Ellipse,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceGradientProjection {
    pub kind: UiSurfaceGradientKindProjection,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub angle_degrees: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub center_x: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub center_y: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub radius: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shape: Option<UiSurfaceRadialGradientShapeProjection>,
    /// Ordered resolved color stops. The native bridge requires 2..=8 stops.
    pub stops: Vec<UiSurfaceGradientStopProjection>,
}

/// A single color stop in a multi-stop gradient.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceGradientStopProjection {
    pub color: String,
    /// Normalized position 0.0–1.0 along the gradient line/radius.
    pub position: f64,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceBackdropFilterProjection {
    pub blur_radius: f64,
}

/// One function of a CSS `filter`.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(tag = "name", content = "value", rename_all = "kebab-case")]
pub enum UiSurfaceFilterFunction {
    /// Gaussian standard deviation in logical pixels.
    Blur(f64),
    /// Multiplies each channel; 1.0 is unchanged.
    Brightness(f64),
    /// Distance from middle gray; 1.0 is unchanged.
    Contrast(f64),
    /// 0.0 is unchanged, 1.0 fully gray.
    Grayscale(f64),
    /// Degrees around the hue wheel.
    HueRotate(f64),
    /// 0.0 is unchanged, 1.0 fully inverted.
    Invert(f64),
    /// 1.0 is unchanged, 0.0 fully gray.
    Saturate(f64),
    /// 0.0 is unchanged, 1.0 fully sepia.
    Sepia(f64),
}

/// The functions of a CSS `filter` in the order they apply. Empty is `none`.
pub type UiSurfaceFilterProjection = Vec<UiSurfaceFilterFunction>;

/// CSS `scale` on each axis. `bounds` is the box after scaling. The node's
/// border, padding, radii, shadows, text and descendants are in unscaled units
/// and are magnified about the box's top-left corner.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
pub struct UiSurfaceScaleProjection {
    pub x: f64,
    pub y: f64,
}

/// The smallest painted scale. It keeps the layout box recoverable from a node
/// scaled to nothing.
const MIN_SCALE: f64 = 1.0 / 1_048_576.0;

impl Default for UiSurfaceScaleProjection {
    fn default() -> Self {
        Self { x: 1.0, y: 1.0 }
    }
}

impl UiSurfaceScaleProjection {
    pub fn new(x: f64, y: f64) -> Self {
        let axis = |v: f64| if v.is_finite() { v.max(MIN_SCALE) } else { 1.0 };
        Self {
            x: axis(x),
            y: axis(y),
        }
    }

    pub fn is_identity(self) -> bool {
        self.x == 1.0 && self.y == 1.0
    }

    /// This scale inside another one.
    pub fn within(self, outer: Self) -> Self {
        Self {
            x: self.x * outer.x,
            y: self.y * outer.y,
        }
    }

    /// One factor for lengths without a direction, such as a corner radius.
    pub fn mean(self) -> f64 {
        if self.x == self.y {
            self.x
        } else {
            (self.x * self.y).sqrt()
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceTransitionPropertyProjection {
    All,
    BackdropFilter,
    BackgroundColor,
    BackgroundPosition,
    BorderColor,
    BorderRadius,
    BoxShadow,
    Color,
    Filter,
    LetterSpacing,
    ObjectPosition,
    Opacity,
    Rotate,
    Scale,
    TextShadow,
    Transform,
    TransformOrigin,
    Translate,
}

/// Where the jumps of CSS `steps()` are.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum UiSurfaceStepPosition {
    /// `jump-start`: the first jump is at the start.
    Start,
    /// `jump-end`: the last jump is at the end.
    #[default]
    End,
    /// `jump-none`: both ends hold for a step. It takes at least two steps.
    None,
    /// `jump-both`: there is a jump at each end.
    Both,
}

/// The timing function of a transition or an animation.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum UiSurfaceTransitionEasingProjection {
    Ease,
    EaseIn,
    EaseInOut,
    EaseOut,
    Linear,
    /// `cubic-bezier(x1, y1, x2, y2)` control points, matching the CSS
    /// `transition-timing-function` form. The x coordinates must be normalized
    /// to `0..=1` like CSS requires; y may overshoot.
    CubicBezier([f64; 4]),
    /// `steps(n, position)`. `steps(1, start)` is CSS `step-start`, and
    /// `steps(1)` is `step-end`.
    Steps(u32, UiSurfaceStepPosition),
}

impl UiSurfaceTransitionEasingProjection {
    fn as_keyword(&self) -> Option<&'static str> {
        match self {
            Self::Ease => Some("ease"),
            Self::EaseIn => Some("ease-in"),
            Self::EaseInOut => Some("ease-in-out"),
            Self::EaseOut => Some("ease-out"),
            Self::Linear => Some("linear"),
            Self::CubicBezier(_) | Self::Steps(..) => None,
        }
    }

    fn parse(value: &str) -> Option<Self> {
        match value {
            "ease" => return Some(Self::Ease),
            "ease-in" => return Some(Self::EaseIn),
            "ease-in-out" => return Some(Self::EaseInOut),
            "ease-out" => return Some(Self::EaseOut),
            "linear" => return Some(Self::Linear),
            "step-start" => return Some(Self::Steps(1, UiSurfaceStepPosition::Start)),
            "step-end" => return Some(Self::Steps(1, UiSurfaceStepPosition::End)),
            _ => {}
        }
        if let Some(body) = value.strip_prefix("steps(") {
            return Self::parse_steps(body.strip_suffix(')')?);
        }
        let body = value.strip_prefix("cubic-bezier(")?.strip_suffix(')')?;
        let mut points = [0.0f64; 4];
        let mut count = 0;
        for part in body.split(',') {
            if count >= 4 {
                return None;
            }
            points[count] = part.trim().parse::<f64>().ok().filter(|v| v.is_finite())?;
            count += 1;
        }
        if count != 4 {
            return None;
        }
        // CSS requires the x control points inside the unit interval so the
        // curve stays a function of time.
        if !(0.0..=1.0).contains(&points[0]) || !(0.0..=1.0).contains(&points[2]) {
            return None;
        }
        Some(Self::CubicBezier(points))
    }

    fn parse_steps(body: &str) -> Option<Self> {
        use UiSurfaceStepPosition as At;
        let (count, position) = body.split_once(',').unwrap_or((body, "end"));
        let position = match position.trim() {
            "start" | "jump-start" => At::Start,
            "end" | "jump-end" => At::End,
            "jump-none" => At::None,
            "jump-both" => At::Both,
            _ => return None,
        };
        // Without a jump at either end, one step has nowhere to go.
        let least = if position == At::None { 2 } else { 1 };
        let count = count.trim().parse().ok().filter(|count| *count >= least)?;
        Some(Self::Steps(count, position))
    }
}

impl Serialize for UiSurfaceTransitionEasingProjection {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use UiSurfaceStepPosition as At;
        match self {
            Self::CubicBezier([x1, y1, x2, y2]) => {
                serializer.serialize_str(&format!("cubic-bezier({x1}, {y1}, {x2}, {y2})"))
            }
            Self::Steps(count, position) => {
                let position = match position {
                    At::End => "",
                    At::Start => ", start",
                    At::None => ", jump-none",
                    At::Both => ", jump-both",
                };
                serializer.serialize_str(&format!("steps({count}{position})"))
            }
            _ => serializer.serialize_str(self.as_keyword().unwrap_or("linear")),
        }
    }
}

impl<'de> Deserialize<'de> for UiSurfaceTransitionEasingProjection {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        Self::parse(&value).ok_or_else(|| {
            serde::de::Error::custom(format!(
                "unsupported native UI transition easing `{value}`; expected ease, ease-in, ease-in-out, ease-out, linear, step-start, step-end, steps(n, position), or cubic-bezier(x1, y1, x2, y2) with x coordinates in 0..=1"
            ))
        })
    }
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceTransitionProjection {
    pub property: UiSurfaceTransitionPropertyProjection,
    pub duration_ms: f64,
    pub easing: UiSurfaceTransitionEasingProjection,
    /// CSS `transition-delay`. Held-back time before the curve starts; the
    /// transition is still considered active during the delay so the renderer
    /// keeps requesting frames. A negative delay starts part-way. Defaults to
    /// 0 for engine-authored projections.
    #[serde(default, skip_serializing_if = "is_zero_f64")]
    pub delay_ms: f64,
}

// Each paint property is optional on the wire. During Rust authoring the same
// fields also describe a sparse pseudo-state override of the final base paint.
macro_rules! paint_properties {
    ($($(#[$doc:meta])* $field:ident: $ty:ty),+ $(,)?) => {
        #[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
        #[serde(rename_all = "camelCase")]
        pub struct UiSurfaceResolvedStyle {
            $(
                $(#[$doc])*
                #[serde(default, skip_serializing_if = "Option::is_none")]
                pub $field: Option<$ty>,
            )+
        }

        impl UiSurfaceResolvedStyle {
            pub(crate) fn inherit_missing(&mut self, base: &Self) {
                $(if self.$field.is_none() {
                    self.$field.clone_from(&base.$field);
                })+
            }
        }
    };
}

paint_properties! {
    border_image: UiSurfaceBorderImageProjection,
    background_color: String,
    background_gradient: UiSurfaceGradientProjection,
    background_image: UiSurfaceImageProjection,
    background_position: UiSurfaceBackgroundPositionProjection,
    background_repeat: UiSurfaceBackgroundRepeatProjection,
    background_size: UiSurfaceObjectFitProjection,
    color: String,
    /// The pointer shape over the node and everything in it. See
    /// [`Pointer::cursor`](crate::pointer::Pointer::cursor).
    cursor: UiSurfaceCursor,
    filter: UiSurfaceFilterProjection,
    backdrop_filter: UiSurfaceBackdropFilterProjection,
    border_radius: f64,
    border_top_left_radius: f64,
    border_top_right_radius: f64,
    border_bottom_right_radius: f64,
    border_bottom_left_radius: f64,
    border_color: String,
    border_top_color: String,
    border_right_color: String,
    border_bottom_color: String,
    border_left_color: String,
    border_style: UiSurfaceBorderStyleProjection,
    border_width: f64,
    border_top_width: f64,
    border_right_width: f64,
    border_bottom_width: f64,
    border_left_width: f64,
    box_shadow: UiSurfaceShadowProjection,
    font_family: FontFamilyProjection,
    font_size: f64,
    font_style: UiSurfaceFontStyleProjection,
    font_weight: FontWeightProjection,
    letter_spacing: f64,
    line_height: f64,
    text_align: UiSurfaceTextAlignProjection,
    text_decoration: UiSurfaceTextDecorationProjection,
    text_overflow: UiSurfaceTextOverflowProjection,
    text_transform: UiSurfaceTextTransformProjection,
    text_shadow: UiSurfaceShadowProjection,
    white_space: UiSurfaceWhiteSpaceProjection,
    object_fit: UiSurfaceObjectFitProjection,
    object_position: UiSurfaceBackgroundPositionProjection,
    opacity: f32,
    padding: UiSurfaceEdgeInsetsProjection,
    rotate_deg: f64,
    scale: UiSurfaceScaleProjection,
    /// What a `Scroll` keeps free at its edges when it brings a node into view.
    scroll_padding: UiSurfaceEdgeInsetsProjection,
    /// The point `scale` and `rotate_deg` apply about, as fractions of the box,
    /// when it is not the center. `bounds` already accounts for it, so a host
    /// turns the painted box about its own center.
    transform_origin: UiSurfaceBackgroundPositionProjection,
}

macro_rules! run_style {
    ($($field:ident: $ty:ty),+ $(,)?) => {
        /// What a span can change about the text around it.
        #[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
        #[serde(rename_all = "camelCase")]
        pub struct UiSurfaceTextRunStyle {
            $(
                #[serde(default, skip_serializing_if = "Option::is_none")]
                pub $field: Option<$ty>,
            )+
        }

        impl From<UiSurfaceResolvedStyle> for UiSurfaceTextRunStyle {
            fn from(style: UiSurfaceResolvedStyle) -> Self {
                Self { $($field: style.$field,)+ }
            }
        }

        impl UiSurfaceTextRunStyle {
            /// Replace the properties this style sets.
            pub fn lay_over(&self, style: &mut UiSurfaceResolvedStyle) {
                $(if self.$field.is_some() {
                    style.$field.clone_from(&self.$field);
                })+
            }
        }
    };
}

run_style! {
    background_color: String,
    color: String,
    font_family: FontFamilyProjection,
    font_size: f64,
    font_style: UiSurfaceFontStyleProjection,
    font_weight: FontWeightProjection,
    letter_spacing: f64,
    line_height: f64,
    text_decoration: UiSurfaceTextDecorationProjection,
    text_transform: UiSurfaceTextTransformProjection,
}

impl UiSurfaceResolvedStyle {
    /// The scale to paint with, `1` on both axes when the node is not scaled.
    pub fn painted_scale(&self) -> UiSurfaceScaleProjection {
        self.scale.map_or_else(Default::default, |s| {
            UiSurfaceScaleProjection::new(s.x, s.y)
        })
    }

    /// The padding edge inside a border box. For stage coordinates, pass
    /// [`PaintNode::bounds`](crate::renderer::PaintNode::bounds) to the
    /// [`magnified`](Self::magnified) paint.
    pub fn padding_box(&self, border_box: UiSurfaceNodeRect) -> UiSurfaceNodeRect {
        let edge = |side: Option<f64>| {
            if self.border_style == Some(UiSurfaceBorderStyleProjection::None) {
                0.0
            } else {
                side.or(self.border_width).unwrap_or(0.0)
            }
        };
        border_box.inset(
            edge(self.border_left_width),
            edge(self.border_top_width),
            edge(self.border_right_width),
            edge(self.border_bottom_width),
        )
    }

    /// Where text and media go inside a border box, like [`padding_box`](Self::padding_box).
    pub fn content_box(&self, border_box: UiSurfaceNodeRect) -> UiSurfaceNodeRect {
        let padding = self.padding.unwrap_or_default();
        self.padding_box(border_box)
            .inset(padding.left, padding.top, padding.right, padding.bottom)
    }

    /// This paint with every length multiplied by `scale`, for hosts that draw
    /// scaled nodes at stage size rather than through a transform. Pair it with
    /// a stage rectangle and
    /// [`PaintNode::magnification`](crate::renderer::PaintNode::magnification).
    /// With unequal axes, text takes the vertical scale; stretch its glyphs
    /// horizontally by `scale.x / scale.y`.
    pub fn magnified(&self, scale: UiSurfaceScaleProjection) -> Cow<'_, Self> {
        if scale.is_identity() {
            return Cow::Borrowed(self);
        }
        let mut style = self.clone();
        style.scale = None;
        let by = |value: &mut Option<f64>, factor: f64| {
            if let Some(value) = value {
                *value *= factor;
            }
        };
        let (x, y, mean) = (scale.x, scale.y, scale.mean());
        for radius in [
            &mut style.border_radius,
            &mut style.border_top_left_radius,
            &mut style.border_top_right_radius,
            &mut style.border_bottom_right_radius,
            &mut style.border_bottom_left_radius,
        ] {
            by(radius, mean);
        }
        if x != y {
            if let Some(width) = style.border_width {
                style.border_top_width.get_or_insert(width);
                style.border_right_width.get_or_insert(width);
                style.border_bottom_width.get_or_insert(width);
                style.border_left_width.get_or_insert(width);
            }
        }
        by(&mut style.border_width, mean);
        by(&mut style.border_top_width, y);
        by(&mut style.border_right_width, x);
        by(&mut style.border_bottom_width, y);
        by(&mut style.border_left_width, x);
        style.font_size = Some(style.font_size.unwrap_or(DEFAULT_FONT_SIZE) * y);
        by(&mut style.line_height, y);
        by(&mut style.letter_spacing, y);
        for insets in [
            style.padding.as_mut(),
            style.border_image.as_mut().and_then(|i| i.width.as_mut()),
        ]
        .into_iter()
        .flatten()
        {
            insets.top *= y;
            insets.right *= x;
            insets.bottom *= y;
            insets.left *= x;
        }
        for shadow in [&mut style.box_shadow, &mut style.text_shadow]
            .into_iter()
            .flatten()
        {
            shadow.offset_x *= x;
            shadow.offset_y *= y;
            shadow.blur_radius *= mean;
            shadow.spread_radius *= mean;
        }
        for function in style.filter.iter_mut().flatten() {
            if let UiSurfaceFilterFunction::Blur(radius) = function {
                *radius *= mean;
            }
        }
        if let Some(backdrop) = &mut style.backdrop_filter {
            backdrop.blur_radius *= mean;
        }
        Cow::Owned(style)
    }
}

/// CSS `font-size: medium`.
const DEFAULT_FONT_SIZE: f64 = 16.0;

#[cfg(test)]
mod easing_tests {
    use super::UiSurfaceTransitionEasingProjection;

    #[test]
    fn parses_keywords_and_css_cubic_bezier_strings() {
        let parsed: UiSurfaceTransitionEasingProjection =
            serde_json::from_str("\"ease-in-out\"").unwrap();
        assert_eq!(parsed, UiSurfaceTransitionEasingProjection::EaseInOut);

        let parsed: UiSurfaceTransitionEasingProjection =
            serde_json::from_str("\"cubic-bezier(0.19, 1, 0.22, 1)\"").unwrap();
        assert_eq!(
            parsed,
            UiSurfaceTransitionEasingProjection::CubicBezier([0.19, 1.0, 0.22, 1.0])
        );
        // Round-trips through the same CSS string form.
        assert_eq!(
            serde_json::to_string(&parsed).unwrap(),
            "\"cubic-bezier(0.19, 1, 0.22, 1)\""
        );
        assert_eq!(
            serde_json::to_string(&UiSurfaceTransitionEasingProjection::EaseOut).unwrap(),
            "\"ease-out\""
        );
    }

    #[test]
    fn parses_css_steps() {
        for (css, wire) in [
            ("step-start", "steps(1, start)"),
            ("step-end", "steps(1)"),
            ("steps(4, jump-end)", "steps(4)"),
            ("steps(4,jump-start)", "steps(4, start)"),
            ("steps(2, jump-none)", "steps(2, jump-none)"),
            ("steps(3, jump-both)", "steps(3, jump-both)"),
        ] {
            let parsed: UiSurfaceTransitionEasingProjection =
                serde_json::from_value(css.into()).unwrap();
            assert_eq!(serde_json::to_value(parsed).unwrap(), wire);
        }
    }

    #[test]
    fn rejects_malformed_or_non_css_timing_functions() {
        for value in [
            "\"bounce\"",
            "\"cubic-bezier(0.19, 1, 0.22)\"",
            "\"cubic-bezier(0.19, 1, 0.22, 1, 2)\"",
            // x control points must stay inside the unit interval per CSS.
            "\"cubic-bezier(-0.1, 1, 0.22, 1)\"",
            "\"cubic-bezier(0.19, 1, 1.22, 1)\"",
            "\"cubic-bezier(nan, 1, 0.22, 1)\"",
            "\"steps(0)\"",
            "\"steps(1, jump-none)\"",
            "\"steps(2, middle)\"",
            "\"steps(1.5)\"",
        ] {
            assert!(
                serde_json::from_str::<UiSurfaceTransitionEasingProjection>(value).is_err(),
                "expected `{value}` to be rejected"
            );
        }
    }
}
