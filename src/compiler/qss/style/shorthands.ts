// CSS shorthand parsers (`border*`, `flex`, `background`, `border-image`,
// `place-*`, `transition-*`) and full CSS Grid track & item placement parsers.
import type {
  NativeQssAlignContentValue,
  NativeQssAlignItemsValue,
  NativeQssBackgroundImageValue,
  NativeQssBackgroundPositionValue,
  NativeQssBackgroundRepeatValue,
  NativeQssBorderImageValue,
  NativeQssBorderStyleValue,
  NativeQssGradientValue,
  NativeQssGridAutoFlowValue,
  NativeQssGridLine,
  NativeQssGridSpan,
  NativeQssGridTrack,
  NativeQssGridTrackBound,
  NativeQssJustifyContentValue,
  NativeQssJustifyItemsValue,
  NativeQssObjectFitValue,
  NativeQssTransitionEasing,
  NativeQssTransitionProperty,
} from '../../model/qss.js'
import { parseNativeQssColor } from './color.js'
import {
  parseQssLengthOrPercent,
  parseQssLengthPx,
  parseQssNumber,
  type NativeQssUnitContext,
  type ResolvedQssLength,
} from './units.js'
import {
  isNativeQssTransitionEasing,
  parseNativeQssBackgroundGradient,
  parseNativeQssBackgroundImage,
  parseNativeQssBackgroundPosition,
  parseNativeQssBorderImageRepeat,
  parseNativeQssBorderImageSlice,
  parseNativeQssBorderImageWidth,
  parseNativeQssBorderStyle,
  parseNativeQssObjectFit,
  parseTransitionDuration,
  splitQssCommaComponents,
  splitQssValueComponents,
  TRANSITION_PROPERTIES,
} from './values.js'

// ─── Multi-value 1..4 Expanders ───────────────────────────────────────────────

export function expandFourValues<T>(values: readonly T[]): [T, T, T, T] {
  switch (values.length) {
    case 1: return [values[0], values[0], values[0], values[0]]
    case 2: return [values[0], values[1], values[0], values[1]]
    case 3: return [values[0], values[1], values[2], values[1]]
    default: return [values[0], values[1], values[2], values[3]]
  }
}

export function parseFourLengths(
  value: string,
  context?: NativeQssUnitContext,
  allowNegative = false,
): [number, number, number, number] | undefined {
  const parts = splitQssValueComponents(value.trim())
  if (parts.length < 1 || parts.length > 4)
    return undefined
  const nums = parts.map(p => parseQssLengthPx(p, { allowNegative, context }))
  if (nums.includes(undefined))
    return undefined
  return expandFourValues(nums as number[])
}

export function parseFourColors(value: string): [string, string, string, string] | undefined {
  const parts = splitQssValueComponents(value.trim())
  if (parts.length < 1 || parts.length > 4)
    return undefined
  const colors = parts.map(parseNativeQssColor)
  if (colors.includes(undefined))
    return undefined
  return expandFourValues(colors as string[])
}

export type InsetToken = { kind: 'auto' } | ResolvedQssLength

export function parseFourInsets(
  value: string,
  context?: NativeQssUnitContext,
): [InsetToken, InsetToken, InsetToken, InsetToken] | undefined {
  const parts = splitQssValueComponents(value.trim())
  if (parts.length < 1 || parts.length > 4)
    return undefined
  const parsed = parts.map((part): InsetToken | undefined => {
    if (part.toLowerCase() === 'auto')
      return { kind: 'auto' }
    return parseQssLengthOrPercent(part, { allowNegative: true, allowPercent: true, context })
  })
  if (parsed.includes(undefined))
    return undefined
  return expandFourValues(parsed as InsetToken[])
}

// ─── Border Shorthands ────────────────────────────────────────────────────────

export interface ParsedBorderShorthand {
  width?: number
  style?: NativeQssBorderStyleValue
  color?: string
}

const BORDER_WIDTH_KEYWORDS: Readonly<Record<string, number>> = {
  thin: 1,
  medium: 3,
  thick: 5,
}

export function parseBorderShorthand(value: string, context?: NativeQssUnitContext): ParsedBorderShorthand | undefined {
  const parts = splitQssValueComponents(value.trim())
  if (parts.length < 1 || parts.length > 3)
    return undefined
  let width: number | undefined
  let style: NativeQssBorderStyleValue | undefined
  let color: string | undefined

  for (const part of parts) {
    const lower = part.toLowerCase()
    const maybeStyle = parseNativeQssBorderStyle(lower)
    if (maybeStyle !== undefined) {
      if (style !== undefined)
        return undefined
      style = maybeStyle
      continue
    }
    const kwWidth = BORDER_WIDTH_KEYWORDS[lower]
    const maybeWidth = kwWidth ?? parseQssLengthPx(part, { allowNegative: false, context })
    if (maybeWidth !== undefined) {
      if (width !== undefined)
        return undefined
      width = maybeWidth
      continue
    }
    const maybeColor = parseNativeQssColor(part)
    if (maybeColor !== undefined) {
      if (color !== undefined)
        return undefined
      color = maybeColor
      continue
    }
    return undefined
  }
  return { width, style, color }
}

// ─── Flex Shorthand ───────────────────────────────────────────────────────────

export interface ParsedFlexShorthand {
  grow: number
  shrink: number
  basis: { kind: 'auto' } | ResolvedQssLength
}

export function parseFlexShorthand(value: string, context?: NativeQssUnitContext): ParsedFlexShorthand | undefined {
  const trimmed = value.trim()
  const lower = trimmed.toLowerCase()
  if (lower === 'none')
    return { grow: 0, shrink: 0, basis: { kind: 'auto' } }
  if (lower === 'auto')
    return { grow: 1, shrink: 1, basis: { kind: 'auto' } }
  if (lower === 'initial')
    return { grow: 0, shrink: 1, basis: { kind: 'auto' } }

  const parts = splitQssValueComponents(trimmed)
  if (parts.length < 1 || parts.length > 3)
    return undefined

  const parseBasisToken = (token: string): { kind: 'auto' } | ResolvedQssLength | undefined => {
    if (token.toLowerCase() === 'auto')
      return { kind: 'auto' }
    return parseQssLengthOrPercent(token, { allowNegative: false, allowPercent: true, allowUnitless: token === '0', context })
  }

  if (parts.length === 1) {
    // Single unitless non-negative number `<flex-grow>` → `N 1 0px` per CSS Flexbox.
    if (/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(parts[0])) {
      const grow = Number(parts[0])
      return Number.isFinite(grow) && grow >= 0
        ? { grow, shrink: 1, basis: { kind: 'px', value: 0 } }
        : undefined
    }
    const basis = parseBasisToken(parts[0])
    return basis ? { grow: 1, shrink: 1, basis } : undefined
  }

  if (parts.length === 2) {
    const grow = parseUnitlessFlexFactor(parts[0])
    if (grow === undefined)
      return undefined
    const shrink = parseUnitlessFlexFactor(parts[1])
    if (shrink !== undefined)
      return { grow, shrink, basis: { kind: 'px', value: 0 } }
    const basis = parseBasisToken(parts[1])
    return basis ? { grow, shrink: 1, basis } : undefined
  }

  const grow = parseUnitlessFlexFactor(parts[0])
  const shrink = parseUnitlessFlexFactor(parts[1])
  const basis = parseBasisToken(parts[2])
  if (grow === undefined || shrink === undefined || !basis)
    return undefined
  return { grow, shrink, basis }
}

function parseUnitlessFlexFactor(token: string): number | undefined {
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(token))
    return undefined
  const n = Number(token)
  return Number.isFinite(n) && n >= 0 ? n : undefined
}

// ─── Background & Repeat ──────────────────────────────────────────────────────

const BG_REPEAT_VALUES = new Set<NativeQssBackgroundRepeatValue>(['repeat', 'no-repeat', 'repeat-x', 'repeat-y'])

export function parseBackgroundRepeat(value: string): NativeQssBackgroundRepeatValue | undefined {
  const lower = value.trim().toLowerCase() as NativeQssBackgroundRepeatValue
  return BG_REPEAT_VALUES.has(lower) ? lower : undefined
}

export interface ParsedBackgroundShorthand {
  color?: string
  gradient?: NativeQssGradientValue
  image?: NativeQssBackgroundImageValue
  position?: NativeQssBackgroundPositionValue
  size?: NativeQssObjectFitValue
  repeat?: NativeQssBackgroundRepeatValue
}

function splitTopLevelWithSlashes(value: string): string[] {
  const tokens: string[] = []
  let current = ''
  let depth = 0
  let quote: '"' | '\'' | null = null

  for (let i = 0; i < value.length; i++) {
    const ch = value[i]
    if (quote) {
      current += ch
      if (ch === quote && value[i - 1] !== '\\')
        quote = null
      continue
    }
    if (ch === '"' || ch === '\'') {
      quote = ch
      current += ch
      continue
    }
    if (ch === '(') {
      depth++
      current += ch
      continue
    }
    if (ch === ')') {
      depth = Math.max(0, depth - 1)
      current += ch
      continue
    }
    if (depth === 0 && ch === '/') {
      if (current.trim())
        tokens.push(current.trim())
      tokens.push('/')
      current = ''
      continue
    }
    if (depth === 0 && /\s/.test(ch)) {
      if (current.trim())
        tokens.push(current.trim())
      current = ''
      continue
    }
    current += ch
  }
  if (current.trim())
    tokens.push(current.trim())
  return tokens
}

export function parseBackgroundShorthand(value: string): ParsedBackgroundShorthand | undefined {
  const trimmed = value.trim()
  if (!trimmed)
    return undefined
  if (trimmed.toLowerCase() === 'none')
    return { color: 'transparent' }

  // Disallow comma-layered multiple backgrounds.
  if (splitQssCommaComponents(trimmed).length !== 1)
    return undefined

  // Handle `<position> / <size>` top-level slash syntax without touching asset("ui/...") paths.
  const tokens = splitTopLevelWithSlashes(trimmed)
  if (tokens.length === 0)
    return undefined

  const result: ParsedBackgroundShorthand = {}
  const posTokens: string[] = []

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    if (token === '/') {
      if (posTokens.length === 0 || result.size !== undefined || i + 1 >= tokens.length)
        return undefined
      const size = parseNativeQssObjectFit(tokens[++i])
      if (!size)
        return undefined
      result.size = size
      continue
    }
    const gradient = parseNativeQssBackgroundGradient(token)
    if (gradient) {
      if (result.gradient || result.image)
        return undefined
      result.gradient = gradient
      continue
    }
    const image = parseNativeQssBackgroundImage(token)
    if (image) {
      if (result.gradient || result.image)
        return undefined
      result.image = image
      continue
    }
    const repeat = parseBackgroundRepeat(token)
    if (repeat) {
      if (result.repeat)
        return undefined
      result.repeat = repeat
      continue
    }
    const pos = parseNativeQssBackgroundPosition(token)
    if (pos) {
      if (posTokens.length >= 2)
        return undefined
      posTokens.push(token)
      continue
    }
    const color = parseNativeQssColor(token)
    if (color) {
      if (result.color)
        return undefined
      result.color = color
      continue
    }
    return undefined
  }

  if (posTokens.length > 0) {
    const position = parseNativeQssBackgroundPosition(posTokens.join(' '))
    if (!position)
      return undefined
    result.position = position
  }
  return result
}

// ─── Border-Image Shorthand ───────────────────────────────────────────────────

export function parseBorderImageShorthand(value: string): NativeQssBorderImageValue | undefined {
  const trimmed = value.trim()
  const tokens = splitTopLevelWithSlashes(trimmed)
  if (tokens.length < 2)
    return undefined
  const source = parseNativeQssBorderImageSourceToken(tokens[0])
  if (!source)
    return undefined

  let repeat: 'repeat' | 'stretch' | undefined
  const rest = [...tokens.slice(1)]
  const lastRepeat = rest.length > 0 ? parseNativeQssBorderImageRepeat(rest.at(-1)!) : undefined
  if (lastRepeat) {
    repeat = lastRepeat
    rest.pop()
  }
  const slashIdx = rest.indexOf('/')
  const sliceTokens = slashIdx >= 0 ? rest.slice(0, slashIdx) : rest
  const widthTokens = slashIdx >= 0 ? rest.slice(slashIdx + 1) : []
  if (sliceTokens.length === 0 || (slashIdx >= 0 && widthTokens.length === 0))
    return undefined

  const sliceRes = parseNativeQssBorderImageSlice(sliceTokens.join(' '))
  if (!sliceRes)
    return undefined
  const width = widthTokens.length > 0 ? parseNativeQssBorderImageWidth(widthTokens.join(' ')) : undefined
  if (widthTokens.length > 0 && !width)
    return undefined

  return {
    source,
    slice: sliceRes.slice,
    ...(sliceRes.fill ? { fill: true } : {}),
    ...(width ? { width } : {}),
    ...(repeat ? { repeat } : {}),
  }
}

function parseNativeQssBorderImageSourceToken(token: string): NativeQssBackgroundImageValue | undefined {
  return parseNativeQssBackgroundImage(token)
}

// ─── Aspect-Ratio & Alignment Shorthands ──────────────────────────────────────

export function parseAspectRatio(value: string): number | 'auto' | undefined {
  const trimmed = value.trim().toLowerCase()
  if (trimmed === 'auto')
    return 'auto'
  const slashParts = trimmed.split('/')
  if (slashParts.length === 1) {
    const n = parseQssNumber(slashParts[0], false)
    return n !== undefined && n > 0 ? n : undefined
  }
  if (slashParts.length === 2) {
    const w = parseQssNumber(slashParts[0], false)
    const h = parseQssNumber(slashParts[1], false)
    return w !== undefined && h !== undefined && w > 0 && h > 0 ? w / h : undefined
  }
  return undefined
}

const ALIGN_CONTENT_SET = new Set<NativeQssAlignContentValue>([
  'normal', 'stretch', 'center', 'flex-start', 'flex-end', 'start', 'end',
  'space-between', 'space-around', 'space-evenly',
])

const JUSTIFY_ITEMS_SET = new Set<NativeQssJustifyItemsValue>([
  'stretch', 'center', 'start', 'end', 'flex-start', 'flex-end',
])

export function parseAlignContent(value: string): NativeQssAlignContentValue | undefined {
  const lower = value.trim().toLowerCase() as NativeQssAlignContentValue
  return ALIGN_CONTENT_SET.has(lower) ? lower : undefined
}

export function parseJustifyItems(value: string): NativeQssJustifyItemsValue | undefined {
  const lower = value.trim().toLowerCase() as NativeQssJustifyItemsValue
  return JUSTIFY_ITEMS_SET.has(lower) ? lower : undefined
}

export function parseJustifySelf(value: string): NativeQssJustifyItemsValue | 'auto' | undefined {
  const lower = value.trim().toLowerCase()
  if (lower === 'auto')
    return 'auto'
  return parseJustifyItems(lower)
}

export function parsePlaceItems(
  value: string,
  parseAlign: (v: string) => NativeQssAlignItemsValue | undefined,
): { alignItems: NativeQssAlignItemsValue, justifyItems: NativeQssJustifyItemsValue } | undefined {
  const parts = value.trim().split(/\s+/).filter(Boolean)
  if (parts.length < 1 || parts.length > 2)
    return undefined
  const alignItems = parseAlign(parts[0])
  const justifyItems = parseJustifyItems(parts[1] ?? parts[0])
  return alignItems && justifyItems ? { alignItems, justifyItems } : undefined
}

export function parsePlaceContent(
  value: string,
  parseJustify: (v: string) => NativeQssJustifyContentValue | undefined,
): { alignContent: NativeQssAlignContentValue, justifyContent?: NativeQssJustifyContentValue } | undefined {
  const parts = value.trim().split(/\s+/).filter(Boolean)
  if (parts.length < 1 || parts.length > 2)
    return undefined
  const alignContent = parseAlignContent(parts[0])
  if (!alignContent)
    return undefined
  if (parts.length === 1) {
    if (parts[0].toLowerCase() === 'normal' || parts[0].toLowerCase() === 'stretch')
      return { alignContent }
    const justifyContent = parseJustify(parts[0])
    return justifyContent ? { alignContent, justifyContent } : undefined
  }
  const justifyContent = parseJustify(parts[1])
  return justifyContent ? { alignContent, justifyContent } : undefined
}

export function parsePlaceSelf(
  value: string,
  parseSelf: (v: string) => NativeQssAlignItemsValue | 'auto' | undefined,
): { alignSelf: NativeQssAlignItemsValue | 'auto', justifySelf: NativeQssJustifyItemsValue | 'auto' } | undefined {
  const parts = value.trim().split(/\s+/).filter(Boolean)
  if (parts.length < 1 || parts.length > 2)
    return undefined
  const alignSelf = parseSelf(parts[0])
  const justifySelf = parseJustifySelf(parts[1] ?? parts[0])
  return alignSelf && justifySelf ? { alignSelf, justifySelf } : undefined
}

// ─── Transition Longhands ─────────────────────────────────────────────────────

export function parseTransitionPropertyList(value: string): NativeQssTransitionProperty[] | 'none' | undefined {
  const lower = value.trim().toLowerCase()
  if (lower === 'none')
    return 'none'
  const items = splitQssCommaComponents(lower)
  if (items.length === 0)
    return undefined
  const props: NativeQssTransitionProperty[] = []
  for (const item of items) {
    const normalized = item === 'background' ? 'background-color' : item
    if (!TRANSITION_PROPERTIES.has(normalized as NativeQssTransitionProperty))
      return undefined
    props.push(normalized as NativeQssTransitionProperty)
  }
  return props
}

export function parseTransitionTimeList(value: string): number[] | undefined {
  const items = splitQssCommaComponents(value.trim().toLowerCase())
  if (items.length === 0)
    return undefined
  const times = items.map(parseTransitionDuration)
  return times.includes(undefined) ? undefined : times as number[]
}

export function parseTransitionEasingList(value: string): NativeQssTransitionEasing[] | undefined {
  const items = splitQssCommaComponents(value.trim().toLowerCase())
  if (items.length === 0)
    return undefined
  const easings: NativeQssTransitionEasing[] = []
  for (const item of items) {
    const normalized = item.replaceAll(/\s+/g, ' ')
    if (!isNativeQssTransitionEasing(normalized))
      return undefined
    easings.push(normalized)
  }
  return easings
}

// ─── Full CSS Grid Track & Placement Parsers ──────────────────────────────────

export function parseGridAutoFlow(value: string): NativeQssGridAutoFlowValue | undefined {
  const tokens = value.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (tokens.length === 1) {
    if (tokens[0] === 'row' || tokens[0] === 'column')
      return tokens[0]
    if (tokens[0] === 'dense')
      return 'row dense'
    return undefined
  }
  if (tokens.length === 2 && tokens.includes('dense')) {
    if (tokens.includes('row'))
      return 'row dense'
    if (tokens.includes('column'))
      return 'column dense'
  }
  return undefined
}

export function parseGridTrackList(
  value: string,
  context?: NativeQssUnitContext,
): { equalFrCount?: number, tracks: NativeQssGridTrack[] } | undefined {
  const trimmed = value.trim()
  if (!trimmed || trimmed.toLowerCase() === 'none')
    return trimmed.toLowerCase() === 'none' ? { tracks: [] } : undefined

  const tokens = splitQssValueComponents(trimmed)
  if (tokens.length === 0)
    return undefined

  const tracks: NativeQssGridTrack[] = []
  for (const token of tokens) {
    const repeatMatch = /^repeat\(\s*(\d+)\s*,\s*(.+)\)$/i.exec(token)
    if (repeatMatch) {
      const count = Number(repeatMatch[1])
      if (!Number.isInteger(count) || count < 1 || count > 64)
        return undefined
      const innerTokens = splitQssValueComponents(repeatMatch[2].trim())
      if (innerTokens.length === 0)
        return undefined
      const innerTracks = innerTokens.map(t => parseSingleGridTrack(t, context))
      if (innerTracks.includes(undefined))
        return undefined
      for (let i = 0; i < count; i++)
        tracks.push(...(innerTracks as NativeQssGridTrack[]))
      continue
    }
    const single = parseSingleGridTrack(token, context)
    if (!single)
      return undefined
    tracks.push(single)
  }

  if (tracks.length === 0 || tracks.length > 64)
    return undefined

  const allOneFr = tracks.every(t => t.kind === 'fr' && t.value === 1)
  return allOneFr ? { equalFrCount: tracks.length, tracks } : { tracks }
}

export function parseSingleGridTrack(token: string, context?: NativeQssUnitContext): NativeQssGridTrack | undefined {
  const trimmed = token.trim()
  const minmaxMatch = /^minmax\((.+)\)$/i.exec(trimmed)
  if (minmaxMatch) {
    const args = splitQssCommaComponents(minmaxMatch[1])
    if (args.length !== 2)
      return undefined
    const min = parseGridTrackBound(args[0], context, false)
    const max = parseGridTrackBound(args[1], context, true)
    if (!min || !max || min.kind === 'fr')
      return undefined
    return { kind: 'minmax', min, max }
  }
  return parseGridTrackBound(trimmed, context, true)
}

function parseGridTrackBound(
  raw: string,
  context: NativeQssUnitContext | undefined,
  allowFr: boolean,
): NativeQssGridTrackBound | undefined {
  const lower = raw.trim().toLowerCase()
  if (lower === 'auto')
    return { kind: 'auto' }
  if (lower === 'min-content')
    return { kind: 'min-content' }
  if (lower === 'max-content')
    return { kind: 'max-content' }
  const frMatch = /^(\d+(?:\.\d+)?|\.\d+)fr$/i.exec(lower)
  if (frMatch) {
    if (!allowFr)
      return undefined
    const v = Number(frMatch[1])
    return Number.isFinite(v) && v > 0 ? { kind: 'fr', value: v } : undefined
  }
  const len = parseQssLengthOrPercent(raw, { allowNegative: false, allowPercent: true, allowUnitless: raw.trim() === '0', context })
  if (!len)
    return undefined
  return len
}

export function parseGridLine(value: string): NativeQssGridLine | undefined {
  const trimmed = value.trim().toLowerCase()
  if (trimmed === 'auto')
    return { kind: 'auto' }
  const spanMatch = /^span\s+(\d+)$/.exec(trimmed) || /^(\d+)\s+span$/.exec(trimmed)
  if (spanMatch) {
    const count = Number(spanMatch[1])
    return Number.isInteger(count) && count >= 1 && count <= 64 ? { kind: 'span', value: count } : undefined
  }
  if (/^-?\d+$/.test(trimmed)) {
    const line = Number(trimmed)
    return Number.isSafeInteger(line) && line !== 0 && Math.abs(line) <= 65 ? { kind: 'line', value: line } : undefined
  }
  return undefined
}

export function parseGridSpanShorthand(value: string): NativeQssGridSpan | undefined {
  const parts = value.split('/')
  if (parts.length === 1) {
    const start = parseGridLine(parts[0])
    if (!start)
      return undefined
    return { start, end: { kind: 'auto' } }
  }
  if (parts.length === 2) {
    const start = parseGridLine(parts[0])
    const end = parseGridLine(parts[1])
    if (!start || !end)
      return undefined
    // Both sides cannot simultaneously be `span` in CSS Grid.
    if (start.kind === 'span' && end.kind === 'span')
      return undefined
    return { start, end }
  }
  return undefined
}
