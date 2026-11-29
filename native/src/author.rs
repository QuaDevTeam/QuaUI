//! Pure Rust layout and authoring. Layout runs when compiling a new surface.
use crate::{
    Surface, UiSurfaceEdgeInsetsProjection as Insets, UiSurfaceNodeKind as Kind,
    UiSurfaceNodeProjection as Node, UiSurfaceNodeRect as Rect,
};
pub use taffy;
use taffy::prelude::*;
pub use taffy::TaffyError as LayoutError;

mod builders;
mod style;
pub use builders::{audio, button, column, div, grid, image, panel, row, text, video, MediaSource};

/// A painted node and its CSS box layout. All surface fields (including controls,
/// interaction variants, clips, transitions and media) are available through `node`.
#[must_use = "compile the element or add it to a parent"]
pub struct Element {
    pub node: Node,
    pub layout: Style,
    pub children: Vec<Element>,
}

impl Element {
    pub fn new(id: impl Into<String>, kind: Kind) -> Self {
        let display = match kind {
            Kind::Row | Kind::Column => Display::Flex,
            Kind::Grid => Display::Grid,
            _ => Display::Block,
        };
        Self {
            node: Node::new(id, kind, Rect::default()),
            layout: Style {
                display,
                box_sizing: BoxSizing::ContentBox,
                flex_direction: if kind == Kind::Column {
                    FlexDirection::Column
                } else {
                    FlexDirection::Row
                },
                ..Style::default()
            },
            children: Vec::new(),
        }
    }

    pub fn compile(self, width: f32, height: f32) -> Result<Surface, LayoutError> {
        let mut tree = TaffyTree::<Option<Node>>::new();
        tree.disable_rounding();
        let root = self.insert(&mut tree)?;
        tree.compute_layout(
            root,
            Size {
                width: AvailableSpace::Definite(width),
                height: AvailableSpace::Definite(height),
            },
        )?;
        Ok(resolve(&mut tree, root, 0.0, 0.0)?.into())
    }

    fn insert(mut self, tree: &mut TaffyTree<Option<Node>>) -> Result<NodeId, taffy::TaffyError> {
        let children = self
            .children
            .into_iter()
            .map(|child| child.insert(tree))
            .collect::<Result<Vec<_>, _>>()?;
        if self.node.accessibility.as_ref().is_some_and(|a| a.disabled) {
            self.node.intent = None;
            self.node.state_styles.clear();
        }
        let mut style = self.layout;
        if style.display == Display::None {
            self.node.visible = false;
        }
        let paint = &self.node.style;
        let padding = paint.padding.unwrap_or_default();
        let edge = |value: &mut LengthPercentage, fallback: f64| {
            if *value == LengthPercentage::length(0.0) && fallback != 0.0 {
                *value = LengthPercentage::length(fallback as f32);
            }
        };
        edge(&mut style.padding.left, padding.left);
        edge(&mut style.padding.right, padding.right);
        edge(&mut style.padding.top, padding.top);
        edge(&mut style.padding.bottom, padding.bottom);
        if paint.border_style == Some(crate::UiSurfaceBorderStyleProjection::None) {
            style.border = taffy::geometry::Rect::zero();
        } else {
            let border = |side: Option<f64>| {
                side.or(paint.border_width)
                    .unwrap_or(if paint.border_style.is_some() {
                        3.0
                    } else {
                        0.0
                    })
            };
            edge(&mut style.border.left, border(paint.border_left_width));
            edge(&mut style.border.right, border(paint.border_right_width));
            edge(&mut style.border.top, border(paint.border_top_width));
            edge(&mut style.border.bottom, border(paint.border_bottom_width));
        }
        // Set paint insets from the layout result, so percentage and asymmetric edges agree.
        let id = tree.new_with_children(style, &children)?;
        tree.set_node_context(id, Some(Some(self.node)))?;
        Ok(id)
    }
}

fn resolve(
    tree: &mut TaffyTree<Option<Node>>,
    id: NodeId,
    x: f64,
    y: f64,
) -> Result<Node, taffy::TaffyError> {
    let layout = *tree.layout(id)?;
    let mut node = tree
        .get_node_context_mut(id)
        .and_then(Option::take)
        .expect("each authored node is resolved once");
    let bounds = Rect {
        x: x + f64::from(layout.location.x),
        y: y + f64::from(layout.location.y),
        width: layout.size.width.into(),
        height: layout.size.height.into(),
    };
    let p = layout.padding;
    if p.left != 0.0 || p.right != 0.0 || p.top != 0.0 || p.bottom != 0.0 {
        node.style.padding = Some(Insets {
            top: p.top.into(),
            right: p.right.into(),
            bottom: p.bottom.into(),
            left: p.left.into(),
        });
    }
    let b = layout.border;
    if b.left == b.right && b.left == b.top && b.left == b.bottom {
        if b.left != 0.0 {
            node.style.border_width = Some(b.left.into());
        }
    } else {
        node.style.border_left_width = Some(b.left.into());
        node.style.border_right_width = Some(b.right.into());
        node.style.border_top_width = Some(b.top.into());
        node.style.border_bottom_width = Some(b.bottom.into());
    }
    for state in node.state_styles.values_mut() {
        state.style.inherit_missing(&node.style);
        state.bounds.x += bounds.x - node.bounds.x;
        state.bounds.y += bounds.y - node.bounds.y;
        state.bounds.width += bounds.width - node.bounds.width;
        state.bounds.height += bounds.height - node.bounds.height;
    }
    node.bounds = bounds;
    for child in tree.children(id)? {
        node.children
            .push(resolve(tree, child, bounds.x, bounds.y)?);
    }
    Ok(node)
}
