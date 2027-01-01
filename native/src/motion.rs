//! CSS transitions and animations for hosts that paint surfaces themselves.
//!
//! The host owns the clock. Call [`Motion::update`] whenever it commits a
//! surface or the interaction changes, paint [`Motion::frame`], and request
//! another frame while [`Motion::is_active`]. Times are milliseconds on any
//! monotonic clock. Mirrors `SurfaceMotion` in TypeScript.
use std::borrow::Cow;
use std::collections::{BTreeMap, HashMap};

use animation::Playing;

use crate::paint::{format_color, parse_color, MAX_FILTER_FUNCTIONS};
use crate::space::{placed_box, placement_box, PaintedBox};
use crate::{
    Surface, UiSurfaceBackdropFilterProjection, UiSurfaceBackgroundPositionProjection as Point,
    UiSurfaceBorderStyleProjection as BorderStyle, UiSurfaceEdgeInsetsProjection as Insets,
    UiSurfaceFilterFunction as Filter, UiSurfaceKeyframeProjection as Keyframe,
    UiSurfaceNodeKind as Kind, UiSurfaceNodeProjection as Node, UiSurfaceNodeRect as Rect,
    UiSurfacePseudoStateProjection as State, UiSurfaceResolvedStyle as Style,
    UiSurfaceScaleProjection as Scale, UiSurfaceShadowProjection as Shadow,
    UiSurfaceStepPosition as StepPosition, UiSurfaceTextRunProjection as TextRun,
    UiSurfaceTransitionEasingProjection as Easing, UiSurfaceTransitionProjection as Transition,
    UiSurfaceTransitionPropertyProjection as Property,
};

pub(crate) mod animation;

/// What the pointer and keyboard are doing to one node.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Interaction {
    pub hovered: bool,
    pub pressed: bool,
    pub focused: bool,
    /// Focus should be shown, as for CSS `:focus-visible`.
    pub focus_visible: bool,
}

/// The pseudo-state variant to paint. Every backend uses this precedence:
/// active, focus-visible, focus, then hover.
pub fn interaction_state(node: &Node, on: Interaction) -> Option<State> {
    state_in(&node.state_styles, on)
}

/// [`interaction_state`] for a link in a text.
pub fn run_interaction_state(run: &TextRun, on: Interaction) -> Option<State> {
    state_in(&run.state_styles, on)
}

fn state_in<T>(styles: &BTreeMap<State, T>, on: Interaction) -> Option<State> {
    [
        (on.pressed, State::Active),
        (on.focus_visible, State::FocusVisible),
        (on.focused, State::Focus),
        (on.hovered, State::Hover),
    ]
    .into_iter()
    .find(|(on, state)| *on && styles.contains_key(state))
    .map(|(_, state)| state)
}

/// The box and paint to draw for a node at one moment.
#[derive(Clone, Debug, PartialEq)]
pub struct Frame<'a> {
    pub bounds: Rect,
    pub style: Cow<'a, Style>,
    /// The node's whole opacity. It already includes `style.opacity`.
    pub opacity: f32,
}

impl Frame<'_> {
    /// Descendants move and scale with this box. Return it from
    /// [`painted_box`](crate::renderer::NativePaintHost::painted_box).
    pub fn painted_box(&self) -> PaintedBox {
        PaintedBox::new(self.bounds, &self.style)
    }
}

/// A channel's value flattened to numbers. Unused slots stay zero.
type Values = [f64; 9];
const NO_SHADOW: f64 = -1.0;
const TOP_LEFT: Point = Point { x: 0.0, y: 0.0 };

/// One independently animated value.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Channel {
    // The box before `scale` and `rotate`. Each edge is a channel, like the CSS
    // longhands of the DOM backend, so that turning back on one axis shortens
    // only that axis.
    X,
    Y,
    Width,
    Height,
    Scale,
    Rotate,
    Opacity,
    Background,
    Color,
    BorderColor(usize),
    BoxShadow,
    Filter,
    Origin,
    TextShadow,
    Backdrop,
    Radius(usize),
    // Only `all` reaches the widths, the padding and the size of text, which belong to the layout.
    BorderWidth(usize),
    FontSize,
    LineHeight,
    LetterSpacing,
    Padding(usize),
    BackgroundX,
    BackgroundY,
    ObjectPosition,
}

const CHANNELS: [Channel; 36] = {
    use Channel::*;
    [
        X,
        Y,
        Width,
        Height,
        Scale,
        Rotate,
        Opacity,
        Background,
        Color,
        BorderColor(0),
        BorderColor(1),
        BorderColor(2),
        BorderColor(3),
        BoxShadow,
        Filter,
        Origin,
        TextShadow,
        Backdrop,
        Radius(0),
        Radius(1),
        Radius(2),
        Radius(3),
        BorderWidth(0),
        BorderWidth(1),
        BorderWidth(2),
        BorderWidth(3),
        FontSize,
        LineHeight,
        LetterSpacing,
        Padding(0),
        Padding(1),
        Padding(2),
        Padding(3),
        BackgroundX,
        BackgroundY,
        ObjectPosition,
    ]
};

fn list(values: &[f64]) -> Values {
    let mut out = [0.0; 9];
    out[..values.len()].copy_from_slice(values);
    out
}

fn color(value: Option<&str>) -> Option<Values> {
    value.and_then(parse_color).map(|rgba| list(&rgba))
}

fn css(v: &Values, at: usize) -> String {
    format_color([v[at], v[at + 1], v[at + 2], v[at + 3]])
}

/// Top, right, bottom, left.
fn side_colors(style: &mut Style) -> [&mut Option<String>; 4] {
    [
        &mut style.border_top_color,
        &mut style.border_right_color,
        &mut style.border_bottom_color,
        &mut style.border_left_color,
    ]
}

fn side_widths(style: &mut Style) -> [&mut Option<f64>; 4] {
    [
        &mut style.border_top_width,
        &mut style.border_right_width,
        &mut style.border_bottom_width,
        &mut style.border_left_width,
    ]
}

fn insets(p: &mut Insets) -> [&mut f64; 4] {
    [&mut p.top, &mut p.right, &mut p.bottom, &mut p.left]
}

/// Top left, top right, bottom right, bottom left.
fn corners(style: &mut Style) -> [&mut Option<f64>; 4] {
    [
        &mut style.border_top_left_radius,
        &mut style.border_top_right_radius,
        &mut style.border_bottom_right_radius,
        &mut style.border_bottom_left_radius,
    ]
}

fn read_shadow(shadow: Option<&Shadow>) -> Option<Values> {
    let Some(s) = shadow else {
        return Some(list(&[0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, NO_SHADOW]));
    };
    let [r, g, b, a] = parse_color(&s.color)?;
    let inset = if s.inset { 1.0 } else { 0.0 };
    Some([
        s.offset_x,
        s.offset_y,
        s.blur_radius,
        s.spread_radius,
        r,
        g,
        b,
        a,
        inset,
    ])
}

fn write_shadow(v: &Values) -> Option<Shadow> {
    Some(Shadow {
        offset_x: v[0],
        offset_y: v[1],
        blur_radius: v[2].max(0.0),
        spread_radius: v[3],
        color: css(v, 4),
        inset: v[8] == 1.0,
    })
}

impl Channel {
    fn driven_by(self, property: Property) -> bool {
        use Property as P;
        match property {
            P::All => true,
            P::Transform => {
                matches!(self, Self::X | Self::Y | Self::Scale | Self::Rotate)
            }
            P::Translate => matches!(self, Self::X | Self::Y),
            P::Scale => self == Self::Scale,
            P::Rotate => self == Self::Rotate,
            P::Opacity => self == Self::Opacity,
            P::BackgroundColor => self == Self::Background,
            P::Color => self == Self::Color,
            P::BorderColor => matches!(self, Self::BorderColor(_)),
            P::BoxShadow => self == Self::BoxShadow,
            P::Filter => self == Self::Filter,
            P::BackdropFilter => self == Self::Backdrop,
            P::BackgroundPosition => matches!(self, Self::BackgroundX | Self::BackgroundY),
            P::BorderRadius => matches!(self, Self::Radius(_)),
            P::LetterSpacing => self == Self::LetterSpacing,
            P::ObjectPosition => self == Self::ObjectPosition,
            P::TextShadow => self == Self::TextShadow,
            P::TransformOrigin => self == Self::Origin,
        }
    }

    /// Whether a keyframe sets it. Some values only change with transitions.
    fn keyed(self, keyframe: &Keyframe) -> bool {
        let s = &keyframe.style;
        match self {
            Self::X | Self::Y => keyframe.translate.is_some(),
            Self::Scale => s.scale.is_some(),
            Self::Rotate => s.rotate_deg.is_some(),
            Self::Opacity => s.opacity.is_some(),
            Self::Background => s.background_color.is_some(),
            Self::Color => s.color.is_some(),
            Self::BorderColor(side) => {
                let own = [
                    &s.border_top_color,
                    &s.border_right_color,
                    &s.border_bottom_color,
                    &s.border_left_color,
                ][side];
                own.is_some() || s.border_color.is_some()
            }
            Self::BoxShadow => s.box_shadow.is_some(),
            Self::TextShadow => s.text_shadow.is_some(),
            Self::Filter => s.filter.is_some(),
            Self::Origin => s.transform_origin.is_some(),
            Self::Backdrop => s.backdrop_filter.is_some(),
            Self::Radius(corner) => {
                let own = [
                    s.border_top_left_radius,
                    s.border_top_right_radius,
                    s.border_bottom_right_radius,
                    s.border_bottom_left_radius,
                ][corner];
                own.or(s.border_radius).is_some()
            }
            Self::LetterSpacing => s.letter_spacing.is_some(),
            Self::BackgroundX | Self::BackgroundY => s.background_position.is_some(),
            Self::ObjectPosition => s.object_position.is_some(),
            Self::Width
            | Self::Height
            | Self::BorderWidth(_)
            | Self::FontSize
            | Self::LineHeight
            | Self::Padding(_) => false,
        }
    }

    /// What `read` leaves out when nothing sets it.
    fn initial(self) -> Option<Values> {
        match self {
            Self::Color | Self::BorderColor(_) => Some(list(&[1.0; 4])),
            Self::ObjectPosition => Some(list(&[0.5, 0.5])),
            _ => None,
        }
    }

    /// Where straight-alpha RGBA starts in the values. Colors blend premultiplied.
    fn color_at(self) -> Option<usize> {
        match self {
            Self::Background | Self::Color | Self::BorderColor(_) => Some(0),
            Self::BoxShadow | Self::TextShadow => Some(4),
            _ => None,
        }
    }

    /// `None` when the value cannot be interpolated.
    fn read(self, layout: Rect, s: &Style, opacity: f64) -> Option<Values> {
        let one = |value: f64| Some(list(&[value]));
        match self {
            Self::X => one(layout.x),
            Self::Y => one(layout.y),
            Self::Width => one(layout.width),
            Self::Height => one(layout.height),
            Self::Scale => {
                let scale = s.painted_scale();
                Some(list(&[scale.x, scale.y]))
            }
            Self::Rotate => one(s.rotate_deg.unwrap_or(0.0)),
            Self::Opacity => one(opacity),
            Self::Background => color(Some(s.background_color.as_deref().unwrap_or("transparent"))),
            Self::Color => color(s.color.as_deref()),
            Self::BorderColor(side) => {
                let own = [
                    &s.border_top_color,
                    &s.border_right_color,
                    &s.border_bottom_color,
                    &s.border_left_color,
                ][side];
                color(
                    own.as_ref()
                        .or(s.border_color.as_ref())
                        .or(s.color.as_ref())
                        .map(String::as_str),
                )
            }
            Self::BoxShadow => read_shadow(s.box_shadow.as_ref()),
            Self::TextShadow => read_shadow(s.text_shadow.as_ref()),
            Self::Filter => Some(read_filter(s.filter.as_ref())),
            Self::Origin => Some(
                s.transform_origin
                    .map_or(list(&[0.5, 0.5]), |o| list(&[o.x, o.y])),
            ),
            Self::Backdrop => one(s.backdrop_filter.map_or(0.0, |f| f.blur_radius)),
            Self::Radius(corner) => {
                let own = [
                    s.border_top_left_radius,
                    s.border_top_right_radius,
                    s.border_bottom_right_radius,
                    s.border_bottom_left_radius,
                ][corner];
                one(own.or(s.border_radius).unwrap_or(0.0))
            }
            Self::BorderWidth(side) => {
                let own = [
                    s.border_top_width,
                    s.border_right_width,
                    s.border_bottom_width,
                    s.border_left_width,
                ][side];
                one(match s.border_style {
                    None | Some(BorderStyle::None) => 0.0,
                    _ => own.or(s.border_width).unwrap_or(0.0),
                })
            }
            Self::FontSize => s.font_size.and_then(one),
            Self::LineHeight => s.line_height.and_then(one),
            Self::LetterSpacing => one(s.letter_spacing.unwrap_or(0.0)),
            Self::Padding(side) => one(*insets(&mut s.padding.unwrap_or_default())[side]),
            Self::BackgroundX => one(s.background_position.map_or(0.0, |p| p.x)),
            Self::BackgroundY => one(s.background_position.map_or(0.0, |p| p.y)),
            Self::ObjectPosition => s.object_position.map(|p| list(&[p.x, p.y])),
        }
    }

    fn write(self, layout: &mut Rect, s: &mut Style, opacity: &mut f64, v: &Values) {
        let positive = v[0].max(0.0);
        match self {
            Self::X => layout.x = v[0],
            Self::Y => layout.y = v[0],
            Self::Width => layout.width = positive,
            Self::Height => layout.height = positive,
            Self::Scale => s.scale = Some(Scale::new(v[0], v[1])),
            Self::Rotate => s.rotate_deg = Some(v[0]),
            Self::Opacity => *opacity = v[0].clamp(0.0, 1.0),
            Self::Background => s.background_color = Some(css(v, 0)),
            Self::Color => s.color = Some(css(v, 0)),
            Self::BorderColor(side) => *side_colors(s)[side] = Some(css(v, 0)),
            Self::BoxShadow => s.box_shadow = write_shadow(v),
            Self::TextShadow => s.text_shadow = write_shadow(v),
            Self::Filter => s.filter = Some(write_filter(v)),
            Self::Origin => s.transform_origin = Some(Point { x: v[0], y: v[1] }),
            Self::Backdrop => {
                s.backdrop_filter = Some(UiSurfaceBackdropFilterProjection {
                    blur_radius: positive,
                })
            }
            Self::Radius(corner) => *corners(s)[corner] = Some(positive),
            Self::BorderWidth(side) => *side_widths(s)[side] = Some(positive),
            Self::FontSize => s.font_size = Some(positive),
            Self::LineHeight => s.line_height = Some(positive),
            Self::LetterSpacing => s.letter_spacing = Some(v[0]),
            Self::Padding(side) => {
                *insets(s.padding.get_or_insert_with(Insets::default))[side] = positive;
            }
            Self::BackgroundX => s.background_position.get_or_insert(TOP_LEFT).x = v[0],
            Self::BackgroundY => s.background_position.get_or_insert(TOP_LEFT).y = v[0],
            Self::ObjectPosition => s.object_position = Some(Point { x: v[0], y: v[1] }),
        }
    }

    /// Values CSS cannot interpolate swap at once: an outer with an inset
    /// shadow, and filters whose functions differ. A shadow fades from none,
    /// and a filter from any list its functions start with.
    fn blendable(self, a: &Values, b: &Values) -> bool {
        match self {
            Self::BoxShadow | Self::TextShadow => {
                a[8] == b[8] || a[8] == NO_SHADOW || b[8] == NO_SHADOW
            }
            Self::Filter => filter_codes(a)
                .into_iter()
                .zip(filter_codes(b))
                .all(|(a, b)| a == b || a == 0 || b == 0),
            _ => true,
        }
    }

    fn mix(self, from: &Values, to: &Values, t: f64) -> Values {
        if self == Self::Filter {
            let (from, to) = (padded_filter(from, to), padded_filter(to, from));
            return std::array::from_fn(|i| from[i] + (to[i] - from[i]) * t);
        }
        let mut out: Values = std::array::from_fn(|i| from[i] + (to[i] - from[i]) * t);
        if let Some(at) = self.color_at() {
            let alpha = at + 3;
            for i in at..alpha {
                out[i] = if out[alpha] > 0.0 {
                    (from[i] * from[alpha] * (1.0 - t) + to[i] * to[alpha] * t) / out[alpha]
                } else {
                    0.0
                };
            }
            if at == 4 {
                out[8] = from[8].max(to[8]);
            }
        }
        out
    }
}

/// Filter functions by code. Code 0 is an unused slot.
const FILTERS: [fn(f64) -> Filter; 8] = [
    Filter::Blur,
    Filter::Brightness,
    Filter::Contrast,
    Filter::Grayscale,
    Filter::HueRotate,
    Filter::Invert,
    Filter::Saturate,
    Filter::Sepia,
];
const FILTER_BASE: u64 = FILTERS.len() as u64 + 1;

fn filter_parts(function: Filter) -> (u64, f64) {
    match function {
        Filter::Blur(v) => (1, v),
        Filter::Brightness(v) => (2, v),
        Filter::Contrast(v) => (3, v),
        Filter::Grayscale(v) => (4, v),
        Filter::HueRotate(v) => (5, v),
        Filter::Invert(v) => (6, v),
        Filter::Saturate(v) => (7, v),
        Filter::Sepia(v) => (8, v),
    }
}

/// The function codes packed in a filter's last value, one digit each.
fn filter_codes(values: &Values) -> [usize; MAX_FILTER_FUNCTIONS] {
    let mut packed = values[8] as u64;
    std::array::from_fn(|_| {
        let code = packed % FILTER_BASE;
        packed /= FILTER_BASE;
        code as usize
    })
}

fn read_filter(filter: Option<&Vec<Filter>>) -> Values {
    let (mut out, mut packed, mut digit) = ([0.0; 9], 0, 1);
    let functions = filter.into_iter().flatten().take(MAX_FILTER_FUNCTIONS);
    for (slot, function) in functions.enumerate() {
        let (code, value) = filter_parts(*function);
        out[slot] = value;
        packed += code * digit;
        digit *= FILTER_BASE;
    }
    out[8] = packed as f64;
    out
}

fn write_filter(values: &Values) -> Vec<Filter> {
    filter_codes(values)
        .into_iter()
        .zip(values)
        .take_while(|(code, _)| *code != 0)
        .map(|(code, value)| {
            let hue = code == 5;
            FILTERS[code - 1](if hue { *value } else { value.max(0.0) })
        })
        .collect()
}

/// `from` with the functions only `to` has, at the amounts that change nothing.
fn padded_filter(from: &Values, to: &Values) -> Values {
    let (have, want) = (filter_codes(from), filter_codes(to));
    std::array::from_fn(|i| match i {
        8 => from[8].max(to[8]),
        _ if have[i] == 0 && matches!(want[i], 2 | 3 | 7) => 1.0,
        _ => from[i],
    })
}

/// The output of a CSS timing function for an input progress in `0..=1`.
pub fn ease(easing: Easing, x: f64) -> f64 {
    if let Easing::Steps(count, position) = easing {
        let steps = f64::from(count);
        let (first, jumps) = match position {
            StepPosition::Start => (1.0, steps),
            StepPosition::End => (0.0, steps),
            StepPosition::None => (0.0, steps - 1.0),
            StepPosition::Both => (1.0, steps + 1.0),
        };
        return ((x * steps).floor() + first).max(0.0).min(jumps) / jumps;
    }
    if x <= 0.0 {
        return 0.0;
    }
    if x >= 1.0 {
        return 1.0;
    }
    let [x1, y1, x2, y2] = match easing {
        Easing::Linear | Easing::Steps(..) => return x,
        Easing::Ease => [0.25, 0.1, 0.25, 1.0],
        Easing::EaseIn => [0.42, 0.0, 1.0, 1.0],
        Easing::EaseOut => [0.0, 0.0, 0.58, 1.0],
        Easing::EaseInOut => [0.42, 0.0, 0.58, 1.0],
        Easing::CubicBezier(points) => points,
    };
    let at = |a: f64, b: f64, t: f64| {
        ((1.0 - 3.0 * b + 3.0 * a) * t + 3.0 * b - 6.0 * a) * t * t + 3.0 * a * t
    };
    // x is monotonic because its control points lie in the unit interval.
    let (mut low, mut high) = (0.0, 1.0);
    for _ in 0..40 {
        let middle = (low + high) / 2.0;
        if at(x1, x2, middle) < x {
            low = middle;
        } else {
            high = middle;
        }
    }
    at(y1, y2, (low + high) / 2.0)
}

#[derive(Clone, Debug)]
struct Run {
    channel: Channel,
    from: Values,
    to: Values,
    /// Host time when the delay ends, in milliseconds.
    start: f64,
    duration: f64,
    easing: Easing,
    /// The value that counts as reversing this run, and how much the run was
    /// already shortened.
    reversal: Values,
    factor: f64,
}

impl Run {
    fn finished(&self, now: f64) -> bool {
        now >= self.start + self.duration
    }

    /// How far it is from its start to its target. Nothing moves during the
    /// delay, not even a step at the start.
    fn eased(&self, now: f64) -> f64 {
        if now < self.start {
            return 0.0;
        }
        let progress = if self.duration > 0.0 {
            ((now - self.start) / self.duration).min(1.0)
        } else {
            1.0
        };
        ease(self.easing, progress)
    }
}

#[derive(Clone, Debug)]
struct Track {
    kind: Kind,
    /// The box before `scale`. See [`placement_box`].
    layout: Rect,
    style: Style,
    opacity: f64,
    runs: Vec<Run>,
    animations: Vec<Playing>,
}

fn resting(node: &Node, state: Option<State>) -> (Rect, &Style, f64) {
    let (bounds, style) = state
        .and_then(|state| node.state_styles.get(&state))
        .map_or((node.bounds, &node.style), |v| (v.bounds, &v.style));
    let opacity = f64::from(node.opacity) * f64::from(style.opacity.unwrap_or(1.0));
    (bounds, style, opacity)
}

impl Track {
    fn moving(&self, now: f64) -> bool {
        self.runs.iter().any(|run| !run.finished(now))
            || self.animations.iter().any(|a| a.is_current(now))
    }

    /// Whether an animation shows something now, even if it no longer moves.
    fn animated(&self, now: f64) -> bool {
        self.animations.iter().any(|a| a.in_effect(now))
    }

    /// The layout box, paint and opacity with transitions, but without the
    /// animations over them.
    fn render(&self, now: f64) -> (Rect, Style, f64) {
        let (mut layout, mut style, mut opacity) = (self.layout, self.style.clone(), self.opacity);
        for run in self.runs.iter().filter(|run| !run.finished(now)) {
            let values = run.channel.mix(&run.from, &run.to, run.eased(now));
            run.channel
                .write(&mut layout, &mut style, &mut opacity, &values);
        }
        (layout, style, opacity)
    }

    /// The painted box, paint and opacity at one moment.
    fn show(&self, now: f64) -> (Rect, Style, f64) {
        let (mut layout, mut style, mut opacity) = self.render(now);
        // As in CSS, a later animation of the list wins over an earlier one.
        for animation in &self.animations {
            animation.apply(now, &mut layout, &mut style, &mut opacity);
        }
        collapse(&mut style);
        (placed_box(layout, &style), style, opacity)
    }

    fn retarget(&mut self, target: (Rect, &Style, f64), transitions: &[Transition], now: f64) {
        let (bounds, style, opacity) = target;
        let layout = placement_box(bounds, style);
        self.runs.retain(|run| !run.finished(now));
        if layout == self.layout && opacity == self.opacity && *style == self.style {
            return;
        }
        let shown = self.render(now);
        // As in CSS, a property starts no transition while an animation sets it.
        let animated: Vec<Channel> = self
            .animations
            .iter()
            .filter(|animation| animation.in_effect(now))
            .flat_map(Playing::channels)
            .collect();
        for channel in CHANNELS {
            let to = channel.read(layout, style, opacity);
            if to == channel.read(self.layout, &self.style, self.opacity) {
                continue;
            }
            let run = self
                .runs
                .iter()
                .position(|run| run.channel == channel)
                .map(|index| self.runs.swap_remove(index));
            if animated.contains(&channel) {
                continue;
            }
            // As in CSS, the last matching entry of the list applies.
            let transition = transitions
                .iter()
                .rev()
                .find(|t| channel.driven_by(t.property));
            let from = channel.read(shown.0, &shown.1, shown.2);
            let (Some(transition), Some(from), Some(to)) = (transition, from, to) else {
                continue;
            };
            if transition.duration_ms + transition.delay_ms <= 0.0
                || from == to
                || !channel.blendable(&from, &to)
            {
                continue;
            }
            // Turning back mid-way takes only as long as the part already covered.
            let (reversal, factor) = match run.filter(|run| run.reversal == to) {
                Some(run) => (
                    run.to,
                    (run.eased(now) * run.factor + 1.0 - run.factor)
                        .abs()
                        .min(1.0),
                ),
                None => (from, 1.0),
            };
            self.runs.push(Run {
                channel,
                from,
                to,
                start: now
                    + transition.delay_ms
                        * if transition.delay_ms < 0.0 {
                            factor
                        } else {
                            1.0
                        },
                duration: transition.duration_ms * factor,
                easing: transition.easing,
                reversal,
                factor,
            });
        }
        self.layout = layout;
        self.style.clone_from(style);
        self.opacity = opacity;
    }
}

/// Hosts read one uniform value when the four sides or corners agree.
fn collapse(style: &mut Style) {
    fn merge<T: PartialEq>(mut parts: [&mut Option<T>; 4]) -> Option<T> {
        if parts[0].is_none() || parts.iter().any(|part| **part != *parts[0]) {
            return None;
        }
        parts.iter_mut().map(|part| part.take()).last().flatten()
    }
    if let Some(width) = merge(side_widths(style)) {
        style.border_width = Some(width);
    }
    if let Some(color) = merge(side_colors(style)) {
        style.border_color = Some(color);
    }
    if let Some(radius) = merge(corners(style)) {
        style.border_radius = Some(radius);
    }
}

/// The transitions and animations of one surface. Nodes without either cost only
/// a visit.
#[derive(Clone, Debug, Default)]
pub struct Motion {
    tracks: HashMap<String, Track>,
    states: HashMap<String, State>,
}

impl Motion {
    pub fn new() -> Self {
        Self::default()
    }

    /// Adopt a surface and the interaction with it. A node that was already
    /// shown starts the transitions its new style lists. New, hidden and
    /// replaced nodes appear in their final state. An animation begins when a
    /// visible node first lists its name, and goes on until the node no longer
    /// does.
    ///
    /// Returns whether any node entered or left an interaction state and so
    /// looks different.
    pub fn update(
        &mut self,
        surface: &Surface,
        now: f64,
        interaction: impl FnMut(&Node) -> Interaction,
    ) -> bool {
        self.update_root(surface.root.as_ref(), now, interaction)
    }

    /// [`update`](Self::update) for a host that keeps the node tree without a
    /// [`Surface`]. `None` forgets everything that was shown.
    pub fn update_root(
        &mut self,
        root: Option<&Node>,
        now: f64,
        mut interaction: impl FnMut(&Node) -> Interaction,
    ) -> bool {
        let mut previous = std::mem::take(&mut self.tracks);
        let states = std::mem::take(&mut self.states);
        if let Some(root) = root {
            self.visit(root, now, &mut previous, &mut interaction);
        }
        self.states != states
    }

    fn visit(
        &mut self,
        node: &Node,
        now: f64,
        previous: &mut HashMap<String, Track>,
        interaction: &mut impl FnMut(&Node) -> Interaction,
    ) {
        if !node.visible {
            return;
        }
        let state = if node.state_styles.is_empty() {
            None
        } else {
            interaction_state(node, interaction(node))
        };
        if let Some(state) = state {
            self.states.insert(node.id.clone(), state);
        }
        let animations = state
            .and_then(|state| node.state_styles.get(&state)?.animations.as_ref())
            .unwrap_or(&node.animations);
        if !(node.transitions.is_empty() && animations.is_empty())
            && !self.tracks.contains_key(&node.id)
        {
            let target = resting(node, state);
            let (id, mut track) = match previous.remove_entry(&node.id) {
                Some((id, mut track)) if track.kind == node.kind => {
                    track.retarget(target, &node.transitions, now);
                    (id, track)
                }
                _ => {
                    let track = Track {
                        kind: node.kind,
                        layout: placement_box(target.0, target.1),
                        style: target.1.clone(),
                        opacity: target.2,
                        runs: Vec::new(),
                        animations: Vec::new(),
                    };
                    (node.id.clone(), track)
                }
            };
            let running = std::mem::take(&mut track.animations);
            track.animations = animation::play(running, animations, node, now);
            self.tracks.insert(id, track);
        }
        for child in &node.children {
            self.visit(child, now, previous, interaction);
        }
    }

    /// What to paint for a node of the surface last passed to
    /// [`update`](Self::update). A resting node borrows its authored style.
    pub fn frame<'a>(&self, node: &'a Node, now: f64) -> Frame<'a> {
        let changed = self
            .tracks
            .get(&node.id)
            .filter(|track| track.moving(now) || track.animated(now));
        let (bounds, style, opacity) = match changed {
            Some(track) => {
                let (bounds, style, opacity) = track.show(now);
                (bounds, Cow::Owned(style), opacity)
            }
            None => {
                let (bounds, style, opacity) = resting(node, self.states.get(&node.id).copied());
                (bounds, Cow::Borrowed(style), opacity)
            }
        };
        Frame {
            bounds,
            style,
            opacity: opacity as f32,
        }
    }

    /// The nodes that change with time. A retained host repaints only these.
    pub fn running(&self, now: f64) -> impl Iterator<Item = &str> {
        self.tracks
            .iter()
            .filter(move |(_, track)| track.moving(now))
            .map(|(id, _)| id.as_str())
    }

    /// Whether another frame is needed after the one painted at `now`.
    pub fn is_active(&self, now: f64) -> bool {
        self.running(now).next().is_some()
    }

    /// Whether a transition runs at `now`. Unlike an animation, it can start
    /// anywhere, so [`paint_visible`](crate::renderer::PreparedSurface::paint_visible)
    /// cannot know what it reaches.
    pub fn in_transition(&self, now: f64) -> bool {
        let mut runs = self.tracks.values().flat_map(|track| &track.runs);
        runs.any(|run| !run.finished(now))
    }

    /// Whether every node is painted in its authored style at `now`: none is
    /// moving, in an interaction state, or held by a paused or finished
    /// animation. A host can then paint the surface without this `Motion`.
    pub fn at_rest(&self, now: f64) -> bool {
        self.states.is_empty()
            && !self
                .tracks
                .values()
                .any(|t| t.moving(now) || t.animated(now))
    }

    /// Forget what was shown, so the next surface appears without transitions.
    pub fn reset(&mut self) {
        self.tracks.clear();
        self.states.clear();
    }
}
