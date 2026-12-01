//! Stage placement and CSS transforms. Layout uses the untransformed box;
//! transforms move and scale the painted box afterwards, as in CSS and TSX.
use super::{DefiniteLength, Element, Pixels, Styled};
use crate::{UiSurfaceNodeRect as Rect, UiSurfaceResolvedStyle as Paint};

/// A translation offset on one axis: logical pixels or a fraction of the element's own box.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Translate {
    Px(f64),
    Fraction(f64),
}

impl From<i32> for Translate {
    fn from(value: i32) -> Self {
        Self::Px(f64::from(value))
    }
}

impl From<u32> for Translate {
    fn from(value: u32) -> Self {
        Self::Px(f64::from(value))
    }
}

impl From<f32> for Translate {
    fn from(value: f32) -> Self {
        Self::Px(f64::from(value))
    }
}

impl From<f64> for Translate {
    fn from(value: f64) -> Self {
        Self::Px(value)
    }
}

impl From<Pixels> for Translate {
    fn from(value: Pixels) -> Self {
        Self::Px(f64::from(value.0))
    }
}

impl From<DefiniteLength> for Translate {
    fn from(value: DefiniteLength) -> Self {
        match value {
            DefiniteLength::Px(px) => Self::Px(f64::from(px)),
            DefiniteLength::Fraction(f) => Self::Fraction(f64::from(f)),
        }
    }
}

/// The parts of a CSS transform set on an element or one of its states. A
/// state keeps the element's parts it does not set, as CSS cascades them.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Transform {
    pub translate: Option<(f64, f64)>,
    pub translate_percent: Option<(f64, f64)>,
    pub scale: Option<(f64, f64)>,
    /// `transform-origin` as fractions of the box: (0.5, 0.5) is the center.
    pub origin: Option<(f64, f64)>,
}

impl Transform {
    pub fn is_set(&self) -> bool {
        self.translate.is_some()
            || self.translate_percent.is_some()
            || self.scale.is_some()
            || self.origin.is_some()
    }

    /// This transform's parts, falling back to `base` for those it leaves unset.
    pub fn over(self, base: Transform) -> Transform {
        let has_translate = self.translate.is_some() || self.translate_percent.is_some();
        Transform {
            translate: if has_translate {
                self.translate
            } else {
                base.translate
            },
            translate_percent: if has_translate {
                self.translate_percent
            } else {
                base.translate_percent
            },
            scale: self.scale.or(base.scale),
            origin: self.origin.or(base.origin),
        }
    }

    /// The painted box: scale about the origin, then translate.
    pub fn apply(&self, rect: Rect) -> Rect {
        let (px_x, px_y) = self.translate.unwrap_or((0.0, 0.0));
        let (pct_x, pct_y) = self.translate_percent.unwrap_or((0.0, 0.0));
        let tx = px_x + pct_x * rect.width;
        let ty = px_y + pct_y * rect.height;
        let (sx, sy) = self.scale.unwrap_or((1.0, 1.0));
        let (ox, oy) = self.origin.unwrap_or((0.5, 0.5));
        let width = rect.width * sx;
        let height = rect.height * sy;
        Rect {
            x: rect.x + tx + (rect.width - width) * ox,
            y: rect.y + ty + (rect.height - height) * oy,
            width,
            height,
        }
    }
}

/// Paint and transform overrides for `hover`, `active`, `focus` and
/// `focus_visible`. All [`Styled`] paint modifiers work here.
#[derive(Clone, Debug, Default)]
pub struct StateStyle {
    pub paint: Paint,
    pub transform: Transform,
}

impl Styled for StateStyle {
    fn paint_mut(&mut self) -> &mut Paint {
        &mut self.paint
    }
}

/// `translate`, `scale` and `origin`, on elements and their states.
pub trait Transformable: Sized {
    fn transform_mut(&mut self) -> &mut Transform;

    /// CSS `translate: x y` in logical pixels or `relative(f)` fractions of the element's own box.
    fn translate(mut self, x: impl Into<Translate>, y: impl Into<Translate>) -> Self {
        let (px_x, pct_x) = match x.into() {
            Translate::Px(v) => (v, 0.0),
            Translate::Fraction(f) => (0.0, f),
        };
        let (px_y, pct_y) = match y.into() {
            Translate::Px(v) => (v, 0.0),
            Translate::Fraction(f) => (0.0, f),
        };
        let t = self.transform_mut();
        t.translate = Some((px_x, px_y));
        t.translate_percent = if pct_x != 0.0 || pct_y != 0.0 {
            Some((pct_x, pct_y))
        } else {
            None
        };
        self
    }

    /// CSS `scale: s`.
    fn scale(self, scale: impl Into<f64>) -> Self {
        let scale = scale.into();
        self.scale_xy(scale, scale)
    }

    /// CSS `scale: x y`.
    fn scale_xy(mut self, x: impl Into<f64>, y: impl Into<f64>) -> Self {
        self.transform_mut().scale = Some((x.into(), y.into()));
        self
    }

    /// CSS `transform-origin` as fractions of the box: `origin(0, 0)` is the top left.
    fn origin(mut self, x: impl Into<f64>, y: impl Into<f64>) -> Self {
        self.transform_mut().origin = Some((x.into(), y.into()));
        self
    }
}

impl Transformable for StateStyle {
    fn transform_mut(&mut self) -> &mut Transform {
        &mut self.transform
    }
}

impl Transformable for Element {
    fn transform_mut(&mut self) -> &mut Transform {
        &mut self.placement_mut().transform
    }
}

impl Element {
    /// CSS `position: fixed`: place at stage coordinates given by `left` and
    /// `top`, out of flow. Ancestors' positions do not move it.
    pub fn fixed(mut self) -> Self {
        self.placement_mut().fixed = true;
        self.layout.position = taffy::style::Position::Absolute;
        self
    }

    /// CSS `pointer-events: none`: input passes through this element, so it
    /// sends no click, key, pointer or scroll intents.
    pub fn pointer_events_none(mut self) -> Self {
        self.placement_mut().pointer_events_none = true;
        self
    }

    /// `fixed().left(x).top(y)`, as the TSX `x` / `y` props do.
    pub fn at(self, x: impl Into<f64>, y: impl Into<f64>) -> Self {
        self.fixed().left(x.into()).top(y.into())
    }
}
