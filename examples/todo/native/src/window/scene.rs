//! A display list built by walking the surface with QuaUI's native paint
//! traversal. The same pass records the pointer targets, so painting and hit
//! testing agree on geometry, clips and stacking order.
use glyphon::Buffer;
use quaui::motion::{interaction_state, run_interaction_state, Frame, Interaction as Pointing};
use quaui::paint::{indicator, resolve_border_radius, resolve_border_width, Indicator};
use quaui::renderer::{NativePaintHost, PaintNode, PaintedBox};
use quaui::{
    Surface, UiSurfaceBorderStyleProjection as BorderStyle, UiSurfaceControlProjection as Control,
    UiSurfaceNodeKind as Kind, UiSurfaceNodeProjection as Node, UiSurfaceNodeRect,
    UiSurfaceResolvedStyle as Style,
    UiSurfaceScaleProjection as Scale, UiSurfaceTextDecorationProjection as Decoration,
    UiSurfaceTextOverflowProjection as Overflow, UiSurfaceTextRunProjection as Run,
    UiSurfaceWhiteSpaceProjection as WhiteSpace,
};

use super::controls::PopupView;
use super::input::Interaction;
use super::text::{self, Line, Text};

/// Logical pixels in stage coordinates.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Rect {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

impl Rect {
    pub fn new(x: f32, y: f32, w: f32, h: f32) -> Self {
        Self { x, y, w, h }
    }

    pub fn right(self) -> f32 {
        self.x + self.w
    }

    pub fn bottom(self) -> f32 {
        self.y + self.h
    }

    pub fn intersect(self, other: Rect) -> Rect {
        let x = self.x.max(other.x);
        let y = self.y.max(other.y);
        Rect::new(
            x,
            y,
            (self.right().min(other.right()) - x).max(0.0),
            (self.bottom().min(other.bottom()) - y).max(0.0),
        )
    }

    pub fn contains(self, x: f32, y: f32) -> bool {
        x >= self.x && y >= self.y && x < self.right() && y < self.bottom()
    }

    pub fn overlaps(self, other: Rect) -> bool {
        self.x < other.right()
            && other.x < self.right()
            && self.y < other.bottom()
            && other.y < self.bottom()
    }

    pub fn is_empty(self) -> bool {
        self.w <= 0.0 || self.h <= 0.0
    }

    fn inflate(self, by: f32) -> Rect {
        Rect::new(
            self.x - by,
            self.y - by,
            self.w + 2.0 * by,
            self.h + 2.0 * by,
        )
    }

    fn inset(self, left: f32, top: f32, right: f32, bottom: f32) -> Rect {
        Rect::new(
            self.x + left,
            self.y + top,
            (self.w - left - right).max(0.0),
            (self.h - top - bottom).max(0.0),
        )
    }
}

impl From<UiSurfaceNodeRect> for Rect {
    fn from(rect: UiSurfaceNodeRect) -> Self {
        Rect::new(
            rect.x as f32,
            rect.y as f32,
            rect.width as f32,
            rect.height as f32,
        )
    }
}

/// Straight-alpha sRGB components in `0..=1`.
pub type Rgba = [f32; 4];

/// A rounded box with an inside border, clipped to `clip`, or a round-capped
/// stroke of half-width `radius` along `segment` covering `rect`.
pub struct Quad {
    pub rect: Rect,
    pub radius: f32,
    pub border: f32,
    pub fill: Rgba,
    pub stroke: Rgba,
    pub clip: Rect,
    pub segment: Option<[f32; 4]>,
}

impl Quad {
    fn solid(rect: Rect, color: Rgba, clip: Rect) -> Self {
        Self::rounded(rect, 0.0, color, clip)
    }

    fn rounded(rect: Rect, radius: f32, color: Rgba, clip: Rect) -> Self {
        Quad {
            rect,
            radius,
            border: 0.0,
            fill: color,
            stroke: [0.0; 4],
            clip,
            segment: None,
        }
    }

    fn line(from: (f64, f64), to: (f64, f64), width: f64, color: Rgba, clip: Rect) -> Self {
        let half = (width / 2.0) as f32;
        let [x0, y0, x1, y1] = [from.0, from.1, to.0, to.1].map(|v| v as f32);
        let rect =
            Rect::new(x0.min(x1), y0.min(y1), (x1 - x0).abs(), (y1 - y0).abs()).inflate(half);
        Quad {
            segment: Some([x0, y0, x1, y1]),
            ..Self::rounded(rect, half, color, clip)
        }
    }
}

/// A shaped run whose buffer origin sits at `(x, y)`.
pub struct TextRun {
    pub buffer: Buffer,
    pub x: f32,
    pub y: f32,
    /// How much enclosing scales magnify the glyphs.
    pub scale: f32,
    pub color: Rgba,
    pub clip: Rect,
}

pub enum Item {
    Quad(Quad),
    Text(TextRun),
}

/// What takes the pointer: a button, a node with an intent, a text field or a
/// link. A link that wraps has a target for each line.
pub struct Target {
    pub id: String,
    pub rect: Rect,
    pub clip: Rect,
    pub rank: usize,
    pub disabled: bool,
    pub field: bool,
    pub button: bool,
    /// The nearest scrolling ancestor, so keyboard focus can reveal the node.
    pub scroller: Option<String>,
}

impl Target {
    fn hit(&self, x: f32, y: f32) -> bool {
        self.rect.contains(x, y) && self.clip.contains(x, y)
    }
}

pub struct Scroller {
    pub id: String,
    pub viewport: Rect,
    pub clip: Rect,
    pub rank: usize,
    /// The largest offset that still shows content at the bottom edge.
    pub max: f32,
    /// Stage pixels the content moves for each unit of offset.
    pub scale: f32,
}

/// Where the focused text field's characters landed, for caret placement.
pub struct Field {
    pub id: String,
    /// The x of the caret slot before each character, and one past the end.
    pub stops: Vec<f32>,
    /// The caret in stage coordinates, for the IME candidate window.
    pub caret: Rect,
}

#[derive(Default)]
pub struct Scene {
    /// Paint order.
    pub items: Vec<Item>,
    /// Paint order; the last hit is the topmost.
    pub targets: Vec<Target>,
    pub scrollers: Vec<Scroller>,
    pub field: Option<Field>,
    /// The open select, painted over everything.
    pub popup: Option<PopupView>,
}

impl Scene {
    /// Build the frame for the current interaction state. A focused text field
    /// may update its horizontal scroll so the caret stays visible.
    pub fn build(surface: &Surface, state: &mut Interaction, text: &mut Text, stage: Rect) -> Self {
        let mut motion = std::mem::take(&mut state.motion);
        motion.update(surface, state.now, |node| pointing(state, node));
        state.motion = motion;
        let mut builder = Builder {
            state,
            text,
            stage,
            items: Vec::new(),
            scene: Scene::default(),
            opacity: Vec::new(),
            scrollers: Vec::new(),
        };
        surface.paint(&mut builder);
        builder.paint_popup(surface);
        let Builder {
            mut items,
            mut scene,
            ..
        } = builder;
        // The traversal visits in tree order; ranks carry CSS stacking order.
        items.sort_by_key(|(rank, _)| *rank);
        scene.items = items.into_iter().map(|(_, item)| item).collect();
        scene.targets.sort_by_key(|target| target.rank);
        scene
    }

    /// The topmost interactive node under the pointer.
    pub fn target_at(&self, x: f32, y: f32) -> Option<&Target> {
        self.targets.iter().rev().find(|target| target.hit(x, y))
    }

    pub fn target(&self, id: &str) -> Option<&Target> {
        self.targets.iter().find(|target| target.id == id)
    }

    pub fn scroller_at(&self, x: f32, y: f32) -> Option<&Scroller> {
        self.scrollers
            .iter()
            .filter(|s| s.viewport.contains(x, y) && s.clip.contains(x, y))
            .max_by_key(|s| s.rank)
    }

    pub fn scroller(&self, id: &str) -> Option<&Scroller> {
        self.scrollers.iter().find(|s| s.id == id)
    }
}

struct Builder<'a> {
    state: &'a mut Interaction,
    text: &'a mut Text,
    stage: Rect,
    items: Vec<(usize, Item)>,
    scene: Scene,
    /// Effective opacity of each open ancestor. Multiplying approximates CSS
    /// group opacity, which is exact while translucent boxes do not overlap.
    opacity: Vec<f32>,
    scrollers: Vec<String>,
}

impl NativePaintHost for Builder<'_> {
    type Clip = Rect;
    type Mark = ();

    fn clip(&self, bounds: UiSurfaceNodeRect) -> Rect {
        bounds.into()
    }

    fn painted_box(&self, node: &Node) -> PaintedBox {
        self.state.motion.frame(node, self.state.now).painted_box()
    }

    fn paint(&mut self, entry: &PaintNode<'_, Rect>) {
        let node = entry.node;
        let Frame {
            style: authored,
            opacity,
            ..
        } = self.state.motion.frame(node, self.state.now);
        let magnification = entry.magnification();
        let style = authored.magnified(magnification);
        let style = style.as_ref();
        let bounds = entry.bounds();
        let rect = Rect::from(bounds);
        let clip = entry
            .clips
            .iter()
            .fold(self.stage, |clip, outer| clip.intersect(*outer));
        let parent = self.opacity.last().copied().unwrap_or(1.0);
        let opacity = parent * opacity;
        self.opacity.push(opacity);
        let rank = entry.span.start;

        if opacity > 0.0 && !clip.is_empty() {
            if entry.paints_box() {
                self.paint_box(rank, rect, style, opacity, clip);
            }
            self.paint_mark(rank, node, bounds, style, opacity, clip);
            let zoom = Zoom::new(rect, magnification);
            if node.runs.is_empty() {
                self.paint_text(rank, node, zoom, &authored, opacity, clip);
            }
            if self.focus_ring(node) {
                let color = color(style.color.as_deref()).unwrap_or([0.0, 0.0, 0.0, 1.0]);
                let radius = resolve_border_radius(style, 0.0) as f32;
                self.items.push((
                    rank,
                    Item::Quad(Quad {
                        rect: rect.inflate(2.0),
                        radius: radius + 2.0,
                        border: 2.0,
                        fill: [0.0; 4],
                        stroke: with_alpha(color, opacity),
                        clip,
                        segment: None,
                    }),
                ));
            }
        }

        let field = is_field(node);
        let toggle = is_toggle(node);
        let label = node.label_for.is_some();
        let control = toggle
            || matches!(
                node.control,
                Some(Control::Range { .. } | Control::Select { .. })
            );
        // A button without an intent, such as a disabled one, still takes the
        // pointer like a DOM button, so clicks do not fall through it.
        if node.intent.is_some() || field || control || label || node.kind == Kind::Button {
            self.scene.targets.push(Target {
                id: node.id.clone(),
                rect: Rect::from(entry.offset.rect(node.bounds)),
                clip,
                rank,
                disabled: disabled(node) || (!field && !control && !label && node.intent.is_none()),
                field,
                button: !field && !label,
                scroller: self.scrollers.last().cloned(),
            });
        }
        // Links lie over the node they are in.
        if !node.runs.is_empty() && opacity > 0.0 && !clip.is_empty() {
            let zoom = Zoom::new(rect, magnification);
            self.paint_runs(rank, node, bounds, zoom, &authored, opacity, clip);
        }
        if node.kind == Kind::Scroll {
            self.scene.scrollers.push(Scroller {
                id: node.id.clone(),
                viewport: Rect::from(entry.content_offset().rect(node.padding_box())),
                clip,
                rank,
                max: scroll_extent(node),
                scale: magnification.y as f32,
            });
            self.scrollers.push(node.id.clone());
        }
    }

    fn finish(&mut self, entry: &PaintNode<'_, Rect>, _mark: ()) {
        self.opacity.pop();
        if entry.node.kind == Kind::Scroll {
            self.scrollers.pop();
        }
    }
}

impl Builder<'_> {
    /// The options of the open select, in the style of the field and its value.
    fn paint_popup(&mut self, surface: &Surface) {
        let popup = &mut self.state.controls.popup;
        let Some(id) = popup.id().map(str::to_owned) else {
            return;
        };
        let anchor = self.scene.targets.iter().find(|target| target.id == id);
        let (Some(anchor), Some(node)) = (anchor, surface.node(&id)) else {
            return;
        };
        let Some(Control::Select { options, parts, .. }) = &node.control else {
            return;
        };
        let value = surface.node(&parts.value).unwrap_or(node);
        let mut font = self.text.font(&value.style);
        font.line_height = (font.size * 1.2 + 12.0).ceil();
        let row_height = f64::from(font.line_height);
        let Some(layout) = popup.layout(anchor.rect.into(), self.stage.into(), row_height) else {
            return;
        };
        let highlighted = popup.highlighted();
        let ink = color(value.style.color.as_deref()).unwrap_or([0.0, 0.0, 0.0, 1.0]);
        let back = color(node.style.background_color.as_deref()).filter(|fill| fill[3] == 1.0);
        let bounds = Rect::from(layout.bounds);
        let clip = self.stage;
        let line = Line {
            width: None,
            align: text::align(&Style::default()),
            wrap: false,
            ellipsis: false,
        };
        let mut items = vec![Item::Quad(Quad {
            border: 1.0,
            stroke: with_alpha(ink, 0.25),
            ..Quad::rounded(bounds, 8.0, back.unwrap_or([1.0; 4]), clip)
        })];
        let mut rows = Vec::new();
        for (index, rect) in layout.rows {
            let rect = Rect::from(rect);
            if index == highlighted {
                items.push(Item::Quad(Quad::rounded(
                    rect,
                    5.0,
                    with_alpha(ink, 0.12),
                    clip,
                )));
            }
            items.push(Item::Text(TextRun {
                buffer: self.text.layout(&options[index].label, &font, line),
                x: rect.x + 8.0,
                y: rect.y,
                scale: 1.0,
                color: ink,
                clip: rect.intersect(clip),
            }));
            rows.push((index, rect));
        }
        // Above every painted node.
        self.items
            .extend(items.into_iter().map(|item| (usize::MAX, item)));
        self.scene.popup = Some(PopupView { bounds, rows });
    }

    /// Keyboard focus on a node without a state style gets a default outline,
    /// as a browser would draw.
    fn focus_ring(&self, node: &Node) -> bool {
        let on = pointing(self.state, node);
        on.focus_visible && interaction_state(node, on).is_none()
    }

    /// A checkbox's check or dash, a radio's dot or a progress fill, with the
    /// geometry every QuaUI backend shares, in the node's text color.
    fn paint_mark(
        &mut self,
        rank: usize,
        node: &Node,
        bounds: UiSurfaceNodeRect,
        style: &Style,
        opacity: f32,
        clip: Rect,
    ) {
        let Some(mark) = indicator(node, bounds, style) else {
            return;
        };
        let ink = with_alpha(color(style.color.as_deref()).unwrap_or([1.0; 4]), opacity);
        let quads = match mark {
            Indicator::Check {
                points: [a, b, c],
                stroke_width,
            } => vec![
                Quad::line(a, b, stroke_width, ink, clip),
                Quad::line(b, c, stroke_width, ink, clip),
            ],
            Indicator::Dash(rect) => vec![Quad::rounded(
                rect.into(),
                rect.height as f32 / 2.0,
                ink,
                clip,
            )],
            Indicator::Dot(rect) => vec![Quad::rounded(
                rect.into(),
                rect.width as f32 / 2.0,
                ink,
                clip,
            )],
            Indicator::Fill { rect, radius } => {
                vec![Quad::rounded(rect.into(), radius as f32, ink, clip)]
            }
        };
        self.items
            .extend(quads.into_iter().map(|quad| (rank, Item::Quad(quad))));
    }

    fn paint_box(&mut self, rank: usize, rect: Rect, style: &Style, opacity: f32, clip: Rect) {
        let fill = color(style.background_color.as_deref());
        let border = resolve_border_width(style, 0.0) as f32;
        // An unset border color is `currentColor`.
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
                segment: None,
            }),
        ));
    }

    /// Mixed text, in the lines QuaUI breaks it into with this host's fonts.
    #[allow(clippy::too_many_arguments)]
    fn paint_runs(
        &mut self,
        rank: usize,
        node: &Node,
        bounds: UiSurfaceNodeRect,
        zoom: Zoom,
        style: &Style,
        opacity: f32,
        clip: Rect,
    ) {
        let Some(layout) = node.text_layout_in(style, bounds, self.text) else {
            return;
        };
        for fragment in layout.fragments {
            let run = &node.runs[fragment.run];
            let on = run_pointing(self.state, run);
            let state = run_interaction_state(run, on);
            let style = run.painted_style(style, state);
            let area = Rect::new(
                fragment.x as f32,
                fragment.top as f32,
                fragment.width as f32,
                fragment.height as f32,
            );
            let rect = zoom.rect(area);
            let ink = color(style.color.as_deref()).unwrap_or([0.0, 0.0, 0.0, 1.0]);
            let ink = with_alpha(ink, opacity);
            if let Some(fill) = color(style.background_color.as_deref()) {
                let fill = Quad::solid(rect, with_alpha(fill, opacity), clip);
                self.items.push((rank, Item::Quad(fill)));
            }
            let mut font = self.text.font(&style);
            font.line_height = area.h;
            self.items.push((
                rank,
                Item::Text(TextRun {
                    buffer: self.text.layout(&fragment.text, &font, Line::SINGLE),
                    x: rect.x,
                    y: rect.y,
                    scale: zoom.y,
                    color: ink,
                    clip,
                }),
            ));
            if let Some(shift) = decoration_shift(&style) {
                let thickness = (font.size / 16.0).max(1.0);
                let y = fragment.baseline as f32 + shift * font.size - thickness / 2.0;
                let line = zoom.rect(Rect::new(area.x, y, area.w, thickness));
                self.items
                    .push((rank, Item::Quad(Quad::solid(line, ink, clip))));
            }
            if on.focus_visible && state.is_none() {
                let ring = Quad {
                    border: 2.0,
                    fill: [0.0; 4],
                    stroke: ink,
                    ..Quad::rounded(rect.inflate(2.0), 2.0, ink, clip)
                };
                self.items.push((rank, Item::Quad(ring)));
            }
            let disabled = run.accessibility.as_ref().is_some_and(|a| a.disabled);
            if let Some(id) = run.id.clone().filter(|_| run.intent.is_some() || disabled) {
                self.scene.targets.push(Target {
                    id,
                    rect,
                    clip,
                    rank,
                    disabled,
                    field: false,
                    button: true,
                    scroller: self.scrollers.last().cloned(),
                });
            }
        }
    }

    fn paint_text(
        &mut self,
        rank: usize,
        node: &Node,
        zoom: Zoom,
        style: &Style,
        opacity: f32,
        clip: Rect,
    ) {
        let editing = self
            .state
            .edit
            .as_ref()
            .filter(|edit| edit.id == node.id && is_field(node));
        let (string, caret, preedit, placeholder) = match editing {
            Some(edit) => {
                let mut display = edit.display();
                display.hide_as(node.control.as_ref());
                match node.painted_text() {
                    // An empty field without composition still shows its placeholder.
                    Some((hint, true)) if display.text.is_empty() => {
                        (hint.into_owned(), Some(display.caret), None, true)
                    }
                    _ => (display.text, Some(display.caret), display.preedit, false),
                }
            }
            None => match node.painted_text() {
                Some((text, placeholder)) => (text.into_owned(), None, None, placeholder),
                None => return,
            },
        };
        let field = is_field(node);
        let control = field || node.kind == Kind::Button;
        // Lines break in the unscaled box, so a scaled node keeps its layout.
        let (padding, content) = boxes(zoom.unscaled, style);
        let mut font = self.text.font(style);
        let nowrap = control || style.white_space == Some(WhiteSpace::Nowrap);
        if control {
            // Controls center one line vertically, as browsers do for buttons and inputs.
            font.line_height = content.h;
        }
        let line = Line {
            // Fields keep their natural width and scroll; other boxes align within theirs.
            width: (!field).then_some(content.w),
            align: text::align(style),
            wrap: !nowrap,
            ellipsis: nowrap && style.text_overflow == Some(Overflow::Ellipsis),
        };
        let buffer = self.text.layout(&string, &font, line);

        let mut x = content.x;
        let mut caret_rect = None;
        if let (Some(caret), Some(edit)) = (caret, self.state.edit.as_mut()) {
            let width = text::width(&buffer);
            let caret_x = if placeholder {
                0.0
            } else {
                text::caret_x(&buffer, caret)
            };
            // Scroll just enough to keep the caret inside the content box.
            let room = (content.w - CARET_WIDTH).max(0.0);
            edit.scroll_x = edit
                .scroll_x
                .max(caret_x - room)
                .min(caret_x)
                .min((width - room).max(0.0))
                .max(0.0);
            x -= edit.scroll_x;
            let height = (font.size * 1.2).min(content.h);
            let bar = Rect::new(
                x + caret_x,
                content.y + (content.h - height) / 2.0,
                CARET_WIDTH,
                height,
            );
            caret_rect = Some(bar);
            // While composing, the painted text is not the edit buffer, so
            // clicks leave the caret alone.
            let stops = if placeholder || edit.preedit.is_some() {
                Vec::new()
            } else {
                string
                    .char_indices()
                    .map(|(index, _)| index)
                    .chain([string.len()])
                    .map(|index| zoom.x(x + text::caret_x(&buffer, index)))
                    .collect()
            };
            self.scene.field = Some(Field {
                id: node.id.clone(),
                stops,
                caret: zoom.rect(bar),
            });
        }

        let mut ink = color(style.color.as_deref()).unwrap_or([0.0, 0.0, 0.0, 1.0]);
        if placeholder {
            ink[3] *= 0.5;
        }
        let ink = with_alpha(ink, opacity);
        // Controls clip their label like `overflow: hidden`; inputs clip to the content box.
        let text_clip = if field {
            clip.intersect(zoom.rect(content))
        } else if control || style.text_overflow.is_some() || node.clip_children {
            clip.intersect(zoom.rect(padding))
        } else {
            clip
        };

        let mut decorations = Vec::new();
        let line_style = decoration_shift(style);
        let thickness = (font.size / 16.0).max(1.0);
        if let (Some(shift), Some((start, end)), Some((baseline, _))) = (
            line_style,
            text::ink_span(&buffer),
            text::first_line(&buffer),
        ) {
            decorations.push(Rect::new(
                x + start,
                content.y + baseline + shift * font.size - thickness / 2.0,
                end - start,
                thickness,
            ));
        }
        if let (Some(range), Some((baseline, _))) = (preedit, text::first_line(&buffer)) {
            // Underline the uncommitted composition, like platform text fields.
            let start = text::caret_x(&buffer, range.start);
            let end = text::caret_x(&buffer, range.end);
            decorations.push(Rect::new(
                x + start,
                content.y + baseline + 2.0,
                end - start,
                1.0,
            ));
        }

        self.items.push((
            rank,
            Item::Text(TextRun {
                buffer,
                x: zoom.x(x),
                y: zoom.rect(content).y,
                scale: zoom.y,
                color: ink,
                clip: text_clip,
            }),
        ));
        for decoration in decorations.into_iter().map(|line| zoom.rect(line)) {
            self.items
                .push((rank, Item::Quad(Quad::solid(decoration, ink, text_clip))));
        }
        if let Some(caret) = caret_rect {
            let mut solid = color(style.color.as_deref()).unwrap_or([0.0, 0.0, 0.0, 1.0]);
            solid = with_alpha(solid, opacity);
            self.items.push((
                rank,
                Item::Quad(Quad::solid(
                    zoom.rect(caret),
                    solid,
                    clip.intersect(zoom.rect(padding)),
                )),
            ));
        }
    }
}

/// Magnifies text laid out in an unscaled box from that box's corner. Glyphs
/// take the vertical scale, because the text renderer cannot stretch them.
#[derive(Clone, Copy)]
struct Zoom {
    unscaled: Rect,
    x: f32,
    y: f32,
}

impl Zoom {
    fn new(rect: Rect, by: Scale) -> Self {
        let (x, y) = (by.x as f32, by.y as f32);
        Zoom {
            unscaled: Rect::new(rect.x, rect.y, rect.w / x, rect.h / y),
            x,
            y,
        }
    }

    fn x(self, x: f32) -> f32 {
        self.unscaled.x + (x - self.unscaled.x) * self.x
    }

    fn rect(self, rect: Rect) -> Rect {
        Rect::new(
            self.x(rect.x),
            self.unscaled.y + (rect.y - self.unscaled.y) * self.y,
            rect.w * self.x,
            rect.h * self.y,
        )
    }
}

/// What the pointer and keyboard are doing to a node.
fn pointing(state: &Interaction, node: &Node) -> Pointing {
    let is = |id: Option<&str>| id == Some(node.id.as_str());
    let hovered = !disabled(node) && is(state.hover.as_deref());
    let focused = is(state.focus.current());
    Pointing {
        hovered,
        pressed: hovered && is(state.pressed.as_deref()),
        focused,
        focus_visible: focused && state.focus.focus_visible(),
    }
}

/// What the pointer and keyboard are doing to a link.
fn run_pointing(state: &Interaction, run: &Run) -> Pointing {
    let is = |id: Option<&str>| id.is_some() && id == run.id.as_deref();
    let hovered = is(state.hover.as_deref());
    let focused = is(state.focus.current());
    Pointing {
        hovered,
        pressed: hovered && is(state.pressed.as_deref()),
        focused,
        focus_visible: focused && state.focus.focus_visible(),
    }
}

/// Where a line through or under text is, in ems below the baseline.
fn decoration_shift(style: &Style) -> Option<f32> {
    match style.text_decoration {
        Some(Decoration::LineThrough) => Some(-0.3),
        Some(Decoration::Underline) => Some(0.12),
        _ => None,
    }
}

const CARET_WIDTH: f32 = 1.5;

/// How far a scroll container can scroll: the lowest child edge past the
/// bottom of its padding box. Children are laid out unscrolled, in the same
/// coordinate space as the container.
pub fn scroll_extent(node: &Node) -> f32 {
    quaui::ScrollMetrics::of(node).map_or(0.0, |m| m.max_scroll_y as f32)
}

fn is_field(node: &Node) -> bool {
    matches!(node.control, Some(Control::TextField { .. }))
}

/// A checkbox, radio or switch, activated through its control rather than an intent.
fn is_toggle(node: &Node) -> bool {
    matches!(
        node.control,
        Some(Control::Checkbox { .. } | Control::Radio { .. } | Control::Switch { .. })
    )
}

pub fn disabled(node: &Node) -> bool {
    node.accessibility.as_ref().is_some_and(|a| a.disabled)
}

/// The padding and content boxes of a painted variant. Mirrors
/// `UiSurfaceNodeProjection::padding_box` for a state's bounds and style.
fn boxes(rect: Rect, style: &Style) -> (Rect, Rect) {
    let edge = |side: Option<f64>| {
        if style.border_style == Some(BorderStyle::None) {
            0.0
        } else {
            side.or(style.border_width).unwrap_or(0.0) as f32
        }
    };
    let padding = rect.inset(
        edge(style.border_left_width),
        edge(style.border_top_width),
        edge(style.border_right_width),
        edge(style.border_bottom_width),
    );
    let inset = style.padding.unwrap_or_default();
    let content = padding.inset(
        inset.left as f32,
        inset.top as f32,
        inset.right as f32,
        inset.bottom as f32,
    );
    (padding, content)
}

fn with_alpha(mut color: Rgba, opacity: f32) -> Rgba {
    color[3] *= opacity.clamp(0.0, 1.0);
    color
}

/// A resolved surface color. Anything unknown is absent.
pub fn color(css: Option<&str>) -> Option<Rgba> {
    quaui::paint::parse_color(css?).map(|rgba| rgba.map(|channel| channel as f32))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_every_resolved_color_form() {
        assert_eq!(color(Some("#fff")), Some([1.0; 4]));
        assert_eq!(color(Some("#ff000080")).map(|c| c[3]), Some(128.0 / 255.0));
        assert_eq!(color(Some("#a34161")).map(|c| c[0]), Some(163.0 / 255.0));
        assert_eq!(color(Some("red")), Some([1.0, 0.0, 0.0, 1.0]));
        assert_eq!(
            color(Some("rgba(255, 0, 0, 0.5)")),
            Some([1.0, 0.0, 0.0, 0.5])
        );
        assert_eq!(color(Some("currentColor")), None);
        assert_eq!(color(Some("#12345")), None);
        assert_eq!(color(None), None);
    }

    #[test]
    fn intersects_clips() {
        let a = Rect::new(0.0, 0.0, 10.0, 10.0);
        let b = Rect::new(5.0, 5.0, 10.0, 10.0);
        assert_eq!(a.intersect(b), Rect::new(5.0, 5.0, 5.0, 5.0));
        assert!(a.intersect(Rect::new(20.0, 0.0, 1.0, 1.0)).is_empty());
    }
}
