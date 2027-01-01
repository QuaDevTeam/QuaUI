//! Pure Rust layout and authoring. Layout runs when compiling a new surface.
use crate::text::{EstimatedText, TextMeasure, TextSize};
use crate::{
    Surface, UiSurfaceEdgeInsetsProjection as Insets, UiSurfaceNodeKind as Kind,
    UiSurfaceNodeProjection as Node, UiSurfaceNodeRect as Rect,
};
pub use taffy;
use taffy::prelude::*;
use taffy::style::Overflow;
use taffy::MaybeResolve;
pub use taffy::TaffyError as LayoutError;

mod animation;
mod builders;
mod content;
mod canvas;
mod events;
mod kinds;
mod list;
mod misc;
mod overlays;
mod spans;
mod style;
mod sticky;
mod styled;
mod table;
mod transform;
mod unit;
pub use animation::{keyframes, Animatable, Animation, AnimationList, Keyframe, Keyframes};
pub use builders::{
    audio, button, checkbox, column, div, embed, file_picker, grid, image, label, panel, progress,
    radio, row, scroll, span, text, text_area, text_field, video, MediaSource,
};
pub use canvas::{canvas, CanvasBuilder, CanvasText, PathBuilder};
pub use content::IntoContent;
// Keep the original public name for existing cell implementations.
pub use content::IntoContent as IntoCell;
pub use kinds::{
    backdrop, divider, layer, range, rich_text, safe_area, select, slider, spacer, stack, switch,
};
pub use list::{list, list_item, virtual_list, ListWindow};
pub use overlays::{dialog, drawer, popup, DrawerSide, Overlay};
pub use style::{class, ApplyClass, Class};
pub use styled::Styled;
pub use table::{table, table_cell, table_row};
pub use transform::{StateStyle, Transform, TransformList, Transformable, Translate};
pub use unit::{
    auto, black, fr, max_content, min_content, minmax, px, relative, rgb, rgba, transparent,
    white, Auto, Color, DefiniteLength, GridTrack, Length, Margin, MaxContent, MinContent,
    MinGridTrack, Pixels,
};

/// A painted node and its CSS box layout. All surface fields (including controls,
/// interaction variants, clips, transitions and media) are available through `node`.
///
/// An element without an [`id`](Element::id) or [`key`](Element::key) receives
/// `Kind:N` when compiled, numbered after its children as in the TSX compiler.
#[must_use = "compile the element or add it to a parent"]
pub struct Element {
    pub node: Node,
    pub layout: Style,
    pub children: Vec<Element>,
    /// What follows `node.text` in its sentence, from [`span`](Element::span).
    spans: Vec<Element>,
    /// Paint from [`checked`](Element::checked), applied when compiled if the
    /// checkbox or radio is checked, as CSS `:checked`.
    checked_paint: Option<Box<crate::UiSurfaceResolvedStyle>>,
    /// Resolve password visibility once, after applying all modifiers.
    password_visible: bool,
    /// The handle that resizes the column of a table cell, from [`on_resize`](Element::on_resize).
    handle: Option<Box<Element>>,
    /// Stage position, transforms and the authored kind name; boxed because
    /// most elements set none of them.
    placement: Option<Box<Placement>>,
}

/// Authoring data applied after layout.
#[derive(Clone, Debug, Default)]
pub(crate) struct Placement {
    /// `position: fixed` from [`Element::fixed`] or [`Element::at`].
    pub fixed: bool,
    /// Stage coordinates of a fixed element, from its `left` and `top`.
    pub at: Option<(f64, f64)>,
    pub transform: Transform,
    pub animations: AnimationList,
    /// What each state sets of both.
    pub states: std::collections::BTreeMap<
        crate::UiSurfacePseudoStateProjection,
        (Transform, AnimationList),
    >,
    /// The TSX component name of a composite, such as `Slider`.
    pub kind_name: Option<&'static str>,
    /// `position: sticky` from [`Element::sticky`], and what it needs after layout.
    pub is_sticky: bool,
    pub sticky: Option<sticky::StickyStyle>,
    /// Which part of a table this is.
    pub table: Option<table::TablePart>,
    /// The handle that resizes the column of the cell before it, with that column from 0.
    pub resizes: Option<usize>,
}

/// Anything accepted by `child` and `children`. Strings become text elements.
pub trait IntoElement {
    fn into_element(self) -> Element;
}

impl IntoElement for Element {
    fn into_element(self) -> Element {
        self
    }
}

impl IntoElement for &str {
    fn into_element(self) -> Element {
        text(self)
    }
}

impl IntoElement for String {
    fn into_element(self) -> Element {
        text(self)
    }
}

impl Element {
    /// An element without an id. Most callers use a constructor such as `div()`.
    pub fn new(kind: Kind) -> Self {
        // A Stack overlays its children in one grid cell.
        let display = match kind {
            Kind::Row | Kind::Column => Display::Flex,
            Kind::Grid | Kind::Stack => Display::Grid,
            _ => Display::Block,
        };
        Self {
            node: Node::new(String::new(), kind, Rect::default()),
            layout: Style {
                display,
                box_sizing: BoxSizing::ContentBox,
                flex_direction: if kind == Kind::Column {
                    FlexDirection::Column
                } else {
                    FlexDirection::Row
                },
                // A scroll viewport clips its content instead of growing with it.
                overflow: taffy::Point {
                    x: if kind == Kind::Scroll {
                        Overflow::Scroll
                    } else {
                        Overflow::Visible
                    },
                    y: if kind == Kind::Scroll {
                        Overflow::Scroll
                    } else {
                        Overflow::Visible
                    },
                },
                scrollbar_width: 0.0,
                ..Style::default()
            },
            children: Vec::new(),
            spans: Vec::new(),
            checked_paint: None,
            password_visible: false,
            handle: None,
            placement: None,
        }
    }

    pub(crate) fn placement_mut(&mut self) -> &mut Placement {
        self.placement.get_or_insert_with(Default::default)
    }

    /// Name fallback ids and keys after a TSX component, such as `Slider`.
    pub(crate) fn kind_named(mut self, name: &'static str) -> Self {
        self.placement_mut().kind_name = Some(name);
        self
    }

    /// The TSX component name used in `Kind:N` and `Kind:key` ids.
    pub(crate) fn kind_name(&self) -> &'static str {
        self.placement
            .as_ref()
            .and_then(|p| p.kind_name)
            .unwrap_or_else(|| self.node.kind.name())
    }

    /// Lay out the root at its own pixel size and resolve every node. On an axis
    /// without a pixel size, the root shrinks to fit its content. Text is
    /// measured with [`EstimatedText`]; use [`compile_with`](Self::compile_with)
    /// to measure with the host's fonts.
    pub fn compile(self) -> Result<Surface, LayoutError> {
        self.compile_with(&mut EstimatedText)
    }

    /// Lay out in a stage or viewport of the given logical size. Percentages
    /// on the root resolve against it.
    pub fn compile_in(
        self,
        width: impl Into<f64>,
        height: impl Into<f64>,
    ) -> Result<Surface, LayoutError> {
        self.compile_in_with(width, height, &mut EstimatedText)
    }

    /// [`compile`](Self::compile), measuring text with the host's fonts.
    pub fn compile_with(self, text: &mut impl TextMeasure) -> Result<Surface, LayoutError> {
        let space = |size: Dimension| {
            size.into_option()
                .map_or(AvailableSpace::MaxContent, AvailableSpace::Definite)
        };
        let available = Size {
            width: space(self.layout.size.width),
            height: space(self.layout.size.height),
        };
        self.layout_in(available, text)
    }

    /// [`compile_in`](Self::compile_in), measuring text with the host's fonts.
    pub fn compile_in_with(
        mut self,
        width: impl Into<f64>,
        height: impl Into<f64>,
        text: &mut impl TextMeasure,
    ) -> Result<Surface, LayoutError> {
        let width = width.into() as f32;
        // As in CSS, a root box fills the stage width whatever its display.
        if self.layout.size.width == Dimension::auto() && self.layout.position != Position::Absolute
        {
            let margin = |side: LengthPercentageAuto| {
                if side.is_auto() {
                    0.0
                } else {
                    side.resolve_to_option(width, |_, _| 0.0).unwrap_or(0.0)
                }
            };
            let fill = width - margin(self.layout.margin.left) - margin(self.layout.margin.right);
            self.layout.size.width = length(fill.max(0.0));
        }
        let available = Size {
            width: AvailableSpace::Definite(width),
            height: AvailableSpace::Definite(height.into() as f32),
        };
        self.layout_in(available, text)
    }

    fn layout_in(
        self,
        available: Size<AvailableSpace>,
        text: &mut impl TextMeasure,
    ) -> Result<Surface, LayoutError> {
        // Taffy keeps only an index; resolved nodes live in one presized table,
        // so neither tree growth nor rehashing moves the large node values.
        let count = self.count();
        let mut tree = TaffyTree::<usize>::with_capacity(count);
        tree.disable_rounding();
        let mut nodes = Vec::with_capacity(count);
        let mut placements = Vec::with_capacity(count);
        let root = self.insert(&mut tree, &mut nodes, &mut placements, &mut 0, match available.width {
            AvailableSpace::Definite(w) => Some(w),
            _ => None,
        }, false)?;
        tree.compute_layout_with_measure(root.id, available, |known, space, _, index, _| {
            let node = index.and_then(|index| nodes[*index].as_ref());
            measure_leaf(text, known, space, node)
        })?;
        Ok(resolve(&tree, &mut nodes, &placements, &root, (0.0, 0.0), None)?
            .0
            .into())
    }

    fn count(&self) -> usize {
        1 + self.children.iter().map(Element::count).sum::<usize>()
    }

    fn insert(
        mut self,
        tree: &mut TaffyTree<usize>,
        nodes: &mut Vec<Option<Node>>,
        placements: &mut Vec<Option<Box<Placement>>>,
        unnamed: &mut usize,
        parent_content_width: Option<f32>,
        in_block: bool,
    ) -> Result<InsertedNode, taffy::TaffyError> {
        // Resolve percentage padding against the containing block's inline width,
        // including `padding-top` and `padding-bottom` per CSS Box Model §8.4.
        if let Some(cw) = parent_content_width {
            let resolve_pad = |lp: &mut LengthPercentage| {
                let lpa = LengthPercentageAuto::from(*lp);
                let at_zero = lpa.resolve_to_option(0.0, |_, _| 0.0);
                let at_one = lpa.resolve_to_option(1.0, |_, _| 0.0);
                if at_zero != at_one {
                    if let Some(px) = lpa.resolve_to_option(cw, |_, _| 0.0) {
                        *lp = LengthPercentage::length(px.max(0.0));
                    }
                }
            };
            resolve_pad(&mut self.layout.padding.top);
            resolve_pad(&mut self.layout.padding.right);
            resolve_pad(&mut self.layout.padding.bottom);
            resolve_pad(&mut self.layout.padding.left);
        }

        let paint_insets_x = {
            let paint = &self.node.style;
            let p = paint.padding.unwrap_or_default();
            let lp_px = |lp: LengthPercentage, fb: f64| {
                let v = LengthPercentageAuto::from(lp)
                    .resolve_to_option(parent_content_width.unwrap_or(0.0), |_, _| 0.0)
                    .unwrap_or(0.0);
                if v == 0.0 && fb != 0.0 { fb as f32 } else { v }
            };
            let bdr = if paint.border_style == Some(crate::UiSurfaceBorderStyleProjection::None) {
                0.0
            } else {
                let base = paint.border_width.unwrap_or(if paint.border_style.is_some() { 3.0 } else { 0.0 });
                let bl = paint.border_left_width.unwrap_or(base) as f32;
                let br = paint.border_right_width.unwrap_or(base) as f32;
                lp_px(self.layout.border.left, f64::from(bl)) + lp_px(self.layout.border.right, f64::from(br))
            };
            lp_px(self.layout.padding.left, p.left)
                + lp_px(self.layout.padding.right, p.right)
                + bdr
        };

        let own_content_width = if self.layout.size.width != Dimension::auto() {
            let resolved_w = self
                .layout
                .size
                .width
                .maybe_resolve(parent_content_width, |_, _| 0.0);
            resolved_w.map(|w| {
                if self.layout.box_sizing == BoxSizing::BorderBox {
                    (w - paint_insets_x).max(0.0)
                } else {
                    w
                }
            })
        } else if in_block && self.layout.position == Position::Relative {
            parent_content_width.map(|cw| {
                let m = |side: LengthPercentageAuto| {
                    if side.is_auto() {
                        0.0
                    } else {
                        side.resolve_to_option(cw, |_, _| 0.0).unwrap_or(0.0)
                    }
                };
                (cw - m(self.layout.margin.left) - m(self.layout.margin.right) - paint_insets_x).max(0.0)
            })
        } else {
            None
        };

        let overlay = self.node.kind == Kind::Stack;
        let child_in_block = self.layout.display == Display::Block;
        let single_line_flex =
            self.layout.display == Display::Flex && self.layout.flex_wrap == FlexWrap::NoWrap;
        let is_column = matches!(
            self.layout.flex_direction,
            FlexDirection::Column | FlexDirection::ColumnReverse
        );
        let parent_align_items = self.layout.align_items;
        let mut child_ids = Vec::with_capacity(self.children.len());
        let mut children = Vec::with_capacity(self.children.len());
        let mut authored = std::mem::take(&mut self.children);
        if self.table_part() == Some(table::TablePart::Table) {
            let rows = std::mem::take(&mut authored);
            (child_ids, children) = table::insert_rows(&mut self.layout, rows, |item| {
                item.insert(tree, nodes, placements, unnamed, own_content_width, false)
            })?;
        }
        for mut child in authored {
            // Rows and cells need the grid of their table.
            if matches!(
                child.table_part(),
                Some(table::TablePart::Row { .. } | table::TablePart::Cell)
            ) {
                continue;
            }
            if overlay && child.layout.position != Position::Absolute {
                let cell = taffy::Line {
                    start: line(1),
                    end: taffy::style_helpers::span(1),
                };
                child.layout.grid_row = cell.clone();
                child.layout.grid_column = cell;
            } else if single_line_flex
                && child.layout.position != Position::Absolute
                && child.layout.aspect_ratio.is_some()
                && child.layout.size.width == Dimension::auto()
                && child.layout.size.height == Dimension::auto()
                && child
                    .layout
                    .align_self
                    .or(parent_align_items)
                    .unwrap_or(AlignItems::Stretch)
                    == AlignItems::Stretch
            {
                // CSS Flexbox §9.2 Step 3B / §9.8: in a single-line flex container, a
                // stretched cross size is definite and drives `aspect-ratio` on the main axis.
                if is_column
                    && child.layout.margin.left == LengthPercentageAuto::length(0.0)
                    && child.layout.margin.right == LengthPercentageAuto::length(0.0)
                    && (child.layout.box_sizing == BoxSizing::BorderBox
                        || (child.layout.padding.left == LengthPercentage::length(0.0)
                            && child.layout.padding.right == LengthPercentage::length(0.0)
                            && child.node.style.padding.is_none()
                            && child.node.style.border_width.is_none()
                            && child.node.style.border_left_width.is_none()
                            && child.node.style.border_right_width.is_none()
                            && child.node.style.border_style.is_none()))
                {
                    child.layout.size.width = percent(1.0_f32);
                } else if !is_column
                    && child.layout.margin.top == LengthPercentageAuto::length(0.0)
                    && child.layout.margin.bottom == LengthPercentageAuto::length(0.0)
                    && (child.layout.box_sizing == BoxSizing::BorderBox
                        || (child.layout.padding.top == LengthPercentage::length(0.0)
                            && child.layout.padding.bottom == LengthPercentage::length(0.0)
                            && child.node.style.padding.is_none()
                            && child.node.style.border_width.is_none()
                            && child.node.style.border_top_width.is_none()
                            && child.node.style.border_bottom_width.is_none()
                            && child.node.style.border_style.is_none()))
                {
                    child.layout.size.height = percent(1.0_f32);
                }
            }
            let inserted = child.insert(tree, nodes, placements, unnamed, own_content_width, child_in_block)?;
            child_ids.push(inserted.id);
            children.push(inserted);
        }
        self.join_spans(unnamed);
        if self.node.id.is_empty() {
            *unnamed += 1;
            self.node.id = format!("{}:{unnamed}", self.kind_name());
        }
        // A fixed element's left and top are stage coordinates.
        if let Some(placement) = self.placement.as_mut().filter(|p| p.fixed) {
            let px = |inset: LengthPercentageAuto| {
                if inset.is_auto() {
                    0.0
                } else {
                    f64::from(inset.resolve_to_option(0.0, |_, _| 0.0).unwrap_or(0.0))
                }
            };
            placement.at = Some((px(self.layout.inset.left), px(self.layout.inset.top)));
        }
        self.take_sticky();
        // Any transform creates a stacking context, as in CSS and TSX.
        if self.node.style.rotate_deg.is_some()
            || self
                .placement
                .as_ref()
                .is_some_and(|p| p.transform.is_set())
        {
            self.node.stacking_context = true;
        }
        // `:checked` paint lies under interaction states, which inherit it below.
        if let Some(mut checked) = self.checked_paint.take() {
            if self.node.control.as_ref().is_some_and(|c| c.is_checked()) {
                checked.inherit_missing(&self.node.style);
                self.node.style = *checked;
            }
        }
        if self.password_visible {
            self.reveal_password();
        }
        // TSX omits empty text, such as an icon button with no label.
        if self.node.text.as_deref() == Some("") {
            self.node.text = None;
        }
        // Decide after joining spans, which may supply the only text.
        if self.node.kind == Kind::Text
            && self.node.text.is_none()
            && matches!(self.kind_name(), "ListItem" | "TableCell")
        {
            self.node.kind = Kind::Box;
        }
        if self.node.pointer_events_none {
            self.node.intent = None;
            self.node.events = Default::default();
            self.node.drag = None;
        }
        if self.node.accessibility.as_ref().is_some_and(|a| a.disabled) {
            self.node.intent = None;
            self.node.events = Default::default();
            self.node.drag = None;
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
        let is_measured_text = child_ids.is_empty()
            && matches!(self.node.kind.name(), "Text" | "Button" | "Label")
            && self.node.text.as_deref().is_some_and(|t| !t.is_empty());
        let id = tree.new_with_children(style, &child_ids)?;
        let index = nodes.len();
        if is_measured_text {
            tree.set_node_context(id, Some(index))?;
        }
        nodes.push(Some(self.node));
        placements.push(self.placement);
        Ok(InsertedNode {
            id,
            index,
            children,
        })
    }
}

struct InsertedNode {
    id: NodeId,
    index: usize,
    children: Vec<InsertedNode>,
}

/// The content size of a text, button or label leaf. Other leaves, including
/// text fields, have no intrinsic content size, like HTML form controls.
fn measure_leaf(
    measurer: &mut impl TextMeasure,
    known: Size<Option<f32>>,
    space: Size<AvailableSpace>,
    node: Option<&Node>,
) -> Size<f32> {
    let text = node
        .filter(|node| node.children.is_empty())
        .filter(|node| matches!(node.kind.name(), "Text" | "Button" | "Label"))
        .and_then(|node| Some((node, node.text.as_deref().filter(|t| !t.is_empty())?)));
    let Some((node, text)) = text else {
        return Size {
            width: known.width.unwrap_or(0.0),
            height: known.height.unwrap_or(0.0),
        };
    };
    if let Size {
        width: Some(width),
        height: Some(height),
    } = known
    {
        return Size { width, height };
    }
    let max_width = known.width.or(match space.width {
        AvailableSpace::Definite(width) => Some(width),
        AvailableSpace::MinContent => Some(0.0),
        AvailableSpace::MaxContent => None,
    });
    let size = measure_text(measurer, node, text, max_width.map(f64::from));
    Size {
        width: known.width.unwrap_or(size.width as f32),
        height: known.height.unwrap_or(size.height as f32),
    }
}

/// Buttons keep their label on one line unless the style says otherwise,
/// as the DOM backend paints them.
pub(crate) fn measure_text(
    measurer: &mut impl TextMeasure,
    node: &Node,
    text: &str,
    max_width: Option<f64>,
) -> TextSize {
    let mut measure = |style: &crate::UiSurfaceResolvedStyle| {
        if node.runs.is_empty() {
            measurer.measure(text, style, max_width)
        } else {
            measurer.measure_runs(&node.runs, style, max_width)
        }
    };
    let size = if node.kind == Kind::Button && node.style.white_space.is_none() {
        let style = crate::UiSurfaceResolvedStyle {
            white_space: Some(crate::UiSurfaceWhiteSpaceProjection::Nowrap),
            ..node.style.clone()
        };
        measure(&style)
    } else {
        measure(&node.style)
    };
    TextSize {
        width: crate::text::snap(size.width),
        height: crate::text::snap(size.height),
    }
}

fn resolve(
    tree: &TaffyTree<usize>,
    nodes: &mut [Option<Node>],
    placements: &[Option<Box<Placement>>],
    inserted: &InsertedNode,
    (from_x, from_y): (f64, f64),
    // The content box of the viewport around it, for sticky nodes.
    view: Option<Rect>,
) -> Result<(Node, Rect), taffy::TaffyError> {
    let layout = *tree.layout(inserted.id)?;
    let mut node = nodes[inserted.index]
        .take()
        .expect("each authored node is resolved once");
    let placement = placements[inserted.index].as_deref();
    // The layout box; a stage position replaces where the parent put it.
    let (x, y) = placement.and_then(|p| p.at).unwrap_or((
        from_x + f64::from(layout.location.x),
        from_y + f64::from(layout.location.y),
    ));
    let layout_box = Rect {
        x,
        y,
        width: layout.size.width.into(),
        height: layout.size.height.into(),
    };
    let base = placement.map(|p| p.transform).unwrap_or_default();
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
    fit_gradient(&mut node.style, layout_box);
    use crate::UiSurfacePseudoStateProjection as State;
    let (unset, no_animations) = (Default::default(), AnimationList::default());
    let authored = |state: &State| placement.and_then(|p| p.states.get(state)).unwrap_or(&unset);
    let base_animations = placement.map_or(&no_animations, |p| &p.animations);
    let rest = base.combined(node.style.rotate_deg);
    node.animations = base_animations.resolve(&animation::Scope {
        rest,
        transform: base,
        rotate: node.style.rotate_deg,
    });
    // A pressed node is also hovered, and visible focus is focus.
    for (state, implied) in [
        (State::Active, State::Hover),
        (State::FocusVisible, State::Focus),
    ] {
        if let Some(implied) = node.state_styles.get(&implied).map(|s| s.style.clone()) {
            if let Some(variant) = node.state_styles.get_mut(&state) {
                variant.style.inherit_missing(&implied);
            }
        }
    }
    for (name, state) in node.state_styles.iter_mut() {
        state.style.inherit_missing(&node.style);
        // A state keeps the transform parts it does not set itself.
        let (transform, animations) = authored(name);
        let implied = match name {
            State::Active => Some(authored(&State::Hover)),
            State::FocusVisible => Some(authored(&State::Focus)),
            _ => None,
        };
        let (under, animations_under) = implied.unwrap_or(&unset);
        let transform = transform.over(*under).over(base);
        let animations = animations
            .over(animations_under)
            .over(base_animations)
            .resolve(&animation::Scope {
                rest,
                transform,
                rotate: state.style.rotate_deg,
            });
        state.animations = Some(animations).filter(|list| *list != node.animations);
        state.bounds = transform.resolve(layout_box, &mut state.style);
        fit_gradient(&mut state.style, layout_box);
    }
    let bounds = base.resolve(layout_box, &mut node.style);
    node.bounds = bounds;
    node.stacking_context |= crate::motion::animation::animates_stacking_context(&node);
    // A state's paint is laid over the base, so undo a transform it does not have.
    for state in node.state_styles.values_mut() {
        if node.style.scale.is_some() {
            state.style.scale.get_or_insert_with(Default::default);
        }
        if node.style.transform_origin.is_some() {
            let center = crate::UiSurfaceBackgroundPositionProjection { x: 0.5, y: 0.5 };
            state.style.transform_origin.get_or_insert(center);
        }
        if node.style.rotate_deg.is_some_and(|degrees| degrees != 0.0) {
            state.style.rotate_deg.get_or_insert(0.0);
        }
    }
    // Children follow the painted box's position, as in TSX.
    let is_row = placement.is_some_and(Placement::is_table_row);
    let origin = if is_row {
        // Cells were laid out by the table, and follow their row.
        (from_x + bounds.x - layout_box.x, from_y + bounds.y - layout_box.y)
    } else {
        (bounds.x, bounds.y)
    };
    let view = sticky::viewport_of(&node, view);
    let mut stuck = Vec::new();
    let resizes = |child: &InsertedNode| placements[child.index].as_ref()?.resizes;
    let mut cell_width = 0.0;
    node.children.reserve_exact(inserted.children.len());
    for (index, child) in inserted.children.iter().enumerate() {
        let (mut child_node, child_box) = resolve(tree, nodes, placements, child, origin, view)?;
        if let Some(column) = resizes(child) {
            if let Some(cell) = node.children.last() {
                table::finish_handle(&mut child_node, column, cell, cell_width);
            }
        }
        cell_width = child_box.width;
        node.children.push(child_node);
        if let Some(style) = placements[child.index].as_ref().and_then(|p| p.sticky.as_ref()) {
            stuck.push(sticky::StickyChild {
                index,
                style,
                layout_box: child_box,
                margin: tree.layout(child.id)?.margin,
            });
        }
    }
    if let Some(view) = view.filter(|_| !stuck.is_empty()) {
        sticky::resolve_sticky(&mut node, view, is_row, &stuck);
        for (index, child) in inserted.children.iter().enumerate().skip(1) {
            if resizes(child).is_some() {
                let (cells, handles) = node.children.split_at_mut(index);
                sticky::follow(&mut handles[0], &cells[index - 1]);
            }
        }
    }
    if node.intent.is_some()
        || node.control.is_some()
        || node.label_for.is_some()
        || node.kind == Kind::Button
    {
        node.children.iter_mut().for_each(pass_through_decoration);
    }
    kinds::fill_select_parts(&mut node);
    Ok((node, layout_box))
}

// See passThroughDecoration in the TSX compiler. Keep custom content painted
// and let the owning control take the click, up to an independent hit target.
fn pass_through_decoration(node: &mut Node) {
    if node.modal
        || node.intent.is_some()
        || node.control.is_some()
        || node.label_for.is_some()
        || !node.events.is_empty()
        || node.drag.is_some()
        || matches!(node.kind, Kind::Button | Kind::Scroll | Kind::Backdrop)
    {
        return;
    }
    if node.kind == Kind::Panel {
        node.pointer_events_none = true;
    }
    node.children.iter_mut().for_each(pass_through_decoration);
}

/// A circular radial gradient reaches the farthest corner of its box, so its
/// radius depends on the laid-out aspect ratio, as in TSX.
fn fit_gradient(style: &mut crate::UiSurfaceResolvedStyle, rect: Rect) {
    let Some(gradient) = style.background_gradient.as_mut() else {
        return;
    };
    if gradient.kind != crate::UiSurfaceGradientKindProjection::Radial
        || gradient.shape != Some(crate::UiSurfaceRadialGradientShapeProjection::Circle)
    {
        return;
    }
    let center_x = gradient.center_x.unwrap_or(0.5);
    let center_y = gradient.center_y.unwrap_or(0.5);
    let aspect = if rect.width > 0.0 && rect.height > 0.0 {
        rect.height / rect.width
    } else {
        1.0
    };
    let h = center_x.max(1.0 - center_x);
    let v = center_y.max(1.0 - center_y) * aspect;
    gradient.radius = Some((h * h + v * v).sqrt());
}
