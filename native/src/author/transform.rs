//! Stage placement and CSS transforms. Layout uses the untransformed box;
//! transforms move and scale the painted box afterwards, as in CSS and TSX.
use super::{AnimationList, DefiniteLength, Element, Pixels, Styled};
use crate::{
    UiSurfaceBackgroundPositionProjection as Position, UiSurfaceNodeRect as Rect,
    UiSurfaceResolvedStyle as Paint, UiSurfaceScaleProjection as Scale,
};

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

impl Translate {
    /// Pixels, then a fraction of the element's own size on this axis.
    fn parts(self) -> (f64, f64) {
        match self {
            Self::Px(px) => (px, 0.0),
            Self::Fraction(fraction) => (0.0, fraction),
        }
    }
}

/// The functions of a CSS `transform`, applied in the order they are called.
/// They are combined at once into a move, then a rotation, then a scale.
///
/// A rotation by other than a right angle after a [`scale_xy`](Self::scale_xy)
/// with unequal axes also skews the box in CSS, which a surface cannot
/// express. It is painted with the closest scale, without the skew.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TransformList {
    /// Pixels, then fractions of the box's width and height, for x and y.
    offset: [[f64; 3]; 2],
    rotate_deg: Option<f64>,
    scale: (f64, f64),
}

impl Default for TransformList {
    fn default() -> Self {
        Self {
            offset: [[0.0; 3]; 2],
            rotate_deg: None,
            scale: (1.0, 1.0),
        }
    }
}

impl TransformList {
    /// CSS `translate(x, y)`, along the axes as turned and scaled so far.
    pub fn translate(self, x: impl Into<Translate>, y: impl Into<Translate>) -> Self {
        let ((px_x, width), (px_y, height)) = (x.into().parts(), y.into().parts());
        self.moved([[px_x, width, 0.0], [px_y, 0.0, height]])
    }

    /// CSS `rotate(Ndeg)`, clockwise.
    pub fn rotate(mut self, degrees: impl Into<f64>) -> Self {
        let degrees = degrees.into();
        let (sin, cos) = turn(degrees);
        let mix = |a: f64, b: f64| {
            if a == b {
                return a;
            }
            ((a * cos * cos + b * sin * sin) * 1e9 + 0.5).floor() / 1e9
        };
        let (x, y) = self.scale;
        self.scale = (mix(x, y), mix(y, x));
        self.rotate_deg = Some(self.rotate_deg.unwrap_or(0.0) + degrees);
        self
    }

    /// CSS `scale(s)`.
    pub fn scale(self, scale: impl Into<f64>) -> Self {
        let scale = scale.into();
        self.scale_xy(scale, scale)
    }

    /// CSS `scale(x, y)`.
    pub fn scale_xy(mut self, x: impl Into<f64>, y: impl Into<f64>) -> Self {
        self.scale.0 *= x.into();
        self.scale.1 *= y.into();
        self
    }

    /// Pixels, then fractions of the box's width and height, for x and y.
    pub(super) fn offset(&self) -> [[f64; 3]; 2] {
        self.offset
    }

    pub(super) fn rotate_deg(&self) -> Option<f64> {
        self.rotate_deg
    }

    pub(super) fn scale_factors(&self) -> (f64, f64) {
        self.scale
    }

    fn moved(mut self, by: [[f64; 3]; 2]) -> Self {
        let (sin, cos) = turn(self.rotate_deg.unwrap_or(0.0));
        let (x, y) = self.scale;
        for (offset, [by_x, by_y]) in self
            .offset
            .iter_mut()
            .zip([[cos * x, -sin * y], [sin * x, cos * y]])
        {
            for (i, value) in offset.iter_mut().enumerate() {
                *value += by_x * by[0][i] + by_y * by[1][i];
            }
        }
        self
    }

    fn then(self, next: Self) -> Self {
        let moved = self.moved(next.offset);
        let turned = match next.rotate_deg {
            Some(degrees) => moved.rotate(degrees),
            None => moved,
        };
        turned.scale_xy(next.scale.0, next.scale.1)
    }
}

fn turn(degrees: f64) -> (f64, f64) {
    crate::space::direction((degrees % 360.0).to_radians())
}

/// The CSS transform properties set on an element or one of its states. A
/// state keeps the element's properties it does not set, as CSS cascades them.
/// `rotate` is paint: see [`Styled::rotate`].
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Transform {
    pub translate: Option<(Translate, Translate)>,
    pub scale: Option<(f64, f64)>,
    pub list: Option<TransformList>,
    /// `transform-origin` as fractions of the box: (0.5, 0.5) is the center.
    pub origin: Option<(f64, f64)>,
}

impl Transform {
    pub fn is_set(&self) -> bool {
        *self != Self::default()
    }

    /// This transform's properties, falling back to `base` for those it leaves unset.
    pub fn over(self, base: Transform) -> Transform {
        Transform {
            translate: self.translate.or(base.translate),
            scale: self.scale.or(base.scale),
            list: self.list.or(base.list),
            origin: self.origin.or(base.origin),
        }
    }

    /// All transform properties in one list. `rotate` is the CSS property of that name.
    pub(super) fn combined(&self, rotate: Option<f64>) -> TransformList {
        // CSS applies `translate`, `rotate` and `scale`, then `transform`.
        let mut combined = TransformList::default();
        if let Some((x, y)) = self.translate {
            combined = combined.translate(x, y);
        }
        if let Some(degrees) = rotate {
            combined = combined.rotate(degrees);
        }
        let (x, y) = self.scale.unwrap_or((1.0, 1.0));
        combined.scale_xy(x, y).then(self.list.unwrap_or_default())
    }

    /// Set how `style` is painted, and return its painted box: moved, then
    /// scaled and rotated about the origin. Hosts turn it about its center.
    /// `style.rotate_deg` is the CSS `rotate` property when this is called.
    pub(crate) fn resolve(&self, rect: Rect, style: &mut Paint) -> Rect {
        let combined = self.combined(style.rotate_deg);
        style.rotate_deg = combined.rotate_deg;
        style.scale = Some(Scale::new(combined.scale.0, combined.scale.1))
            .filter(|scale| !scale.is_identity());
        style.transform_origin = self
            .origin
            .filter(|origin| *origin != (0.5, 0.5))
            .map(|(x, y)| Position { x, y });
        let along = |[px, width, height]: [f64; 3]| px + width * rect.width + height * rect.height;
        let moved = Rect {
            x: rect.x + along(combined.offset[0]),
            y: rect.y + along(combined.offset[1]),
            ..rect
        };
        crate::space::placed_box(moved, style)
    }
}

/// Paint, transform and animation overrides for `hover`, `active`, `focus` and
/// `focus_visible`. All [`Styled`] paint modifiers work here.
#[derive(Clone, Debug, Default)]
pub struct StateStyle {
    pub paint: Paint,
    pub transform: Transform,
    pub animations: AnimationList,
}

impl Styled for StateStyle {
    fn paint_mut(&mut self) -> &mut Paint {
        &mut self.paint
    }
}

/// `translate`, `scale`, `transform` and `origin`, on elements and their states.
pub trait Transformable: Sized {
    fn transform_mut(&mut self) -> &mut Transform;

    /// CSS `translate: x y` in logical pixels or `relative(f)` fractions of the element's own box.
    fn translate(mut self, x: impl Into<Translate>, y: impl Into<Translate>) -> Self {
        self.transform_mut().translate = Some((x.into(), y.into()));
        self
    }

    /// CSS `scale: s`. It magnifies the box together with its text and descendants.
    fn scale(self, scale: impl Into<f64>) -> Self {
        let scale = scale.into();
        self.scale_xy(scale, scale)
    }

    /// CSS `scale: x y`.
    fn scale_xy(mut self, x: impl Into<f64>, y: impl Into<f64>) -> Self {
        self.transform_mut().scale = Some((x.into(), y.into()));
        self
    }

    /// CSS `transform`: functions applied in the order called, after
    /// `translate`, `rotate` and `scale`. `.transform(|t| t.rotate(90).translate(10, 0))`
    /// moves the element down. A state that returns `t` unchanged has `transform: none`.
    fn transform(mut self, build: impl FnOnce(TransformList) -> TransformList) -> Self {
        self.transform_mut().list = Some(build(TransformList::default()));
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
        self.unstick()
    }

    /// CSS `pointer-events: none`: input passes through this element, so it
    /// sends no click, key, pointer or scroll intents.
    pub fn pointer_events_none(mut self) -> Self {
        self.node.pointer_events_none = true;
        self
    }

    /// `fixed().left(x).top(y)`, as the TSX `x` / `y` props do.
    pub fn at(self, x: impl Into<f64>, y: impl Into<f64>) -> Self {
        self.fixed().left(x.into()).top(y.into())
    }
}
