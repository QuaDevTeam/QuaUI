//! `position: sticky`. Once the layout is final, a sticky node inside a
//! `Scroll` learns where it may move. Mirrors `src/compiler/projection/sticky.ts`.
use super::{Element, Kind};
use crate::query::ScrollMetrics;
use crate::{
    UiSurfaceNodeProjection as Node, UiSurfaceNodeRect as Rect, UiSurfaceStickyProjection as Sticky,
};
use taffy::prelude::*;

/// What a sticky element keeps from its layout style.
#[derive(Clone, Debug)]
pub(crate) struct StickyStyle {
    inset: taffy::Rect<LengthPercentageAuto>,
    /// Margins set to `auto`, which leave the area it may move in alone.
    auto_margin: taffy::Rect<bool>,
    /// Without an authored `z-index` it is painted above its siblings.
    lift: bool,
}

impl Element {
    /// CSS `position: sticky`: stay in the flow, but stop at `top`, `right`,
    /// `bottom` or `left` from the edges of the nearest [`scroll`](super::scroll)
    /// around it while its parent is in view. It is painted above its siblings
    /// unless it has a [`z_index`](Element::z_index).
    ///
    /// Clipping its parent, or another box inside the viewport, stops it from sticking.
    pub fn sticky(mut self) -> Self {
        self.layout.position = Position::Relative;
        let placement = self.placement_mut();
        placement.fixed = false;
        placement.is_sticky = true;
        self
    }

    pub(super) fn unstick(mut self) -> Self {
        if let Some(placement) = self.placement.as_deref_mut() {
            placement.is_sticky = false;
        }
        self
    }

    /// Its insets apply while its viewport scrolls, not to the layout.
    pub(super) fn take_sticky(&mut self) {
        if !self.placement.as_ref().is_some_and(|p| p.is_sticky) {
            return;
        }
        let margin = self.layout.margin;
        let style = StickyStyle {
            inset: std::mem::replace(&mut self.layout.inset, taffy::Rect::auto()),
            auto_margin: taffy::Rect {
                left: margin.left.is_auto(),
                right: margin.right.is_auto(),
                top: margin.top.is_auto(),
                bottom: margin.bottom.is_auto(),
            },
            lift: self.node.z_index == 0 && !self.node.stacking_context,
        };
        self.placement_mut().sticky = Some(style);
    }
}

/// A laid-out child: its style, untransformed box and margins.
pub(super) struct StickyChild<'a> {
    pub index: usize,
    pub style: &'a StickyStyle,
    pub layout_box: Rect,
    pub margin: taffy::Rect<f32>,
}

/// The content box of the viewport the children of `node` stick to. A box that
/// clips without scrolling takes its place, so nothing in it sticks.
pub(super) fn viewport_of(node: &Node, outer: Option<Rect>) -> Option<Rect> {
    match node.kind {
        Kind::Scroll => Some(node.content_box()),
        Kind::SafeArea => None,
        _ if node.clip_children => None,
        _ => outer,
    }
}

pub(super) fn resolve_sticky(node: &mut Node, view: Rect, is_row: bool, children: &[StickyChild]) {
    let mut area = None;
    for child in children {
        let inset = |value: LengthPercentageAuto, of: f64| {
            (!value.is_auto())
                .then(|| {
                    value
                        .resolve_to_option(of as f32, |_, _| 0.0)
                        .map(f64::from)
                })
                .flatten()
        };
        let StickyStyle {
            inset: insets,
            auto_margin,
            lift,
        } = child.style;
        let (top, right, bottom, left) = (
            inset(insets.top, view.height),
            inset(insets.right, view.width),
            inset(insets.bottom, view.height),
            inset(insets.left, view.width),
        );
        if [top, right, bottom, left].iter().all(Option::is_none) {
            continue;
        }
        let area = *area.get_or_insert_with(|| containing_area(node, is_row));
        let margin = |auto: bool, margin: f32| if auto { 0.0 } else { f64::from(margin) };
        let target = &mut node.children[child.index];
        // CSS places the untransformed margin box, so carry its rules over to `bounds`.
        let (bounds, layout) = (target.bounds, child.layout_box);
        let before = (bounds.x - layout.x, bounds.y - layout.y);
        let after = (
            before.0 + bounds.width - layout.width,
            before.1 + bounds.height - layout.height,
        );
        let x = area.x + margin(auto_margin.left, child.margin.left) + before.0;
        let y = area.y + margin(auto_margin.top, child.margin.top) + before.1;
        let end_x = area.x + area.width - margin(auto_margin.right, child.margin.right) + after.0;
        let end_y =
            area.y + area.height - margin(auto_margin.bottom, child.margin.bottom) + after.1;
        target.sticky = Some(Box::new(Sticky {
            top: top.map(|v| v + before.1),
            right: right.map(|v| v - after.0),
            bottom: bottom.map(|v| v - after.1),
            left: left.map(|v| v + before.0),
            within: Rect {
                x,
                y,
                width: (end_x - x).max(0.0),
                height: (end_y - y).max(0.0),
            },
        }));
        if *lift {
            target.z_index = 1;
            node.stacking_context = true;
        }
    }
}

/// The handle that resizes the column of a sticky cell moves with it.
pub(super) fn follow(handle: &mut Node, cell: &Node) {
    let Some(sticky) = cell.sticky.as_deref() else {
        return;
    };
    let (bounds, around) = (handle.bounds, cell.bounds);
    let (x, y) = (bounds.x - around.x, bounds.y - around.y);
    let end_x = x + bounds.width - around.width;
    let end_y = y + bounds.height - around.height;
    let within = sticky.within;
    handle.sticky = Some(Box::new(Sticky {
        top: sticky.top.map(|v| v + y),
        right: sticky.right.map(|v| v - end_x),
        bottom: sticky.bottom.map(|v| v - end_y),
        left: sticky.left.map(|v| v + x),
        within: Rect {
            x: within.x + x,
            y: within.y + y,
            width: within.width + end_x - x,
            height: within.height + end_y - y,
        },
    }));
    if handle.z_index == 0 {
        handle.z_index = cell.z_index;
    }
}

/// Where the children of a node may stick: its content box, or all the content of a viewport.
fn containing_area(node: &Node, is_row: bool) -> Rect {
    // Cells cover their row, whatever its padding.
    if is_row {
        return node.bounds;
    }
    let content = node.content_box();
    let Some(ScrollMetrics {
        viewport,
        content_width,
        content_height,
        ..
    }) = ScrollMetrics::of(node)
    else {
        return content;
    };
    Rect {
        width: content.width.max(viewport.x + content_width - content.x),
        height: content.height.max(viewport.y + content_height - content.y),
        ..content
    }
}
