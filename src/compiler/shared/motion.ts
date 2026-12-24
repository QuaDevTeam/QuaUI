import type {
  NativeQssFilterFunction as FilterFunction,
  NativeQssInteractivePseudoState as State,
  NativeQssResolvedStyle as Style,
  NativeQssShadowValue as Shadow,
  NativeQssTransitionEasing as Easing,
  NativeQssTransitionProperty as Property,
  NativeQssTransitionValue as Transition,
} from '../model/qss.js'
import type { NativeUiSurfaceNodeProjection as Node, NativeUiSurfaceRect as Rect } from '../model/surface.js'
import { formatSrgbColor, parseCssColorToSrgb } from '../qss/style/color.js'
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

function numeric(read: (style: Style) => number | undefined, write: (style: Style, value: number) => void, properties: readonly Property[] = []): Channel {
  return {
    properties,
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
    read: ({ style }) => {
      const { x, y } = paintedScale(style)
      return [x, y]
    },
    write: ({ style }, [x, y]) => { style.scale = { x: Math.max(MIN_SCALE, x), y: Math.max(MIN_SCALE, y) } },
  },
  numeric(s => s.rotateDeg ?? 0, (s, v) => { s.rotateDeg = v }, ['transform', 'rotate']),
  {
    properties: ['opacity'],
    read: frame => [frame.opacity],
    write: (frame, [value]) => { frame.opacity = Math.min(1, positive(value)) },
  },
  {
    properties: ['background-color'],
    color: 0,
    read: ({ style }) => color(style.backgroundColor ?? 'transparent'),
    write: ({ style }, v) => { style.backgroundColor = css(v) },
  },
  {
    properties: ['color'],
    color: 0,
    read: ({ style }) => color(style.color),
    write: ({ style }, v) => { style.color = css(v) },
  },
  ...SIDES.map((side): Channel => ({
    properties: ['border-color'],
    color: 0,
    read: ({ style }) => color(style[`border${side}Color`] ?? style.borderColor ?? style.color),
    write: ({ style }, v) => { style[`border${side}Color`] = css(v) },
  })),
  shadow('boxShadow', ['box-shadow']),
  {
    properties: ['filter'],
    filter: true,
    read: ({ style }) => (style.filter ?? []).flatMap(({ name, value }) => [FILTERS.indexOf(name), value]),
    write: ({ style }, v) => {
      style.filter = Array.from({ length: v.length / 2 }, (_, i) => {
        const name = FILTERS[v[2 * i]]
        return { name, value: name === 'hue-rotate' ? v[2 * i + 1] : positive(v[2 * i + 1]) }
      })
    },
  },
  // Only `all` reaches the values below. They have no transition property of their own yet.
  {
    properties: [],
    read: ({ style: { transformOrigin: o } }) => o ? [o.x, o.y] : [0.5, 0.5],
    write: ({ style }, [x, y]) => { style.transformOrigin = { x, y } },
  },
  shadow('textShadow', []),
  numeric(s => s.backdropFilter?.blurRadius ?? 0, (s, v) => { s.backdropFilter = { blurRadius: positive(v) } }),
  ...CORNERS.map(corner => numeric(
    s => s[`border${corner}Radius`] ?? s.borderRadius ?? 0,
    (s, v) => { s[`border${corner}Radius`] = positive(v) },
  )),
  ...SIDES.map(side => numeric(s => borderWidth(s, side), (s, v) => { s[`border${side}Width`] = positive(v) })),
  numeric(s => s.fontSize, (s, v) => { s.fontSize = positive(v) }),
  numeric(s => s.lineHeight, (s, v) => { s.lineHeight = positive(v) }),
  numeric(s => s.letterSpacing ?? 0, (s, v) => { s.letterSpacing = v }),
  ...(['top', 'right', 'bottom', 'left'] as const).map(side => numeric(
    s => s.padding?.[side] ?? 0,
    (s, v) => { s.padding = { ...NO_INSETS, ...s.padding, [side]: positive(v) } },
  )),
  ...(['x', 'y'] as const).map(axis => numeric(
    s => s.backgroundPosition?.[axis] ?? 0,
    (s, v) => { s.backgroundPosition = { x: 0, y: 0, ...s.backgroundPosition, [axis]: v } },
  )),
  {
    properties: [],
    read: ({ style: { objectPosition: p } }) => p && [p.x, p.y],
    write: ({ style }, [x, y]) => { style.objectPosition = { x, y } },
  },
]

/** `cubic-bezier` control points, or undefined for `linear`. */
type Curve = readonly [number, number, number, number] | undefined

const CURVES: Record<string, Curve> = {
  'linear': undefined,
  'ease': [0.25, 0.1, 0.25, 1],
  'ease-in': [0.42, 0, 1, 1],
  'ease-out': [0, 0, 0.58, 1],
  'ease-in-out': [0.42, 0, 0.58, 1],
}

function curveOf(easing: Easing): Curve {
  if (Object.hasOwn(CURVES, easing)) return CURVES[easing]
  const points = easing.slice(easing.indexOf('(') + 1, -1).split(',').map(Number)
  return [points[0], points[1], points[2], points[3]]
}

/** The output of a CSS timing function for an input progress in `0..=1`. */
export function easeTransition(easing: Easing, progress: number): number {
  return solve(curveOf(easing), progress)
}

function solve(curve: Curve, x: number): number {
  if (x <= 0) return 0
  if (x >= 1) return 1
  if (!curve) return x
  const [x1, y1, x2, y2] = curve
  const at = (a: number, b: number, t: number) => ((1 - 3 * b + 3 * a) * t + 3 * b - 6 * a) * t * t + 3 * a * t
  // x is monotonic because its control points lie in the unit interval.
  let low = 0, high = 1
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2
    if (at(x1, x2, middle) < x) low = middle
    else high = middle
  }
  return at(y1, y2, (low + high) / 2)
}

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

function mix(channel: Channel, { from, to }: Run, t: number): Values {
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

const progress = (run: Run, now: number) =>
  now < run.start ? 0 : run.duration > 0 ? Math.min(1, (now - run.start) / run.duration) : 1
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

/** The target, or a frame in mid-transition. Its `bounds` is still the placement box. */
function render({ target, runs }: Track, now: number): NativeUiMotionFrame {
  let frame: NativeUiMotionFrame | undefined
  for (const [channel, run] of runs) {
    if (finished(run, now)) continue
    frame ??= { bounds: { ...target.bounds }, style: { ...target.style }, opacity: target.opacity }
    channel.write(frame, mix(channel, run, solve(run.curve, progress(run, now))))
  }
  if (frame) collapse(frame.style)
  return frame ?? target
}

function retarget(track: Track, target: NativeUiMotionFrame, transitions: readonly Transition[], now: number) {
  const shown = render(track, now)
  for (const channel of CHANNELS) {
    let run = track.runs.get(channel)
    if (run && finished(run, now)) {
      track.runs.delete(channel)
      run = undefined
    }
    const to = channel.read(target)
    if (same(to, channel.read(track.target))) continue
    track.runs.delete(channel)
    const from = channel.read(shown)
    // As in CSS, the last matching entry of the list applies.
    const transition = [...transitions].reverse().find(t => t.property === 'all' || channel.properties.includes(t.property))
    const delay = transition?.delayMs ?? 0
    if (!transition || !from || !to || transition.durationMs + delay <= 0 || same(from, to) || !blendable(channel, from, to))
      continue
    // Turning back mid-way takes only as long as the part already covered.
    const reversing = run && same(run.reversal, to) ? run : undefined
    const factor = reversing
      ? Math.min(1, Math.abs(solve(reversing.curve, progress(reversing, now)) * reversing.factor + 1 - reversing.factor))
      : 1
    track.runs.set(channel, {
      from, to, factor,
      start: now + delay,
      duration: transition.durationMs * factor,
      curve: curveOf(transition.easing),
      reversal: reversing ? reversing.to : from,
    })
  }
  track.target = target
}

/**
 * Runs `transition` for hosts that paint surfaces themselves. The browser runs
 * them for the DOM backend. Mirrors `quaui::motion::Motion`.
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
   * appear in their final state.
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
      if (node.transitions?.length && !tracks.has(node.id)) {
        const rest = resting(node, state)
        const target = { ...rest, bounds: placementBox(rest.bounds, rest.style) }
        let track = this.tracks.get(node.id)
        if (track?.kind === node.kind) retarget(track, target, node.transitions, now)
        else track = { kind: node.kind, target, runs: new Map() }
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
    const frame = track?.runs.size ? render(track, now) : undefined
    if (!frame || frame === track!.target) return resting(node, this.states.get(node.id))
    return { ...frame, bounds: placedBox(frame.bounds, frame.style) }
  }

  /** The nodes that change with time. A retained host repaints only these. */
  running(now: number): string[] {
    return [...this.tracks].filter(([, track]) => [...track.runs.values()].some(run => !finished(run, now))).map(([id]) => id)
  }

  /** Whether another frame is needed after the one painted at `now`. */
  isActive(now: number): boolean {
    for (const { runs } of this.tracks.values()) {
      for (const run of runs.values()) {
        if (!finished(run, now)) return true
      }
    }
    return false
  }

  /**
   * Whether every node is painted in its authored style at `now`: none is
   * moving or in an interaction state. A host can then paint without this.
   */
  atRest(now: number): boolean {
    return !this.states.size && !this.isActive(now)
  }

  /** Forget what was shown, so the next surface appears without transitions. */
  reset(): void {
    this.tracks.clear()
    this.states.clear()
  }
}
