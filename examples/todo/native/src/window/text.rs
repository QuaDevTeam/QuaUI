//! Text shaping with system fonts. Layout happens in logical pixels; glyphon
//! rasterizes each run at the window scale so glyphs stay crisp on HiDPI.
use std::{collections::HashMap, ops::Range};

use glyphon::cosmic_text::{
    fontdb, Align, Cursor, Ellipsize, EllipsizeHeightLimit, Fallback, PlatformFallback,
};
use glyphon::{Attrs, Buffer, Family, FontSystem, Metrics, Shaping, Style as Slant, Weight, Wrap};
use quaui::paint::{resolve_font_size, resolve_line_height};
use quaui::text::{TextMeasure, TextSize};
use quaui::{
    FontWeightProjection, UiSurfaceFontStyleProjection as FontStyle,
    UiSurfaceResolvedStyle as Style, UiSurfaceTextAlignProjection as TextAlign,
};

/// CSS `line-height: normal` is font dependent; 1.2 is the common approximation.
const NORMAL_LINE_HEIGHT: f32 = 1.2;
/// The CSS initial font size.
const DEFAULT_FONT_SIZE: f64 = 16.0;

/// The resolved typeface and metrics for one run of text.
#[derive(Clone, Debug, PartialEq)]
pub struct Font {
    pub size: f32,
    pub line_height: f32,
    weight: u16,
    italic: bool,
    /// An installed family from the style's stack, or the system sans-serif.
    family: Option<String>,
}

pub struct Text {
    pub fonts: FontSystem,
    /// Font stacks resolve once; the database does not change while running.
    families: HashMap<Vec<String>, ResolvedFamily>,
}

struct ResolvedFamily {
    name: Option<String>,
    weights: HashMap<(u16, bool), u16>,
}

impl Text {
    pub fn new() -> Result<Self, &'static str> {
        let fonts = FontSystem::new();
        if fonts.db().is_empty() {
            return Err("the Todo host needs an installed font, for example DejaVu Sans");
        }
        Ok(Self {
            fonts,
            families: HashMap::new(),
        })
    }

    /// The font a node paints with. `line_height` overrides the style's when a
    /// host centers a single line in a control's box.
    pub fn font(&mut self, style: &Style) -> Font {
        let size = resolve_font_size(style, DEFAULT_FONT_SIZE) as f32;
        let line_height = resolve_line_height(style, f64::from(size * NORMAL_LINE_HEIGHT)) as f32;
        let weight = match &style.font_weight {
            Some(FontWeightProjection::Number(weight)) => (*weight).clamp(1, 1000),
            Some(FontWeightProjection::Keyword(keyword)) if keyword == "bold" => 700,
            _ => 400,
        };
        let italic = style.font_style == Some(FontStyle::Italic);
        let stack = style
            .font_family
            .as_ref()
            .map_or(&[][..], |stack| stack.families.as_slice());
        let (family, weight) = self.resolve_face(stack, weight, italic);
        Font {
            size,
            line_height,
            weight,
            italic,
            family,
        }
    }

    /// Resolve the family before the weight. An unavailable exact weight can
    /// otherwise switch families mid-label, even using an emoji face for spaces.
    fn resolve_face(
        &mut self,
        stack: &[String],
        weight: u16,
        italic: bool,
    ) -> (Option<String>, u16) {
        let family = if let Some(family) = self.families.get_mut(stack) {
            family
        } else {
            let db = self.fonts.db();
            let fallback = PlatformFallback;
            let name = stack
                .iter()
                .map(String::as_str)
                .chain([db.family_name(&Family::SansSerif)])
                .chain(
                    fallback
                        .common_fallback()
                        .iter()
                        .copied()
                        .filter(|name| !name.contains("Emoji") && !name.contains("Symbols")),
                )
                .chain(["Liberation Sans", "Roboto", "Ubuntu", "Arial"])
                .find_map(|name| {
                    db.faces()
                        .flat_map(|face| &face.families)
                        .find(|(family, _)| family.eq_ignore_ascii_case(name))
                        .map(|(family, _)| family.clone())
                });
            self.families
                .entry(stack.to_vec())
                .or_insert_with(|| ResolvedFamily {
                    name,
                    weights: HashMap::new(),
                })
        };
        let Some(name) = &family.name else {
            return (None, weight);
        };
        let selected = family.weights.entry((weight, italic)).or_insert_with(|| {
            face_weight(&mut self.fonts, name, weight, italic).unwrap_or(weight)
        });
        (Some(name.clone()), *selected)
    }

    /// Shape text. With a width, the text aligns inside it and an
    /// overflowing line can end in an ellipsis; without one it keeps its
    /// natural width, which text fields scroll horizontally.
    pub fn layout(&mut self, text: &str, font: &Font, line: Line) -> Buffer {
        let mut buffer = Buffer::new(
            &mut self.fonts,
            Metrics::new(font.size, font.line_height.max(1.0)),
        );
        buffer.set_wrap(if line.wrap {
            Wrap::WordOrGlyph
        } else {
            Wrap::None
        });
        if line.ellipsis {
            buffer.set_ellipsize(Ellipsize::End(EllipsizeHeightLimit::Lines(1)));
        }
        buffer.set_size(line.width, None);
        let attrs = Attrs::new()
            .family(
                font.family
                    .as_deref()
                    .map_or(Family::SansSerif, Family::Name),
            )
            .weight(Weight(font.weight))
            .style(if font.italic {
                Slant::Italic
            } else {
                Slant::Normal
            });
        buffer.set_text(text, &attrs, Shaping::Advanced, Some(line.align));
        buffer.shape_until_scroll(&mut self.fonts, false);
        buffer
    }
}

/// Use fontdb's CSS weight match for a static family. A variable face can
/// also supply weights between its named instances.
fn face_weight(fonts: &mut FontSystem, name: &str, weight: u16, italic: bool) -> Option<u16> {
    let id = fonts.db().query(&fontdb::Query {
        families: &[Family::Name(name)],
        weight: Weight(weight),
        style: if italic { Slant::Italic } else { Slant::Normal },
        ..Default::default()
    })?;
    let matched = fonts.db().face(id)?.weight.0;
    if matched == weight {
        return Some(weight);
    }
    let font = fonts.get_font(id, Weight(weight))?;
    let axis = font
        .as_swash()
        .variations()
        .find(|axis| axis.tag() == u32::from_be_bytes(*b"wght"));
    Some(axis.map_or(matched, |axis| {
        f32::from(weight)
            .clamp(axis.min_value(), axis.max_value())
            .round() as u16
    }))
}

/// Lets QuaUI break mixed text into the lines this host draws.
impl TextMeasure for Text {
    fn measure(&mut self, text: &str, style: &Style, max_width: Option<f64>) -> TextSize {
        let font = self.font(style);
        let line = Line {
            width: max_width.map(|width| width as f32),
            align: Align::Left,
            wrap: max_width.is_some(),
            ellipsis: false,
        };
        let buffer = self.layout(text, &font, line);
        let lines = buffer.layout_runs().count().max(1) as f32;
        TextSize {
            width: width(&buffer).into(),
            height: (lines * font.line_height).into(),
        }
    }

    fn baseline(&mut self, style: &Style, line_height: f64) -> f64 {
        let font = Font {
            line_height: line_height as f32,
            ..self.font(style)
        };
        let buffer = self.layout("x", &font, Line::SINGLE);
        first_line(&buffer).map_or(line_height, |(baseline, _)| baseline.into())
    }
}

/// How a run of text is laid out in its box.
#[derive(Clone, Copy)]
pub struct Line {
    pub width: Option<f32>,
    pub align: Align,
    pub wrap: bool,
    pub ellipsis: bool,
}

impl Line {
    /// Text at its natural width, such as a part of a line that is already broken.
    pub const SINGLE: Self = Self {
        width: None,
        align: Align::Left,
        wrap: false,
        ellipsis: false,
    };
}

pub fn align(style: &Style) -> Align {
    match style.text_align {
        Some(TextAlign::Center) => Align::Center,
        Some(TextAlign::Right) => Align::Right,
        Some(TextAlign::Justify) => Align::Justified,
        _ => Align::Left,
    }
}

/// Baseline and horizontal advance range for each nonempty decorated line.
pub fn line_spans(buffer: &Buffer) -> impl Iterator<Item = (f32, f32, f32)> + '_ {
    buffer.layout_runs().filter_map(|run| {
        let (start, end) = run
            .glyphs
            .iter()
            .map(|glyph| (glyph.x, glyph.x + glyph.w))
            .reduce(|(left, right), (x, end)| (left.min(x), right.max(end)))?;
        Some((run.line_y, start, end))
    })
}

/// The width of a single unaligned line.
pub fn width(buffer: &Buffer) -> f32 {
    buffer
        .layout_runs()
        .map(|run| run.line_w)
        .fold(0.0, f32::max)
}

/// One visual line. At a soft wrap the end of this line and start of the
/// next have different positions for the same character offset.
pub struct CaretLine {
    pub first: usize,
    pub slots: Range<usize>,
    pub top: f32,
    pub height: f32,
    pub baseline: f32,
}

impl CaretLine {
    pub fn last(&self) -> usize {
        self.first + self.slots.len() - 1
    }

    pub fn slot(&self, character: usize) -> usize {
        self.slots.start + character.clamp(self.first, self.last()) - self.first
    }
}

/// Map glyphon's paragraph-local byte offsets to the character indices used
/// by the shared edit rules. Keep empty lines, including a trailing newline.
pub fn caret_lines(buffer: &Buffer, text: &str) -> (Vec<CaretLine>, Vec<f32>) {
    let bytes: Vec<_> = text
        .char_indices()
        .map(|(i, _)| i)
        .chain([text.len()])
        .collect();
    let mut stops = Vec::with_capacity(bytes.len());
    let mut lines = Vec::new();
    let (mut paragraph, mut base) = (0, 0);
    for run in buffer.layout_runs() {
        while paragraph < run.line_i {
            let line = &buffer.lines[paragraph];
            base += line.text().len() + line.ending().as_str().len();
            paragraph += 1;
        }
        let from = run.glyphs.iter().map(|g| g.start).min().unwrap_or(0);
        let to = run.glyphs.iter().map(|g| g.end).max().unwrap_or(from);
        let first = bytes.partition_point(|&i| i < base + from);
        let start = stops.len();
        for &i in bytes[first..].iter().take_while(|&&i| i <= base + to) {
            let cursor = Cursor::new(run.line_i, i - base);
            stops.push(run.cursor_position(&cursor).unwrap_or(run.line_w));
        }
        if stops.len() > start {
            lines.push(CaretLine {
                first,
                slots: start..stops.len(),
                top: run.line_top,
                height: run.line_height,
                baseline: run.line_y,
            });
        }
    }
    (lines, stops)
}

/// The baseline and the top of the first line box, relative to the buffer.
pub fn first_line(buffer: &Buffer) -> Option<(f32, f32)> {
    buffer
        .layout_runs()
        .next()
        .map(|run| (run.line_y, run.line_top))
}
