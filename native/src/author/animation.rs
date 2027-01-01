//! CSS `@keyframes` and `animation` for elements and their states.
use super::transform::{Transform, TransformList, Transformable};
use super::{Element, StateStyle, Styled};
use crate::{
    UiSurfaceAnimationDirection as Direction, UiSurfaceAnimationFill as Fill,
    UiSurfaceAnimationProjection, UiSurfaceBackgroundPositionProjection as Position,
    UiSurfaceKeyframeProjection, UiSurfaceKeyframeTranslateProjection as Offset,
    UiSurfaceResolvedStyle as Paint, UiSurfaceScaleProjection as Scale,
    UiSurfaceTransitionEasingProjection as Easing,
};
use std::sync::Arc;

/// A CSS `@keyframes` rule. Keep it in a theme and share it between
/// [`Animation`]s: cloning it is cheap.
///
/// ```
/// use quaui::prelude::*;
///
/// let pulse = keyframes("pulse").at(50, |k| k.opacity(0.4).scale(1.1));
/// let spin = keyframes("spin").to(|k| k.rotate(360));
/// let icon = image("busy.png")
///     .size(24, 24)
///     .animate(Animation::new(&spin, 800).easing(Easing::Linear).repeat())
///     .animate(Animation::new(&pulse, 1200).repeat());
/// ```
#[derive(Clone, Debug, PartialEq)]
pub struct Keyframes {
    name: Arc<str>,
    /// In order of their offsets.
    frames: Arc<Vec<Keyframe>>,
}

/// Name a set of keyframes. A list of animations that changes continues the
/// ones whose names it keeps.
pub fn keyframes(name: impl Into<String>) -> Keyframes {
    Keyframes {
        name: name.into().into(),
        frames: Arc::default(),
    }
}

impl Keyframes {
    /// The keyframe at the start. Without one, or for what it does not set,
    /// an animation starts at what the element shows anyway.
    pub fn from(self, build: impl FnOnce(Keyframe) -> Keyframe) -> Self {
        self.at(0, build)
    }

    /// The keyframe at the end, and like [`from`](Self::from) optional.
    pub fn to(self, build: impl FnOnce(Keyframe) -> Keyframe) -> Self {
        self.at(100, build)
    }

    /// The keyframe at a percentage of the duration, as CSS `50% { … }`.
    /// Building the same one again adds to it. CSS has no keyframes outside
    /// 0 to 100, so they do nothing.
    pub fn at(mut self, percent: impl Into<f64>, build: impl FnOnce(Keyframe) -> Keyframe) -> Self {
        let offset = percent.into() / 100.0;
        if !(0.0..=1.0).contains(&offset) {
            return self;
        }
        let frames = Arc::make_mut(&mut self.frames);
        let index = frames.partition_point(|frame| frame.offset < offset);
        if frames.get(index).is_none_or(|frame| frame.offset != offset) {
            let frame = Keyframe {
                offset,
                ..Keyframe::default()
            };
            frames.insert(index, frame);
        }
        frames[index] = build(std::mem::take(&mut frames[index]));
        frames[index].offset = offset;
        self
    }
}

/// What an element shows at one point of an animation. It takes the
/// [`Transformable`] modifiers and these of [`Styled`]: background, text and
/// border colors, `opacity`, `rounded`, shadows, filters, `backdrop_blur`,
/// `letter_spacing`, `bg_position`, `object_position` and `rotate`. Everything
/// else belongs to the layout or cannot change gradually, and is ignored.
///
/// A transparent shadow without size is CSS `none`.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Keyframe {
    offset: f64,
    easing: Option<Easing>,
    paint: Paint,
    transform: Transform,
}

impl Keyframe {
    /// The timing function up to the next keyframe, in place of the animation's own.
    pub fn easing(mut self, easing: Easing) -> Self {
        self.easing = Some(easing);
        self
    }

    /// What it shows on the element of `scope`, or `None` when it sets nothing.
    fn resolve(&self, scope: &Scope) -> Option<UiSurfaceKeyframeProjection> {
        let Paint {
            backdrop_filter,
            background_color,
            background_position,
            border_bottom_color,
            border_bottom_left_radius,
            border_bottom_right_radius,
            border_color,
            border_left_color,
            border_radius,
            border_right_color,
            border_top_color,
            border_top_left_radius,
            border_top_right_radius,
            box_shadow,
            color,
            filter,
            letter_spacing,
            object_position,
            opacity,
            rotate_deg,
            text_shadow,
            ..
        } = self.paint.clone();
        let mut style = Paint {
            backdrop_filter,
            background_color,
            background_position,
            border_bottom_color,
            border_bottom_left_radius,
            border_bottom_right_radius,
            border_color,
            border_left_color,
            border_radius,
            border_right_color,
            border_top_color,
            border_top_left_radius,
            border_top_right_radius,
            box_shadow,
            color,
            filter,
            letter_spacing,
            object_position,
            opacity,
            text_shadow,
            ..Paint::default()
        };
        let Transform {
            translate,
            scale,
            list,
            origin,
        } = self.transform;
        let painted = self
            .transform
            .over(scope.transform)
            .combined(rotate_deg.or(scope.rotate));
        if scale.is_some() || list.is_some() {
            let (x, y) = painted.scale_factors();
            style.scale = Some(Scale::new(x, y));
        }
        if rotate_deg.is_some() || list.is_some() {
            style.rotate_deg = Some(painted.rotate_deg().unwrap_or(0.0));
        }
        style.transform_origin = origin.map(|(x, y)| Position { x, y });
        // Turning or scaling also moves a box whose own `transform` moves it.
        let moves = translate.is_some()
            || list.is_some()
            || painted.offset() != scope.transform.combined(scope.rotate).offset();
        let translate = moves.then(|| {
            let ([x, y], [from_x, from_y]) = (painted.offset(), scope.rest.offset());
            let by = |to: [f64; 3], from: [f64; 3]| std::array::from_fn(|i| to[i] - from[i]);
            Offset {
                x: by(x, from_x),
                y: by(y, from_y),
            }
        });
        (translate.is_some() || style != Paint::default()).then_some(UiSurfaceKeyframeProjection {
            offset: self.offset,
            easing: self.easing,
            translate,
            style,
        })
    }
}

impl Styled for Keyframe {
    fn paint_mut(&mut self) -> &mut Paint {
        &mut self.paint
    }
}

impl Transformable for Keyframe {
    fn transform_mut(&mut self) -> &mut Transform {
        &mut self.transform
    }
}

/// One entry of a CSS `animation` list, which plays [`keyframes`]. It runs
/// once with CSS `ease` unless told otherwise.
#[derive(Clone, Debug, PartialEq)]
pub struct Animation {
    keyframes: Keyframes,
    duration_ms: f64,
    easing: Easing,
    delay_ms: f64,
    iterations: f64,
    direction: Direction,
    fill: Fill,
    paused: bool,
}

impl Animation {
    /// Play the keyframes over a duration in milliseconds.
    pub fn new(keyframes: &Keyframes, duration_ms: impl Into<f64>) -> Self {
        Self {
            keyframes: keyframes.clone(),
            duration_ms: duration(duration_ms),
            easing: Easing::Ease,
            delay_ms: 0.0,
            iterations: 1.0,
            direction: Direction::Normal,
            fill: Fill::None,
            paused: false,
        }
    }

    /// CSS `animation-timing-function`, which runs between each pair of keyframes.
    pub fn easing(mut self, easing: Easing) -> Self {
        self.easing = easing;
        self
    }

    /// CSS `animation-delay`. A negative delay starts part-way.
    pub fn delay(mut self, delay_ms: impl Into<f64>) -> Self {
        self.delay_ms = delay(delay_ms);
        self
    }

    /// CSS `animation-iteration-count: infinite`.
    pub fn repeat(self) -> Self {
        self.times(f64::INFINITY)
    }

    /// CSS `animation-iteration-count`. A fraction ends part-way through the last run.
    pub fn times(mut self, iterations: impl Into<f64>) -> Self {
        // `max` also turns NaN into 0.
        self.iterations = iterations.into().max(0.0);
        self
    }

    /// CSS `animation-direction: reverse`.
    pub fn reverse(mut self) -> Self {
        self.direction = Direction::Reverse;
        self
    }

    /// CSS `animation-direction: alternate`, back and forth.
    pub fn alternate(mut self) -> Self {
        self.direction = Direction::Alternate;
        self
    }

    /// CSS `animation-direction: alternate-reverse`, starting at the end.
    pub fn alternate_reverse(mut self) -> Self {
        self.direction = Direction::AlternateReverse;
        self
    }

    /// CSS `animation-fill-mode`. `AnimationFill::Both` shows the first keyframe during
    /// the delay and keeps the last one.
    pub fn fill(mut self, fill: Fill) -> Self {
        self.fill = fill;
        self
    }

    /// CSS `animation-play-state`. A paused animation goes on from where it
    /// stopped once an update no longer pauses it.
    pub fn paused(mut self, paused: bool) -> Self {
        self.paused = paused;
        self
    }

    fn resolve(&self, scope: &Scope) -> Option<UiSurfaceAnimationProjection> {
        let frames = self.keyframes.frames.iter();
        let keyframes: Vec<_> = frames.filter_map(|frame| frame.resolve(scope)).collect();
        (!keyframes.is_empty()).then(|| UiSurfaceAnimationProjection {
            name: self.keyframes.name.to_string(),
            duration_ms: self.duration_ms,
            easing: self.easing,
            delay_ms: self.delay_ms,
            iterations: self.iterations,
            direction: self.direction,
            fill: self.fill,
            paused: self.paused,
            keyframes,
        })
    }
}

/// Milliseconds of at least zero.
pub(super) fn duration(ms: impl Into<f64>) -> f64 {
    delay(ms).max(0.0)
}

pub(super) fn delay(ms: impl Into<f64>) -> f64 {
    Some(ms.into()).filter(|ms| ms.is_finite()).unwrap_or(0.0)
}

/// The animations an element or one of its states sets.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct AnimationList {
    list: Option<Vec<Animation>>,
    paused: Option<bool>,
}

/// What keyframes are resolved against.
pub(super) struct Scope {
    /// The transform that the node's `bounds` already accounts for.
    pub rest: TransformList,
    /// The transform and the CSS `rotate` of the element in the state that plays them.
    pub transform: Transform,
    pub rotate: Option<f64>,
}

impl AnimationList {
    /// This list, falling back to `base` for what it leaves unset. Like the CSS
    /// shorthand, a list of its own also resets whether it is paused.
    pub(super) fn over(&self, base: &Self) -> Self {
        match &self.list {
            Some(_) => self.clone(),
            None => Self {
                list: base.list.clone(),
                paused: self.paused.or(base.paused),
            },
        }
    }

    pub(super) fn resolve(&self, scope: &Scope) -> Vec<UiSurfaceAnimationProjection> {
        let list = self.list.iter().flatten();
        list.filter_map(|animation| animation.resolve(scope))
            .map(|animation| UiSurfaceAnimationProjection {
                paused: self.paused.unwrap_or(animation.paused),
                ..animation
            })
            .collect()
    }
}

/// `animate` on elements and their states.
pub trait Animatable: Sized {
    fn animations_mut(&mut self) -> &mut AnimationList;

    /// Add an entry to the CSS `animation` list. When several change the same
    /// property, the last one wins. A state starts a list of its own, which
    /// replaces the element's while it applies.
    fn animate(mut self, animation: Animation) -> Self {
        let list = &mut self.animations_mut().list;
        list.get_or_insert_with(Vec::new).push(animation);
        self
    }

    /// CSS `animation: none`. It drops the animations added so far, and in a
    /// state also the element's.
    fn animate_none(mut self) -> Self {
        *self.animations_mut() = AnimationList {
            list: Some(Vec::new()),
            paused: None,
        };
        self
    }

    /// CSS `animation-play-state` of the whole list, such as
    /// `.hover(|s| s.animation_paused(true))`.
    fn animation_paused(mut self, paused: bool) -> Self {
        self.animations_mut().paused = Some(paused);
        self
    }
}

impl Animatable for StateStyle {
    fn animations_mut(&mut self) -> &mut AnimationList {
        &mut self.animations
    }
}

impl Animatable for Element {
    fn animations_mut(&mut self) -> &mut AnimationList {
        &mut self.placement_mut().animations
    }
}
