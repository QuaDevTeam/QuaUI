//! CSS paint order for a resolved tree of positioned surface boxes.
use crate::{UiSurfaceNodeKind as Kind, UiSurfaceNodeProjection as Node};
use std::collections::HashMap;

/// The same ranks drive painting and reverse-order pointer picking. `last`
/// includes descendants, for hosts that record explicit clip boundaries.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct PaintSpan {
    pub start: usize,
    pub last: usize,
}

/// Paint spans keyed by node id. When ids repeat, the first node in tree
/// order owns the id, as in native painting.
pub struct PaintOrder<'a>(HashMap<&'a str, PaintSpan>);

impl<'a> PaintOrder<'a> {
    pub fn new(root: &'a Node) -> Self {
        let tree = Preorder::new(root);
        let spans = tree.spans();
        let mut by_id = HashMap::with_capacity(spans.len());
        for (node, span) in tree.nodes.iter().zip(spans) {
            by_id.entry(node.id.as_str()).or_insert(span);
        }
        Self(by_id)
    }
    pub fn span(&self, id: &str) -> PaintSpan {
        self.0.get(id).copied().unwrap_or_default()
    }
}

/// Every node in document order. A node's descendants follow it, so its
/// first child is at `index + 1` and each next sibling `size` entries later.
pub(crate) struct Preorder<'a> {
    pub nodes: Vec<&'a Node>,
    /// The number of entries in each node's subtree, including itself.
    pub size: Vec<u32>,
    has_nonzero_z: bool,
}

impl<'a> Preorder<'a> {
    pub fn new(root: &'a Node) -> Self {
        fn walk<'a>(node: &'a Node, tree: &mut Preorder<'a>) {
            let index = tree.nodes.len();
            tree.nodes.push(node);
            tree.size.push(0);
            tree.has_nonzero_z |= node.z_index != 0;
            for child in &node.children {
                walk(child, tree);
            }
            tree.size[index] = (tree.nodes.len() - index) as u32;
        }
        let mut tree = Self {
            nodes: Vec::new(),
            size: Vec::new(),
            has_nonzero_z: false,
        };
        walk(root, &mut tree);
        tree
    }

    pub fn children(&self, index: usize) -> Children<'_> {
        Children {
            size: &self.size,
            next: index + 1,
            end: index + self.size[index] as usize,
        }
    }

    /// Paint spans by preorder index. Hidden subtrees keep the default span.
    pub fn spans(&self) -> Vec<PaintSpan> {
        // At stack level zero every context and neutral ancestor keeps its
        // subtree in document order, including contexts created by opacity.
        if !self.has_nonzero_z {
            let mut spans = vec![PaintSpan::default(); self.nodes.len()];
            self.document_spans(0, &mut spans, &mut 0);
            return spans;
        }
        let mut spans = vec![None; self.nodes.len()];
        let mut next = 0;
        self.context(0, &mut spans, &mut next);
        let mut spans: Vec<PaintSpan> = spans.into_iter().map(Option::unwrap_or_default).collect();
        self.finish(0, &mut spans);
        spans
    }

    fn document_spans(&self, index: usize, spans: &mut [PaintSpan], next: &mut usize) {
        let start = *next;
        *next += 1;
        for child in self.children(index) {
            if self.nodes[child].visible {
                self.document_spans(child, spans, next);
            }
        }
        spans[index] = PaintSpan {
            start,
            last: *next - 1,
        };
    }

    fn record(&self, index: usize, spans: &mut [Option<PaintSpan>], next: &mut usize) {
        spans[index].get_or_insert(PaintSpan {
            start: *next,
            last: *next,
        });
        *next += 1;
    }

    fn collect(&self, index: usize, participants: &mut Vec<usize>) {
        for child in self.children(index) {
            if self.nodes[child].visible {
                participants.push(child);
                if !establishes_context(self.nodes[child]) {
                    self.collect(child, participants);
                }
            }
        }
    }

    fn context(&self, index: usize, spans: &mut [Option<PaintSpan>], next: &mut usize) {
        self.record(index, spans, next);
        let mut participants = Vec::new();
        self.collect(index, &mut participants);
        // Stable ties retain document order. A context paints its background first,
        // even when a descendant has a negative stack level.
        participants.sort_by_key(|&i| self.nodes[i].z_index);
        for child in participants {
            if establishes_context(self.nodes[child]) {
                self.context(child, spans, next);
            } else {
                self.record(child, spans, next);
            }
        }
    }

    fn finish(&self, index: usize, spans: &mut [PaintSpan]) -> usize {
        let mut last = spans[index].start;
        for child in self.children(index) {
            if self.nodes[child].visible {
                last = last.max(self.finish(child, spans));
            }
        }
        spans[index].last = last;
        last
    }
}

pub(crate) struct Children<'a> {
    size: &'a [u32],
    next: usize,
    end: usize,
}

impl Iterator for Children<'_> {
    type Item = usize;
    fn next(&mut self) -> Option<usize> {
        (self.next < self.end).then(|| {
            let child = self.next;
            self.next += self.size[child] as usize;
            child
        })
    }
}

pub(crate) fn establishes_context(n: &Node) -> bool {
    n.stacking_context
        || !n.shaders.is_empty()
        || n.z_index != 0
        || n.kind == Kind::Layer
        || n.opacity * n.style.opacity.unwrap_or(1.0) < 1.0
        || n.style.filter.as_ref().is_some_and(|f| !f.is_empty())
        || n.style.backdrop_filter.is_some()
        || n.style.rotate_deg.is_some()
        || n.style.scale.is_some()
}
