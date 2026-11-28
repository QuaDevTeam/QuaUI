//! Host-independent native surface rendering. Backends translate each painted box into their own draw commands.
use crate::stacking::{PaintOrder, PaintSpan};
use crate::{
    PackageProvenance, UiSurfaceNodeKind as Kind, UiSurfaceNodeProjection as Node,
    UiSurfaceNodeRect as Rect,
};
use std::collections::HashSet;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Offset {
    pub x: f64,
    pub y: f64,
}

impl Offset {
    pub fn rect(self, mut rect: Rect) -> Rect {
        rect.x += self.x;
        rect.y += self.y;
        rect
    }
}

/// A node's position in the native paint stream. Use the span's rank for paint and hit testing.
pub struct PaintNode<'a, C> {
    pub node: &'a Node,
    pub offset: Offset,
    pub span: PaintSpan,
    pub clips: &'a [C],
    pub provenance: &'a PackageProvenance,
}

impl<C> PaintNode<'_, C> {
    pub fn paints_box(&self) -> bool {
        match self.node.kind {
            Kind::Spacer => false,
            Kind::Fragment
            | Kind::Column
            | Kind::Grid
            | Kind::Row
            | Kind::Stack
            | Kind::Layer
            | Kind::SafeArea => {
                self.node.style != Default::default() || !self.node.state_styles.is_empty()
            }
            _ => true,
        }
    }
}

pub trait NativePaintHost {
    type Clip;
    type Mark;
    fn accepts(&self, _node: &Node, _offset: Offset) -> bool {
        true
    }
    fn clip(&self, bounds: Rect) -> Self::Clip;
    /// Return a marker for compositing the subtree when it closes.
    fn paint(&mut self, entry: &PaintNode<'_, Self::Clip>) -> Self::Mark;
    fn finish(&mut self, _entry: &PaintNode<'_, Self::Clip>, _mark: Self::Mark) {}
}

/// Walk a typed surface without serialization. Geometry and clips are in stage coordinates.
/// Explicit ranks allow draw lists to interleave descendants of neutral boxes as CSS requires.
pub fn paint_surface<H: NativePaintHost>(root: &Node, offset: Offset, host: &mut H) {
    fn visit<'a, H: NativePaintHost>(
        node: &'a Node,
        offset: Offset,
        inherited: &'a PackageProvenance,
        order: &PaintOrder<'_>,
        seen: &mut HashSet<&'a str>,
        clips: &mut Vec<H::Clip>,
        host: &mut H,
    ) {
        if !node.visible || !host.accepts(node, offset) || !seen.insert(&node.id) {
            return;
        }
        let provenance = if node.provenance.is_empty() {
            inherited
        } else {
            &node.provenance
        };
        let span = order.span(&node.id);
        let mark = host.paint(&PaintNode {
            node,
            offset,
            span,
            clips,
            provenance,
        });
        let clipped = node.clip_children || matches!(node.kind, Kind::SafeArea | Kind::Scroll);
        if clipped {
            clips.push(host.clip(offset.rect(node.padding_box())));
        }
        let child_offset = if node.kind == Kind::Scroll {
            Offset {
                x: offset.x - node.scroll_offset_x,
                y: offset.y - node.scroll_offset_y,
            }
        } else {
            offset
        };
        if node.kind != Kind::Spacer {
            for child in &node.children {
                visit(child, child_offset, provenance, order, seen, clips, host);
            }
        }
        if clipped {
            clips.pop();
        }
        host.finish(
            &PaintNode {
                node,
                offset,
                span,
                clips,
                provenance,
            },
            mark,
        );
    }
    visit(
        root,
        offset,
        &root.provenance,
        &PaintOrder::new(root),
        &mut HashSet::new(),
        &mut Vec::new(),
        host,
    );
}
