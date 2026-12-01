use serde::{Deserialize, Serialize};

use crate::common::{FontFamilyProjection, FontWeightProjection};
use crate::{default_one_f64, is_one_f64_ref, is_zero_f64};

use super::UiSurfaceImageProjection;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceTextAlignProjection {
    Left,
    Center,
    Right,
    Justify,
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

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceFilterProjection {
    #[serde(default)]
    pub brightness: f64,
    #[serde(default)]
    pub saturate: f64,
    /// CSS `blur(Npx)` — Gaussian blur radius in logical pixels.
    #[serde(default, skip_serializing_if = "is_zero_f64")]
    pub blur: f64,
    /// CSS `contrast(N)` — multiplicative contrast factor; 1.0 = unchanged.
    #[serde(default = "default_one_f64", skip_serializing_if = "is_one_f64_ref")]
    pub contrast: f64,
    /// CSS `grayscale(N)` — 0.0 = full color, 1.0 = fully grayscale.
    #[serde(default, skip_serializing_if = "is_zero_f64")]
    pub grayscale: f64,
    /// CSS `sepia(N)` — 0.0 = unchanged, 1.0 = fully sepia.
    #[serde(default, skip_serializing_if = "is_zero_f64")]
    pub sepia: f64,
    /// CSS `hue-rotate(Ndeg)` — degrees to shift the hue wheel.
    #[serde(default, skip_serializing_if = "is_zero_f64")]
    pub hue_rotate: f64,
    /// CSS `invert(N)` — 0.0 = unchanged, 1.0 = fully inverted.
    #[serde(default, skip_serializing_if = "is_zero_f64")]
    pub invert: f64,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceTransitionPropertyProjection {
    All,
    BackgroundColor,
    BorderColor,
    BoxShadow,
    Color,
    Filter,
    Opacity,
    Rotate,
    Scale,
    Transform,
    Translate,
}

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
}

impl UiSurfaceTransitionEasingProjection {
    fn as_keyword(&self) -> Option<&'static str> {
        match self {
            Self::Ease => Some("ease"),
            Self::EaseIn => Some("ease-in"),
            Self::EaseInOut => Some("ease-in-out"),
            Self::EaseOut => Some("ease-out"),
            Self::Linear => Some("linear"),
            Self::CubicBezier(_) => None,
        }
    }

    fn parse(value: &str) -> Option<Self> {
        match value {
            "ease" => return Some(Self::Ease),
            "ease-in" => return Some(Self::EaseIn),
            "ease-in-out" => return Some(Self::EaseInOut),
            "ease-out" => return Some(Self::EaseOut),
            "linear" => return Some(Self::Linear),
            _ => {}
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
}

impl Serialize for UiSurfaceTransitionEasingProjection {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        match self.as_keyword() {
            Some(keyword) => serializer.serialize_str(keyword),
            None => {
                let Self::CubicBezier([x1, y1, x2, y2]) = self else {
                    unreachable!("keyword variants serialized above")
                };
                serializer.serialize_str(&format!("cubic-bezier({x1}, {y1}, {x2}, {y2})"))
            }
        }
    }
}

impl<'de> Deserialize<'de> for UiSurfaceTransitionEasingProjection {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        Self::parse(&value).ok_or_else(|| {
            serde::de::Error::custom(format!(
                "unsupported native UI transition easing `{value}`; expected ease, ease-in, ease-in-out, ease-out, linear, or cubic-bezier(x1, y1, x2, y2) with x coordinates in 0..=1"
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
    /// keeps requesting frames. Defaults to 0 for engine-authored projections.
    #[serde(default, skip_serializing_if = "is_zero_f64")]
    pub delay_ms: f64,
}

// Each paint property is optional on the wire. During Rust authoring the same
// fields also describe a sparse pseudo-state override of the final base paint.
macro_rules! paint_properties {
    ($($field:ident: $ty:ty),+ $(,)?) => {
        #[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
        #[serde(rename_all = "camelCase")]
        pub struct UiSurfaceResolvedStyle {
            $(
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
}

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
    fn rejects_malformed_or_non_css_bezier_strings() {
        for value in [
            "\"bounce\"",
            "\"cubic-bezier(0.19, 1, 0.22)\"",
            "\"cubic-bezier(0.19, 1, 0.22, 1, 2)\"",
            // x control points must stay inside the unit interval per CSS.
            "\"cubic-bezier(-0.1, 1, 0.22, 1)\"",
            "\"cubic-bezier(0.19, 1, 1.22, 1)\"",
            "\"cubic-bezier(nan, 1, 0.22, 1)\"",
        ] {
            assert!(
                serde_json::from_str::<UiSurfaceTransitionEasingProjection>(value).is_err(),
                "expected `{value}` to be rejected"
            );
        }
    }
}
