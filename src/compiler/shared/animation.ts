// CSS animations on a clock. `native/src/motion/animation.rs` must give the
// same results: both replay `test/fixtures/motion.json`.
import type { NativeQssAnimationTiming as Timing, NativeQssAnimationValue as Animation } from '../model/qss.js'

/** A time on the host's clock, or the time at which an animation is held. */
export interface Playback {
  /** Host time when the animation began, before its delay, in milliseconds. */
  start: number
  /** The time since the start while it is paused. */
  held?: number
}

/** The time since the start of an animation, which stands still while it is paused. */
export const elapsed = ({ start, held }: Playback, now: number): number => held ?? now - start

const iterationsOf = ({ iterations = 1 }: Timing) => iterations === 'infinite' ? Infinity : iterations

/** When an animation is over, in milliseconds since it began. */
function endOf(timing: Timing): number {
  const iterations = iterationsOf(timing)
  return Math.max(0, (timing.delayMs ?? 0) + (timing.durationMs && iterations ? timing.durationMs * iterations : 0))
}

/** Whether what an animation shows can still change. */
export const isCurrent = (timing: Timing, playback: Playback, now: number): boolean =>
  playback.held === undefined && elapsed(playback, now) < endOf(timing)

/**
 * How far an animation is through its keyframes after `time` milliseconds, from
 * 0 to 1, or undefined while it changes nothing. This is the directed progress
 * of Web Animations.
 */
export function animationProgress(timing: Timing, time: number): number | undefined {
  const { durationMs: duration, delayMs: delay = 0, direction, fill } = timing
  const iterations = iterationsOf(timing)
  const active = duration && iterations ? duration * iterations : 0
  const end = endOf(timing)
  const before = time < Math.min(Math.max(0, delay), end)
  const after = !before && time >= end
  if ((before && fill !== 'backwards' && fill !== 'both') || (after && fill !== 'forwards' && fill !== 'both'))
    return undefined
  const spent = before ? 0 : after ? Math.min(active, Math.max(0, time - delay)) : time - delay
  const overall = duration ? spent / duration : before ? 0 : iterations
  let progress = overall === Infinity ? 0 : overall % 1
  // The end of an iteration, rather than the start of one that never runs.
  if (progress === 0 && !before && spent === active && iterations !== 0) progress = 1
  const iteration = after && iterations === Infinity ? Infinity : progress === 1 ? Math.floor(overall) - 1 : Math.floor(overall)
  const reversed = direction === 'reverse'
    || (direction === 'alternate' && iteration % 2 === 1)
    || (direction === 'alternate-reverse' && (iteration + 1) % 2 === 1)
  return reversed ? 1 - progress : progress
}

/**
 * Which running animation each entry of a new list continues. As in CSS, a name
 * that appears several times is matched from the end of both lists.
 */
export function matchAnimations(running: readonly { name: string }[], next: readonly { name: string }[]): (number | undefined)[] {
  const free = running.map(({ name }) => name as string | undefined)
  return [...next].reverse().map(({ name }) => {
    const index = free.lastIndexOf(name)
    if (index < 0) return undefined
    free[index] = undefined
    return index
  }).reverse()
}

/** The states and the node itself can each list animations. */
export const animationLists = (node: { animations?: readonly Animation[], stateStyles?: Partial<Record<string, { animations?: readonly Animation[] }>> }) =>
  [node.animations, ...Object.values(node.stateStyles ?? {}).map(state => state?.animations)].filter(list => list !== undefined)

/**
 * Whether an animation changes what CSS gives a stacking context. Like
 * `will-change`, it applies for as long as the animation is listed, so paint
 * and hit order stay put when one starts or ends.
 */
export function animatesStackingContext(node: Parameters<typeof animationLists>[0]): boolean {
  return animationLists(node).flat().some(({ keyframes }) => keyframes.some(({ translate, style }) =>
    translate || style?.opacity !== undefined || style?.scale || style?.rotateDeg !== undefined || style?.filter || style?.backdropFilter))
}
