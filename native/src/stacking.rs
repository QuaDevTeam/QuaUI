//! CSS paint order for a resolved tree of positioned surface boxes.
use crate::{UiSurfaceNodeKind as Kind, UiSurfaceNodeProjection as Node};
use std::collections::HashMap;

/// The same ranks drive painting and reverse-order pointer picking. `last`
/// includes descendants, for hosts that record explicit clip boundaries.
#[derive(Clone, Copy, Default)]
pub struct PaintSpan {
    pub start: usize,
    pub last: usize,
}

pub struct PaintOrder<'a>(HashMap<&'a str, PaintSpan>);

impl<'a> PaintOrder<'a> {
    pub fn new(root: &'a Node) -> Self {
        let mut spans = HashMap::new();
        let mut next = 0;
        context(root, &mut spans, &mut next);
        finish(root, &mut spans);
        Self(spans)
    }
    pub fn span(&self, id: &str) -> PaintSpan {
        self.0.get(id).copied().unwrap_or_default()
    }
}

fn establishes_context(n: &Node) -> bool {
    n.stacking_context
        || !n.shaders.is_empty()
        || n.z_index != 0
        || n.kind == Kind::Layer
        || n.opacity * n.style.opacity.unwrap_or(1.0) < 1.0
        || n.style.filter.is_some()
        || n.style.backdrop_filter.is_some()
        || n.style.rotate_deg.is_some()
}

fn collect<'a>(node: &'a Node, participants: &mut Vec<&'a Node>) {
    for child in node.children.iter().filter(|child| child.visible) {
        participants.push(child);
        if !establishes_context(child) {
            collect(child, participants);
        }
    }
}

fn record<'a>(node: &'a Node, spans: &mut HashMap<&'a str, PaintSpan>, next: &mut usize) {
    spans.entry(&node.id).or_insert(PaintSpan {
        start: *next,
        last: *next,
    });
    *next += 1;
}

fn context<'a>(node: &'a Node, spans: &mut HashMap<&'a str, PaintSpan>, next: &mut usize) {
    record(node, spans, next);
    let mut participants = Vec::new();
    collect(node, &mut participants);
    // Stable ties retain document order. A context paints its background first,
    // even when a descendant has a negative stack level.
    participants.sort_by_key(|n| n.z_index);
    for child in participants {
        if establishes_context(child) {
            context(child, spans, next);
        } else {
            record(child, spans, next);
        }
    }
}

fn finish(node: &Node, spans: &mut HashMap<&str, PaintSpan>) -> usize {
    let mut last = spans.get(node.id.as_str()).map_or(0, |s| s.start);
    for child in node.children.iter().filter(|child| child.visible) {
        last = last.max(finish(child, spans));
    }
    if let Some(span) = spans.get_mut(node.id.as_str()) {
        span.last = last;
    }
    last
}
