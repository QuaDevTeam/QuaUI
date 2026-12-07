//! Read layout from a compiled surface: node boxes, scroll metrics, hit
//! testing and the changes between two surfaces. Layout resolves when a
//! surface compiles, so these answers are exact and synchronous, like GPUI's
//! element bounds from the previous frame. `src/compiler/shared/query.ts`
//! implements the same functions for TSX surfaces.
use crate::stacking::Preorder;
use crate::{
    Surface, UiSurfaceNodeKind as Kind, UiSurfaceNodeProjection as Node, UiSurfaceNodeRect as Rect,
};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// A scroll viewport's position and extent, in logical pixels.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScrollMetrics {
    pub scroll_x: f64,
    pub scroll_y: f64,
    /// The padding box that shows content, in stage coordinates before
    /// any enclosing viewport scrolls.
    pub viewport: Rect,
    /// The scrollable area measured from the viewport's top-left corner.
    pub content_width: f64,
    pub content_height: f64,
    pub max_scroll_x: f64,
    pub max_scroll_y: f64,
}

impl ScrollMetrics {
    /// The metrics of a scroll viewport node already in hand, or `None` for
    /// any other kind.
    pub fn of(node: &Node) -> Option<Self> {
        (node.kind == Kind::Scroll).then(|| metrics(node))
    }
}

/// Where [`Surface::scroll_into_view`] places the target, as in the DOM's
/// `scrollIntoView` and GPUI's `ScrollStrategy`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ScrollAlign {
    /// Keep the offset if the target is fully visible, otherwise move the
    /// least distance that shows it, preferring its start edge.
    #[default]
    Nearest,
    Start,
    Center,
    End,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum LayoutChangeKind {
    Added,
    Removed,
    /// The width or height changed, possibly with the position.
    Resized,
    /// Only the position changed.
    Moved,
}

/// One node's layout difference between two surfaces, matched by id.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutChange {
    pub id: String,
    pub kind: LayoutChangeKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub before: Option<Rect>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub after: Option<Rect>,
}

fn find<'a>(node: &'a Node, id: &str, ancestors: &mut Vec<&'a Node>) -> Option<&'a Node> {
    if node.id == id {
        return Some(node);
    }
    ancestors.push(node);
    for child in &node.children {
        if let Some(found) = find(child, id, ancestors) {
            return Some(found);
        }
    }
    ancestors.pop();
    None
}

fn find_mut<'a>(node: &'a mut Node, id: &str) -> Option<&'a mut Node> {
    if node.id == id {
        return Some(node);
    }
    node.children
        .iter_mut()
        .find_map(|child| find_mut(child, id))
}

fn shifted(rect: Rect, dx: f64, dy: f64) -> Rect {
    Rect {
        x: rect.x - dx,
        y: rect.y - dy,
        ..rect
    }
}

fn clips_children(node: &Node) -> bool {
    node.clip_children || matches!(node.kind, Kind::SafeArea | Kind::Scroll)
}

/// The right and bottom edges of a viewport's scrollable content: every
/// visible descendant's border box, without the contents of descendants that
/// clip their own children.
fn content_extent(node: &Node, right: &mut f64, bottom: &mut f64) {
    for child in node.children.iter().filter(|child| child.visible) {
        *right = right.max(child.bounds.x + child.bounds.width);
        *bottom = bottom.max(child.bounds.y + child.bounds.height);
        if !clips_children(child) && child.kind != Kind::Spacer {
            content_extent(child, right, bottom);
        }
    }
}

fn metrics(node: &Node) -> ScrollMetrics {
    let viewport = node.padding_box();
    let (mut right, mut bottom) = (viewport.x + viewport.width, viewport.y + viewport.height);
    content_extent(node, &mut right, &mut bottom);
    let content_width = right - viewport.x;
    let content_height = bottom - viewport.y;
    ScrollMetrics {
        scroll_x: node.scroll_offset_x,
        scroll_y: node.scroll_offset_y,
        viewport,
        content_width,
        content_height,
        max_scroll_x: (content_width - viewport.width).max(0.0),
        max_scroll_y: (content_height - viewport.height).max(0.0),
    }
}

fn align(
    current: f64,
    start: f64,
    size: f64,
    view_start: f64,
    view_size: f64,
    how: ScrollAlign,
) -> f64 {
    let to_start = current + start - view_start;
    let to_end = current + (start + size) - (view_start + view_size);
    match how {
        ScrollAlign::Start => to_start,
        ScrollAlign::End => to_end,
        ScrollAlign::Center => current + (start + size / 2.0) - (view_start + view_size / 2.0),
        ScrollAlign::Nearest if start < view_start || size > view_size => to_start,
        ScrollAlign::Nearest if start + size > view_start + view_size => to_end,
        ScrollAlign::Nearest => current,
    }
}

impl Surface {
    /// The first node with this id in document order.
    pub fn node(&self, id: &str) -> Option<&Node> {
        find(self.root.as_ref()?, id, &mut Vec::new())
    }

    /// The node's border box from layout, in stage coordinates. Scroll
    /// offsets do not move it.
    pub fn rect(&self, id: &str) -> Option<Rect> {
        self.node(id).map(|node| node.bounds)
    }

    /// Where the node's border box appears on the stage after enclosing
    /// viewports scroll, like the DOM's `getBoundingClientRect`. Clipping does
    /// not shrink it.
    pub fn client_rect(&self, id: &str) -> Option<Rect> {
        let mut ancestors = Vec::new();
        let node = find(self.root.as_ref()?, id, &mut ancestors)?;
        let (dx, dy) = ancestors
            .iter()
            .filter(|a| a.kind == Kind::Scroll)
            .fold((0.0, 0.0), |(x, y), a| {
                (x + a.scroll_offset_x, y + a.scroll_offset_y)
            });
        Some(shifted(node.bounds, dx, dy))
    }

    /// Record a scroll position, for example one a scroll intent reported,
    /// so later queries see what the host shows. Returns `false` when no
    /// scroll viewport has this id.
    pub fn set_scroll_offset(&mut self, id: &str, x: f64, y: f64) -> bool {
        match self.root.as_mut().and_then(|root| find_mut(root, id)) {
            Some(node) if node.kind == Kind::Scroll => {
                node.scroll_offset_x = x;
                node.scroll_offset_y = y;
                true
            }
            _ => false,
        }
    }

    /// The position and extent of the scroll viewport with this id.
    pub fn scroll_metrics(&self, id: &str) -> Option<ScrollMetrics> {
        self.node(id)
            .filter(|node| node.kind == Kind::Scroll)
            .map(metrics)
    }

    /// The `(x, y)` offset that brings `target`, a descendant of the viewport
    /// `scroll`, into view. Set it with `scroll_x`/`scroll_y` (`scrollX`/`scrollY`
    /// in TSX) on the next surface. The result stays within the scroll range.
    pub fn scroll_into_view(
        &self,
        scroll: &str,
        target: &str,
        how: ScrollAlign,
    ) -> Option<(f64, f64)> {
        let viewport = self.node(scroll).filter(|node| node.kind == Kind::Scroll)?;
        let mut ancestors = Vec::new();
        let node = find(viewport, target, &mut ancestors)?;
        if std::ptr::eq(node, viewport) {
            return None;
        }
        // Viewports nested inside `scroll` move the target too.
        let (dx, dy) = ancestors[1..]
            .iter()
            .filter(|a| a.kind == Kind::Scroll)
            .fold((0.0, 0.0), |(x, y), a| {
                (x + a.scroll_offset_x, y + a.scroll_offset_y)
            });
        let m = metrics(viewport);
        let at = shifted(node.bounds, dx + m.scroll_x, dy + m.scroll_y);
        let view = m.viewport;
        let x = align(m.scroll_x, at.x, at.width, view.x, view.width, how);
        let y = align(m.scroll_y, at.y, at.height, view.y, view.height, how);
        Some((x.clamp(0.0, m.max_scroll_x), y.clamp(0.0, m.max_scroll_y)))
    }

    /// The topmost visible node whose box contains the stage point, after
    /// scrolling and inside every clipping ancestor, like the DOM's
    /// `elementFromPoint`. Paint order decides between overlapping nodes.
    pub fn node_at(&self, x: f64, y: f64) -> Option<&Node> {
        let root = self.root.as_ref()?;
        let tree = Preorder::new(root);
        let spans = tree.spans();
        let inside = |r: Rect| x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height;
        let mut best: Option<(usize, &Node)> = None;
        let mut stack = vec![(0usize, 0.0, 0.0)];
        while let Some((index, dx, dy)) = stack.pop() {
            let node = tree.nodes[index];
            if !node.visible {
                continue;
            }
            let bounds = shifted(node.bounds, dx, dy);
            if inside(bounds) && best.is_none_or(|(rank, _)| spans[index].start > rank) {
                best = Some((spans[index].start, node));
            }
            // A clipping box hides descendants outside its padding box.
            if node.kind == Kind::Spacer
                || (clips_children(node) && !inside(shifted(node.padding_box(), dx, dy)))
            {
                continue;
            }
            let (cx, cy) = if node.kind == Kind::Scroll {
                (dx + node.scroll_offset_x, dy + node.scroll_offset_y)
            } else {
                (dx, dy)
            };
            stack.extend(tree.children(index).map(|child| (child, cx, cy)));
        }
        best.map(|(_, node)| node)
    }

    /// Hit-test a stage point against a `Canvas` node's vector commands that
    /// carry a `hit_id`, accounting for enclosing scroll offsets and the node's
    /// content box.
    pub fn canvas_hit_test(&self, id: &str, stage_x: f64, stage_y: f64) -> Option<&str> {
        let mut ancestors = Vec::new();
        let node = find(self.root.as_ref()?, id, &mut ancestors)?;
        if node.kind != Kind::Canvas {
            return None;
        }
        let canvas = node.canvas.as_ref()?;
        let (dx, dy) = ancestors
            .iter()
            .filter(|a| a.kind == Kind::Scroll)
            .fold((0.0, 0.0), |(x, y), a| {
                (x + a.scroll_offset_x, y + a.scroll_offset_y)
            });
        let content = shifted(node.content_box(), dx, dy);
        crate::canvas::hit_test(canvas, content, stage_x, stage_y)
    }

    /// What moved, resized, appeared or disappeared since `previous`, by id,
    /// in layout coordinates. Changes follow this surface's document order,
    /// then removals in the previous surface's order. Call it after each
    /// compile to observe resizing and mutation.
    pub fn layout_changes(&self, previous: &Surface) -> Vec<LayoutChange> {
        fn boxes(surface: &Surface) -> Vec<(&str, Rect)> {
            fn walk<'a>(node: &'a Node, out: &mut Vec<(&'a str, Rect)>) {
                out.push((&node.id, node.bounds));
                node.children.iter().for_each(|child| walk(child, out));
            }
            let mut out = Vec::new();
            if let Some(root) = &surface.root {
                walk(root, &mut out);
            }
            out
        }
        let (before, after) = (boxes(previous), boxes(self));
        fn index<'a>(list: &[(&'a str, Rect)]) -> HashMap<&'a str, Rect> {
            let mut map = HashMap::with_capacity(list.len());
            for &(id, rect) in list {
                map.entry(id).or_insert(rect);
            }
            map
        }
        let (old, new) = (index(&before), index(&after));
        let mut changes = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for &(id, rect) in &after {
            if !seen.insert(id) {
                continue;
            }
            let kind = match old.get(id) {
                None => Some(LayoutChangeKind::Added),
                Some(was) if was.width != rect.width || was.height != rect.height => {
                    Some(LayoutChangeKind::Resized)
                }
                Some(was) if was.x != rect.x || was.y != rect.y => Some(LayoutChangeKind::Moved),
                Some(_) => None,
            };
            if let Some(kind) = kind {
                changes.push(LayoutChange {
                    id: id.into(),
                    kind,
                    before: old.get(id).copied(),
                    after: Some(rect),
                });
            }
        }
        let mut gone = std::collections::HashSet::new();
        for &(id, rect) in &before {
            if !new.contains_key(id) && gone.insert(id) {
                changes.push(LayoutChange {
                    id: id.into(),
                    kind: LayoutChangeKind::Removed,
                    before: Some(rect),
                    after: None,
                });
            }
        }
        changes
    }
}
