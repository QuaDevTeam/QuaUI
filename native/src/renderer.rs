//! Host-independent native surface rendering. Backends translate each painted box into their own draw commands.
use crate::paint::FilterStep;
use crate::space::{pivot, scrolled_view, shifted_view, sticky_shift};
use crate::stacking::{PaintSpan, Preorder};
use crate::{
    ImageLoading, LayerShader, PackageProvenance, Surface, UiSurfaceCanvasProjection,
    UiSurfaceImageProjection, UiSurfaceNodeKind as Kind, UiSurfaceNodeProjection as Node,
    UiSurfaceNodeRect as Rect, UiSurfaceResolvedStyle as Style, UiSurfaceScaleProjection as Scale,
    UiSurfaceWhiteSpaceProjection,
};
use std::collections::{HashMap, HashSet};

pub use crate::space::{Offset, PaintedBox};

/// A node's position in the native paint stream. Use the span's rank for paint and hit testing.
pub struct PaintNode<'a, C> {
    pub node: &'a Node,
    /// Foreground asset eligible for resolution on this paint. Keep acquired
    /// textures in the host cache when a lazy image scrolls out of range.
    pub image: Option<&'a UiSurfaceImageProjection>,
    /// Maps `node.bounds` and `painted.bounds` to the stage.
    pub offset: Offset,
    /// What [`NativePaintHost::painted_box`] returned for this node.
    pub painted: PaintedBox,
    pub span: PaintSpan,
    pub clips: &'a [C],
    pub provenance: &'a PackageProvenance,
}

impl<C> PaintNode<'_, C> {
    /// The border box to paint, in stage coordinates.
    pub fn bounds(&self) -> Rect {
        self.offset.rect(self.painted.bounds)
    }

    /// How much this node's borders, radii, text and media are magnified on the
    /// stage, by its own `scale` and those around it. Pass it to
    /// [`UiSurfaceResolvedStyle::magnified`](crate::UiSurfaceResolvedStyle::magnified).
    pub fn magnification(&self) -> Scale {
        self.painted.scale.within(self.offset.scale)
    }

    /// Maps [`padding_box`](crate::UiSurfaceNodeProjection::padding_box),
    /// `content_box` and the children's `bounds` to the stage, before this
    /// node's own scrolling.
    pub fn content_offset(&self) -> Offset {
        self.offset.inside(self.node, self.painted)
    }

    /// Whether the node has a box of its own. A container that is neither
    /// painted, pressed nor sticky only places its children.
    pub fn paints_box(&self) -> bool {
        let node = self.node;
        match node.kind {
            Kind::Spacer => false,
            Kind::Fragment
            | Kind::Column
            | Kind::Grid
            | Kind::Row
            | Kind::Stack
            | Kind::Layer
            | Kind::SafeArea => {
                node.style != Default::default()
                    || !node.state_styles.is_empty()
                    || node.intent.is_some()
                    || !node.events.is_empty()
                    || node.drag.is_some()
                    || node.sticky.is_some()
            }
            _ => true,
        }
    }
}

pub trait NativePaintHost {
    type Clip;
    type Mark;
    /// Visible stage rectangle for lazy images during a full paint. Without
    /// one, scroll containers and other clipping ancestors still apply.
    fn viewport(&self) -> Option<Rect> {
        None
    }
    fn accepts(&self, _node: &Node, _offset: Offset) -> bool {
        true
    }
    fn clip(&self, bounds: Rect) -> Self::Clip;
    /// The node's border box and scale as painted now, such as an interaction
    /// state's or [`Frame::painted_box`](crate::motion::Frame::painted_box).
    /// Descendants and the node's own clip follow its top-left corner and
    /// scale, as they do in the DOM.
    fn painted_box(&self, node: &Node) -> PaintedBox {
        PaintedBox::of(node)
    }
    /// Return a marker for compositing the subtree when it closes.
    fn paint(&mut self, entry: &PaintNode<'_, Self::Clip>) -> Self::Mark;
    fn finish(&mut self, _entry: &PaintNode<'_, Self::Clip>, _mark: Self::Mark) {}
}

/// Walk a typed surface without serialization. Geometry and clips are in stage coordinates.
/// Explicit ranks allow draw lists to interleave descendants of neutral boxes as CSS requires.
///
/// This resolves paint order on every call. A host that repaints the same
/// surface, for example while scrolling or hovering, keeps a [`PreparedSurface`].
pub fn paint_surface<H: NativePaintHost>(root: &Node, offset: Offset, host: &mut H) {
    PaintPlan::new(root, None::<fn(&Node) -> Ink>).walk(root, offset, None, host);
}

/// The area a node or subtree may paint, in the coordinates of `node.bounds`
/// before any scroll offset. Infinite edges mean the extent is unknown on that side.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ink {
    pub left: f64,
    pub top: f64,
    pub right: f64,
    pub bottom: f64,
}

impl Ink {
    pub const EMPTY: Ink = Ink {
        left: f64::INFINITY,
        top: f64::INFINITY,
        right: f64::NEG_INFINITY,
        bottom: f64::NEG_INFINITY,
    };
    pub const UNBOUNDED: Ink = Ink {
        left: f64::NEG_INFINITY,
        top: f64::NEG_INFINITY,
        right: f64::INFINITY,
        bottom: f64::INFINITY,
    };

    pub fn rect(rect: Rect) -> Self {
        Ink {
            left: rect.x,
            top: rect.y,
            right: rect.x + rect.width,
            bottom: rect.y + rect.height,
        }
    }

    pub fn union(self, o: Ink) -> Ink {
        Ink {
            left: self.left.min(o.left),
            top: self.top.min(o.top),
            right: self.right.max(o.right),
            bottom: self.bottom.max(o.bottom),
        }
    }

    pub fn intersect(self, o: Ink) -> Ink {
        Ink {
            left: self.left.max(o.left),
            top: self.top.max(o.top),
            right: self.right.min(o.right),
            bottom: self.bottom.min(o.bottom),
        }
    }

    /// Positive-area overlap. Touching edges do not paint each other.
    pub fn overlaps(self, o: Ink) -> bool {
        self.left.max(o.left) < self.right.min(o.right)
            && self.top.max(o.top) < self.bottom.min(o.bottom)
    }

    pub fn outset(self, left: f64, top: f64, right: f64, bottom: f64) -> Ink {
        Ink {
            left: self.left - left,
            top: self.top - top,
            right: self.right + right,
            bottom: self.bottom + bottom,
        }
    }

    fn on_stage(self, offset: Offset) -> Ink {
        let Offset { x, y, scale } = offset;
        Ink {
            left: self.left * scale.x + x,
            top: self.top * scale.y + y,
            right: self.right * scale.x + x,
            bottom: self.bottom * scale.y + y,
        }
    }

    /// The inverse of [`on_stage`](Self::on_stage).
    fn local(self, offset: Offset) -> Ink {
        let (left, top) = offset.local(self.left, self.top);
        let (right, bottom) = offset.local(self.right, self.bottom);
        Ink {
            left,
            top,
            right,
            bottom,
        }
    }
}

/// Room around every box for anti-aliasing and a host-drawn focus ring.
pub const INK_MARGIN: f64 = 4.0;

// Matches host-managed images in the DOM and scene backends (logical pixels).
const LAZY_IMAGE_MARGIN: f64 = 256.0;

fn image_area(rect: Rect, margin: f64) -> Ink {
    Ink::rect(rect).outset(margin, margin, margin, margin)
}

fn image_request(node: &Node, offset: Offset, area: Ink) -> Option<&UiSurfaceImageProjection> {
    let image = node.image.as_ref()?;
    if node.image_loading != Some(ImageLoading::Lazy) {
        return Some(image);
    }
    // Native hosts choose the current interaction state. An image can be
    // visible in any of its painted positions, including a rotated box.
    let bounds = node
        .state_styles
        .values()
        .fold(Ink::rect(node.bounds), |bounds, state| {
            bounds.union(Ink::rect(state.bounds))
        });
    let intersection = filtered(node, bounds).1.on_stage(offset).intersect(area);
    (intersection.left <= intersection.right && intersection.top <= intersection.bottom)
        .then_some(image)
}

/// A conservative bound on what a node paints by itself, without its
/// children: its border box in every interaction state, shadow outsets and
/// an upper bound for overflowing text. Filters and rotation, which also
/// move descendants, are applied to the whole subtree afterwards.
///
/// Text that a control, `text-overflow` or `clip_children` does not clip may
/// overflow its box as in CSS. Without glyph metrics, its width is unbounded,
/// and its height is limited to one line per break opportunity. A host that
/// measures text can pass tighter ink to [`PreparedSurface::with_ink`].
pub fn default_ink(node: &Node) -> Ink {
    let mut ink = own_ink(&node.style, node.bounds);
    for state in node.state_styles.values() {
        ink = ink.union(own_ink(&state.style, state.bounds));
    }
    if let Some((text, _)) = node.painted_text() {
        let clipped = matches!(node.kind, Kind::Button | Kind::TextField)
            || node.control.is_some()
            || node.clip_children
            || node.style.text_overflow.is_some();
        if !clipped {
            ink = ink.union(text_ink(node, &text));
        }
    }
    ink
}

fn own_ink(style: &Style, bounds: Rect) -> Ink {
    let mut ink = Ink::rect(bounds).outset(INK_MARGIN, INK_MARGIN, INK_MARGIN, INK_MARGIN);
    for shadow in [&style.box_shadow, &style.text_shadow]
        .into_iter()
        .flatten()
    {
        if !shadow.inset {
            let reach = shadow.blur_radius.max(0.0) + shadow.spread_radius.max(0.0);
            let scale = style.painted_scale();
            let shadow_ink = Ink::rect(bounds)
                .on_stage(Offset::new(shadow.offset_x * scale.x, shadow.offset_y * scale.y));
            let (x, y) = (reach * scale.x, reach * scale.y);
            ink = ink.union(shadow_ink.outset(x, y, x, y));
        }
    }
    ink
}

/// What a node and its descendants may paint in any interaction state, from the
/// node's `own` ink and the `content` ink in its children's coordinates.
fn placed(node: &Node, own: Ink, content: Ink) -> Ink {
    let at = |painted| Offset::default().inside(node, painted);
    let base = at(PaintedBox::of(node));
    let mut ink = own.union(content.on_stage(base));
    // Descendants follow the box and scale of whichever state is painted.
    for state in node.state_styles.values() {
        let state = at(PaintedBox::new(state.bounds, &state.style));
        if state != base {
            let local = own.local(base).union(content);
            ink = ink.union(local.on_stage(state));
        }
    }
    ink
}

/// The ink of a sticky node wherever scrolling may put it.
fn stuck(node: &Node, ink: Ink) -> Ink {
    let Some(sticky) = &node.sticky else {
        return ink;
    };
    let (b, w) = (node.bounds, sticky.within);
    let room = |set: bool, room: f64| if set { room.max(0.0) } else { 0.0 };
    ink.outset(
        room(sticky.right.is_some(), b.x - w.x),
        room(sticky.bottom.is_some(), b.y - w.y),
        room(sticky.left.is_some(), w.x + w.width - b.x - b.width),
        room(sticky.top.is_some(), w.y + w.height - b.y - b.height),
    )
}

/// Filters and rotation apply to a node together with its descendants.
/// Returns whether they move descendants, and the subtree's ink afterwards.
fn filtered(node: &Node, mut ink: Ink) -> (bool, Ink) {
    let states = node.state_styles.values().map(|s| (&s.style, s.bounds));
    let painted = std::iter::once((&node.style, node.bounds)).chain(states);
    let mut blur: f64 = 0.0;
    for (style, _) in painted.clone() {
        // Repeated blurs add their variances, which never exceeds this sum.
        let radius: f64 = crate::paint::resolve_filter(style)
            .iter()
            .map(|step| match step {
                FilterStep::Blur(radius) => *radius,
                FilterStep::Color(_) => 0.0,
            })
            .sum();
        let scale = style.painted_scale();
        blur = blur.max(radius * scale.x.max(scale.y));
    }
    // A Gaussian blur's visible tail ends within three standard deviations.
    ink = ink.outset(3.0 * blur, 3.0 * blur, 3.0 * blur, 3.0 * blur);
    let unturned = ink;
    let mut rotated = false;
    for (style, b) in painted.filter(|(style, _)| has_rotation(style)) {
        rotated = true;
        if unturned.left <= unturned.right {
            // The node turns about its origin, and in a transition passes every
            // angle. It stays within the circle around the origin through the
            // farthest corner of the unrotated ink.
            let (cx, cy) = (b.x + b.width / 2.0, b.y + b.height / 2.0);
            let (ox, oy) = pivot(b, style);
            let reach = (cx - unturned.left)
                .abs()
                .max((unturned.right - cx).abs())
                .hypot((cy - unturned.top).abs().max((unturned.bottom - cy).abs()));
            let r = reach + (cx - ox).hypot(cy - oy);
            ink = ink.union(Ink {
                left: ox - r,
                top: oy - r,
                right: ox + r,
                bottom: oy + r,
            });
        }
    }
    (blur > 0.0 || rotated, ink)
}

/// A full turn also counts, because a transition can pass through it.
fn has_rotation(style: &Style) -> bool {
    style.rotate_deg.is_some_and(|deg| deg != 0.0)
}

fn text_ink(node: &Node, text: &str) -> Ink {
    let font = crate::paint::resolve_font_size(&node.style, 16.0);
    // `normal` line height depends on the font; 1.5em covers common UI faces.
    let line = crate::paint::resolve_line_height(&node.style, 1.5 * font).max(font);
    let (font, line) = node.runs.iter().fold((font, line), |(font, line), run| {
        let own = run.painted_style(&node.style, None);
        let size = crate::paint::resolve_font_size(&own, 16.0);
        let height = crate::paint::resolve_line_height(&own, 1.5 * size).max(size);
        (font.max(size), line.max(height))
    });
    let breaks = |c: char| c.is_whitespace() || !c.is_ascii() || c == '-' || c == '/';
    let lines = match node.style.white_space {
        Some(UiSurfaceWhiteSpaceProjection::Nowrap | UiSurfaceWhiteSpaceProjection::Pre) => {
            1 + text.matches('\n').count()
        }
        _ => 1 + text.chars().filter(|&c| breaks(c)).count(),
    };
    let content = node.content_box();
    Ink {
        left: f64::NEG_INFINITY,
        top: content.y - font,
        right: f64::INFINITY,
        bottom: content.y + lines as f64 * line + font,
    }
    .on_stage(Offset::default().inside(node, PaintedBox::of(node)))
}

/// Paint order, duplicate suppression and subtree ink for one surface tree,
/// indexed in document order so painting needs no lookups by id.
struct PaintPlan {
    spans: Vec<PaintSpan>,
    size: Vec<u32>,
    /// Hidden nodes and repeated ids, whose subtrees do not paint.
    skip: Vec<bool>,
    /// Each subtree's ink, used to skip subtrees outside the visible area.
    ink: Vec<Ink>,
    /// Bounds of consecutive siblings in wide containers. A visible paint can
    /// skip a whole group without reading the individual surface nodes.
    child_groups: HashMap<usize, Vec<ChildGroup>>,
}

const GROUP_SIZE: usize = 32;

struct ChildGroup {
    first: usize,
    ink: Ink,
}

fn clips_children(node: &Node) -> bool {
    node.clip_children || matches!(node.kind, Kind::SafeArea | Kind::Scroll)
}

impl PaintPlan {
    fn new(root: &Node, mut ink_of: Option<impl FnMut(&Node) -> Ink>) -> Self {
        let tree = Preorder::new(root);
        let spans = tree.spans();
        let count = tree.nodes.len();
        let mut skip = vec![true; count];
        let mut ink = if ink_of.is_some() {
            vec![Ink::EMPTY; count]
        } else {
            Vec::new()
        };
        // The first visible node with an id paints; later copies are dropped.
        fn mark<'a>(
            tree: &Preorder<'a>,
            index: usize,
            seen: &mut HashSet<&'a str>,
            skip: &mut [bool],
            ink: &mut [Ink],
            ink_of: &mut Option<impl FnMut(&Node) -> Ink>,
        ) {
            let node = tree.nodes[index];
            if !node.visible || !seen.insert(&node.id) {
                return;
            }
            skip[index] = false;
            let own = ink_of.as_mut().map(|own| own(node));
            let mut content = own.map(|_| Ink::EMPTY);
            if node.kind != Kind::Spacer {
                for child in tree.children(index) {
                    mark(tree, child, seen, skip, ink, ink_of);
                    // Clipped descendants stay inside this box's own ink.
                    if let Some(bounds) = &mut content {
                        if !skip[child] && !clips_children(node) {
                            *bounds = bounds.union(ink[child]);
                        }
                    }
                }
            }
            let (Some(own), Some(content)) = (own, content) else {
                return;
            };
            let (moved, subtree) = filtered(node, placed(node, own, content));
            ink[index] = stuck(node, subtree);
            if moved {
                // Descendants no longer paint at their layout boxes. Their
                // ancestor's bound above decides whether any of them show.
                let end = index + tree.size[index] as usize;
                ink[index + 1..end].fill(Ink::UNBOUNDED);
            }
        }
        mark(
            &tree,
            0,
            &mut HashSet::with_capacity(count),
            &mut skip,
            &mut ink,
            &mut ink_of,
        );
        let mut child_groups = HashMap::new();
        if ink_of.is_some() {
            // Build from final ink: a rotated or blurred ancestor may have
            // invalidated the layout-space bounds of every descendant.
            for (index, node) in tree.nodes.iter().enumerate() {
                if node.children.len() < 2 * GROUP_SIZE || skip[index] {
                    continue;
                }
                let mut child = index + 1;
                let groups = node
                    .children
                    .chunks(GROUP_SIZE)
                    .map(|chunk| {
                        let first = child;
                        let mut bounds = Ink::EMPTY;
                        for _ in chunk {
                            let part = ink[child];
                            // A host-supplied NaN edge cannot narrow a group.
                            bounds = if part.left.is_nan()
                                || part.top.is_nan()
                                || part.right.is_nan()
                                || part.bottom.is_nan()
                            {
                                Ink::UNBOUNDED
                            } else {
                                bounds.union(part)
                            };
                            child += tree.size[child] as usize;
                        }
                        ChildGroup { first, ink: bounds }
                    })
                    .collect();
                child_groups.insert(index, groups);
            }
        }
        PaintPlan {
            spans,
            size: tree.size,
            skip,
            ink,
            child_groups,
        }
    }

    /// With `visible`, skip subtrees whose ink misses it or their clips.
    fn walk<H: NativePaintHost>(
        &self,
        root: &Node,
        offset: Offset,
        visible: Option<Ink>,
        host: &mut H,
    ) {
        #[derive(Clone, Copy)]
        struct Areas {
            paint: Ink,
            images: Ink,
        }
        struct Walk<'p, H: NativePaintHost> {
            plan: &'p PaintPlan,
            cull: bool,
            clips: Vec<H::Clip>,
        }
        impl<H: NativePaintHost> Walk<'_, H> {
            fn visit<'a>(
                &mut self,
                node: &'a Node,
                index: usize,
                offset: Offset,
                view: Option<Rect>,
                inherited: &'a PackageProvenance,
                mut areas: Areas,
                host: &mut H,
            ) {
                let plan = self.plan;
                if plan.skip[index]
                    || (self.cull && !plan.ink[index].on_stage(offset).overlaps(areas.paint))
                {
                    return;
                }
                // A sticky subtree moves as if its viewport had scrolled less.
                let shift = sticky_shift(node, view);
                let (offset, view) = (offset.shifted(shift), shifted_view(view, shift));
                if !host.accepts(node, offset) {
                    return;
                }
                let provenance = if node.provenance.is_empty() {
                    inherited
                } else {
                    &node.provenance
                };
                let span = plan.spans[index];
                let image = image_request(node, offset, areas.images);
                let painted = host.painted_box(node);
                let mark = host.paint(&PaintNode {
                    node,
                    image,
                    offset,
                    painted,
                    span,
                    clips: &self.clips,
                    provenance,
                });
                let clipped = clips_children(node);
                let inside = offset.inside(node, painted);
                // A transformed ancestor can bring a descendant into view
                // outside its layout coordinates. Keep its local clips.
                if !node.children.is_empty()
                    && (has_rotation(&node.style)
                        || node
                            .state_styles
                            .values()
                            .any(|s| has_rotation(&s.style) || s.bounds != node.bounds))
                {
                    areas.images = Ink::UNBOUNDED;
                }
                if clipped {
                    let (padding, layout) = (node.padding_box(), node.layout_box());
                    let now = painted.bounds.unscaled(painted.scale);
                    let padding = inside.rect(Rect {
                        width: (padding.width + now.width - layout.width).max(0.0),
                        height: (padding.height + now.height - layout.height).max(0.0),
                        ..padding
                    });
                    self.clips.push(host.clip(padding));
                    areas.paint = areas.paint.intersect(Ink::rect(padding));
                    let margin = if node.kind == Kind::Scroll {
                        LAZY_IMAGE_MARGIN
                    } else {
                        0.0
                    };
                    areas.images = areas.images.intersect(image_area(padding, margin));
                }
                let child_offset = inside.scrolled(node);
                let child_view = if node.kind == Kind::Scroll {
                    Some(scrolled_view(node))
                } else {
                    view
                };
                if node.kind != Kind::Spacer {
                    let groups = if self.cull && node.children.len() >= 2 * GROUP_SIZE {
                        plan.child_groups.get(&index)
                    } else {
                        None
                    };
                    let mut visit_children = |nodes: &[Node], mut child: usize| {
                        for child_node in nodes {
                            self.visit(
                                child_node,
                                child,
                                child_offset,
                                child_view,
                                provenance,
                                areas,
                                host,
                            );
                            child += plan.size[child] as usize;
                        }
                    };
                    if let Some(groups) = groups {
                        for (chunk, group) in node.children.chunks(GROUP_SIZE).zip(groups) {
                            if group.ink.on_stage(child_offset).overlaps(areas.paint) {
                                visit_children(chunk, group.first);
                            }
                        }
                    } else {
                        visit_children(&node.children, index + 1);
                    }
                }
                if clipped {
                    self.clips.pop();
                }
                host.finish(
                    &PaintNode {
                        node,
                        image,
                        offset,
                        painted,
                        span,
                        clips: &self.clips,
                        provenance,
                    },
                    mark,
                );
            }
        }
        let image_viewport = visible
            .or_else(|| host.viewport().map(Ink::rect))
            .unwrap_or(Ink::UNBOUNDED);
        let margin = LAZY_IMAGE_MARGIN;
        let mut walk = Walk::<H> {
            plan: self,
            cull: visible.is_some(),
            clips: Vec::new(),
        };
        walk.visit(
            root,
            0,
            offset,
            None,
            &root.provenance,
            Areas {
                paint: visible.unwrap_or(Ink::UNBOUNDED),
                images: image_viewport.outset(margin, margin, margin, margin),
            },
            host,
        );
    }
}

/// A surface with its paint order resolved once, for hosts that repaint it
/// many times. Scroll offsets, `Canvas` draw lists, and `LayerShader` inputs
/// update in place without re-running layout or rebuilding the paint plan; to
/// change geometry or tree structure, prepare a new surface.
pub struct PreparedSurface {
    surface: Surface,
    plan: Option<PaintPlan>,
    /// The child index path to each scroll node by id.
    scrollers: HashMap<String, Vec<u32>>,
    /// The child index path to each canvas node by id.
    canvases: HashMap<String, Vec<u32>>,
    /// The child index path to nodes carrying layer shaders by id.
    shader_nodes: HashMap<String, Vec<u32>>,
}

impl PreparedSurface {
    pub fn new(surface: Surface) -> Self {
        Self::with_ink(surface, default_ink)
    }

    /// Use the host's own bound on what each node paints by itself, such as
    /// one that measures text. Return [`Ink::UNBOUNDED`] when it is unknown.
    pub fn with_ink(surface: Surface, ink: impl FnMut(&Node) -> Ink) -> Self {
        let plan = surface
            .root
            .as_ref()
            .map(|root| PaintPlan::new(root, Some(ink)));
        let mut scrollers = HashMap::new();
        let mut canvases = HashMap::new();
        let mut shader_nodes = HashMap::new();
        fn find(
            node: &Node,
            path: &mut Vec<u32>,
            scrollers: &mut HashMap<String, Vec<u32>>,
            canvases: &mut HashMap<String, Vec<u32>>,
            shader_nodes: &mut HashMap<String, Vec<u32>>,
        ) {
            if node.kind == Kind::Scroll {
                scrollers
                    .entry(node.id.clone())
                    .or_insert_with(|| path.clone());
            }
            if node.kind == Kind::Canvas {
                canvases
                    .entry(node.id.clone())
                    .or_insert_with(|| path.clone());
            }
            if !node.shaders.is_empty() {
                shader_nodes
                    .entry(node.id.clone())
                    .or_insert_with(|| path.clone());
            }
            for (i, child) in node.children.iter().enumerate() {
                path.push(i as u32);
                find(child, path, scrollers, canvases, shader_nodes);
                path.pop();
            }
        }
        if let Some(root) = &surface.root {
            find(
                root,
                &mut Vec::new(),
                &mut scrollers,
                &mut canvases,
                &mut shader_nodes,
            );
        }
        Self {
            surface,
            plan,
            scrollers,
            canvases,
            shader_nodes,
        }
    }

    pub fn surface(&self) -> &Surface {
        &self.surface
    }

    pub fn into_surface(self) -> Surface {
        self.surface
    }

    fn node_at_path<'a>(root: &'a Node, path: &[u32]) -> &'a Node {
        let mut node = root;
        for &i in path {
            node = &node.children[i as usize];
        }
        node
    }

    fn node_at_path_mut<'a>(root: &'a mut Node, path: &[u32]) -> &'a mut Node {
        let mut node = root;
        for &i in path {
            node = &mut node.children[i as usize];
        }
        node
    }

    fn find_path_by_id(node: &Node, id: &str, path: &mut Vec<u32>) -> bool {
        if node.id == id {
            return true;
        }
        for (i, child) in node.children.iter().enumerate() {
            path.push(i as u32);
            if Self::find_path_by_id(child, id, path) {
                return true;
            }
            path.pop();
        }
        false
    }

    fn scroller_mut(&mut self, id: &str) -> Option<&mut Node> {
        let path = self.scrollers.get(id)?;
        let root = self.surface.root.as_mut()?;
        Some(Self::node_at_path_mut(root, path))
    }

    /// The `(x, y)` offset of the scroll node with this id.
    pub fn scroll_offset(&self, id: &str) -> Option<(f64, f64)> {
        let path = self.scrollers.get(id)?;
        let node = Self::node_at_path(self.surface.root.as_ref()?, path);
        Some((node.scroll_offset_x, node.scroll_offset_y))
    }

    /// Move a scroll node's content. Returns `false` for an unknown id.
    pub fn set_scroll_offset(&mut self, id: &str, x: f64, y: f64) -> bool {
        self.scroller_mut(id)
            .map(|node| {
                node.scroll_offset_x = x;
                node.scroll_offset_y = y;
            })
            .is_some()
    }

    /// Read a retained `Canvas` node's vector drawing by id.
    pub fn canvas(&self, id: &str) -> Option<&UiSurfaceCanvasProjection> {
        let path = self.canvases.get(id)?;
        let node = Self::node_at_path(self.surface.root.as_ref()?, path);
        node.canvas.as_ref()
    }

    /// The cache revision token of a retained `Canvas` node.
    pub fn canvas_revision(&self, id: &str) -> Option<u64> {
        self.canvas(id).map(|canvas| canvas.revision)
    }

    /// Replace a `Canvas` node's vector drawing in place without re-running
    /// layout or rebuilding the paint plan. If `canvas.revision` is not strictly
    /// greater than the previous revision, it is incremented automatically so
    /// hosts caching GPU buffers or textures can detect the change.
    pub fn set_canvas(&mut self, id: &str, mut canvas: UiSurfaceCanvasProjection) -> bool {
        let Some(path) = self.canvases.get(id) else {
            return false;
        };
        let Some(root) = self.surface.root.as_mut() else {
            return false;
        };
        let node = Self::node_at_path_mut(root, path);
        let prev_revision = node.canvas.as_ref().map_or(0, |c| c.revision);
        if canvas.revision == 0 || canvas.revision <= prev_revision {
            canvas.revision = prev_revision.saturating_add(1);
        }
        node.canvas = Some(canvas);
        true
    }

    /// Rebuild a `Canvas` node's commands in place using a [`CanvasBuilder`],
    /// preserving the existing `view_box` unless the closure overrides it, and
    /// bumping `revision`. Returns `false` for an unknown or non-canvas id.
    pub fn update_canvas(
        &mut self,
        id: &str,
        draw: impl FnOnce(&mut crate::author::CanvasBuilder),
    ) -> bool {
        let Some(path) = self.canvases.get(id) else {
            return false;
        };
        let Some(root) = self.surface.root.as_mut() else {
            return false;
        };
        let node = Self::node_at_path_mut(root, path);
        let (prev_view_box, prev_revision) = node
            .canvas
            .as_ref()
            .map_or((None, 0), |c| (c.view_box, c.revision));
        let mut builder = crate::author::CanvasBuilder::new();
        if let Some(vb) = prev_view_box {
            builder.view_box(vb.x, vb.y, vb.width, vb.height);
        }
        draw(&mut builder);
        let mut next = builder.build();
        if next.revision == 0 || next.revision <= prev_revision {
            next.revision = prev_revision.saturating_add(1);
        }
        node.canvas = Some(next);
        true
    }

    /// Hit-test a stage point against a retained `Canvas` node's vector
    /// commands, honoring current scroll offsets.
    pub fn canvas_hit_test(&self, id: &str, stage_x: f64, stage_y: f64) -> Option<&str> {
        self.surface.canvas_hit_test(id, stage_x, stage_y)
    }

    /// Read a node's attached layer shaders by id.
    pub fn shaders(&self, id: &str) -> Option<&[LayerShader]> {
        let root = self.surface.root.as_ref()?;
        if let Some(path) = self.shader_nodes.get(id) {
            return Some(&Self::node_at_path(root, path).shaders);
        }
        self.surface.node(id).map(|node| node.shaders.as_slice())
    }

    /// Replace a node's `LayerShader` list in place without re-running layout.
    /// Keeps the existing paint plan untouched whenever stacking-context
    /// participation does not change (the normal hot path for updating shader
    /// parameters or data buffers).
    pub fn set_shaders(&mut self, id: &str, shaders: Vec<LayerShader>) -> bool {
        let Some(root) = self.surface.root.as_mut() else {
            return false;
        };
        if !self.shader_nodes.contains_key(id) {
            let mut path = Vec::new();
            if !Self::find_path_by_id(root, id, &mut path) {
                return false;
            }
            self.shader_nodes.insert(id.to_string(), path);
        }
        let path = &self.shader_nodes[id];
        let node = Self::node_at_path_mut(root, path);
        let had_context = crate::stacking::establishes_context(node);
        node.shaders = shaders;
        let has_context = crate::stacking::establishes_context(node);
        if had_context != has_context {
            if let Some(plan) = self.plan.as_mut() {
                plan.spans = Preorder::new(root).spans();
            }
        }
        true
    }

    /// Mutate one existing `LayerShader` (for example `progress`, `params`, or
    /// `data`) in place with zero layout or paint-plan cost. Returns `false` if
    /// the node or shader index does not exist.
    pub fn update_shader(
        &mut self,
        id: &str,
        index: usize,
        update: impl FnOnce(&mut LayerShader),
    ) -> bool {
        let Some(path) = self.shader_nodes.get(id) else {
            return false;
        };
        let Some(root) = self.surface.root.as_mut() else {
            return false;
        };
        let node = Self::node_at_path_mut(root, path);
        let Some(shader) = node.shaders.get_mut(index) else {
            return false;
        };
        update(shader);
        true
    }

    /// Paint every node, as [`Surface::paint`] does.
    pub fn paint(&self, host: &mut impl NativePaintHost) {
        if let (Some(root), Some(plan)) = (&self.surface.root, &self.plan) {
            plan.walk(root, Offset::default(), None, host);
        }
    }

    /// Paint only subtrees that can appear inside `viewport` (in stage
    /// coordinates) and their clipping ancestors. Ranks are the same as in a
    /// full paint. Nodes scrolled or clipped out of view are not reported, so
    /// a host that collects focus order or accessibility nodes during paint
    /// should use [`paint`](Self::paint) for that. Do the same while
    /// [`Motion::is_active`](crate::motion::Motion::is_active): a box can still
    /// be on its way out of a place this surface no longer gives it.
    pub fn paint_visible(&self, viewport: Rect, host: &mut impl NativePaintHost) {
        if let (Some(root), Some(plan)) = (&self.surface.root, &self.plan) {
            plan.walk(root, Offset::default(), Some(Ink::rect(viewport)), host);
        }
    }
}

impl From<Surface> for PreparedSurface {
    fn from(surface: Surface) -> Self {
        Self::new(surface)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::prelude::*;

    #[derive(Default)]
    struct Ids(Vec<(String, usize)>);
    impl NativePaintHost for Ids {
        type Clip = ();
        type Mark = ();
        fn clip(&self, _: Rect) {}
        fn paint(&mut self, entry: &PaintNode<'_, ()>) {
            self.0.push((entry.node.id.clone(), entry.span.start));
        }
    }

    fn list(rows: usize, scroll_y: f64) -> Surface {
        column()
            .id("root")
            .size(200, 300)
            .child(
                scroll().id("list").size(200, 100).scroll_y(scroll_y).child(
                    column()
                        .id("rows")
                        .absolute()
                        .left(0)
                        .top(0)
                        .size(200, rows as f32 * 20.0)
                        .children((0..rows).map(|i| div().key(i).size(200, 20).bg(white()))),
                ),
            )
            .child(div().id("below").size(200, 50).bg(black()))
            .compile()
            .unwrap()
    }

    fn painted(surface: &PreparedSurface, viewport: Option<Rect>) -> Vec<(String, usize)> {
        let mut ids = Ids::default();
        match viewport {
            Some(v) => surface.paint_visible(v, &mut ids),
            None => surface.paint(&mut ids),
        }
        ids.0
    }

    #[test]
    fn rotation_extends_the_ink_of_descendants() {
        let mut spinner = div()
            .id("spinner")
            .absolute()
            .left(0)
            .top(0)
            .size(100, 10)
            .child(
                div()
                    .id("needle")
                    .absolute()
                    .left(0)
                    .top(0)
                    .size(100, 10)
                    .bg(black()),
            );
        spinner.node.style.rotate_deg = Some(45.0);
        let surface = div()
            .id("root")
            .size(200, 200)
            .child(spinner)
            .compile()
            .unwrap();
        // The needle turns about (50, 5) and reaches about y = 40 on screen.
        let band = Rect {
            x: 0.0,
            y: 30.0,
            width: 200.0,
            height: 20.0,
        };
        let ids: Vec<_> = painted(&PreparedSurface::new(surface), Some(band))
            .into_iter()
            .map(|(id, _)| id)
            .collect();
        assert!(ids.contains(&"needle".to_string()), "{ids:?}");
    }

    #[test]
    fn prepared_painting_matches_a_direct_paint() {
        let surface = list(50, 130.0);
        let mut direct = Ids::default();
        surface.paint(&mut direct);
        assert_eq!(painted(&PreparedSurface::new(surface), None), direct.0);
    }

    #[test]
    fn sibling_groups_preserve_individual_culling_with_overflow_and_transforms() {
        let viewport = Rect {
            x: 0.0,
            y: 0.0,
            width: 200.0,
            height: 100.0,
        };
        for rotation in [None, Some(30.0)] {
            let mut surface = list(101, 0.0);
            let rows = &mut surface.root.as_mut().unwrap().children[0].children[0];
            rows.style.rotate_deg = rotation;
            rows.children[35].visible = false;
            // Row 70's host-painted decoration sticks out into the first row.
            let ink = |node: &Node| {
                let own = default_ink(node);
                match node.id.as_str() {
                    "Box:70" => own.union(Ink::rect(viewport)),
                    "Box:98" => Ink {
                        top: f64::NAN,
                        ..own
                    },
                    _ => own,
                }
            };
            let mut reference = PreparedSurface::with_ink(surface.clone(), ink);
            reference.plan.as_mut().unwrap().child_groups.clear();
            let mut prepared = PreparedSurface::with_ink(surface, ink);
            assert!(!prepared.plan.as_ref().unwrap().child_groups.is_empty());
            for y in [0.0, 637.5, 1_280.0, 1_945.0] {
                prepared.set_scroll_offset("list", 0.0, y);
                reference.set_scroll_offset("list", 0.0, y);
                assert_eq!(
                    painted(&prepared, Some(viewport)),
                    painted(&reference, Some(viewport))
                );
            }
        }
    }

    #[test]
    fn visible_painting_skips_scrolled_out_rows_and_keeps_ranks() {
        let mut prepared = PreparedSurface::new(list(1000, 0.0));
        let all = painted(&prepared, None);
        let stage = Rect {
            x: 0.0,
            y: 0.0,
            width: 200.0,
            height: 300.0,
        };
        let rank = |id: &str| all.iter().find(|(i, _)| i == id).unwrap().1;

        assert!(prepared.set_scroll_offset("list", 0.0, 410.0));
        assert_eq!(prepared.scroll_offset("list"), Some((0.0, 410.0)));
        let visible = painted(&prepared, Some(stage));
        let rows: Vec<_> = visible
            .iter()
            .filter(|(id, _)| id.starts_with("Box:"))
            .map(|(id, _)| id.as_str())
            .collect();
        // Rows 20..=25 meet the 100px viewport at 410. The 4px ink margin
        // does not reach rows 19 or 26, which end 10px outside it.
        assert_eq!(
            rows,
            ["Box:20", "Box:21", "Box:22", "Box:23", "Box:24", "Box:25"]
        );
        for (id, start) in &visible {
            assert_eq!(*start, rank(id), "{id} keeps its full-paint rank");
        }
        assert!(visible.iter().any(|(id, _)| id == "below"));
    }
}
