//! Coordinates across scaled nodes. A node's `bounds` is in its parent's
//! layout space. Its own content is laid out before `scale`, from the box's
//! top-left corner. `src/compiler/shared/space.ts` implements the same mapping.
use crate::paint::resolve_rotate_deg;
use crate::{
    UiSurfaceNodeKind as Kind, UiSurfaceNodeProjection as Node, UiSurfaceNodeRect as Rect,
    UiSurfaceResolvedStyle as Style, UiSurfaceScaleProjection as Scale,
};

impl Rect {
    /// The box before `scale`, with the same top-left corner.
    pub fn unscaled(self, scale: Scale) -> Self {
        Self {
            width: self.width / scale.x,
            height: self.height / scale.y,
            ..self
        }
    }
}

/// Where a layout space sits on the stage: scale about its origin, then move.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Offset {
    pub x: f64,
    pub y: f64,
    /// The scale of all enclosing nodes together.
    pub scale: Scale,
}

impl Offset {
    pub fn new(x: f64, y: f64) -> Self {
        Self {
            x,
            y,
            scale: Scale::default(),
        }
    }

    /// A rectangle of this space on the stage.
    pub fn rect(self, rect: Rect) -> Rect {
        Rect {
            x: rect.x * self.scale.x + self.x,
            y: rect.y * self.scale.y + self.y,
            width: rect.width * self.scale.x,
            height: rect.height * self.scale.y,
        }
    }

    /// The point of this space shown at a stage point.
    pub fn local(self, x: f64, y: f64) -> (f64, f64) {
        ((x - self.x) / self.scale.x, (y - self.y) / self.scale.y)
    }

    /// The space `node` lays its padding, text and descendants out in when it
    /// is painted as `painted`, before its own scrolling.
    pub fn inside(self, node: &Node, painted: PaintedBox) -> Self {
        let PaintedBox { bounds, scale } = painted;
        Self {
            x: self.x + self.scale.x * (bounds.x - node.bounds.x * scale.x),
            y: self.y + self.scale.y * (bounds.y - node.bounds.y * scale.y),
            scale: scale.within(self.scale),
        }
    }

    /// This space after `node`, whose content it holds, has scrolled.
    pub fn scrolled(self, node: &Node) -> Self {
        if node.kind != Kind::Scroll {
            return self;
        }
        self.shifted((-node.scroll_offset_x, -node.scroll_offset_y))
    }

    pub(crate) fn shifted(self, (x, y): (f64, f64)) -> Self {
        Self {
            x: self.x + x * self.scale.x,
            y: self.y + y * self.scale.y,
            ..self
        }
    }
}

/// The part of a `Scroll`'s content that shows inside its padding, in the
/// coordinates of its children's `bounds`.
pub fn scrolled_view(node: &Node) -> Rect {
    let content = node.content_box();
    Rect {
        x: content.x + node.scroll_offset_x,
        y: content.y + node.scroll_offset_y,
        ..content
    }
}

/// How far `position: sticky` moves a node from its `bounds` on each axis.
/// `view` is the [`scrolled_view`] of its viewport. As in CSS, the left and
/// top edges win over the right and bottom ones.
pub fn sticky_shift(node: &Node, view: Option<Rect>) -> (f64, f64) {
    let (Some(sticky), Some(view)) = (&node.sticky, view) else {
        return (0.0, 0.0);
    };
    #[derive(Clone, Copy)]
    struct Span(f64, f64);
    let axis = |Span(start, size): Span,
                Span(view, view_size): Span,
                Span(first, room): Span,
                before: Option<f64>,
                after: Option<f64>| {
        let mut moved = 0.0;
        if let Some(after) = after {
            moved = (view + view_size - after - start - size)
                .min(0.0)
                .max((first - start).min(0.0));
        }
        if let Some(before) = before {
            moved += (view + before - start - moved)
                .max(0.0)
                .min((first + room - start - size - moved).max(0.0));
        }
        moved
    };
    let (bounds, within) = (node.bounds, sticky.within);
    (
        axis(
            Span(bounds.x, bounds.width),
            Span(view.x, view.width),
            Span(within.x, within.width),
            sticky.left,
            sticky.right,
        ),
        axis(
            Span(bounds.y, bounds.height),
            Span(view.y, view.height),
            Span(within.y, within.height),
            sticky.top,
            sticky.bottom,
        ),
    )
}

/// The view of a subtree that moved with a sticky node.
pub(crate) fn shifted_view(view: Option<Rect>, (x, y): (f64, f64)) -> Option<Rect> {
    view.map(|view| Rect {
        x: view.x - x,
        y: view.y - y,
        ..view
    })
}

/// A layout space that may also be turned: `[a, b, c, d, e, f]` as in CSS
/// `matrix()`. Hosts turn whole nodes while compositing, so [`Offset`] has no
/// angle. Queries need the stage position of a single point.
#[derive(Clone, Copy)]
pub(crate) struct Affine([f64; 6]);

impl Affine {
    pub const UPRIGHT: Self = Self([1.0, 0.0, 0.0, 1.0, 0.0, 0.0]);

    fn shift(self, x: f64, y: f64) -> Self {
        let Self([a, b, c, d, e, f]) = self;
        Self([a, b, c, d, e + a * x + c * y, f + b * x + d * y])
    }

    /// The space `node.bounds` is painted in: its parent's, turned about the
    /// center of the box.
    pub fn turned(self, node: &Node) -> Self {
        let radians = resolve_rotate_deg(&node.style).to_radians();
        if radians == 0.0 {
            return self;
        }
        let r = node.bounds;
        let (x, y) = (r.x + r.width / 2.0, r.y + r.height / 2.0);
        let (sin, cos) = direction(radians);
        let Self([a, b, c, d, e, f]) = self.shift(x, y);
        let (right, down) = (
            (a * cos + c * sin, b * cos + d * sin),
            (c * cos - a * sin, d * cos - b * sin),
        );
        Self([right.0, right.1, down.0, down.1, e, f]).shift(-x, -y)
    }

    /// The space of the padding, text and descendants of `node` in its
    /// [`turned`](Self::turned) space, before its own scrolling.
    pub fn content(self, node: &Node) -> Self {
        let (Rect { x, y, .. }, scale) = (node.bounds, node.style.painted_scale());
        let Self([a, b, c, d, e, f]) = self.shift(x - x * scale.x, y - y * scale.y);
        Self([a * scale.x, b * scale.x, c * scale.y, d * scale.y, e, f])
    }

    /// This content space after `node` has scrolled.
    pub fn scrolled(self, node: &Node) -> Self {
        if node.kind != Kind::Scroll {
            return self;
        }
        self.shift(-node.scroll_offset_x, -node.scroll_offset_y)
    }

    /// The space the children of a node in this space are laid out in.
    pub fn descend(self, node: &Node) -> Self {
        self.turned(node).content(node).scrolled(node)
    }

    /// The upright box around a rectangle of this space.
    pub fn box_around(self, r: Rect) -> Rect {
        let Self([a, b, c, d, e, f]) = self;
        Rect {
            x: a * r.x + c * r.y + e + (a * r.width).min(0.0) + (c * r.height).min(0.0),
            y: b * r.x + d * r.y + f + (b * r.width).min(0.0) + (d * r.height).min(0.0),
            width: (a * r.width).abs() + (c * r.height).abs(),
            height: (b * r.width).abs() + (d * r.height).abs(),
        }
    }

    /// The point of this space shown at a stage point.
    pub fn local(self, x: f64, y: f64) -> (f64, f64) {
        let Self([a, b, c, d, e, f]) = self;
        let determinant = a * d - b * c;
        (
            (d * (x - e) - c * (y - f)) / determinant,
            (a * (y - f) - b * (x - e)) / determinant,
        )
    }
}

/// A layout space and what its viewport shows of it, as far as sticky nodes need.
#[derive(Clone, Copy)]
pub(crate) struct Frame {
    pub space: Affine,
    view: Option<Rect>,
}

impl Frame {
    pub const ROOT: Self = Self {
        space: Affine::UPRIGHT,
        view: None,
    };

    /// The frame `node.bounds` is painted in, after it sticks to its viewport.
    pub fn stuck(self, node: &Node) -> Self {
        let shift = sticky_shift(node, self.view);
        if shift == (0.0, 0.0) {
            return self;
        }
        Self {
            space: self.space.shift(shift.0, shift.1),
            view: shifted_view(self.view, shift),
        }
    }

    /// The frame of the children of a node in this frame.
    pub fn descend(self, node: &Node) -> Self {
        let Self { space, view } = self.stuck(node);
        Self {
            space: space.descend(node),
            view: if node.kind == Kind::Scroll {
                Some(scrolled_view(node))
            } else {
                view
            },
        }
    }
}

/// A node's border box and scale as painted now.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PaintedBox {
    /// In the coordinates of `node.bounds`.
    pub bounds: Rect,
    pub scale: Scale,
}

impl PaintedBox {
    pub fn new(bounds: Rect, style: &Style) -> Self {
        Self {
            bounds,
            scale: style.painted_scale(),
        }
    }

    /// The box as authored, without an interaction state.
    pub fn of(node: &Node) -> Self {
        Self::new(node.bounds, &node.style)
    }
}

/// `transform-origin` as fractions of the box.
fn origin(style: &Style) -> (f64, f64) {
    style
        .transform_origin
        .map_or((0.5, 0.5), |origin| (origin.x, origin.y))
}

/// The sine and cosine, rounded so that right angles are exact and every
/// backend agrees.
pub(crate) fn direction(radians: f64) -> (f64, f64) {
    let round = |v: f64| (v * 1e12 + 0.5).floor() / 1e12;
    (round(radians.sin()), round(radians.cos()))
}

fn rotate_point(x: f64, y: f64, radians: f64) -> (f64, f64) {
    let (sin, cos) = direction(radians);
    (x * cos - y * sin, x * sin + y * cos)
}

/// Hosts rotate a node about the center of `bounds`. This is how far rotating
/// a box of that size about `transform-origin` moves its center.
fn swing(width: f64, height: f64, style: &Style) -> (f64, f64) {
    let radians = resolve_rotate_deg(style).to_radians();
    let origin = origin(style);
    if radians == 0.0 || origin == (0.5, 0.5) {
        return (0.0, 0.0);
    }
    let (x, y) = ((0.5 - origin.0) * width, (0.5 - origin.1) * height);
    let turned = rotate_point(x, y, radians);
    (turned.0 - x, turned.1 - y)
}

/// Where the painted box's `transform-origin` is.
pub(crate) fn pivot(bounds: Rect, style: &Style) -> (f64, f64) {
    let origin = origin(style);
    let (dx, dy) = swing(bounds.width, bounds.height, style);
    (
        bounds.x + origin.0 * bounds.width - dx,
        bounds.y + origin.1 * bounds.height - dy,
    )
}

/// The box CSS scales and rotates about the origin to give `bounds`, to a
/// millionth of a pixel. It does not change with `scale` or `rotate`, so
/// transitions animate them apart.
pub(crate) fn placement_box(bounds: Rect, style: &Style) -> Rect {
    let scale = style.painted_scale();
    let (dx, dy) = swing(bounds.width, bounds.height, style);
    if scale.is_identity() && (dx, dy) == (0.0, 0.0) {
        return bounds;
    }
    let origin = origin(style);
    let round = |v: f64| (v * 1e6 + 0.5).floor() / 1e6;
    let width = round(bounds.width / scale.x);
    let height = round(bounds.height / scale.y);
    Rect {
        x: round(bounds.x - dx - (width - bounds.width) * origin.0),
        y: round(bounds.y - dy - (height - bounds.height) * origin.1),
        width,
        height,
    }
}

/// The painted box for a [`placement_box`].
pub(crate) fn placed_box(layout: Rect, style: &Style) -> Rect {
    let scale = style.painted_scale();
    let (width, height) = (layout.width * scale.x, layout.height * scale.y);
    let (dx, dy) = swing(width, height, style);
    let origin = origin(style);
    Rect {
        x: layout.x + dx + (layout.width - width) * origin.0,
        y: layout.y + dy + (layout.height - height) * origin.1,
        width,
        height,
    }
}
