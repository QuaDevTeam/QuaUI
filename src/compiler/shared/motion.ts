import type {
  NativeQssAnimationValue as Animation,
  NativeQssFilterFunction as FilterFunction,
  NativeQssInteractivePseudoState as State,
  NativeQssKeyframeValue as Keyframe,
  NativeQssResolvedStyle as Style,
  NativeQssShadowValue as Shadow,
  NativeQssTransitionProperty as Property,
  NativeQssTransitionValue as Transition,
} from '../model/qss.js'
import type { NativeUiSurfaceNodeProjection as Node, NativeUiSurfaceRect as Rect } from '../model/surface.js'
import { formatSrgbColor, parseCssColorToSrgb } from '../qss/style/color.js'
import { animationProgress, elapsed, isCurrent, matchAnimations, type Playback } from './animation.js'
import { curveOf, solve, type Curve } from './easing.js'
import { MIN_SCALE, paintedScale, placedBox, placementBox } from './space.js'

/** What the pointer and keyboard are doing to one node. */
export interface NativeUiInteraction {
  hovered?: boolean
  pressed?: boolean
  focused?: boolean
  /** Focus should be shown, as for CSS `:focus-visible`. */
  focusVisible?: boolean
}

/**
 * The pseudo-state variant to paint. Every backend uses this precedence:
 * active, focus-visible, focus, then hover. Mirrors `quaui::motion::interaction_state`.
 */
export function nativeUiInteractionState(node: { stateStyles?: Partial<Record<State, unknown>> }, on: NativeUiInteraction): State | undefined {
  const states = node.stateStyles
  if (!states) return undefined
  if (on.pressed && states.active) return 'active'
  if (on.focusVisible && states['focus-visible']) return 'focus-visible'
  if (on.focused && states.focus) return 'focus'
  return on.hovered && states.hover ? 'hover' : undefined
}

/** The box and paint to draw for a node at one moment. */
export interface NativeUiMotionFrame {
  /** Descendants move with this box's top-left corner and `style.scale`. */
  bounds: Rect
  style: Style
  /** The node's whole opacity. It already includes `style.opacity`. */
  opacity: number
}

type Values = readonly number[]

/** One independently animated value, flattened to numbers. */
interface Channel {
  /** Transition properties that drive it besides `all`. */
  properties: readonly Property[]
  /** Whether a keyframe sets it. Absent for values that only transitions change. */
  keyed?: (keyframe: Keyframe) => boolean
  /** What `read` leaves undefined when nothing sets it. */
  initial?: Values
  /** Undefined when the value cannot be interpolated. */
  read: (frame: NativeUiMotionFrame) => Values | undefined
  write: (frame: NativeUiMotionFrame, values: Values) => void
  /** Where straight-alpha RGBA starts in the values. Colors blend premultiplied. */
  color?: number
  /** Values are pairs of a filter function's name index and amount. */
  filter?: true
}

interface Run {
  from: Values
  to: Values
  /** Host time when the delay ends, in milliseconds. */
  start: number
  duration: number
  curve: Curve
  /** The value that counts as reversing this run, and how much the run was already shortened. */
  reversal: Values
  factor: number
}

interface Track {
  kind: Node['kind']
  /** Its `bounds` is the {@link placementBox}, before `scale` and `rotate`. */
  target: NativeUiMotionFrame
  runs: Map<Channel, Run>
  animations: Playing[]
}

/** An animation that began. It stays until its node no longer lists it, so that it does not start over. */
interface Playing extends Playback {
  name: string
  spec: Animation
  curve: Curve
  channels: { channel: Channel, stops: Stop[] }[]
}

interface Stop {
  offset: number
  /** Undefined for what the node shows without the animation. */
  values?: Values
  curve: Curve
}

const color = (value: string | undefined): Values | undefined => {
  const c = value === undefined ? undefined : parseCssColorToSrgb(value)
  return c && [c.r, c.g, c.b, c.a]
}
const css = (v: Values, at = 0) => formatSrgbColor({ r: v[at], g: v[at + 1], b: v[at + 2], a: v[at + 3] })
const positive = (value: number) => Math.max(0, value)

const SIDES = ['Top', 'Right', 'Bottom', 'Left'] as const
const CORNERS = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'] as const
const NO_SHADOW = -1

function shadow(key: 'boxShadow' | 'textShadow', properties: readonly Property[]): Channel {
  return {
    properties,
    keyed: ({ style }) => !!style?.[key],
    color: 4,
    read: ({ style }) => {
      const s = style[key]
      if (!s) return [0, 0, 0, 0, 0, 0, 0, 0, NO_SHADOW]
      const rgba = color(s.color)
      return rgba && [s.offsetX, s.offsetY, s.blurRadius, s.spreadRadius, ...rgba, s.inset ? 1 : 0]
    },
    write: ({ style }, v) => {
      style[key] = { offsetX: v[0], offsetY: v[1], blurRadius: positive(v[2]), spreadRadius: v[3], color: css(v, 4), inset: v[8] === 1 } satisfies Shadow
    },
  }
}

function numeric(read: (style: Style) => number | undefined, write: (style: Style, value: number) => void, properties: readonly Property[] = [], keyed?: (style: Style) => boolean): Channel {
  return {
    properties,
    ...(keyed ? { keyed: ({ style }) => !!style && keyed(style) } : {}),
    read: ({ style }) => {
      const value = read(style)
      return value === undefined ? undefined : [value]
    },
    write: ({ style }, [value]) => write(style, value),
  }
}

const borderWidth = (style: Style, side: typeof SIDES[number]) =>
  !style.borderStyle || style.borderStyle === 'none' ? 0 : style[`border${side}Width`] ?? style.borderWidth ?? 0

const FILTERS: readonly FilterFunction['name'][] = ['blur', 'brightness', 'contrast', 'grayscale', 'hue-rotate', 'invert', 'saturate', 'sepia']
/** The amount at which a filter function changes nothing. */
const neutral = (index: number) => ['brightness', 'contrast', 'saturate'].includes(FILTERS[index]) ? 1 : 0

const box = (key: keyof Rect, properties: readonly Property[] = []): Channel => ({
  properties,
  ...(key === 'x' || key === 'y' ? { keyed: ({ translate }) => !!translate } : {}),
  read: ({ bounds }) => [bounds[key]],
  write: ({ bounds }, [value]) => { bounds[key] = key === 'width' || key === 'height' ? positive(value) : value },
})
const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 }

const CHANNELS: readonly Channel[] = [
  // The box before `scale` and `rotate`. Each edge is a channel, like the CSS
  // longhands of the DOM backend, so that turning back on one axis shortens
  // only that axis.
  box('x', ['transform', 'translate']),
  box('y', ['transform', 'translate']),
  box('width'),
  box('height'),
  {
    properties: ['transform', 'scale'],
    keyed: ({ style }) => !!style?.scale,
    read: ({ style }) => {
      const { x, y } = paintedScale(style)
      return [x, y]
    },
    write: ({ style }, [x, y]) => { style.scale = { x: Math.max(MIN_SCALE, x), y: Math.max(MIN_SCALE, y) } },
  },
  numeric(s => s.rotateDeg ?? 0, (s, v) => { s.rotateDeg = v }, ['transform', 'rotate'], s => s.rotateDeg !== undefined),
  {
    properties: ['opacity'],
    keyed: ({ style }) => style?.opacity !== undefined,
    read: frame => [frame.opacity],
    write: (frame, [value]) => { frame.opacity = Math.min(1, positive(value)) },
  },
  {
    properties: ['background-color'],
    keyed: ({ style }) => style?.backgroundColor !== undefined,
    color: 0,
    read: ({ style }) => color(style.backgroundColor ?? 'transparent'),
    write: ({ style }, v) => { style.backgroundColor = css(v) },
  },
  {
    properties: ['color'],
    keyed: ({ style }) => style?.color !== undefined,
    initial: [1, 1, 1, 1],
    color: 0,
    read: ({ style }) => color(style.color),
    write: ({ style }, v) => { style.color = css(v) },
  },
  ...SIDES.map((side): Channel => ({
    properties: ['border-color'],
    keyed: ({ style }) => (style?.[`border${side}Color`] ?? style?.borderColor) !== undefined,
    initial: [1, 1, 1, 1],
    color: 0,
    read: ({ style }) => color(style[`border${side}Color`] ?? style.borderColor ?? style.color),
    write: ({ style }, v) => { style[`border${side}Color`] = css(v) },
  })),
  shadow('boxShadow', ['box-shadow']),
  {
    properties: ['filter'],
    keyed: ({ style }) => !!style?.filter,
    filter: true,
    read: ({ style }) => (style.filter ?? []).flatMap(({ name, value }) => [FILTERS.indexOf(name), value]),
    write: ({ style }, v) => {
      style.filter = Array.from({ length: v.length / 2 }, (_, i) => {
        const name = FILTERS[v[2 * i]]
        return { name, value: name === 'hue-rotate' ? v[2 * i + 1] : positive(v[2 * i + 1]) }
      })
    },
  },
  {
    properties: ['transform-origin'],
    keyed: ({ style }) => !!style?.transformOrigin,
    read: ({ style: { transformOrigin: o } }) => o ? [o.x, o.y] : [0.5, 0.5],
    write: ({ style }, [x, y]) => { style.transformOrigin = { x, y } },
  },
  shadow('textShadow', ['text-shadow']),
  numeric(s => s.backdropFilter?.blurRadius ?? 0, (s, v) => { s.backdropFilter = { blurRadius: positive(v) } }, ['backdrop-filter'], s => !!s.backdropFilter),
  ...CORNERS.map(corner => numeric(
    s => s[`border${corner}Radius`] ?? s.borderRadius ?? 0,
    (s, v) => { s[`border${corner}Radius`] = positive(v) },
    ['border-radius'], s => (s[`border${corner}Radius`] ?? s.borderRadius) !== undefined,
  )),
  // Only `all` reaches the widths, the padding and the size of text, which belong to the layout.
  ...SIDES.map(side => numeric(s => borderWidth(s, side), (s, v) => { s[`border${side}Width`] = positive(v) })),
  numeric(s => s.fontSize, (s, v) => { s.fontSize = positive(v) }),
  numeric(s => s.lineHeight, (s, v) => { s.lineHeight = positive(v) }),
  numeric(s => s.letterSpacing ?? 0, (s, v) => { s.letterSpacing = v }, ['letter-spacing'], s => s.letterSpacing !== undefined),
  ...(['top', 'right', 'bottom', 'left'] as const).map(side => numeric(
    s => s.padding?.[side] ?? 0,
    (s, v) => { s.padding = { ...NO_INSETS, ...s.padding, [side]: positive(v) } },
  )),
  ...(['x', 'y'] as const).map(axis => numeric(
    s => s.backgroundPosition?.[axis] ?? 0,
    (s, v) => { s.backgroundPosition = { x: 0, y: 0, ...s.backgroundPosition, [axis]: v } },
    ['background-position'], s => !!s.backgroundPosition,
  )),
  {
    properties: ['object-position'],
    keyed: ({ style }) => !!style?.objectPosition,
    initial: [0.5, 0.5],
    read: ({ style: { objectPosition: p } }) => p && [p.x, p.y],
    write: ({ style }, [x, y]) => { style.objectPosition = { x, y } },
  },
]

const same = (a: Values | undefined, b: Values | undefined) =>
  a === b || (!!a && !!b && a.length === b.length && a.every((value, i) => value === b[i]))

/**
 * Values CSS cannot interpolate swap at once: an outer with an inset shadow,
 * and filters whose functions differ. A shadow fades from none, and a filter
 * from any list its functions start with.
 */
function blendable(channel: Channel, a: Values, b: Values): boolean {
  if (channel.filter)
    return a.every((value, i) => i % 2 === 1 || b[i] === undefined || value === b[i])
  return channel.color !== 4 || a[8] === b[8] || a[8] === NO_SHADOW || b[8] === NO_SHADOW
}

function mix(channel: Channel, from: Values, to: Values, t: number): Values {
  if (channel.filter) {
    // The shorter list gains the missing functions at amounts that change nothing.
    return (from.length > to.length ? from : to).map((index, i, functions) => {
      if (i % 2 === 0) return index
      const a = from[i] ?? neutral(functions[i - 1])
      return a + ((to[i] ?? neutral(functions[i - 1])) - a) * t
    })
  }
  const out = from.map((value, i) => value + (to[i] - value) * t)
  if (channel.color !== undefined) {
    const alpha = channel.color + 3
    for (let i = channel.color; i < alpha; i++)
      out[i] = out[alpha] > 0 ? (from[i] * from[alpha] * (1 - t) + to[i] * to[alpha] * t) / out[alpha] : 0
    if (channel.color === 4) out[8] = Math.max(from[8], to[8])
  }
  return out
}

/** How far a run is from its start to its target. Nothing moves during the delay, not even a step at the start. */
const progress = (run: Run, now: number) =>
  now < run.start ? 0 : solve(run.curve, run.duration > 0 ? Math.min(1, (now - run.start) / run.duration) : 1)
const finished = (run: Run, now: number) => now >= run.start + run.duration

/** Hosts read one uniform value when the four sides or corners agree. */
function collapse(style: Style) {
  const merge = <K extends 'borderWidth' | 'borderColor' | 'borderRadius'>(base: K, keys: readonly (keyof Style)[]) => {
    const first = style[keys[0]]
    if (first === undefined || !keys.every(key => style[key] === first)) return
    for (const key of keys) delete style[key]
    style[base] = first as Style[K]
  }
  merge('borderWidth', SIDES.map(side => `border${side}Width` as const))
  merge('borderColor', SIDES.map(side => `border${side}Color` as const))
  merge('borderRadius', CORNERS.map(corner => `border${corner}Radius` as const))
}

function resting(node: Node, state: State | undefined): NativeUiMotionFrame {
  const variant = state && node.stateStyles?.[state]
  const style = variant?.style ?? node.style ?? {}
  return { bounds: variant?.bounds ?? node.bounds, style, opacity: (node.opacity ?? 1) * (style.opacity ?? 1) }
}

/** The target, or what its transitions and then the animations over them show. Its `bounds` is still the placement box. */
function render({ target, runs }: Track, now: number, animations: readonly Playing[] = []): NativeUiMotionFrame {
  let frame: NativeUiMotionFrame | undefined
  const copy = () => frame ??= { bounds: { ...target.bounds }, style: { ...target.style }, opacity: target.opacity }
  for (const [channel, run] of runs) {
    if (!finished(run, now)) channel.write(copy(), mix(channel, run.from, run.to, progress(run, now)))
  }
  // As in CSS, a later animation of the list wins over an earlier one.
  for (const playing of animations) {
    const at = animationProgress(playing.spec, elapsed(playing, now))
    if (at !== undefined) animate(playing, copy(), at)
  }
  if (frame) collapse(frame.style)
  return frame ?? target
}

function animate({ channels, curve }: Playing, frame: NativeUiMotionFrame, at: number) {
  for (const { channel, stops } of channels) {
    // Without a first or last keyframe, a property starts or ends at what the node shows anyway.
    let from: Stop = { offset: 0, curve }, to: Stop = { offset: 1, curve }
    for (const stop of stops) {
      if (stop.offset <= at && stop.offset < 1) { from = stop; continue }
      to = stop
      break
    }
    const under = channel.read(frame) ?? channel.initial
    const a = from.values ?? under, b = to.values ?? under
    if (!a || !b) continue
    const t = solve(from.curve, (at - from.offset) / (to.offset - from.offset))
    channel.write(frame, blendable(channel, a, b) ? mix(channel, a, b, t) : t < 0.5 ? a : b)
  }
}

/** Line an animation's keyframes up by channel, in the numbers the channels blend. */
function channelsOf(spec: Animation, node: Node): Playing['channels'] {
  const rest = placementBox(node.bounds, node.style)
  const along = ([px, ofWidth, ofHeight]: readonly number[]) => px + ofWidth * rest.width + ofHeight * rest.height
  const frames = spec.keyframes.map((keyframe) => {
    const { translate, style = {} } = keyframe
    const bounds = translate ? { ...rest, x: rest.x + along(translate.x), y: rest.y + along(translate.y) } : rest
    return { keyframe, frame: { bounds, style, opacity: (node.opacity ?? 1) * (style.opacity ?? 1) }, curve: curveOf(keyframe.easing ?? spec.easing) }
  })
  return CHANNELS.flatMap((channel) => {
    const stops = frames.flatMap(({ keyframe, frame, curve }): Stop[] => {
      const values = channel.keyed?.(keyframe) ? channel.read(frame) : undefined
      return values ? [{ offset: keyframe.offset, values: channel.color === 4 ? visibleShadow(values) : values, curve }] : []
    })
    return stops.length ? [{ channel, stops }] : []
  })
}

/** Keyframes spell `none` as a shadow that shows nothing, which fades to either kind of shadow. */
const visibleShadow = (v: Values): Values => v.slice(0, 4).some(value => value !== 0) || v[7] !== 0 ? v : [0, 0, 0, 0, 0, 0, 0, 0, NO_SHADOW]

/** Start, continue, pause or drop animations so that a track runs the ones its node lists now. */
function play(running: readonly Playing[], next: readonly Animation[], node: Node, now: number): Playing[] {
  const matches = matchAnimations(running, next)
  return next.map((spec, index) => {
    const match = matches[index]
    const previous: Playback = match === undefined ? { start: now } : running[match]
    const time = elapsed(previous, now)
    return {
      name: spec.name, spec, curve: curveOf(spec.easing), channels: channelsOf(spec, node),
      start: previous.held === undefined ? previous.start : now - time,
      ...(spec.paused ? { held: time } : {}),
    }
  })
}

function retarget(track: Track, target: NativeUiMotionFrame, transitions: readonly Transition[], now: number) {
  const shown = render(track, now)
  // As in CSS, a property starts no transition while an animation sets it.
  const animated = new Set(track.animations.flatMap(playing =>
    animationProgress(playing.spec, elapsed(playing, now)) === undefined ? [] : playing.channels.map(({ channel }) => channel)))
  for (const channel of CHANNELS) {
    let run = track.runs.get(channel)
    if (run && finished(run, now)) {
      track.runs.delete(channel)
      run = undefined
    }
    const to = channel.read(target)
    if (same(to, channel.read(track.target))) continue
    track.runs.delete(channel)
    if (animated.has(channel)) continue
    const from = channel.read(shown)
    // As in CSS, the last matching entry of the list applies.
    const transition = [...transitions].reverse().find(t => t.property === 'all' || channel.properties.includes(t.property))
    const delay = transition?.delayMs ?? 0
    if (!transition || !from || !to || transition.durationMs + delay <= 0 || same(from, to) || !blendable(channel, from, to))
      continue
    // Turning back mid-way takes only as long as the part already covered.
    const reversing = run && same(run.reversal, to) ? run : undefined
    const factor = reversing
      ? Math.min(1, Math.abs(progress(reversing, now) * reversing.factor + 1 - reversing.factor))
      : 1
    track.runs.set(channel, {
      from, to, factor,
      start: now + (delay < 0 ? delay * factor : delay),
      duration: transition.durationMs * factor,
      curve: curveOf(transition.easing),
      reversal: reversing ? reversing.to : from,
    })
  }
  track.target = target
}

function moving({ runs, animations }: Track, now: number): boolean {
  for (const run of runs.values()) {
    if (!finished(run, now)) return true
  }
  return animations.some(playing => isCurrent(playing.spec, playing, now))
}

/**
 * Runs `transition` and `animation` for hosts that paint surfaces themselves.
 * The browser runs them for the DOM backend. Mirrors `quaui::motion::Motion`.
 *
 * The host owns the clock: call {@link update} whenever it commits a surface or
 * the interaction changes, paint {@link frame}, and request another frame while
 * {@link isActive}. Times are milliseconds on any monotonic clock.
 */
export class SurfaceMotion {
  private tracks = new Map<string, Track>()
  private states = new Map<string, State>()

  /**
   * Adopt a surface and the interaction with it. A node that was already shown
   * starts the transitions its new style lists. New, hidden and replaced nodes
   * appear in their final state. An animation begins when a visible node first
   * lists its name, and goes on until the node no longer does.
   *
   * Returns whether any node entered or left an interaction state and so looks
   * different.
   */
  update(root: Node | undefined, now: number, interaction?: (node: Node) => NativeUiInteraction | undefined): boolean {
    const tracks = new Map<string, Track>()
    const previous = this.states
    this.states = new Map()
    const visit = (node: Node) => {
      if (!node.visible) return
      const on = node.stateStyles && interaction?.(node)
      const state = on && nativeUiInteractionState(node, on)
      if (state) this.states.set(node.id, state)
      const animations = (state && node.stateStyles?.[state]?.animations) ?? node.animations ?? []
      if ((node.transitions?.length || animations.length) && !tracks.has(node.id)) {
        const rest = resting(node, state)
        const target = { ...rest, bounds: placementBox(rest.bounds, rest.style) }
        let track = this.tracks.get(node.id)
        if (track?.kind === node.kind) retarget(track, target, node.transitions ?? [], now)
        else track = { kind: node.kind, target, runs: new Map(), animations: [] }
        track.animations = play(track.animations, animations, node, now)
        tracks.set(node.id, track)
      }
      node.children?.forEach(visit)
    }
    if (root) visit(root)
    this.tracks = tracks
    return this.states.size !== previous.size || [...this.states].some(([id, state]) => previous.get(id) !== state)
  }

  /** What to paint for a node of the surface last passed to {@link update}. */
  frame(node: Node, now: number): NativeUiMotionFrame {
    const track = this.tracks.get(node.id)
    const frame = track && (track.runs.size || track.animations.length) ? render(track, now, track.animations) : undefined
    if (!frame || frame === track!.target) return resting(node, this.states.get(node.id))
    return { ...frame, bounds: placedBox(frame.bounds, frame.style) }
  }

  /** The nodes that change with time. A retained host repaints only these. */
  running(now: number): string[] {
    return [...this.tracks].filter(([, track]) => moving(track, now)).map(([id]) => id)
  }

  /** Whether another frame is needed after the one painted at `now`. */
  isActive(now: number): boolean {
    for (const track of this.tracks.values()) {
      if (moving(track, now)) return true
    }
    return false
  }

  /**
   * Whether every node is painted in its authored style at `now`: none is
   * moving, in an interaction state, or held by a paused or finished animation.
   * A host can then paint without this.
   */
  atRest(now: number): boolean {
    return !this.states.size && !this.isActive(now) && ![...this.tracks.values()].some(({ animations }) =>
      animations.some(playing => animationProgress(playing.spec, elapsed(playing, now)) !== undefined))
  }

  /** Forget what was shown, so the next surface appears without transitions. */
  reset(): void {
    this.tracks.clear()
    this.states.clear()
  }
}
