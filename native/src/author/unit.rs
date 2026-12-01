//! Lengths and colors accepted by the authoring modifiers.
use std::fmt;
use taffy::prelude::{
    Dimension, LengthPercentage, LengthPercentageAuto, MaxTrackSizingFunction,
    MinTrackSizingFunction, TrackSizingFunction,
};

/// A pixel or percentage length. Plain numbers are logical pixels.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum DefiniteLength {
    Px(f32),
    /// A fraction of the containing block, where `1.0` is 100%.
    Fraction(f32),
}

/// A definite length or `auto`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Length {
    Definite(DefiniteLength),
    Auto,
}

/// A length in logical pixels: padding, gaps and borders, which TSX also
/// accepts only in pixels.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Pixels(pub f32);

/// A margin: logical pixels or `auto`, which absorbs free space.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Margin {
    Px(f32),
    Auto,
}

/// CSS `auto`, accepted by sizes, insets and margins.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Auto;

/// Logical pixels. Plain numbers already mean pixels; use this for clarity in shared values.
pub fn px(value: f32) -> Pixels {
    Pixels(value)
}

/// A fraction of the containing block: `relative(0.5)` is CSS `50%`.
pub fn relative(fraction: f32) -> DefiniteLength {
    DefiniteLength::Fraction(fraction)
}

pub fn auto() -> Auto {
    Auto
}

macro_rules! numeric_lengths {
    ($($ty:ty),+) => {$(
        impl From<$ty> for DefiniteLength {
            fn from(value: $ty) -> Self {
                Self::Px(value as f32)
            }
        }
        impl From<$ty> for Length {
            fn from(value: $ty) -> Self {
                Self::Definite(value.into())
            }
        }
    )+};
}
numeric_lengths!(i32, u32, f32, f64);

macro_rules! numeric_pixels {
    ($($ty:ty),+) => {$(
        impl From<$ty> for Pixels {
            fn from(value: $ty) -> Self {
                Self(value as f32)
            }
        }
        impl From<$ty> for Margin {
            fn from(value: $ty) -> Self {
                Self::Px(value as f32)
            }
        }
    )+};
}
numeric_pixels!(i32, u32, f32, f64);

impl From<Pixels> for DefiniteLength {
    fn from(value: Pixels) -> Self {
        Self::Px(value.0)
    }
}

impl From<Pixels> for Length {
    fn from(value: Pixels) -> Self {
        Self::Definite(value.into())
    }
}

impl From<Pixels> for Margin {
    fn from(value: Pixels) -> Self {
        Self::Px(value.0)
    }
}

impl From<Auto> for Length {
    fn from(_: Auto) -> Self {
        Self::Auto
    }
}

impl From<Auto> for Margin {
    fn from(_: Auto) -> Self {
        Self::Auto
    }
}

impl From<Pixels> for LengthPercentage {
    fn from(value: Pixels) -> Self {
        Self::length(value.0)
    }
}

impl From<Margin> for LengthPercentageAuto {
    fn from(value: Margin) -> Self {
        match value {
            Margin::Px(px) => Self::length(px),
            Margin::Auto => Self::auto(),
        }
    }
}

impl From<DefiniteLength> for Length {
    fn from(value: DefiniteLength) -> Self {
        Self::Definite(value)
    }
}

impl From<DefiniteLength> for LengthPercentage {
    fn from(value: DefiniteLength) -> Self {
        match value {
            DefiniteLength::Px(px) => Self::length(px),
            DefiniteLength::Fraction(f) => Self::percent(f),
        }
    }
}

impl From<DefiniteLength> for LengthPercentageAuto {
    fn from(value: DefiniteLength) -> Self {
        LengthPercentage::from(value).into()
    }
}

impl From<Length> for LengthPercentageAuto {
    fn from(value: Length) -> Self {
        match value {
            Length::Definite(length) => length.into(),
            Length::Auto => Self::auto(),
        }
    }
}

impl From<Length> for Dimension {
    fn from(value: Length) -> Self {
        match value {
            Length::Definite(DefiniteLength::Px(px)) => Self::length(px),
            Length::Definite(DefiniteLength::Fraction(f)) => Self::percent(f),
            Length::Auto => Self::auto(),
        }
    }
}

impl From<Margin> for Length {
    fn from(value: Margin) -> Self {
        match value {
            Margin::Px(px) => Self::Definite(DefiniteLength::Px(px)),
            Margin::Auto => Self::Auto,
        }
    }
}

/// CSS `min-content` track sizing keyword.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct MinContent;

/// CSS `max-content` track sizing keyword.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct MaxContent;

pub fn min_content() -> MinContent {
    MinContent
}

pub fn max_content() -> MaxContent {
    MaxContent
}

/// Minimum bound accepted by [`minmax`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct MinGridTrack(pub(crate) MinTrackSizingFunction);

/// A CSS Grid track sizing definition (`px`, `relative`, `fr`, `auto`, `min_content`, `max_content`, `minmax`).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct GridTrack(pub(crate) TrackSizingFunction);

/// Flexible grid track factor, as CSS `1fr` (`fr(1)`).
pub fn fr(weight: impl Into<f64>) -> GridTrack {
    GridTrack(taffy::prelude::fr(weight.into() as f32))
}

/// Bounded grid track `minmax(min, max)`.
pub fn minmax(min: impl Into<MinGridTrack>, max: impl Into<GridTrack>) -> GridTrack {
    let min_fn = min.into().0;
    let max_fn = max.into().0.max_sizing_function();
    GridTrack(taffy::prelude::minmax(min_fn, max_fn))
}

macro_rules! grid_track_numbers {
    ($($ty:ty),+) => {$(
        impl From<$ty> for MinGridTrack {
            fn from(value: $ty) -> Self {
                Self(taffy::prelude::length(value as f32))
            }
        }
        impl From<$ty> for GridTrack {
            fn from(value: $ty) -> Self {
                Self(taffy::prelude::length(value as f32))
            }
        }
    )+};
}
grid_track_numbers!(i32, u32, f32, f64);

impl From<Pixels> for MinGridTrack {
    fn from(value: Pixels) -> Self {
        Self(taffy::prelude::length(value.0))
    }
}

impl From<Pixels> for GridTrack {
    fn from(value: Pixels) -> Self {
        Self(taffy::prelude::length(value.0))
    }
}

impl From<DefiniteLength> for MinGridTrack {
    fn from(value: DefiniteLength) -> Self {
        match value {
            DefiniteLength::Px(px) => Self(taffy::prelude::length(px)),
            DefiniteLength::Fraction(f) => Self(taffy::prelude::percent(f)),
        }
    }
}

impl From<DefiniteLength> for GridTrack {
    fn from(value: DefiniteLength) -> Self {
        match value {
            DefiniteLength::Px(px) => Self(taffy::prelude::length(px)),
            DefiniteLength::Fraction(f) => Self(taffy::prelude::percent(f)),
        }
    }
}

impl From<Auto> for MinGridTrack {
    fn from(_: Auto) -> Self {
        Self(taffy::prelude::auto())
    }
}

impl From<Auto> for GridTrack {
    fn from(_: Auto) -> Self {
        Self(taffy::prelude::auto())
    }
}

impl From<MinContent> for MinGridTrack {
    fn from(_: MinContent) -> Self {
        Self(MinTrackSizingFunction::min_content())
    }
}

impl From<MinContent> for GridTrack {
    fn from(_: MinContent) -> Self {
        Self(taffy::prelude::min_content())
    }
}

impl From<MaxContent> for MinGridTrack {
    fn from(_: MaxContent) -> Self {
        Self(MinTrackSizingFunction::max_content())
    }
}

impl From<MaxContent> for GridTrack {
    fn from(_: MaxContent) -> Self {
        Self(taffy::prelude::max_content())
    }
}

/// Unused import guard for `MaxTrackSizingFunction` re-export clarity.
const _: Option<MaxTrackSizingFunction> = None;

/// An sRGB color with straight alpha. Modifiers also accept any CSS color string.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Color {
    pub r: u8,
    pub g: u8,
    pub b: u8,
    pub a: u8,
}

/// `rgb(0xa34161)` is the opaque color `#a34161`.
pub fn rgb(hex: u32) -> Color {
    rgba(hex << 8 | 0xff)
}

/// `rgba(0xa3416180)` is `#a34161` at roughly 50% alpha.
pub fn rgba(hex: u32) -> Color {
    let [r, g, b, a] = hex.to_be_bytes();
    Color { r, g, b, a }
}

pub fn white() -> Color {
    rgb(0xffffff)
}

pub fn black() -> Color {
    rgb(0x000000)
}

pub fn transparent() -> Color {
    rgba(0)
}

impl Color {
    /// Replace the alpha with a value from 0 to 1.
    pub fn alpha(self, alpha: f32) -> Self {
        Self {
            a: (alpha.clamp(0.0, 1.0) * 255.0).round() as u8,
            ..self
        }
    }
}

impl fmt::Display for Color {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "#{:02x}{:02x}{:02x}", self.r, self.g, self.b)?;
        if self.a != 0xff {
            write!(f, "{:02x}", self.a)?;
        }
        Ok(())
    }
}

impl From<Color> for String {
    fn from(color: Color) -> Self {
        color.to_string()
    }
}
