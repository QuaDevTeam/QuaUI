//! Text measurement for layout.
//!
//! Text and button labels without an explicit size are measured while
//! compiling. A host with real fonts implements [`TextMeasure`]; without one,
//! [`EstimatedText`] supplies deterministic metrics that the TSX compiler's
//! `estimateTextSize` reproduces exactly.
pub use crate::text_layout::{layout, TextFragment, TextLayout};
use crate::{
    UiSurfaceResolvedStyle as Paint, UiSurfaceTextRunProjection as Run,
    UiSurfaceWhiteSpaceProjection as WhiteSpace,
};

/// The font size hosts paint when a style sets none.
pub const DEFAULT_FONT_SIZE: f64 = 24.0;
/// CSS `line-height: normal` as a multiple of the font size.
pub const NORMAL_LINE_HEIGHT: f64 = 1.2;

/// The size of a laid-out run of text in logical pixels.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct TextSize {
    pub width: f64,
    pub height: f64,
}

/// Measures text for layout with the fonts a host paints.
///
/// `max_width` is the width lines must wrap to. `None` asks for the
/// max-content size, breaking only at preserved newlines, and `Some(0.0)` for
/// the min-content size, breaking at every opportunity. Apply `white_space`,
/// `font_*`, `letter_spacing`, `line_height` and `text_transform` from `style`.
/// Results are snapped to 1/64 px before layout.
///
/// A closure `|text, style, max_width| TextSize { .. }` also implements it.
pub trait TextMeasure {
    fn measure(&mut self, text: &str, style: &Paint, max_width: Option<f64>) -> TextSize;

    /// From the top of a line of this height to its baseline. By default a font
    /// reaches 0.8 em above the baseline and 0.2 em below.
    fn baseline(&mut self, style: &Paint, line_height: f64) -> f64 {
        line_height / 2.0 + font_size(style) * 0.3
    }

    /// Measures a paragraph of mixed styles. Override it in a host that wraps
    /// those itself instead of drawing the fragments of [`layout`].
    fn measure_runs(&mut self, runs: &[Run], style: &Paint, max_width: Option<f64>) -> TextSize
    where
        Self: Sized,
    {
        crate::text_layout::measure_runs(runs, style, max_width, self)
    }
}

impl<F: FnMut(&str, &Paint, Option<f64>) -> TextSize> TextMeasure for F {
    fn measure(&mut self, text: &str, style: &Paint, max_width: Option<f64>) -> TextSize {
        self(text, style, max_width)
    }
}

/// Font-independent metrics for layout without a host: each wide East Asian
/// character advances 1 em, a space 0.25 em and any other character 0.5 em,
/// plus `letter_spacing`. Lines are `line_height` tall, 1.2 em by default.
/// Wrapping follows CSS `white-space`, breaking after spaces and around wide
/// characters. Hosts that paint real fonts should supply their own measure.
#[derive(Clone, Copy, Debug, Default)]
pub struct EstimatedText;

impl TextMeasure for EstimatedText {
    fn measure(&mut self, text: &str, style: &Paint, max_width: Option<f64>) -> TextSize {
        estimate(text, style, max_width)
    }
}

pub(crate) fn font_size(style: &Paint) -> f64 {
    style
        .font_size
        .filter(|size| size.is_finite() && *size > 0.0)
        .unwrap_or(DEFAULT_FONT_SIZE)
}

pub(crate) fn line_height(style: &Paint) -> f64 {
    style
        .line_height
        .filter(|height| height.is_finite() && *height > 0.0)
        .unwrap_or_else(|| font_size(style) * NORMAL_LINE_HEIGHT)
}

/// Snap to 1/64 px so the f32 and f64 layout engines see identical inputs.
pub(crate) fn snap(value: f64) -> f64 {
    if value.is_finite() {
        (value.max(0.0) * 64.0).round() / 64.0
    } else {
        0.0
    }
}

/// An East Asian character that takes a whole em and can end or start a line.
pub(crate) fn is_wide(ch: char) -> bool {
    matches!(ch as u32,
        0x1100..=0x115F
        | 0x2E80..=0x303E
        | 0x3041..=0x33FF
        | 0x3400..=0x4DBF
        | 0x4E00..=0x9FFF
        | 0xA000..=0xA4CF
        | 0xAC00..=0xD7A3
        | 0xF900..=0xFAFF
        | 0xFE30..=0xFE4F
        | 0xFF00..=0xFF60
        | 0xFFE0..=0xFFE6
        | 0x20000..=0x3FFFD)
}

/// The estimator behind [`EstimatedText`].
pub fn estimate(text: &str, style: &Paint, max_width: Option<f64>) -> TextSize {
    let size = font_size(style);
    let spacing = style
        .letter_spacing
        .filter(|s| s.is_finite())
        .unwrap_or(0.0);
    let advance = |ch: char| {
        let em = if ch == ' ' {
            0.25
        } else if is_wide(ch) {
            1.0
        } else {
            0.5
        };
        em * size + spacing
    };
    let white_space = style.white_space.unwrap_or(WhiteSpace::Normal);
    let wraps = !matches!(white_space, WhiteSpace::Nowrap | WhiteSpace::Pre);
    let collapse_spaces = !matches!(white_space, WhiteSpace::Pre | WhiteSpace::PreWrap);
    let keep_newlines = !matches!(white_space, WhiteSpace::Normal | WhiteSpace::Nowrap);
    let limit = if wraps { max_width } else { None };

    let mut width: f64 = 0.0;
    let mut lines = 0usize;
    for hard_line in hard_lines(text, collapse_spaces, keep_newlines) {
        lines += 1;
        // Greedy fill. Spaces at the end of a line hang and add no width.
        let (mut line, mut pending_space) = (0.0, 0.0);
        for segment in segments(&hard_line) {
            if segment.starts_with(' ') {
                pending_space += segment.chars().map(advance).sum::<f64>();
                continue;
            }
            let segment_width: f64 = segment.chars().map(advance).sum();
            if let Some(limit) = limit {
                if line > 0.0 && line + pending_space + segment_width > limit {
                    width = width.max(line);
                    lines += 1;
                    line = segment_width;
                    pending_space = 0.0;
                    continue;
                }
            }
            line += pending_space + segment_width;
            pending_space = 0.0;
        }
        width = width.max(line);
    }
    TextSize {
        width,
        height: lines as f64 * line_height(style),
    }
}

/// Lines separated by preserved newlines, with whitespace collapsed as CSS does.
fn hard_lines(text: &str, collapse_spaces: bool, keep_newlines: bool) -> Vec<String> {
    let text = text.replace("\r\n", "\n").replace('\t', " ");
    let text = if keep_newlines {
        text
    } else {
        text.replace('\n', " ")
    };
    text.split('\n')
        .map(|line| {
            if !collapse_spaces {
                return line.to_string();
            }
            let mut collapsed = String::with_capacity(line.len());
            for ch in line.chars() {
                if !(ch == ' ' && collapsed.ends_with(' ')) {
                    collapsed.push(ch);
                }
            }
            collapsed.trim_matches(' ').to_string()
        })
        .collect()
}

/// Runs of spaces, single wide characters and other words, in order.
fn segments(line: &str) -> Vec<&str> {
    let mut segments = Vec::new();
    let mut start = 0;
    let mut last: Option<u8> = None;
    for (index, ch) in line.char_indices() {
        let class = if ch == ' ' {
            0
        } else if is_wide(ch) {
            1
        } else {
            2
        };
        if index > start && (last != Some(class) || class == 1) {
            segments.push(&line[start..index]);
            start = index;
        }
        last = Some(class);
    }
    if start < line.len() {
        segments.push(&line[start..]);
    }
    segments
}

#[cfg(test)]
mod tests {
    use super::*;

    fn style(font_size: f64) -> Paint {
        Paint {
            font_size: Some(font_size),
            ..Paint::default()
        }
    }

    #[test]
    fn measures_lines_words_and_wide_characters() {
        let s = style(20.0);
        // "Save game": 8 × 10 + 5 for the space.
        assert_eq!(
            estimate("Save game", &s, None),
            TextSize {
                width: 85.0,
                height: 24.0
            }
        );
        // Wraps after the space; the hanging space adds no width.
        assert_eq!(
            estimate("Save game", &s, Some(50.0)),
            TextSize {
                width: 40.0,
                height: 48.0
            }
        );
        assert_eq!(estimate("Save game", &s, Some(0.0)).width, 40.0);
        // Each wide character is a break opportunity.
        assert_eq!(
            estimate("继续游戏", &s, Some(45.0)),
            TextSize {
                width: 40.0,
                height: 48.0
            }
        );
        assert_eq!(estimate("  a \n b  ", &s, None).width, 25.0);
        assert_eq!(estimate("", &s, None).width, 0.0);
    }

    #[test]
    fn follows_white_space_and_line_height() {
        let mut s = style(10.0);
        s.white_space = Some(WhiteSpace::PreLine);
        s.line_height = Some(15.0);
        assert_eq!(
            estimate("ab\ncd", &s, None),
            TextSize {
                width: 10.0,
                height: 30.0
            }
        );
        s.white_space = Some(WhiteSpace::Nowrap);
        assert_eq!(estimate("ab cd", &s, Some(1.0)).height, 15.0);
        assert_eq!(snap(28.8), 1843.0 / 64.0);
    }
}
