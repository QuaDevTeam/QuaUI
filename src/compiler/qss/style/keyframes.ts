// `@keyframes`: which properties they may set, and their values for one node.
import type {
  NativeQssAnimationTiming,
  NativeQssAnimationValue,
  NativeQssAtRule,
  NativeQssDeclaration,
  NativeQssKeyframeOffset,
  NativeQssKeyframeValue,
  NativeQssResolvedStyle as Style,
  NativeQssTransformValue,
} from '../../model/types.js'
import { keyframeProperties } from '../../registry/qss.js'
import { resolveNativeQssDeclarations, parseNativeQssTransform, type ResolveNativeQssOptions } from './resolve.js'
import { parseBackgroundShorthand } from './shorthands.js'
import { parseNativeQssEasing, parseNativeQssKeyframesName } from './timing.js'
import type { NativeQssTransformFunction } from './transform.js'
import { hasVariableReference, resolveCustomProperties } from './variables.js'

/** One block of an `@keyframes` rule, such as `from, 50% { … }`. */
export interface KeyframeBlock {
  offsets: readonly number[]
  declarations: readonly NativeQssDeclaration[]
}
export type KeyframesByName = ReadonlyMap<string, readonly KeyframeBlock[]>

type KeyframeProperty = (typeof keyframeProperties)[number]

/** The resolved fields each property sets. Transforms also move and turn the box, so they are read apart. */
const FIELDS: Record<KeyframeProperty, readonly (keyof Style)[]> = {
  'animation-timing-function': [],
  'backdrop-filter': ['backdropFilter'],
  'background': ['backgroundColor'],
  'background-color': ['backgroundColor'],
  'background-position': ['backgroundPosition'],
  'border-bottom-color': ['borderBottomColor'],
  'border-bottom-left-radius': ['borderBottomLeftRadius'],
  'border-bottom-right-radius': ['borderBottomRightRadius'],
  'border-color': ['borderColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor'],
  'border-left-color': ['borderLeftColor'],
  'border-radius': ['borderRadius', 'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'],
  'border-right-color': ['borderRightColor'],
  'border-top-color': ['borderTopColor'],
  'border-top-left-radius': ['borderTopLeftRadius'],
  'border-top-right-radius': ['borderTopRightRadius'],
  'box-shadow': ['boxShadow'],
  'color': ['color'],
  'filter': ['filter'],
  'letter-spacing': ['letterSpacing'],
  'object-position': ['objectPosition'],
  'opacity': ['opacity'],
  'rotate': [],
  'scale': [],
  'text-shadow': ['textShadow'],
  'transform': [],
  'transform-origin': [],
  'translate': [],
}

/** Offsets of a keyframe selector such as `from, 50%`, or undefined when one is invalid. */
export function parseKeyframeOffsets(selector: string): number[] | undefined {
  const offsets = selector.split(',').map((part) => {
    const source = part.trim().toLowerCase()
    if (source === 'from') return 0
    if (source === 'to') return 1
    const percent = /^\+?(\d+(?:\.\d+)?|\.\d+)%$/.exec(source)
    return percent && Number(percent[1]) <= 100 ? Number(percent[1]) / 100 : undefined
  })
  return offsets.includes(undefined) ? undefined : offsets as number[]
}

/** Why a valid declaration cannot be part of a keyframe. */
export function keyframeDeclarationError({ name, value }: NativeQssDeclaration): string | undefined {
  if (!Object.hasOwn(FIELDS, name))
    return `@keyframes cannot animate "${name}"; use a color, shadow, filter, radius, position, opacity or transform property.`
  if (hasVariableReference(value))
    return undefined
  if (name === 'animation-timing-function' && !parseNativeQssEasing(value))
    return 'A keyframe takes one animation-timing-function.'
  const background = name === 'background' && parseBackgroundShorthand(value)
  if (background && (!background.color || Object.values(background).filter(part => part !== undefined).length > 1))
    return '@keyframes can animate the color of a background, but not its image or gradient.'
  return undefined
}

/**
 * The `transform` whose box follows a curve in CSS, because it moves after a
 * turn or scale that changes between keyframes. A surface moves in a line.
 */
export function curvedKeyframe(blocks: readonly KeyframeBlock[]): NativeQssDeclaration | undefined {
  const frames = blocks.flatMap(({ offsets, declarations }) => {
    const declaration = declarations.filter(({ name }) => name === 'transform').at(-1)
    if (!declaration || hasVariableReference(declaration.value))
      return []
    const functions: readonly NativeQssTransformFunction[] = parseNativeQssTransform(declaration.value) ?? []
    const turns = (list: typeof functions) => list.filter(fn => fn.kind !== 'translate').map(fn => JSON.stringify(fn))
    const lastMove = functions.map(fn => fn.kind).lastIndexOf('translate')
    return [{ offsets, declaration, turns: turns(functions), before: turns(functions.slice(0, Math.max(0, lastMove))) }]
  })
  const deepest = frames.reduce<(typeof frames)[number] | undefined>((deepest, frame) => frame.before.length > (deepest?.before.length ?? 0) ? frame : deepest, undefined)
  if (!deepest)
    return undefined
  // Without its own first or last keyframe, the animation starts or ends at a transform not known here.
  const closed = [0, 1].every(end => frames.some(frame => frame.offsets.includes(end)))
  return closed && frames.every(({ turns }) => deepest.before.every((turn, i) => turn === turns[i])) ? undefined : deepest.declaration
}

/** The blocks of a parsed `@keyframes` rule. Invalid names and selectors are left out, as in CSS. */
export function keyframesFromAtRule(rule: NativeQssAtRule): [string, KeyframeBlock[]] | undefined {
  const name = rule.kind === 'keyframes' ? parseNativeQssKeyframesName(rule.prelude) : undefined
  return name === undefined ? undefined : [name, (rule.rules ?? []).flatMap(({ selector, declarations }) => {
    const offsets = parseKeyframeOffsets(selector)
    return offsets ? [{ offsets, declarations }] : []
  })]
}

const NO_SHADOW = { offsetX: 0, offsetY: 0, blurRadius: 0, spreadRadius: 0, color: 'transparent', inset: false }

export interface KeyframeScope {
  /** What the node declares itself, which the keyframes are laid over. */
  declarations: readonly NativeQssDeclaration[]
  options: ResolveNativeQssOptions
  variables: ReadonlyMap<string, string>
  /** The transform that `bounds` of the node already accounts for. */
  rest: NativeQssTransformValue | undefined
}

/** Give each animation the keyframes its name refers to. As in CSS, an unknown name does nothing. */
export function resolveAnimations(timings: readonly NativeQssAnimationTiming[], keyframes: KeyframesByName, scope: KeyframeScope): NativeQssAnimationValue[] {
  if (!timings.length)
    return []
  const own = offsetsOf(resolveNativeQssDeclarations(scope.declarations, scope.options).layout?.transform)
  return timings.flatMap((timing) => {
    const stops = new Map<number, NativeQssDeclaration[]>()
    for (const { offsets, declarations } of keyframes.get(timing.name) ?? []) {
      for (const offset of offsets)
        stops.set(offset, [...stops.get(offset) ?? [], ...declarations])
    }
    const resolved = [...stops].sort(([a], [b]) => a - b)
      .map(([offset, declarations]) => resolveKeyframe(offset, declarations, scope, own))
      .filter(({ style, translate }) => style || translate)
    return resolved.length ? [{ ...timing, keyframes: resolved }] : []
  })
}

function resolveKeyframe(offset: number, declarations: readonly NativeQssDeclaration[], scope: KeyframeScope, still: Offsets): NativeQssKeyframeValue {
  const own = resolveCustomProperties(declarations, scope.variables).declarations
  const { style: full, layout } = resolveNativeQssDeclarations([...scope.declarations, ...own], scope.options)
  const style: Style = {}
  let easing: NativeQssKeyframeValue['easing']
  const set = new Set<string>()
  for (const { name, value } of own) {
    set.add(name)
    if (name === 'animation-timing-function')
      easing = parseNativeQssEasing(value) ?? easing
    for (const field of Object.hasOwn(FIELDS, name) ? FIELDS[name as KeyframeProperty] : []) {
      const reset = (field === 'boxShadow' || field === 'textShadow') && value.trim().toLowerCase() === 'none'
      const resolved = full[field] ?? (reset ? { ...NO_SHADOW } : undefined)
      if (resolved !== undefined)
        Object.assign(style, { [field]: resolved })
    }
  }
  if (set.has('scale') || set.has('transform'))
    style.scale = full.scale ?? { x: 1, y: 1 }
  if (set.has('rotate') || set.has('transform'))
    style.rotateDeg = full.rotateDeg ?? 0
  if (set.has('transform-origin'))
    style.transformOrigin = full.transformOrigin ?? { x: 0.5, y: 0.5 }
  const to = offsetsOf(layout?.transform), from = offsetsOf(scope.rest)
  const translate = {
    x: to.x.map((value, i) => value - from.x[i]) as NativeQssKeyframeOffset,
    y: to.y.map((value, i) => value - from.y[i]) as NativeQssKeyframeOffset,
  }
  // Turning or scaling also moves a box whose own `transform` moves it.
  const moves = set.has('translate') || set.has('transform')
    || to.x.some((value, i) => value !== still.x[i]) || to.y.some((value, i) => value !== still.y[i])
  return {
    offset,
    ...(easing ? { easing } : {}),
    ...(moves ? { translate } : {}),
    ...(Object.keys(style).length ? { style } : {}),
  }
}

interface Offsets { x: number[], y: number[] }

function offsetsOf(transform: NativeQssTransformValue | undefined): Offsets {
  return {
    x: [transform?.translateX ?? 0, transform?.translatePercentX ?? 0, transform?.translateXByHeight ?? 0],
    y: [transform?.translateY ?? 0, transform?.translateYByWidth ?? 0, transform?.translatePercentY ?? 0],
  }
}
