use serde::{Deserialize, Serialize};

use super::{UiSurfaceResolvedStyle, UiSurfaceTransitionEasingProjection};
use crate::{default_one_f64, is_false, is_zero_f64};

/// CSS `animation-direction`.
#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceAnimationDirection {
    #[default]
    Normal,
    Reverse,
    Alternate,
    AlternateReverse,
}

/// CSS `animation-fill-mode`: what shows before an animation starts and after it ends.
#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfaceAnimationFill {
    #[default]
    None,
    Forwards,
    Backwards,
    Both,
}

impl UiSurfaceAnimationDirection {
    fn is_normal(&self) -> bool {
        *self == Self::Normal
    }
}

impl UiSurfaceAnimationFill {
    fn is_none(&self) -> bool {
        *self == Self::None
    }
}

/// One entry of a CSS `animation` list, with the keyframes its name refers to.
/// [`Motion`](crate::motion::Motion) runs it.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceAnimationProjection {
    /// A list that changes continues the animations whose names it keeps.
    pub name: String,
    pub duration_ms: f64,
    /// Runs between each pair of keyframes, unless the first of them sets its own.
    pub easing: UiSurfaceTransitionEasingProjection,
    /// A negative delay starts part-way.
    #[serde(default, skip_serializing_if = "is_zero_f64")]
    pub delay_ms: f64,
    /// `f64::INFINITY` repeats without end.
    #[serde(
        default = "default_one_f64",
        skip_serializing_if = "is_one",
        with = "iterations"
    )]
    pub iterations: f64,
    #[serde(
        default,
        skip_serializing_if = "UiSurfaceAnimationDirection::is_normal"
    )]
    pub direction: UiSurfaceAnimationDirection,
    #[serde(default, skip_serializing_if = "UiSurfaceAnimationFill::is_none")]
    pub fill: UiSurfaceAnimationFill,
    #[serde(default, skip_serializing_if = "is_false")]
    pub paused: bool,
    /// In order of `offset`, each used once.
    pub keyframes: Vec<UiSurfaceKeyframeProjection>,
}

/// What a node shows at one point of an animation. Properties it leaves out
/// keep their own course.
#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceKeyframeProjection {
    /// From 0 to 1.
    pub offset: f64,
    /// The timing function up to the next keyframe.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub easing: Option<UiSurfaceTransitionEasingProjection>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub translate: Option<UiSurfaceKeyframeTranslateProjection>,
    /// Only what this keyframe sets. Unlike in a node's style, a reset is
    /// spelled out: a transparent shadow without size is `none`.
    #[serde(default, skip_serializing_if = "is_unset")]
    pub style: UiSurfaceResolvedStyle,
}

/// How far a box is from where the node's `bounds` put it, before `scale` and
/// `rotate`. Each axis is logical pixels, then fractions of the unscaled box's
/// width and height.
#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Serialize)]
pub struct UiSurfaceKeyframeTranslateProjection {
    pub x: [f64; 3],
    pub y: [f64; 3],
}

fn is_unset(style: &UiSurfaceResolvedStyle) -> bool {
    *style == UiSurfaceResolvedStyle::default()
}

fn is_one(value: &f64) -> bool {
    *value == 1.0
}

/// JSON has no infinity, so it reads `"infinite"` as in CSS.
mod iterations {
    use serde::{Deserialize, Deserializer, Serializer};

    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Count {
        Number(f64),
        Keyword(String),
    }

    pub fn serialize<S: Serializer>(value: &f64, serializer: S) -> Result<S::Ok, S::Error> {
        if value.is_infinite() {
            serializer.serialize_str("infinite")
        } else {
            serializer.serialize_f64(*value)
        }
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<f64, D::Error> {
        match Count::deserialize(deserializer)? {
            Count::Number(count) if count >= 0.0 => Ok(count),
            Count::Keyword(word) if word == "infinite" => Ok(f64::INFINITY),
            _ => Err(serde::de::Error::custom(
                "animation iterations are a number of at least 0, or \"infinite\"",
            )),
        }
    }
}
