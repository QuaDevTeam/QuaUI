//! A GPU-host frame without the GPU: the work `examples/todo`'s wgpu host does
//! on the CPU before uploading instances. It resolves interaction variants,
//! parses paint, intersects clips, records quads, text runs, hit targets and
//! scrollers, then sorts by CSS paint rank. GPUI's measured frame likewise
//! ends at a finished `Scene`. Neither side shapes glyphs: GPUI's test
//! platform uses a no-op text system and this host records text runs unshaped.
use std::borrow::Cow;

use quaui::paint::{resolve_border_radius, resolve_border_width};
use quaui::renderer::{NativePaintHost, PaintNode, PaintedBox, PreparedSurface};
use quaui::{
    Surface, UiSurfaceNodeKind as Kind, UiSurfaceNodeProjection as Node, UiSurfaceNodeRect,
    UiSurfaceNodeStateProjection as Variant, UiSurfacePseudoStateProjection as Pseudo,
    UiSurfaceResolvedStyle as Style,
};

pub type Rgba = [f32; 4];

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Rect {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

impl Rect {
    fn intersect(self, o: Rect) -> Rect {
        let x = self.x.max(o.x);
        let y = self.y.max(o.y);
        let r = (self.x + self.w).min(o.x + o.w);
        let b = (self.y + self.h).min(o.y + o.h);
        Rect {
            x,
            y,
            w: (r - x).max(0.0),
            h: (b - y).max(0.0),
        }
    }
    fn is_empty(self) -> bool {
        self.w <= 0.0 || self.h <= 0.0
    }
    pub fn contains(self, x: f32, y: f32) -> bool {
        x >= self.x && y >= self.y && x < self.x + self.w && y < self.y + self.h
    }
}

impl From<UiSurfaceNodeRect> for Rect {
    fn from(r: UiSurfaceNodeRect) -> Self {
        Rect {
            x: r.x as f32,
            y: r.y as f32,
            w: r.width as f32,
            h: r.height as f32,
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Quad {
    pub rect: Rect,
    pub radius: f32,
    pub border: f32,
    pub fill: Rgba,
    pub stroke: Rgba,
    pub clip: Rect,
}

#[derive(Clone, Debug)]
pub struct TextRun<'a> {
    pub text: Cow<'a, str>,
    pub rect: Rect,
    pub size: f32,
    pub color: Rgba,
    pub clip: Rect,
}

#[derive(Clone, Debug)]
pub enum Item<'a> {
    Quad(Quad),
    Text(TextRun<'a>),
}

pub struct Target<'a> {
    pub id: &'a str,
    pub rect: Rect,
    pub clip: Rect,
    pub rank: usize,
}

pub struct Scroller<'a> {
    pub id: &'a str,
    pub viewport: Rect,
    pub rank: usize,
}

#[derive(Default)]
pub struct Frame<'a> {
    pub items: Vec<Item<'a>>,
    pub targets: Vec<Target<'a>>,
    pub scrollers: Vec<Scroller<'a>>,
}

impl<'a> Frame<'a> {
    /// Build a frame for the given hovered node, like a host does after any
    /// pointer move, scroll or state change.
    pub fn build(surface: &'a Surface, hover: Option<&str>, stage: Rect) -> Self {
        Self::collect(hover, stage, |b| surface.paint(b))
    }

    /// Paint only what can appear on the stage, from a surface whose paint
    /// order was resolved once.
    pub fn build_visible(surface: &'a PreparedSurface, hover: Option<&str>, stage: Rect) -> Self {
        let viewport = UiSurfaceNodeRect {
            x: stage.x.into(),
            y: stage.y.into(),
            width: stage.w.into(),
            height: stage.h.into(),
        };
        Self::collect(hover, stage, |b| surface.paint_visible(viewport, b))
    }

    fn collect(hover: Option<&str>, stage: Rect, paint: impl FnOnce(&mut Builder<'a, '_>)) -> Self {
        let mut builder = Builder {
            hover,
            stage,
            items: Vec::new(),
            frame: Frame::default(),
            opacity: Vec::new(),
        };
        paint(&mut builder);
        let Builder {
            mut items,
            mut frame,
            ..
        } = builder;
        items.sort_by_key(|(rank, _)| *rank);
        frame.items = items.into_iter().map(|(_, item)| item).collect();
        frame.targets.sort_by_key(|t| t.rank);
        frame
    }

    pub fn target_at(&self, x: f32, y: f32) -> Option<&Target<'a>> {
        self.targets
            .iter()
            .rev()
            .find(|t| t.rect.contains(x, y) && t.clip.contains(x, y))
    }

    pub fn quads(&self) -> usize {
        self.items
            .iter()
            .filter(|i| matches!(i, Item::Quad(_)))
            .count()
    }
}

struct Builder<'a, 'h> {
    hover: Option<&'h str>,
    stage: Rect,
    items: Vec<(usize, Item<'a>)>,
    frame: Frame<'a>,
    opacity: Vec<f32>,
}

impl<'a> NativePaintHost for Builder<'a, '_> {
    type Clip = Rect;
    type Mark = ();

    fn clip(&self, bounds: UiSurfaceNodeRect) -> Rect {
        bounds.into()
    }

    fn painted_box(&self, node: &Node) -> PaintedBox {
        self.hovered(node).map_or_else(
            || PaintedBox::of(node),
            |v| PaintedBox::new(v.bounds, &v.style),
        )
    }

    fn paint(&mut self, entry: &PaintNode<'_, Rect>) {
        // SAFETY of lifetimes: `Surface::paint` borrows the surface for 'a.
        let node: &'a Node = unsafe { &*(entry.node as *const Node) };
        let style = self.hovered(node).map_or(&node.style, |v| &v.style);
        let style = style.magnified(entry.magnification());
        let style = style.as_ref();
        let rect = Rect::from(entry.bounds());
        let clip = entry.clips.iter().fold(self.stage, |c, o| c.intersect(*o));
        let parent = self.opacity.last().copied().unwrap_or(1.0);
        let opacity = parent * node.opacity * style.opacity.unwrap_or(1.0);
        self.opacity.push(opacity);
        let rank = entry.span.start;
        if opacity > 0.0 && !clip.is_empty() {
            if entry.paints_box() {
                self.paint_box(rank, rect, style, opacity, clip);
            }
            if let Some((text, _)) = node.painted_text() {
                self.items.push((
                    rank,
                    Item::Text(TextRun {
                        text,
                        rect,
                        size: style.font_size.unwrap_or(16.0) as f32,
                        color: with_alpha(
                            color(style.color.as_deref()).unwrap_or([0.0, 0.0, 0.0, 1.0]),
                            opacity,
                        ),
                        clip,
                    }),
                ));
            }
        }
        if node.intent.is_some() {
            self.frame.targets.push(Target {
                id: &node.id,
                rect: Rect::from(entry.offset.rect(node.bounds)),
                clip,
                rank,
            });
        }
        if node.kind == Kind::Scroll {
            self.frame.scrollers.push(Scroller {
                id: &node.id,
                viewport: Rect::from(entry.content_offset().rect(node.padding_box())),
                rank,
            });
        }
    }

    fn finish(&mut self, _entry: &PaintNode<'_, Rect>, _mark: ()) {
        self.opacity.pop();
    }
}

impl Builder<'_, '_> {
    fn hovered<'n>(&self, node: &'n Node) -> Option<&'n Variant> {
        (self.hover == Some(node.id.as_str()))
            .then(|| node.state_styles.get(&Pseudo::Hover))
            .flatten()
    }

    fn paint_box(&mut self, rank: usize, rect: Rect, style: &Style, opacity: f32, clip: Rect) {
        let fill = color(style.background_color.as_deref());
        let border = resolve_border_width(style, 0.0) as f32;
        let stroke = color(style.border_color.as_deref().or(style.color.as_deref()))
            .filter(|_| border > 0.0);
        if fill.is_none() && stroke.is_none() {
            return;
        }
        self.items.push((
            rank,
            Item::Quad(Quad {
                rect,
                radius: resolve_border_radius(style, 0.0) as f32,
                border: if stroke.is_some() { border } else { 0.0 },
                fill: with_alpha(fill.unwrap_or([0.0; 4]), opacity),
                stroke: with_alpha(stroke.unwrap_or([0.0; 4]), opacity),
                clip,
            }),
        ));
    }
}

fn with_alpha(mut c: Rgba, opacity: f32) -> Rgba {
    c[3] *= opacity;
    c
}

/// `#rgb`, `#rrggbb` and `#rrggbbaa`, as the todo host accepts.
pub fn color(value: Option<&str>) -> Option<Rgba> {
    let hex = value?.strip_prefix('#')?;
    let digit = |i: usize| u8::from_str_radix(hex.get(i..i + 1)?, 16).ok();
    let byte = |i: usize| u8::from_str_radix(hex.get(i..i + 2)?, 16).ok();
    let [r, g, b, a] = match hex.len() {
        3 => [digit(0)? * 17, digit(1)? * 17, digit(2)? * 17, 255],
        6 => [byte(0)?, byte(2)?, byte(4)?, 255],
        8 => [byte(0)?, byte(2)?, byte(4)?, byte(6)?],
        _ => return None,
    };
    Some([r, g, b, a].map(|v| f32::from(v) / 255.0))
}

/// The child indices leading to a node. A host records this for each scroller
/// when a surface arrives, then applies wheel events without searching.
pub fn path_to(surface: &Surface, id: &str) -> Option<Vec<usize>> {
    fn find(node: &Node, id: &str, path: &mut Vec<usize>) -> bool {
        if node.id == id {
            return true;
        }
        for (i, child) in node.children.iter().enumerate() {
            path.push(i);
            if find(child, id, path) {
                return true;
            }
            path.pop();
        }
        false
    }
    let mut path = Vec::new();
    find(surface.root.as_ref()?, id, &mut path).then_some(path)
}

/// Set a scroll node's offset, as a host does on a wheel event.
pub fn set_scroll(surface: &mut Surface, path: &[usize], y: f64) {
    let mut node = surface.root.as_mut().expect("surface has a root");
    for &i in path {
        node = &mut node.children[i];
    }
    node.scroll_offset_y = y;
}
