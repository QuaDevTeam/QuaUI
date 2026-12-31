//! A display list built by walking the surface with QuaUI's native paint
//! traversal. The same pass records the pointer targets, so painting and hit
//! testing agree on geometry, clips and stacking order.
use glyphon::Buffer;
use quaui::motion::{
    interaction_state, run_interaction_state, Frame, Interaction as Pointing, Motion,
};
use quaui::paint::{
    indicator, resolve_border_width, resolve_corner_radii, resolve_positive_number, Indicator,
};
use quaui::renderer::{NativePaintHost, PaintNode};
use quaui::{
    Surface, UiSurfaceBorderStyleProjection as BorderStyle, UiSurfaceControlProjection as Control,
    UiSurfaceNodeKind as Kind, UiSurfaceNodeProjection as Node, UiSurfaceNodeRect,
    UiSurfacePseudoStateProjection as State,
    UiSurfaceResolvedStyle as Style,
    UiSurfaceScaleProjection as Scale, UiSurfaceTextDecorationProjection as Decoration,
    UiSurfaceTextOverflowProjection as Overflow, UiSurfaceTextRunProjection as Run,
    UiSurfaceWhiteSpaceProjection as WhiteSpace,
};
use std::sync::Arc;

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

/// One instance for a whole box, including its four edges, or a round-capped
/// stroke of half-width `radii[0]` along `segment`.
#[cfg_attr(test, derive(Clone))]
pub struct Quad {
    pub rect: Rect,
    /// Clockwise from top left, in CSS order.
    pub radii: [f32; 4],
    /// Top, right, bottom, left.
    pub borders: [f32; 4],
    pub fill: Rgba,
    /// Each edge composited over the background, before antialiasing.
    pub strokes: [Rgba; 4],
    pub clip: Rect,
    pub segment: Option<[f32; 4]>,
}

impl Quad {
    pub(super) fn solid(rect: Rect, color: Rgba, clip: Rect) -> Self {
        Self::rounded(rect, 0.0, color, clip)
    }

    fn rounded(rect: Rect, radius: f32, color: Rgba, clip: Rect) -> Self {
        Quad {
            rect,
            radii: [radius; 4],
            borders: [0.0; 4],
            fill: color,
            strokes: [[0.0; 4]; 4],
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
#[cfg_attr(test, derive(Clone))]
pub struct TextRun {
    pub buffer: Buffer,
    pub x: f32,
    pub y: f32,
    /// How much enclosing scales magnify the glyphs.
    pub scale: f32,
    pub color: Rgba,
    pub clip: Rect,
}

#[cfg_attr(test, derive(Clone))]
pub enum Item {
    Quad(Quad),
    Text(TextRun),
    /// An opacity stacking context. Its children must blend before fading.
    Group {
        items: Vec<Item>,
        opacity: f32,
    },
}

impl Item {
    fn fade_in_place(&mut self, alpha: f32) -> bool {
        match self {
            Self::Quad(quad) => {
                quad.fill[3] *= alpha;
                for stroke in &mut quad.strokes {
                    stroke[3] *= alpha;
                }
            }
            // Only the renderer knows whether the font contains color glyphs.
            // Those ignore a text run's foreground color, including its alpha.
            Self::Text(_) => return false,
            Self::Group { opacity, .. } => *opacity *= alpha,
        }
        true
    }
}

/// What takes the pointer: a button, a node with an intent or a drag, a text
/// field or a link. A link that wraps has a target for each line.
pub struct Target {
    pub id: String,
    pub rect: Rect,
    pub clip: Rect,
    pub rank: usize,
    pub disabled: bool,
    pub field: bool,
    pointer_events_none: bool,
    /// The nearest scrolling ancestor, so keyboard focus can reveal the node.
    pub scroller: Option<String>,
}

impl Target {
    fn hit(&self, x: f32, y: f32) -> bool {
        !self.pointer_events_none && self.rect.contains(x, y) && self.clip.contains(x, y)
    }
}

pub struct Scroller {
    pub id: String,
    pointer_events_none: bool,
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
    /// The x of each caret slot, grouped by visual line.
    pub stops: Vec<f32>,
    pub lines: Vec<text::CaretLine>,
    pub current: usize,
    /// The caret in stage coordinates, for the IME candidate window.
    pub caret: Rect,
}

#[derive(Default)]
pub struct Scene {
    /// Immutable for the lifetime of the uploaded frame. A renderer can
    /// recognize the same list on expose without retaining the shaped text.
    pub items: Arc<Vec<Item>>,
    /// Paint order; the last hit is the topmost.
    pub targets: Vec<Target>,
    pub scrollers: Vec<Scroller>,
    pub field: Option<Field>,
    /// The open select, painted over everything.
    pub popup: Option<PopupView>,
}

impl Scene {
    /// Build the frame for the current interaction state. A focused text field
    /// may update its scroll so the caret stays visible.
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
            hidden: 0,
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
        Arc::get_mut(&mut scene.items)
            .expect("the new list has not been presented")
            .extend(items.into_iter().map(|(_, item)| item));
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
            .filter(|s| {
                !s.pointer_events_none && s.viewport.contains(x, y) && s.clip.contains(x, y)
            })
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
    /// Invisible ancestors suppress painting but still allow input.
    hidden: usize,
    scrollers: Vec<String>,
}

impl NativePaintHost for Builder<'_> {
    type Clip = Rect;
    type Mark = (usize, f32);

    fn clip(&self, bounds: UiSurfaceNodeRect) -> Rect {
        bounds.into()
    }

    fn motion(&self) -> Option<(&Motion, f64)> {
        Some((&self.state.motion, self.state.now))
    }

    fn paint(&mut self, entry: &PaintNode<'_, Rect>) -> Self::Mark {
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
        let mark = (self.items.len(), opacity);
        self.hidden += usize::from(opacity <= 0.);
        let rank = entry.span.start;

        if self.hidden == 0 && !clip.is_empty() {
            if entry.paints_box() {
                self.paint_box(rank, rect, style, clip);
            }
            self.paint_mark(rank, node, bounds, style, clip);
            let zoom = Zoom::new(rect, magnification);
            if node.runs.is_empty() {
                self.paint_text(rank, node, zoom, &authored, clip);
            }
            if self.focus_ring(node) {
                let color = color(style.color.as_deref()).unwrap_or([0.0, 0.0, 0.0, 1.0]);
                self.items.push((
                    rank,
                    Item::Quad(Quad {
                        rect: rect.inflate(2.0),
                        radii: resolve_corner_radii(style).map(|r| r as f32 + 2.0),
                        borders: [2.0; 4],
                        fill: [0.0; 4],
                        strokes: [color; 4],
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
                Some(Control::Range { .. } | Control::Select { .. } | Control::File { .. })
            );
        // A passive panel still shields the backdrop underneath it.
        let drag = node.drag.is_some();
        // Tab still needs control geometry for revealing focus and anchoring a popup.
        if node.takes_pointer() || (node.pointer_events_none && (field || control)) {
            self.scene.targets.push(Target {
                id: node.id.clone(),
                rect,
                clip,
                rank,
                disabled: disabled(node) || (!field && !control && !label && !drag && node.intent.is_none()),
                field,
                pointer_events_none: node.pointer_events_none,
                scroller: self.scrollers.last().cloned(),
            });
        }
        // Links lie over the node they are in.
        if !node.runs.is_empty() && self.hidden == 0 && !clip.is_empty() {
            let zoom = Zoom::new(rect, magnification);
            // text_layout_in removes the node's own scale. Remove only the
            // enclosing magnification here so it breaks lines in layout space.
            let layout = bounds.unscaled(entry.offset.scale);
            self.paint_runs(rank, node, layout, zoom, &authored, clip);
        }
        if node.kind == Kind::Scroll {
            self.scene.scrollers.push(Scroller {
                id: node.id.clone(),
                pointer_events_none: node.pointer_events_none,
                viewport: style.padding_box(bounds).into(),
                clip,
                rank,
                max: scroll_extent(node),
                scale: magnification.y as f32,
            });
            self.scrollers.push(node.id.clone());
        }
        mark
    }

    fn finish(&mut self, entry: &PaintNode<'_, Rect>, (start, opacity): Self::Mark) {
        if entry.node.kind == Kind::Scroll {
            self.scrollers.pop();
        }
        if opacity <= 0. {
            self.hidden -= 1;
            return;
        }
        if opacity >= 1. || self.items.len() == start {
            return;
        }
        if self.items.len() == start + 1 && self.items[start].1.fade_in_place(opacity) {
            return;
        }
        // Opacity establishes a stacking context. No outside sibling
        // can interleave with this slice once it is in rank order.
        self.items[start..].sort_by_key(|(rank, _)| *rank);
        let items = self.items.drain(start..).map(|(_, item)| item).collect();
        self.items
            .push((entry.span.start, Item::Group { items, opacity }));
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
        let fill = back.unwrap_or([1.0; 4]);
        let mut items = vec![Item::Quad(Quad {
            borders: [1.0; 4],
            strokes: [over(with_alpha(ink, 0.25), fill); 4],
            ..Quad::rounded(bounds, 8.0, fill, clip)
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
            // Give at least one em to the option before allocating padding.
            // Below that width clip the first glyph instead of an ellipsis.
            let inset = ((rect.w - font.size) / 2.0).clamp(0.0, 8.0);
            let label = rect.inset(inset, 0.0, inset, 0.0);
            font.line_height = label.h;
            let line = Line {
                width: Some(label.w),
                ellipsis: label.w >= font.size,
                ..Line::SINGLE
            };
            items.push(Item::Text(TextRun {
                buffer: self.text.layout(&options[index].label, &font, line),
                x: label.x,
                y: label.y,
                scale: 1.0,
                color: ink,
                clip: label.intersect(clip),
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
        on.focus_visible && !matches!(interaction_state(node, on), Some(State::Focus | State::FocusVisible))
    }

    /// A checkbox's check or dash, a radio's dot or a progress fill, with the
    /// geometry every QuaUI backend shares, in the node's text color.
    fn paint_mark(
        &mut self,
        rank: usize,
        node: &Node,
        bounds: UiSurfaceNodeRect,
        style: &Style,
        clip: Rect,
    ) {
        let Some(mark) = indicator(node, bounds, style) else {
            return;
        };
        let ink = color(style.color.as_deref()).unwrap_or([1.0; 4]);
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

    fn paint_box(&mut self, rank: usize, rect: Rect, style: &Style, clip: Rect) {
        let fill = color(style.background_color.as_deref()).unwrap_or_default();
        let border = resolve_border_width(style, 0.0);
        let borders = if style.border_style == Some(BorderStyle::None) {
            [0.; 4]
        } else {
            [
                style.border_top_width,
                style.border_right_width,
                style.border_bottom_width,
                style.border_left_width,
            ]
            .map(|width| resolve_positive_number(width, border) as f32)
        };
        let mut strokes = [[0.; 4]; 4];
        if borders.iter().any(|&width| width > 0.) {
            let current = color(style.color.as_deref()).unwrap_or([0., 0., 0., 1.]);
            let base = color(style.border_color.as_deref()).unwrap_or(current);
            strokes = [
                &style.border_top_color,
                &style.border_right_color,
                &style.border_bottom_color,
                &style.border_left_color,
            ]
            .map(|side| {
                let stroke = side
                    .as_deref()
                    .map_or(base, |css| color(Some(css)).unwrap_or(current));
                // The background extends under the border. Opacity applies
                // once to their composite, including translucent edges.
                over(stroke, fill)
            });
        } else if fill[3] == 0. {
            return;
        }
        self.items.push((
            rank,
            Item::Quad(Quad {
                rect,
                radii: resolve_corner_radii(style).map(|r| r as f32),
                borders,
                fill,
                strokes,
                clip,
                segment: None,
            }),
        ));
    }

    /// Mixed text, in the lines QuaUI breaks it into with this host's fonts.
    fn paint_runs(
        &mut self,
        rank: usize,
        node: &Node,
        bounds: UiSurfaceNodeRect,
        zoom: Zoom,
        style: &Style,
        clip: Rect,
    ) {
        let Some(layout) = node.text_layout_in(style, bounds, self.text) else {
            return;
        };
        let clip =
            if node.kind == Kind::Button || style.text_overflow.is_some() || node.clip_children {
                let (padding, _) = boxes(zoom.unscaled, style);
                clip.intersect(zoom.rect(padding))
            } else {
                clip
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
            if let Some(fill) = color(style.background_color.as_deref()) {
                let fill = Quad::solid(rect, fill, clip);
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
            if on.focus_visible && !matches!(state, Some(State::Focus | State::FocusVisible)) {
                let ring = Quad {
                    borders: [2.0; 4],
                    fill: [0.0; 4],
                    strokes: [ink; 4],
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
                    pointer_events_none: node.pointer_events_none,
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
        let multiline = matches!(
            node.control,
            Some(Control::TextField {
                multiline: true,
                ..
            })
        );
        let control = (field && !multiline) || node.kind == Kind::Button;
        // Lines break in the unscaled box, so a scaled node keeps its layout.
        let (padding, content) = boxes(zoom.unscaled, style);
        let mut font = self.text.font(style);
        let nowrap = control || style.white_space == Some(WhiteSpace::Nowrap);
        if control {
            // Controls center one line vertically, as browsers do for buttons and inputs.
            font.line_height = content.h;
        }
        let line = Line {
            // Single-line fields use their natural width. Text areas reserve
            // room for the caret at the end of a full visual line.
            width: if multiline {
                Some((content.w - CARET_WIDTH).max(0.0))
            } else {
                (!field).then_some(content.w)
            },
            align: text::align(style),
            wrap: !nowrap,
            ellipsis: !field && nowrap && style.text_overflow == Some(Overflow::Ellipsis),
        };
        let buffer = self.text.layout(&string, &font, line);

        let mut x = content.x;
        let mut y = content.y;
        let mut caret_rect = None;
        let mut decorations = Vec::new();
        if let (Some(caret), Some(edit)) = (caret, self.state.edit.as_mut()) {
            let (mut lines, mut stops) = text::caret_lines(&buffer, &string);
            let character = |byte| string.char_indices().take_while(|&(i, _)| i < byte).count();
            let index = character(caret);
            let current = if edit.wrap_end {
                lines.iter().position(|line| index <= line.last())
            } else {
                lines.iter().rposition(|line| line.first <= index)
            }
            .unwrap_or(0);
            let Some(line) = lines.get(current) else {
                return;
            };
            let caret_x = stops[line.slot(index)];
            // Scroll just enough to keep the caret inside the content box.
            let room = (content.w - CARET_WIDTH).max(0.0);
            edit.scroll_x = edit
                .scroll_x
                .max(caret_x - room)
                .min(caret_x)
                .min((text::width(&buffer).max(caret_x) - room).max(0.0))
                .max(0.0);
            x -= edit.scroll_x;
            let bottom = lines.last().map_or(0., |line| line.top + line.height);
            edit.scroll_y = edit
                .scroll_y
                .max(line.top + line.height.min(content.h) - content.h)
                .min(line.top)
                .min((bottom - content.h).max(0.));
            y -= edit.scroll_y;
            let height = (font.size * 1.2).min(line.height).min(content.h);
            let bar = Rect::new(
                x + caret_x,
                y + line.top + (line.height.min(content.h) - height) / 2.0,
                CARET_WIDTH,
                height,
            );
            caret_rect = Some(bar);
            if let Some(range) = preedit {
                let (first, last) = (character(range.start), character(range.end));
                for line in &lines {
                    let start = stops[line.slot(first)];
                    let end = stops[line.slot(last)];
                    if start != end {
                        decorations.push(Rect::new(
                            x + start.min(end),
                            y + line.baseline + 2.0,
                            (end - start).abs(),
                            1.0,
                        ));
                    }
                }
            }
            // Neither a placeholder nor an IME composition is editable text.
            if placeholder || edit.preedit.is_some() {
                lines.clear();
                stops.clear();
            }
            for stop in &mut stops {
                *stop = zoom.x(x + *stop);
            }
            for line in &mut lines {
                line.top = zoom.y(y + line.top);
                line.height *= zoom.y;
            }
            self.scene.field = Some(Field {
                id: node.id.clone(),
                stops,
                lines,
                current,
                caret: zoom.rect(bar),
            });
        }

        let mut ink = color(style.color.as_deref()).unwrap_or([0.0, 0.0, 0.0, 1.0]);
        if placeholder {
            ink[3] *= 0.5;
        }
        // Controls clip their label like `overflow: hidden`; inputs clip to the content box.
        let text_clip = if field {
            clip.intersect(zoom.rect(content))
        } else if control || style.text_overflow.is_some() || node.clip_children {
            clip.intersect(zoom.rect(padding))
        } else {
            clip
        };

        if let Some(shift) = decoration_shift(style) {
            let thickness = (font.size / 16.0).max(1.0);
            decorations.extend(text::line_spans(&buffer).map(|(baseline, start, end)| {
                Rect::new(
                    x + start,
                    y + baseline + shift * font.size - thickness / 2.0,
                    end - start,
                    thickness,
                )
            }));
        }

        self.items.push((
            rank,
            Item::Text(TextRun {
                buffer,
                x: zoom.x(x),
                y: zoom.y(y),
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
            let solid = color(style.color.as_deref()).unwrap_or([0.0, 0.0, 0.0, 1.0]);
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

    fn y(self, y: f32) -> f32 {
        self.unscaled.y + (y - self.unscaled.y) * self.y
    }

    fn rect(self, rect: Rect) -> Rect {
        Rect::new(
            self.x(rect.x),
            self.y(rect.y),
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

fn over(mut front: Rgba, back: Rgba) -> Rgba {
    let behind = back[3] * (1. - front[3]);
    if behind > 0. {
        let alpha = front[3] + behind;
        for i in 0..3 {
            front[i] = (front[i] * front[3] + back[i] * behind) / alpha;
        }
        front[3] = alpha;
    }
    front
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

#[cfg(test)]
mod paint_tests {
    use super::*;
    use quaui::prelude::{button, div, scroll, span, text, text_field, Styled, Transformable};

    fn render(surface: Surface, hover: Option<&str>) -> Scene {
        let mut state = Interaction::default();
        state.hover = hover.map(str::to_owned);
        Scene::build(
            &surface,
            &mut state,
            &mut Text::new().unwrap(),
            Rect::new(0., 0., 800., 640.),
        )
    }

    #[test]
    fn pointer_events_none_keeps_keyboard_geometry_out_of_pointer_hits() {
        let surface = div()
            .size(100, 100)
            .child(button("Go").id("go").size(100, 100).on_click("go"))
            .child(
                scroll()
                    .id("scroll")
                    .at(0, 0)
                    .size(100, 100)
                    .pointer_events_none()
                    .child(
                        text_field("A")
                            .id("field")
                            .size(100, 100)
                            .pointer_events_none(),
                    ),
            )
            .compile()
            .unwrap();
        let scene = render(surface, None);
        assert_eq!(scene.target_at(5., 5.).unwrap().id, "go");
        assert!(scene.scroller_at(5., 5.).is_none());
        assert!(scene.scroller("scroll").is_some());
        assert_eq!(
            scene.target("field").unwrap().scroller.as_deref(),
            Some("scroll")
        );
    }

    #[test]
    fn hover_scale_isolates_a_raised_child_from_its_parent_siblings() {
        let surface = div()
            .size(200, 100)
            .child(
                div()
                    .id("group")
                    .size(120, 60)
                    .hover(|s| s.scale(1.2))
                    .child(button("high").id("raised").size(40, 40).z_index(9)),
            )
            .child(button("peer").id("peer").size(40, 40).z_index(1))
            .compile()
            .unwrap();
        let rest = render(surface.clone(), None);
        let hover = render(surface, Some("group"));
        let order = |scene: &Scene| {
            (
                scene.target("raised").unwrap().rank,
                scene.target("peer").unwrap().rank,
            )
        };
        assert_eq!(order(&rest), (3, 2));
        assert_eq!(order(&hover), (2, 3));
    }

    #[test]
    fn a_scaled_hover_target_matches_its_background() {
        let surface = button("Grow")
            .id("b")
            .size(100, 40)
            .bg("#ff0000")
            .hover(|s| s.scale(1.5))
            .compile()
            .unwrap();
        let scene = render(surface, Some("b"));
        let Item::Quad(quad) = &scene.items[0] else {
            panic!()
        };
        assert_eq!(scene.target("b").unwrap().rect, quad.rect);
        assert_eq!(quad.rect.w, 150.);
    }

    #[test]
    fn scaling_an_ancestor_preserves_wrapping_and_clipping_of_runs() {
        let metrics = |scale: f64| {
            let surface = div()
                .at(200, 100)
                .size(200, 100)
                .scale(scale)
                .child(
                    text("one two ")
                        .span(span("three four five").italic())
                        .size(78, 24)
                        .overflow_hidden(),
                )
                .compile()
                .unwrap();
            let origin = surface.root.as_ref().unwrap().bounds;
            let scene = render(surface, None);
            scene
                .items
                .iter()
                .filter_map(|item| match item {
                    Item::Text(run) => Some((
                        (run.y - origin.y as f32) / run.scale,
                        run.clip.w / run.scale,
                        run.clip.h / run.scale,
                    )),
                    _ => None,
                })
                .collect::<Vec<_>>()
        };
        let plain = metrics(1.);
        let zoom = metrics(2.);
        assert!(plain.len() > 1);
        assert_eq!(plain.len(), zoom.len());
        for ((y, w, h), (scaled_y, scaled_w, scaled_h)) in plain.into_iter().zip(zoom) {
            assert!((y - scaled_y).abs() < 0.001);
            assert_eq!((w, h), (78., 24.));
            assert_eq!((scaled_w, scaled_h), (w, h));
        }
    }

    #[test]
    fn wrapped_text_has_a_decoration_on_each_line() {
        let scene = render(
            text("one two three four")
                .size(60, 200)
                .underline()
                .compile()
                .unwrap(),
            None,
        );
        let Item::Text(run) = &scene.items[0] else {
            panic!()
        };
        let lines = run.buffer.layout_runs().count();
        assert!(lines > 1);
        assert_eq!(scene.items.len(), 1 + lines);
    }
}
