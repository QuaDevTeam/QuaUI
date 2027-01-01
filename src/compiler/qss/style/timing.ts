// Times, timing functions and the `animation` properties.
import type {
  NativeQssAnimationDirection,
  NativeQssAnimationFill,
  NativeQssAnimationTiming,
  NativeQssTransitionEasing,
} from '../../model/types.js'
import { splitTopLevelWhitespace } from './primitives.js'
import { splitQssCommaComponents } from './values.js'

const EASING_KEYWORDS = new Set(['ease', 'ease-in', 'ease-in-out', 'ease-out', 'linear'])
const STEP_POSITIONS = new Map([
  ['end', ''], ['jump-end', ''], ['start', ', start'], ['jump-start', ', start'], ['jump-none', ', jump-none'], ['jump-both', ', jump-both'],
])

/**
 * The CSS keywords, `cubic-bezier(x1, y1, x2, y2)` and `steps(n, <position>)`.
 * The x control points must stay inside the unit interval so the curve remains
 * a function of time, matching CSS and the native renderer's validation.
 */
export function parseNativeQssEasing(value: string): NativeQssTransitionEasing | undefined {
  const source = value.trim().toLowerCase()
  if (EASING_KEYWORDS.has(source))
    return source as NativeQssTransitionEasing
  if (source === 'step-start') return 'steps(1, start)'
  if (source === 'step-end') return 'steps(1)'
  const call = /^(cubic-bezier|steps)\(([^()]*)\)$/.exec(source)
  if (!call)
    return undefined
  const parts = call[2].split(',').map(part => part.trim())
  if (call[1] === 'steps') {
    const count = /^\+?\d+$/.test(parts[0]) ? Number(parts[0]) : 0
    const position = STEP_POSITIONS.get(parts[1] ?? 'end')
    // Without a jump at either end, one step has nowhere to go.
    return parts.length <= 2 && position !== undefined && count >= (parts[1] === 'jump-none' ? 2 : 1) && count <= 0xffffffff
      ? `steps(${count}${position})`
      : undefined
  }
  const points = parts.map(part => part ? Number(part) : Number.NaN)
  return points.length === 4 && points.every(Number.isFinite)
    && points[0] >= 0 && points[0] <= 1 && points[2] >= 0 && points[2] <= 1
    ? source.replaceAll(/\s+/g, ' ') as NativeQssTransitionEasing
    : undefined
}

/** A CSS `<time>` in milliseconds. */
export function parseNativeQssTime(value: string, allowNegative = false): number | undefined {
  const match = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)(ms|s)$/i.exec(value.trim())
  if (!match)
    return undefined
  // Round away what the product adds: 0.07s is exactly 70ms.
  const time = match[2].toLowerCase() === 's' ? Number((Number(match[1]) * 1000).toPrecision(15)) : Number(match[1])
  return Number.isFinite(time) && (allowNegative || time >= 0) ? time : undefined
}

/** A comma-separated list, or undefined when one of its entries is invalid. */
export function parseNativeQssList<T>(value: string, parse: (item: string) => T | undefined): T[] | undefined {
  const items = splitQssCommaComponents(value.trim())
  const parsed = items.map(parse)
  return items.length && !parsed.includes(undefined) ? parsed as T[] : undefined
}

/** What each `animation-*` property holds, before the lists are lined up with the names. */
export interface NativeQssAnimationLists {
  name: string[]
  duration: number[]
  easing: NativeQssTransitionEasing[]
  delay: number[]
  iterations: (number | 'infinite')[]
  direction: (NativeQssAnimationDirection | 'normal')[]
  fill: (NativeQssAnimationFill | 'none')[]
  playState: ('paused' | 'running')[]
}

const INITIAL: { readonly [Key in keyof NativeQssAnimationLists]: NativeQssAnimationLists[Key][number] } = {
  name: 'none', duration: 0, easing: 'ease', delay: 0, iterations: 1, direction: 'normal', fill: 'none', playState: 'running',
}

const keyword = <T extends string>(...values: T[]) => (item: string) => values.find(value => value === item.trim().toLowerCase())

const RESERVED_NAMES = new Set(['none', 'initial', 'inherit', 'unset', 'revert', 'revert-layer', 'default'])

/** A `@keyframes` name: an identifier, or a string. */
export function parseNativeQssKeyframesName(value: string): string | undefined {
  const source = value.trim()
  const quoted = /^(?:"([^"\\]+)"|'([^'\\]+)')$/.exec(source)
  if (quoted)
    return quoted[1] ?? quoted[2]
  return /^(?:--|-?[a-z_\u0080-\uffff])[\w\u0080-\uffff-]*$/i.test(source) && !RESERVED_NAMES.has(source.toLowerCase())
    ? source
    : undefined
}

const ENTRY: { readonly [Key in keyof NativeQssAnimationLists]: (item: string) => NativeQssAnimationLists[Key][number] | undefined } = {
  name: item => item.trim().toLowerCase() === 'none' ? 'none' : parseNativeQssKeyframesName(item),
  duration: item => parseNativeQssTime(item),
  easing: parseNativeQssEasing,
  delay: item => parseNativeQssTime(item, true),
  iterations: (item) => {
    const source = item.trim().toLowerCase()
    return source === 'infinite' ? source : /^\+?(?:\d+(?:\.\d+)?|\.\d+)$/.test(source) ? Number(source) : undefined
  },
  direction: keyword('normal', 'reverse', 'alternate', 'alternate-reverse'),
  fill: keyword('none', 'forwards', 'backwards', 'both'),
  playState: keyword('running', 'paused'),
}

const LONGHANDS: Readonly<Record<string, keyof NativeQssAnimationLists>> = {
  'animation-name': 'name',
  'animation-duration': 'duration',
  'animation-timing-function': 'easing',
  'animation-delay': 'delay',
  'animation-iteration-count': 'iterations',
  'animation-direction': 'direction',
  'animation-fill-mode': 'fill',
  'animation-play-state': 'playState',
}

/** The lists one `animation` or `animation-*` declaration sets, or undefined when it is invalid. */
export function parseNativeQssAnimation(property: string, value: string): Partial<NativeQssAnimationLists> | undefined {
  const key = LONGHANDS[property]
  if (key) {
    const list = parseNativeQssList<NativeQssAnimationLists[typeof key][number]>(value, ENTRY[key])
    return list && { [key]: list }
  }
  const entries = parseNativeQssList(value, parseAnimationEntry)
  return entries && Object.fromEntries((Object.keys(INITIAL) as (keyof typeof INITIAL)[])
    .map(key => [key, entries.map(entry => entry[key])])) as unknown as NativeQssAnimationLists
}

// A word goes to the first property that takes it and is still unset. As in
// CSS, that leaves the name for last, and the first time is the duration.
const SHORTHAND_ORDER = ['duration', 'delay', 'easing', 'iterations', 'direction', 'fill', 'playState', 'name'] as const

function parseAnimationEntry(source: string): typeof INITIAL | undefined {
  const set: Partial<Record<keyof NativeQssAnimationLists, unknown>> = {}
  for (const word of splitTopLevelWhitespace(source)) {
    const key = SHORTHAND_ORDER.find(key => set[key] === undefined && ENTRY[key](word) !== undefined)
    // A negative time in first place is a delay without a duration, which CSS rejects.
    if (!key || (key === 'delay' && set.duration === undefined))
      return undefined
    set[key] = ENTRY[key](word)
  }
  return Object.keys(set).length ? { ...INITIAL, ...set } as typeof INITIAL : undefined
}

/** One entry for each name. A shorter list of another property starts over, as in CSS. */
export function combineAnimationLists(lists: Partial<NativeQssAnimationLists>): NativeQssAnimationTiming[] {
  return (lists.name ?? []).flatMap((name, index) => {
    if (name === 'none')
      return []
    const at = <Key extends keyof NativeQssAnimationLists>(key: Key) => {
      const list = lists[key] as NativeQssAnimationLists[Key][number][] | undefined
      return (list ? list[index % list.length] : INITIAL[key]) as NativeQssAnimationLists[Key][number]
    }
    const delayMs = at('delay'), iterations = at('iterations'), direction = at('direction'), fill = at('fill')
    return [{
      name,
      durationMs: at('duration'),
      easing: at('easing'),
      ...(delayMs !== 0 ? { delayMs } : {}),
      ...(iterations !== 1 ? { iterations } : {}),
      ...(direction !== 'normal' ? { direction } : {}),
      ...(fill !== 'none' ? { fill } : {}),
      ...(at('playState') === 'paused' ? { paused: true as const } : {}),
    }]
  })
}
