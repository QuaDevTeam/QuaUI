//! Read layout from a compiled surface: node boxes, scroll metrics, hit
//! testing and the changes between two surfaces. Layout resolves when a
//! surface compiles, so these answers are exact and synchronous, like GPUI's
//! element bounds from the previous frame. `src/compiler/shared/query.ts`
//! implements the same functions for TSX surfaces.
use crate::space::{Affine, Frame};
use crate::stacking::Preorder;
use crate::{
    Surface, UiSurfaceNodeKind as Kind, UiSurfaceNodeProjection as Node, UiSurfaceNodeRect as Rect,
    UiSurfaceTextRunProjection as Run,
};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// A scroll viewport's position and extent, in logical pixels.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScrollMetrics {
    pub scroll_x: f64,
    pub scroll_y: f64,
    /// The padding box that shows content, before any enclosing viewport
    /// scrolls and before this node's `scale`. All lengths here are in the
    /// units its content is laid out in, like the DOM's `clientWidth`.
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

pub(crate) fn find<'a>(
    node: &'a Node,
    id: &str,
    ancestors: &mut Vec<&'a Node>,
) -> Option<&'a Node> {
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

fn find_run<'a>(node: &'a Node, id: &str) -> Option<(&'a Node, &'a Run)> {
    let own = node.runs.iter().find(|run| run.id.as_deref() == Some(id));
    own.map(|run| (node, run))
        .or_else(|| node.children.iter().find_map(|child| find_run(child, id)))
}

fn find_mut<'a>(node: &'a mut Node, id: &str) -> Option<&'a mut Node> {
    if node.id == id {
        return Some(node);
    }
    node.children
        .iter_mut()
        .find_map(|child| find_mut(child, id))
}

/// The space of the last ancestor's children.
fn within<'a>(space: Affine, ancestors: impl IntoIterator<Item = &'a &'a Node>) -> Affine {
    ancestors
        .into_iter()
        .fold(space, |space, node| space.descend(node))
}

/// The frame of the last ancestor's children, after sticky ancestors moved.
fn frame_of(ancestors: &[&Node]) -> Frame {
    ancestors
        .iter()
        .fold(Frame::ROOT, |frame, node| frame.descend(node))
}

fn clips_children(node: &Node) -> bool {
    node.clip_children || matches!(node.kind, Kind::SafeArea | Kind::Scroll)
}

/// The right and bottom edges of a viewport's scrollable content: every
/// visible descendant's border box, without the contents of descendants that
/// clip their own children. Sticking never makes the content larger, so this
/// uses places in the layout.
fn content_extent(node: &Node, space: Affine, right: &mut f64, bottom: &mut f64) {
    for child in node.children.iter().filter(|child| child.visible) {
        let bounds = space.turned(child).box_around(child.bounds);
        *right = right.max(bounds.x + bounds.width);
        *bottom = bottom.max(bounds.y + bounds.height);
        if !clips_children(child) && child.kind != Kind::Spacer {
            content_extent(child, space.descend(child), right, bottom);
        }
    }
}

fn metrics(node: &Node) -> ScrollMetrics {
    let viewport = node.padding_box();
    let (mut right, mut bottom) = (viewport.x + viewport.width, viewport.y + viewport.height);
    content_extent(node, Affine::UPRIGHT, &mut right, &mut bottom);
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

impl Node {
    /// Whether this node takes the pointer from what is painted below it, as
    /// `pointer-events: auto` does in the DOM backend.
    pub fn takes_pointer(&self) -> bool {
        if self.pointer_events_none {
            return false;
        }
        matches!(self.kind, Kind::Button | Kind::Panel | Kind::Scroll)
            || (self.kind == Kind::Backdrop
                && self.accessibility.as_ref().is_some_and(|a| a.disabled))
            || self.intent.is_some()
            || self.control.is_some()
            || self.label_for.is_some()
            || self.sticky.is_some()
            || self.drag.is_some()
            || self.runs.iter().any(|run| run.intent.is_some())
            || self.events.wants_pointer()
    }
}

impl Surface {
    /// The first node with this id in document order.
    pub fn node(&self, id: &str) -> Option<&Node> {
        find(self.root.as_ref()?, id, &mut Vec::new())
    }

    /// The first run with this id and the text it is in, such as the link that
    /// [`Focus`](crate::focus::Focus) reports.
    pub fn run(&self, id: &str) -> Option<(&Node, &Run)> {
        find_run(self.root.as_ref()?, id)
    }

    /// The node's border box from layout, in its parent's layout coordinates.
    /// They are stage coordinates unless an ancestor is scaled or rotated.
    /// Scroll offsets do not move it.
    pub fn rect(&self, id: &str) -> Option<Rect> {
        self.node(id).map(|node| node.bounds)
    }

    /// The upright box around the node on the stage, after enclosing viewports
    /// scroll, sticky nodes stick and it and its ancestors are transformed, like the DOM's
    /// `getBoundingClientRect`. Clipping does not shrink it.
    pub fn client_rect(&self, id: &str) -> Option<Rect> {
        let mut ancestors = Vec::new();
        let node = find(self.root.as_ref()?, id, &mut ancestors)?;
        Some(
            frame_of(&ancestors)
                .stuck(node)
                .space
                .turned(node)
                .box_around(node.bounds),
        )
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
    /// `scroll`, into view, inside its `scroll-padding`. Set it with `scroll_x`/`scroll_y` (`scrollX`/`scrollY`
    /// in TSX) on the next surface. The result stays within the scroll range.
    /// A sticky target counts at its place in the layout.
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
        let m = metrics(viewport);
        let space = within(Affine::UPRIGHT.scrolled(viewport), &ancestors[1..]);
        let at = space.turned(node).box_around(node.bounds);
        let view = m.viewport;
        let pad = viewport.style.scroll_padding.unwrap_or_default();
        let view = view.inset(pad.left, pad.top, pad.right, pad.bottom);
        let x = align(m.scroll_x, at.x, at.width, view.x, view.width, how);
        let y = align(m.scroll_y, at.y, at.height, view.y, view.height, how);
        Some((x.clamp(0.0, m.max_scroll_x), y.clamp(0.0, m.max_scroll_y)))
    }

    /// The topmost visible node whose box contains the stage point, after
    /// scrolling and inside every clipping ancestor, like the DOM's
    /// `elementFromPoint`. Paint order decides between overlapping nodes.
    pub fn node_at(&self, x: f64, y: f64) -> Option<&Node> {
        self.topmost(x, y, |_| true)
    }

    /// The viewport that a wheel or a drag at the stage point moves: the
    /// topmost [`scroll`](crate::author::scroll) there. Boxes painted over it
    /// do not hide it.
    pub fn scroll_at(&self, x: f64, y: f64) -> Option<&Node> {
        self.topmost(x, y, |node| {
            node.kind == Kind::Scroll && !node.pointer_events_none
        })
    }

    /// The topmost node at the stage point that
    /// [takes the pointer](Node::takes_pointer), leaving out the ids that
    /// `skip` accepts.
    pub fn pointer_target(&self, x: f64, y: f64, skip: impl Fn(&str) -> bool) -> Option<&Node> {
        self.topmost(x, y, |node| node.takes_pointer() && !skip(&node.id))
    }

    /// Where a stage point falls in a node: logical pixels from its top left
    /// corner, before its own and its ancestors' transforms.
    pub fn local_point(&self, id: &str, x: f64, y: f64) -> Option<(f64, f64)> {
        let mut ancestors = Vec::new();
        let node = find(self.root.as_ref()?, id, &mut ancestors)?;
        let space = frame_of(&ancestors).stuck(node).space.turned(node);
        let (x, y) = space.content(node).local(x, y);
        Some((x - node.bounds.x, y - node.bounds.y))
    }

    fn topmost(&self, x: f64, y: f64, accepts: impl Fn(&Node) -> bool) -> Option<&Node> {
        let root = self.root.as_ref()?;
        let tree = Preorder::new(root);
        let spans = tree.spans();
        let hit = |space: Affine, r: Rect| {
            let (x, y) = space.local(x, y);
            x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height
        };
        let mut best: Option<(usize, &Node)> = None;
        let mut stack = vec![(0usize, Frame::ROOT)];
        while let Some((index, frame)) = stack.pop() {
            let node = tree.nodes[index];
            if !node.visible {
                continue;
            }
            let turned = frame.stuck(node).space.turned(node);
            if best.is_none_or(|(rank, _)| spans[index].start > rank)
                && accepts(node)
                && hit(turned, node.bounds)
            {
                best = Some((spans[index].start, node));
            }
            // A clipping box hides descendants outside its padding box.
            let content = turned.content(node);
            if node.kind == Kind::Spacer
                || (clips_children(node) && !hit(content, node.padding_box()))
            {
                continue;
            }
            let inner = frame.descend(node);
            stack.extend(tree.children(index).map(|child| (child, inner)));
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
        let space = frame_of(&ancestors).stuck(node).space;
        let (x, y) = space.turned(node).content(node).local(stage_x, stage_y);
        crate::canvas::hit_test(canvas, node.content_box(), x, y)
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
