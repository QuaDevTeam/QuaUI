//! CSS animations on a clock. `src/compiler/shared/animation.ts` must give the
//! same results: both replay `test/fixtures/motion.json`.
use super::{ease, Channel, Easing, Values, NO_SHADOW};
use crate::space::placement_box;
use crate::{
    UiSurfaceAnimationDirection as Direction, UiSurfaceAnimationFill as Fill,
    UiSurfaceAnimationProjection as Animation, UiSurfaceKeyframeProjection as Keyframe,
    UiSurfaceNodeProjection as Node, UiSurfaceNodeRect as Rect, UiSurfaceResolvedStyle as Style,
};

/// An animation that began. It stays until its node no longer lists it, so
/// that it does not start over.
#[derive(Clone, Debug)]
pub(super) struct Playing {
    spec: Animation,
    /// Host time when it began, before its delay, in milliseconds.
    start: f64,
    /// The time since the start while it is paused.
    held: Option<f64>,
    /// What the channels were worked out for, besides `spec`.
    rest: Rect,
    opacity: f32,
    channels: Vec<(Channel, Vec<Stop>)>,
}

#[derive(Clone, Copy, Debug)]
struct Stop {
    offset: f64,
    /// `None` for what the node shows without the animation.
    values: Option<Values>,
    easing: Easing,
}

impl Playing {
    /// The time since the start, which stands still while it is paused.
    fn elapsed(&self, now: f64) -> f64 {
        self.held.unwrap_or(now - self.start)
    }

    /// Whether what it shows can still change.
    pub fn is_current(&self, now: f64) -> bool {
        self.held.is_none() && self.elapsed(now) < end_of(&self.spec)
    }

    /// Whether it sets its properties now, even if it is paused or finished.
    pub fn in_effect(&self, now: f64) -> bool {
        progress(&self.spec, self.elapsed(now)).is_some()
    }

    pub fn channels(&self) -> impl Iterator<Item = Channel> + '_ {
        self.channels.iter().map(|(channel, _)| *channel)
    }

    /// Lay what it shows over the box, paint and opacity of its node.
    pub fn apply(&self, now: f64, layout: &mut Rect, style: &mut Style, opacity: &mut f64) {
        let Some(at) = progress(&self.spec, self.elapsed(now)) else {
            return;
        };
        for (channel, stops) in &self.channels {
            // Without a first or last keyframe, a property starts or ends at
            // what the node shows anyway.
            let implied = |offset| Stop {
                offset,
                values: None,
                easing: self.spec.easing,
            };
            let passed = stops
                .iter()
                .take_while(|stop| stop.offset <= at && stop.offset < 1.0)
                .count();
            let from = passed.checked_sub(1).map_or(implied(0.0), |i| stops[i]);
            let to = stops.get(passed).copied().unwrap_or(implied(1.0));
            let under = channel
                .read(*layout, style, *opacity)
                .or_else(|| channel.initial());
            let (Some(a), Some(b)) = (from.values.or(under), to.values.or(under)) else {
                continue;
            };
            let t = ease(from.easing, (at - from.offset) / (to.offset - from.offset));
            let values = if channel.blendable(&a, &b) {
                channel.mix(&a, &b, t)
            } else if t < 0.5 {
                a
            } else {
                b
            };
            channel.write(layout, style, opacity, &values);
        }
    }
}

/// When an animation is over, in milliseconds since it began.
fn end_of(spec: &Animation) -> f64 {
    (spec.delay_ms + active_time(spec)).max(0.0)
}

fn active_time(spec: &Animation) -> f64 {
    if spec.duration_ms > 0.0 && spec.iterations > 0.0 {
        spec.duration_ms * spec.iterations
    } else {
        0.0
    }
}

/// How far an animation is through its keyframes after `time` milliseconds,
/// from 0 to 1, or `None` while it changes nothing. This is the directed
/// progress of Web Animations.
fn progress(spec: &Animation, time: f64) -> Option<f64> {
    let (active, end) = (active_time(spec), end_of(spec));
    let before = time < spec.delay_ms.max(0.0).min(end);
    let after = !before && time >= end;
    if (before && !matches!(spec.fill, Fill::Backwards | Fill::Both))
        || (after && !matches!(spec.fill, Fill::Forwards | Fill::Both))
    {
        return None;
    }
    let spent = if before {
        0.0
    } else if after {
        (time - spec.delay_ms).max(0.0).min(active)
    } else {
        time - spec.delay_ms
    };
    let overall = if spec.duration_ms > 0.0 {
        spent / spec.duration_ms
    } else if before {
        0.0
    } else {
        spec.iterations
    };
    let mut progress = if overall.is_infinite() {
        0.0
    } else {
        overall % 1.0
    };
    // The end of an iteration, rather than the start of one that never runs.
    if progress == 0.0 && !before && spent == active && spec.iterations != 0.0 {
        progress = 1.0;
    }
    let iteration = if after && spec.iterations.is_infinite() {
        f64::INFINITY
    } else if progress == 1.0 {
        overall.floor() - 1.0
    } else {
        overall.floor()
    };
    let reversed = match spec.direction {
        Direction::Normal => false,
        Direction::Reverse => true,
        Direction::Alternate => iteration % 2.0 == 1.0,
        Direction::AlternateReverse => (iteration + 1.0) % 2.0 == 1.0,
    };
    Some(if reversed { 1.0 - progress } else { progress })
}

/// Start, continue, pause or drop animations so that a node runs the ones it
/// lists now. As in CSS, a name that appears several times is matched from the
/// end of both lists.
pub(super) fn play(
    running: Vec<Playing>,
    next: &[Animation],
    node: &Node,
    now: f64,
) -> Vec<Playing> {
    let rest = placement_box(node.bounds, &node.style);
    let mut running: Vec<Option<Playing>> = running.into_iter().map(Some).collect();
    let mut playing: Vec<Playing> = next
        .iter()
        .rev()
        .map(|spec| {
            let previous = running
                .iter_mut()
                .rfind(|slot| slot.as_ref().is_some_and(|p| p.spec.name == spec.name))
                .and_then(Option::take);
            let time = previous.as_ref().map_or(0.0, |p| p.elapsed(now));
            let start = match &previous {
                Some(p) if p.held.is_none() => p.start,
                _ => now - time,
            };
            let held = spec.paused.then_some(time);
            match previous {
                // A host may update for every frame it paints.
                Some(p) if p.rest == rest && p.opacity == node.opacity && p.spec == *spec => {
                    Playing { start, held, ..p }
                }
                _ => Playing {
                    channels: channels_of(spec, rest, node.opacity),
                    spec: spec.clone(),
                    start,
                    held,
                    rest,
                    opacity: node.opacity,
                },
            }
        })
        .collect();
    playing.reverse();
    playing
}

/// Line an animation's keyframes up by channel, in the numbers the channels blend.
fn channels_of(spec: &Animation, rest: Rect, opacity: f32) -> Vec<(Channel, Vec<Stop>)> {
    let along =
        |[px, of_width, of_height]: [f64; 3]| px + of_width * rest.width + of_height * rest.height;
    super::CHANNELS
        .into_iter()
        .filter_map(|channel| {
            let stops: Vec<Stop> = spec
                .keyframes
                .iter()
                .filter(|keyframe| channel.keyed(keyframe))
                .filter_map(|keyframe| {
                    let layout = keyframe.translate.map_or(rest, |by| Rect {
                        x: rest.x + along(by.x),
                        y: rest.y + along(by.y),
                        ..rest
                    });
                    let opacity =
                        f64::from(opacity) * f64::from(keyframe.style.opacity.unwrap_or(1.0));
                    let values = channel.read(layout, &keyframe.style, opacity)?;
                    Some(Stop {
                        offset: keyframe.offset,
                        values: Some(if channel.color_at() == Some(4) {
                            visible_shadow(values)
                        } else {
                            values
                        }),
                        easing: keyframe.easing.unwrap_or(spec.easing),
                    })
                })
                .collect();
            (!stops.is_empty()).then_some((channel, stops))
        })
        .collect()
}

/// Keyframes spell `none` as a shadow that shows nothing, which fades to
/// either kind of shadow.
fn visible_shadow(values: Values) -> Values {
    if values[..4].iter().any(|v| *v != 0.0) || values[7] != 0.0 {
        return values;
    }
    let mut none = [0.0; 9];
    none[8] = NO_SHADOW;
    none
}

/// The states and the node itself can each list animations.
pub(crate) fn listed(node: &Node) -> impl Iterator<Item = &Animation> {
    let states = node
        .state_styles
        .values()
        .filter_map(|s| s.animations.as_ref());
    node.animations.iter().chain(states.flatten())
}

fn keyframes(node: &Node) -> impl Iterator<Item = &Keyframe> {
    listed(node).flat_map(|animation| &animation.keyframes)
}

/// Whether an animation changes what CSS gives a stacking context. Like
/// `will-change`, it applies for as long as the animation is listed, so paint
/// and hit order stay put when one starts or ends.
pub(crate) fn animates_stacking_context(node: &Node) -> bool {
    keyframes(node).any(
        |Keyframe {
             translate, style, ..
         }| {
            translate.is_some()
                || style.opacity.is_some()
                || style.scale.is_some()
                || style.rotate_deg.is_some()
                || style.filter.is_some()
                || style.backdrop_filter.is_some()
        },
    )
}

/// Whether an animation can paint outside the box, shadows and filters of the
/// node's own styles.
pub(crate) fn animates_ink(node: &Node) -> bool {
    keyframes(node).any(
        |Keyframe {
             translate, style, ..
         }| {
            translate.is_some()
                || style.scale.is_some()
                || style.rotate_deg.is_some()
                || style.transform_origin.is_some()
                || style.box_shadow.is_some()
                || style.text_shadow.is_some()
                || style.filter.is_some()
                || style.letter_spacing.is_some()
        },
    )
}

/// Whether an animation moves, scales or turns the node's box.
pub(crate) fn animates_box(node: &Node) -> bool {
    keyframes(node).any(
        |Keyframe {
             translate, style, ..
         }| {
            translate.is_some()
                || style.scale.is_some()
                || style.rotate_deg.is_some()
                || style.transform_origin.is_some()
        },
    )
}
