// CSS animations of a surface node, run by the browser through Web Animations.
import type { NativeQssAnimationValue as Spec } from '../compiler/model/qss.js'
import type { NativeUiSurfaceNodeProjection as Node, NativeUiSurfaceRect as Rect } from '../compiler/model/surface.js'
import { matchAnimations } from '../compiler/shared/animation.js'
import { placementBox } from '../compiler/shared/space.js'
import { applyQuiStyle } from './style.js'

/** An animation the element was given. It is kept after it ends, so that it does not start over. */
export interface RunningAnimation {
  name: string
  key: string
  paused: boolean
  /** It sets `translate`, which `left` and `top` also move. */
  moves: boolean
  animation: Animation
}

const SIDES = ['Top', 'Right', 'Bottom', 'Left'] as const
const CORNERS = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'] as const

/** Values that leave what is under them unchanged when they are added to it. */
const NEUTRAL: Record<string, string> = {
  backdropFilter: 'none',
  backgroundColor: 'transparent',
  backgroundPosition: '0px 0px',
  boxShadow: 'none',
  color: 'transparent',
  filter: 'none',
  letterSpacing: '0px',
  objectPosition: '0px 0px',
  opacity: '0',
  rotate: '0deg',
  scale: '1 1',
  textShadow: 'none',
  transformOrigin: '0px 0px',
  translate: '0px 0px',
  ...Object.fromEntries(SIDES.map(side => [`border${side}Color`, 'transparent'])),
  ...Object.fromEntries(CORNERS.map(corner => [`border${corner}Radius`, '0px'])),
}

/** Where the element of a node is now, and what its opacity is multiplied by. */
export interface AnimatedBox { node: Node, bounds: Rect, opacity: number }

function keyframesOf(spec: Spec, { node, bounds, opacity }: AnimatedBox): Keyframe[] {
  const rest = placementBox(node.bounds, node.style)
  const along = ([px, ofWidth, ofHeight]: readonly number[]) => px + ofWidth * rest.width + ofHeight * rest.height
  const frames = spec.keyframes.map(({ offset, easing, translate, style = {} }) => {
    const css: Partial<CSSStyleDeclaration> = {}
    applyQuiStyle(css, style)
    delete css.objectFit
    const values = css as Record<string, string>
    for (const side of SIDES) {
      if (values.borderColor) values[`border${side}Color`] ??= values.borderColor
    }
    for (const corner of CORNERS) {
      if (values.borderRadius) values[`border${corner}Radius`] ??= values.borderRadius
    }
    delete values.borderColor
    delete values.borderRadius
    if (style.opacity !== undefined) values.opacity = String(style.opacity * opacity)
    if (style.rotateDeg !== undefined) values.rotate = `${style.rotateDeg}deg`
    if (style.transformOrigin) values.transformOrigin = `${style.transformOrigin.x * 100}% ${style.transformOrigin.y * 100}%`
    for (const key of ['boxShadow', 'textShadow'] as const) {
      const shadow = style[key]
      // `none` fades to an inset shadow as well as to an outer one.
      if (shadow?.color === 'transparent' && !shadow.offsetX && !shadow.offsetY && !shadow.blurRadius && !shadow.spreadRadius)
        values[key] = 'none'
    }
    if (translate)
      values.translate = `${rest.x + along(translate.x) - bounds.x}px ${rest.y + along(translate.y) - bounds.y}px`
    return { ...values, offset, easing: easing ?? spec.easing } as Keyframe
  })
  // Web Animations would leave a property without a first keyframe linear up to its next one.
  const first = frames.filter(({ offset }) => offset === 0)
  const missing = Object.keys(NEUTRAL).filter(key => frames.some(frame => key in frame) && !first.some(frame => key in frame))
  return missing.length
    ? [{ ...Object.fromEntries(missing.map(key => [key, NEUTRAL[key]])), offset: 0, easing: spec.easing, composite: 'add' }, ...frames]
    : frames
}

/**
 * Start, continue, pause or cancel animations so that the element runs the
 * ones its node lists now. An entry that keeps its name goes on, as in CSS.
 */
export function syncAnimations(element: HTMLElement, running: readonly RunningAnimation[], next: readonly Spec[], box: AnimatedBox): RunningAnimation[] {
  if ((!running.length && !next.length) || !element.animate) return []
  const matches = matchAnimations(running, next)
  running.forEach(({ animation }, index) => {
    if (!matches.includes(index)) animation.cancel()
  })
  // Later animations win in the order they were created, so the ones after a
  // new or a moved entry have to be created again.
  let kept = -1
  return next.map((spec, index) => {
    const match = matches[index]
    const previous = match === undefined ? undefined : running[match]
    const keyframes = keyframesOf(spec, box)
    const timing: KeyframeEffectOptions = {
      duration: spec.durationMs,
      delay: spec.delayMs ?? 0,
      iterations: spec.iterations === 'infinite' ? Infinity : spec.iterations ?? 1,
      direction: spec.direction ?? 'normal',
      fill: spec.fill ?? 'none',
    }
    const key = JSON.stringify([keyframes, spec.durationMs, spec.delayMs, spec.iterations, spec.direction, spec.fill])
    const paused = !!spec.paused
    const moves = spec.keyframes.some(({ translate }) => translate)
    if (previous && match! > kept) {
      kept = match!
      const { animation } = previous
      if (previous.key !== key) {
        const effect = animation.effect as KeyframeEffect
        effect.setKeyframes(keyframes)
        effect.updateTiming(timing as OptionalEffectTiming)
      }
      if (previous.paused !== paused) {
        if (paused) animation.pause()
        else resume(animation)
      }
      return { name: spec.name, key, paused, moves, animation }
    }
    kept = Infinity
    const animation = element.animate(keyframes, timing)
    // A finished animation that fills is kept even while a later one covers it.
    animation.persist?.()
    if (previous) {
      const { startTime, currentTime } = previous.animation
      previous.animation.cancel()
      if (startTime !== null && !previous.paused) animation.startTime = startTime
      else if (currentTime !== null) animation.currentTime = currentTime
    }
    if (paused) animation.pause()
    return { name: spec.name, key, paused, moves, animation }
  })
}

/** `play()` would start a finished animation over. */
function resume(animation: Animation) {
  const now = animation.timeline?.currentTime, { currentTime } = animation
  if (typeof now === 'number' && typeof currentTime === 'number') animation.startTime = now - currentTime
  else animation.play()
}

/**
 * Whether an animation places the element now, in place of a transition. One
 * that only begins after a delay adds to a transition that still runs by then.
 */
export const movesElement = (running: readonly RunningAnimation[]): boolean =>
  running.some(({ moves, animation }) => moves && typeof animation.effect?.getComputedTiming().progress === 'number')
