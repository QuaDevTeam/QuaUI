//! Text shaping with system fonts. Layout happens in logical pixels; glyphon
//! rasterizes each run at the window scale so glyphs stay crisp on HiDPI.
use std::collections::HashMap;

use glyphon::cosmic_text::{Align, Ellipsize, EllipsizeHeightLimit};
use glyphon::{Attrs, Buffer, Family, FontSystem, Metrics, Shaping, Style as Slant, Weight, Wrap};
use quaui::paint::{resolve_font_size, resolve_line_height};
use quaui::text::{TextMeasure, TextSize};
use quaui::{
    FontWeightProjection, UiSurfaceFontStyleProjection as FontStyle, UiSurfaceResolvedStyle as Style,
    UiSurfaceTextAlignProjection as TextAlign,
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
    families: HashMap<Vec<String>, Option<String>>,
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
        let family = style
            .font_family
            .as_ref()
            .and_then(|stack| self.resolve_family(&stack.families));
        Font {
            size,
            line_height,
            weight,
            italic: style.font_style == Some(FontStyle::Italic),
            family,
        }
    }

    /// Pick the first installed family. Missing names would otherwise fall
    /// through to cosmic-text's per-script fallback, which can pick an odd face.
    fn resolve_family(&mut self, stack: &[String]) -> Option<String> {
        if let Some(found) = self.families.get(stack) {
            return found.clone();
        }
        let db = self.fonts.db();
        let found = stack
            .iter()
            .find(|name| {
                db.faces().any(|face| {
                    face.families
                        .iter()
                        .any(|(family, _)| family.eq_ignore_ascii_case(name))
                })
            })
            .cloned();
        self.families.insert(stack.to_vec(), found.clone());
        found
    }

    /// Shape one line. With a width, the line aligns inside it and an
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

/// The horizontal extent of the painted glyphs, including any ellipsis.
pub fn ink_span(buffer: &Buffer) -> Option<(f32, f32)> {
    let mut span: Option<(f32, f32)> = None;
    for run in buffer.layout_runs() {
        for glyph in run.glyphs {
            let (start, end) = span.unwrap_or((glyph.x, glyph.x + glyph.w));
            span = Some((start.min(glyph.x), end.max(glyph.x + glyph.w)));
        }
    }
    span
}

/// The width of a single unaligned line.
pub fn width(buffer: &Buffer) -> f32 {
    buffer
        .layout_runs()
        .map(|run| run.line_w)
        .fold(0.0, f32::max)
}

/// The x position of the caret before byte `index` of a single left-aligned line.
pub fn caret_x(buffer: &Buffer, index: usize) -> f32 {
    let Some(run) = buffer.layout_runs().next() else {
        return 0.0;
    };
    for glyph in run.glyphs {
        if glyph.start >= index {
            return glyph.x;
        }
        // A cluster can cover several characters; place the caret proportionally.
        if index < glyph.end {
            let part = (index - glyph.start) as f32 / (glyph.end - glyph.start) as f32;
            return glyph.x + glyph.w * part;
        }
    }
    run.line_w
}

/// The baseline and the top of the first line box, relative to the buffer.
pub fn first_line(buffer: &Buffer) -> Option<(f32, f32)> {
    buffer
        .layout_runs()
        .next()
        .map(|run| (run.line_y, run.line_top))
}
