//! Lines of a paragraph whose runs differ in style, as the TSX compiler's
//! `nativeUiTextLayout`. Both replay `test/fixtures/text-layout.json`.
use crate::text::{TextMeasure, TextSize};
use crate::{
    UiSurfaceNodeKind as Kind, UiSurfaceNodeProjection as Node, UiSurfaceNodeRect as Rect,
    UiSurfacePseudoStateProjection as State, UiSurfaceResolvedStyle as Paint,
    UiSurfaceTextAlignProjection as Align, UiSurfaceTextDecorationProjection as Decoration,
    UiSurfaceTextOverflowProjection as Overflow, UiSurfaceTextRunProjection as Run,
    UiSurfaceTextTransformProjection as Transform, UiSurfaceWhiteSpaceProjection as WhiteSpace,
};

/// The part of a run on one line.
#[derive(Clone, Debug, PartialEq)]
pub struct TextFragment {
    /// Index of the run.
    pub run: usize,
    /// What to draw, with white space collapsed and `text-transform` applied.
    pub text: String,
    pub x: f64,
    pub width: f64,
    /// The top and height of the run's font, for its background and pointer
    /// input. Text drawn here with this line height sits on `baseline`.
    pub top: f64,
    pub height: f64,
    pub baseline: f64,
}

/// See [`layout`].
#[derive(Clone, Debug, Default, PartialEq)]
pub struct TextLayout {
    pub size: TextSize,
    pub fragments: Vec<TextFragment>,
}

impl TextLayout {
    /// The run at a point in the layout's coordinates.
    pub fn run_at(&self, x: f64, y: f64) -> Option<usize> {
        self.fragments
            .iter()
            .find(|f| x >= f.x && x < f.x + f.width && y >= f.top && y < f.top + f.height)
            .map(|f| f.run)
    }
}

impl Run {
    /// The style to paint this run with: its own over the text's, and its
    /// state's over both.
    pub fn painted_style(&self, text: &Paint, state: Option<State>) -> Paint {
        let mut style = Paint {
            background_color: None,
            ..text.clone()
        };
        let state = state.and_then(|state| self.state_styles.get(&state));
        for own in self.style.iter().chain(state) {
            own.lay_over(&mut style);
        }
        // A span cannot take away the decoration of the text around it.
        if style.text_decoration == Some(Decoration::None) && text.text_decoration.is_some() {
            style.text_decoration = text.text_decoration;
        }
        style
    }
}

impl Node {
    /// Lay out this node's `runs` where a host paints them, in the coordinates
    /// of `bounds`. `None` for a node without runs.
    pub fn text_layout(&self, measure: &mut impl TextMeasure) -> Option<TextLayout> {
        self.text_layout_in(&self.style, self.bounds, measure)
    }

    /// [`text_layout`](Self::text_layout) with the painted style and border box
    /// of a node that is hovered, moving or drawn at another size.
    pub fn text_layout_in(
        &self,
        style: &Paint,
        bounds: Rect,
        measure: &mut impl TextMeasure,
    ) -> Option<TextLayout> {
        if self.runs.is_empty() {
            return None;
        }
        let button = self.kind == Kind::Button;
        let area = style.content_box(bounds.unscaled(style.painted_scale()));
        let mut text = if button && style.white_space.is_none() {
            let style = Paint {
                white_space: Some(WhiteSpace::Nowrap),
                ..style.clone()
            };
            layout(&self.runs, &style, Some(area.width), measure)
        } else {
            layout(&self.runs, style, Some(area.width), measure)
        };
        let top = area.y
            + if button {
                (area.height - text.size.height) / 2.0
            } else {
                0.0
            };
        for fragment in &mut text.fragments {
            fragment.x += area.x;
            fragment.top += top;
            fragment.baseline += top;
        }
        Some(text)
    }
}

/// Rounding in measured boxes must not wrap text that fits them.
const SLACK: f64 = 1.0 / 64.0;

/// Characters that cannot start a line.
const NO_START: &str =
    "、。，．：；？！…‥・％‰）」』】〕〉》〗〙］｝’”々〻゛゜\u{3099}\u{309A}ゝゞヽヾ!%),.:;?]}";
/// Characters that cannot end a line.
const NO_END: &str = "（「『【〔〈《〖〘［｛‘“$([{";

#[derive(Clone, Debug)]
struct Piece {
    run: usize,
    text: String,
    width: f64,
}

#[derive(Clone, Copy)]
struct Extent {
    above: f64,
    below: f64,
    normal_above: f64,
    normal: f64,
}

/// A line of the paragraph's text before it is wrapped.
#[derive(Default)]
struct HardLine {
    characters: Vec<(usize, char)>,
    /// The run whose newline ends it.
    newline: Option<usize>,
}

#[derive(Clone, Default)]
struct Line {
    items: Vec<Piece>,
    width: f64,
    /// Runs that only have white space here, which takes no width but counts
    /// for the height.
    hung: Vec<usize>,
}

impl Line {
    /// Add pieces to the end. Fonts kern across words, so a run is measured whole.
    fn extend(
        &mut self,
        pieces: impl IntoIterator<Item = Piece>,
        fonts: &mut [RunFont],
        measure: &mut impl TextMeasure,
    ) {
        for piece in pieces {
            match self.items.last_mut() {
                Some(last) if last.run == piece.run => last.text.push_str(&piece.text),
                _ => self.items.push(piece),
            }
            let last = self.items.last_mut().expect("a piece was just added");
            last.width = fonts[last.run].width(&last.text, measure);
        }
        self.width = self.items.iter().fold(0.0, |sum, item| sum + item.width);
    }
}

struct RunFont {
    style: Paint,
    margin: Option<f64>,
    extent: Option<Extent>,
}

impl RunFont {
    fn new(style: Paint) -> Self {
        Self {
            style: Paint {
                white_space: Some(WhiteSpace::Pre),
                text_transform: None,
                ..style
            },
            margin: None,
            extent: None,
        }
    }

    fn width(&mut self, text: &str, measure: &mut impl TextMeasure) -> f64 {
        if !text.starts_with(' ') && !text.ends_with(' ') {
            return measure.measure(text, &self.style, None).width;
        }
        // Hosts may leave out spaces at an edge, so measure them between two letters.
        let margin = *self
            .margin
            .get_or_insert_with(|| measure.measure("xx", &self.style, None).width);
        let text = format!("x{text}x");
        measure.measure(&text, &self.style, None).width - margin
    }

    /// What this font adds above and below the baseline, with its line height
    /// and without.
    fn extent(&mut self, measure: &mut impl TextMeasure) -> Extent {
        if let Some(extent) = self.extent {
            return extent;
        }
        let line = measure.measure("x", &self.style, None).height;
        let above = measure.baseline(&self.style, line);
        let (normal, normal_above) = if self.style.line_height.is_none() {
            (line, above)
        } else {
            let plain = Paint {
                line_height: None,
                ..self.style.clone()
            };
            let normal = measure.measure("x", &plain, None).height;
            (normal, measure.baseline(&plain, normal))
        };
        *self.extent.insert(Extent {
            above,
            below: line - above,
            normal_above,
            normal,
        })
    }
}

/// Break the runs of one paragraph into lines, as CSS inline layout does.
/// White space collapses across runs, a run's edge is no place to break, and
/// the runs of a line share a baseline. `width` is the box to wrap and align
/// in; without one, lines end only at preserved newlines. Coordinates start at
/// the box's corner.
pub fn layout(
    runs: &[Run],
    style: &Paint,
    width: Option<f64>,
    measure: &mut impl TextMeasure,
) -> TextLayout {
    lay_out(runs, style, width, measure, true)
}

/// The size [`layout`] takes, before alignment and ellipsis.
pub(crate) fn measure_runs(
    runs: &[Run],
    style: &Paint,
    max_width: Option<f64>,
    measure: &mut impl TextMeasure,
) -> TextSize {
    lay_out(runs, style, max_width, measure, false).size
}

fn lay_out(
    runs: &[Run],
    style: &Paint,
    width: Option<f64>,
    measure: &mut impl TextMeasure,
    paint: bool,
) -> TextLayout {
    let mut fonts: Vec<_> = runs
        .iter()
        .map(|run| RunFont::new(run.painted_style(style, None)))
        .collect();
    let root = RunFont::new(style.clone()).extent(measure);
    let white_space = style.white_space.unwrap_or(WhiteSpace::Normal);
    let limit = width.filter(|_| !matches!(white_space, WhiteSpace::Nowrap | WhiteSpace::Pre));

    let mut lines: Vec<Line> = Vec::new();
    for hard_line in hard_lines(runs, style, white_space) {
        let mut line = Line::default();
        let mut spaces: Vec<Piece> = Vec::new();
        for (space, pieces) in segments(&hard_line.characters) {
            if space {
                spaces = pieces;
                continue;
            }
            let mut longer = line.clone();
            longer.extend(spaces.iter().chain(&pieces).cloned(), &mut fonts, measure);
            if limit.is_some_and(|limit| line.width > 0.0 && longer.width > limit + SLACK) {
                // After a word wider than the box, spaces that collapse are not on its line.
                if white_space == WhiteSpace::PreWrap
                    || limit.is_some_and(|limit| line.width <= limit + SLACK)
                {
                    line.hung = spaces.iter().map(|piece| piece.run).collect();
                }
                longer = Line::default();
                longer.extend(pieces, &mut fonts, measure);
                lines.push(std::mem::replace(&mut line, longer));
            } else {
                line = longer;
            }
            spaces.clear();
        }
        let hung = spaces.iter().map(|piece| piece.run);
        line.hung = hung.chain(hard_line.newline).collect();
        lines.push(line);
    }

    let mut fragments = Vec::new();
    let (mut widest, mut y) = (0.0_f64, 0.0);
    for line in lines {
        widest = widest.max(line.width);
        let mut items = line.items;
        let mut used = line.width;
        if let Some(width) = width.filter(|width| {
            paint && style.text_overflow == Some(Overflow::Ellipsis) && used > width + SLACK
        }) {
            items = elide(items, width, &mut fonts, measure);
            used = items.iter().fold(0.0, |sum, item| sum + item.width);
        }
        let (mut above, mut below) = (root.above, root.below);
        for run in items.iter().map(|item| item.run).chain(line.hung) {
            let extent = fonts[run].extent(measure);
            above = above.max(extent.above);
            below = below.max(extent.below);
        }
        let free = width
            .filter(|_| paint)
            .map_or(0.0, |width| (width - used).max(0.0));
        let mut x = match style.text_align {
            Some(Align::Center) => free / 2.0,
            Some(Align::Right) => free,
            _ => 0.0,
        };
        let baseline = y + above;
        for item in items {
            let extent = fonts[item.run].extent(measure);
            fragments.push(TextFragment {
                run: item.run,
                text: item.text,
                x,
                width: item.width,
                top: baseline - extent.normal_above,
                height: extent.normal,
                baseline,
            });
            x += item.width;
        }
        y += above + below;
    }
    TextLayout {
        size: TextSize {
            width: widest,
            height: y,
        },
        fragments,
    }
}

/// Cut a line at the last character that leaves room for an ellipsis.
fn elide(
    mut items: Vec<Piece>,
    width: f64,
    fonts: &mut [RunFont],
    measure: &mut impl TextMeasure,
) -> Vec<Piece> {
    let mut start = 0.0;
    let starts: Vec<f64> = items
        .iter()
        .map(|item| {
            let at = start;
            start += item.width;
            at
        })
        .collect();
    for index in (0..items.len()).rev() {
        let run = items[index].run;
        let characters: Vec<char> = items[index].text.chars().collect();
        let mut fitted = |count: usize| {
            let kept: String = characters[..count.min(characters.len())].iter().collect();
            let text = format!("{}…", kept.trim_end());
            let width = fonts[run].width(&text, measure);
            Piece { run, text, width }
        };
        if index > 0 && starts[index] + fitted(1).width > width + SLACK {
            continue;
        }
        let (mut low, mut high) = (usize::from(index > 0), characters.len());
        while low < high {
            let middle = (low + high).div_ceil(2);
            if starts[index] + fitted(middle).width > width + SLACK {
                high = middle - 1;
            } else {
                low = middle;
            }
        }
        let last = fitted(low);
        items.truncate(index);
        items.push(last);
        return items;
    }
    items
}

/// The paragraph's lines at preserved newlines, with white space collapsed and
/// `text-transform` applied.
fn hard_lines(runs: &[Run], style: &Paint, white_space: WhiteSpace) -> Vec<HardLine> {
    let collapse = !matches!(white_space, WhiteSpace::Pre | WhiteSpace::PreWrap);
    let keep_newlines = !matches!(white_space, WhiteSpace::Normal | WhiteSpace::Nowrap);
    let mut lines = vec![HardLine::default()];
    // Whether the next letter continues a word, for `capitalize`.
    let mut in_word = false;
    for (index, run) in runs.iter().enumerate() {
        let transform = run
            .style
            .as_ref()
            .and_then(|style| style.text_transform)
            .or(style.text_transform);
        for source in run.text.replace("\r\n", "\n").chars() {
            let ch = match source {
                '\t' => ' ',
                '\n' if !keep_newlines => ' ',
                ch => ch,
            };
            let HardLine {
                characters: line,
                newline,
            } = lines.last_mut().expect("there is always a line");
            if ch == '\n' {
                *newline = Some(index);
                lines.push(HardLine::default());
                in_word = false;
                continue;
            }
            if ch == ' ' && collapse && line.last().is_none_or(|(_, last)| *last == ' ') {
                continue;
            }
            match transform {
                Some(Transform::Uppercase) => line.extend(ch.to_uppercase().map(|ch| (index, ch))),
                Some(Transform::Capitalize) if !in_word => {
                    line.extend(ch.to_uppercase().map(|ch| (index, ch)))
                }
                Some(Transform::Lowercase) => line.extend(ch.to_lowercase().map(|ch| (index, ch))),
                _ => line.push((index, ch)),
            }
            in_word = ch.is_alphanumeric() || (in_word && matches!(ch, '\'' | '’'));
        }
    }
    lines
}

/// Runs of spaces and unbreakable pieces of text, in order.
fn segments(characters: &[(usize, char)]) -> Vec<(bool, Vec<Piece>)> {
    let mut result: Vec<(bool, Vec<Piece>)> = Vec::new();
    let piece = |run, ch: char| Piece {
        run,
        text: ch.to_string(),
        width: 0.0,
    };
    for (index, &(run, ch)) in characters.iter().enumerate() {
        let space = ch == ' ';
        let earlier = index.checked_sub(2).map(|at| characters[at].1);
        match result.last_mut() {
            Some((last, pieces))
                if *last == space
                    && (space || !breaks_between(earlier, characters[index - 1].1, ch)) =>
            {
                match pieces.last_mut() {
                    Some(last) if last.run == run => last.text.push(ch),
                    _ => pieces.push(piece(run, ch)),
                }
            }
            _ => result.push((space, vec![piece(run, ch)])),
        }
    }
    result
}

/// Whether a line can end between two characters that are not spaces.
fn breaks_between(earlier: Option<char>, before: char, after: char) -> bool {
    if NO_START.contains(after) || NO_END.contains(before) {
        return false;
    }
    crate::text::is_wide(before)
        || crate::text::is_wide(after)
        || (before == '-' && earlier.is_some_and(char::is_alphanumeric) && after.is_alphabetic())
}
