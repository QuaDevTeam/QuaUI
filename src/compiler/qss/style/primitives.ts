import type {
  NativeQssCalcExpr,
  NativeQssEdgeInsetsValue,
  NativeQssFlexWrapValue,
  NativeQssResolvedLayout,
} from '../../model/types.js'
import { parseNativeQssColor } from './color.js'
import {
  parseQssLengthOrPercent,
  parseQssLengthPx,
  parseQssNumber,
  type NativeQssUnitContext,
} from './units.js'

export { parseNativeQssColor }

export function parseNativeQssLogicalNumber(value: string, context?: NativeQssUnitContext): number | undefined {
  return parseQssLengthPx(value, { allowNegative: false, context })
}

export function parseNativeQssCoordinateNumber(value: string, context?: NativeQssUnitContext): number | undefined {
  return parseQssLengthPx(value, { allowNegative: true, context })
}

export function parseNativeQssEdgeInsets(value: string, context?: NativeQssUnitContext): NativeQssEdgeInsetsValue | undefined {
  const parts = splitTopLevelWhitespace(value)
  if (parts.length < 1 || parts.length > 4)
    return undefined

  const numbers = parts.map(part => parseNativeQssLogicalNumber(part, context))
  if (numbers.includes(undefined))
    return undefined

  const [top, right = top, bottom = top, left = right] = numbers as [number, number?, number?, number?]
  return { top, right, bottom, left }
}

export function parseNativeQssPaddingShorthand(
  value: string,
  context?: NativeQssUnitContext,
): {
  insets: NativeQssEdgeInsetsValue
  calc: Partial<Record<keyof NativeQssEdgeInsetsValue, NativeQssCalcExpr>>
} | undefined {
  const parts = splitTopLevelWhitespace(value)
  if (parts.length < 1 || parts.length > 4)
    return undefined
  const parsed = parts.map(part => parseQssLengthOrPercent(part, { allowNegative: false, allowPercent: true, context }))
  if (parsed.includes(undefined))
    return undefined
  const [top, right = top, bottom = top, left = right] = parsed as NonNullable<(typeof parsed)[number]>[]
  const insets: NativeQssEdgeInsetsValue = { top: 0, right: 0, bottom: 0, left: 0 }
  const calc: Partial<Record<keyof NativeQssEdgeInsetsValue, NativeQssCalcExpr>> = {}
  for (const [side, item] of [['top', top], ['right', right], ['bottom', bottom], ['left', left]] as const) {
    if (item.kind === 'px')
      insets[side] = item.value
    else if (item.kind === 'percent')
      calc[side] = { kind: 'percent', value: item.value }
    else
      calc[side] = item.expr
  }
  return { insets, calc }
}

export function parseNativeQssGap(value: string, context?: NativeQssUnitContext): NativeQssResolvedLayout | undefined {
  const parts = splitTopLevelWhitespace(value)
  if (parts.length < 1 || parts.length > 2)
    return undefined

  const numbers = parts.map(part => parseNativeQssLogicalNumber(part, context))
  if (numbers.includes(undefined))
    return undefined

  const [rowGap, columnGap = rowGap] = numbers as [number, number?]
  return { rowGap, columnGap }
}

export function parsePercentUnitInterval(value: string): number | undefined {
  const match = /^(\d+(?:\.\d+)?)%$/.exec(value.trim())
  if (!match)
    return undefined
  const number = Number(match[1])
  return Number.isFinite(number) && number >= 0 && number <= 100
    ? number / 100
    : undefined
}

export function parseNativeQssInteger(value: string): number | undefined {
  const trimmed = value.trim()
  if (/^-?\d+$/.test(trimmed)) {
    const number = Number(trimmed)
    return Number.isSafeInteger(number) ? number : undefined
  }
  const n = parseQssNumber(trimmed, true)
  return n !== undefined && Number.isSafeInteger(n) ? n : undefined
}

export function parseNativeQssOpacity(value: string): number | undefined {
  const trimmed = value.trim()
  if (trimmed.endsWith('%')) {
    const pct = parseQssNumber(trimmed.slice(0, -1), true)
    return pct === undefined ? undefined : Math.min(1, Math.max(0, pct / 100))
  }
  const number = parseQssNumber(trimmed, true)
  if (number === undefined)
    return undefined
  return Math.min(1, Math.max(0, number))
}

export function parseNativeQssLetterSpacing(value: string, context?: NativeQssUnitContext): number | undefined {
  return value.trim().toLowerCase() === 'normal'
    ? 0
    : parseNativeQssCoordinateNumber(value, context)
}

export function parseNativeQssFontFamilyList(value: string): string[] | undefined {
  const families = value
    .split(',')
    .map(item => item.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean)

  return families.length > 0 ? families : undefined
}

/** A CSS percentage as a fraction: `50%` → 0.5. Negative only where allowed. */
export function parseNativeQssPercent(value: string, allowNegative = false): number | undefined {
  const match = /^(-?(?:\d+(?:\.\d+)?|\.\d+))%$/.exec(value.trim())
  if (!match)
    return undefined
  const percent = Number(match[1])
  return Number.isFinite(percent) && (allowNegative || percent >= 0) ? percent / 100 : undefined
}

/** `margin` with logical lengths (including negative), percentages/calc, or `auto` on each side. */
export function parseNativeQssMargin(
  value: string,
  context?: NativeQssUnitContext,
): {
  insets: NativeQssEdgeInsetsValue
  auto: Partial<Record<keyof NativeQssEdgeInsetsValue, true>>
  calc: Partial<Record<keyof NativeQssEdgeInsetsValue, NativeQssCalcExpr>>
} | undefined {
  const parts = splitTopLevelWhitespace(value)
  if (parts.length < 1 || parts.length > 4)
    return undefined
  const sides = parts.map(part =>
    part.toLowerCase() === 'auto'
      ? ('auto' as const)
      : parseQssLengthOrPercent(part, { allowNegative: true, allowPercent: true, context }),
  )
  if (sides.includes(undefined))
    return undefined
  const [top, right = top, bottom = top, left = right] = sides as NonNullable<(typeof sides)[number]>[]
  const insets = { top: 0, right: 0, bottom: 0, left: 0 }
  const auto: Partial<Record<keyof NativeQssEdgeInsetsValue, true>> = {}
  const calc: Partial<Record<keyof NativeQssEdgeInsetsValue, NativeQssCalcExpr>> = {}
  for (const [side, size] of [['top', top], ['right', right], ['bottom', bottom], ['left', left]] as const) {
    if (size === 'auto')
      auto[side] = true
    else if (size.kind === 'px')
      insets[side] = size.value
    else if (size.kind === 'percent')
      calc[side] = { kind: 'percent', value: size.value }
    else
      calc[side] = size.expr
  }
  return { insets, auto, calc }
}

export function parseNativeQssFlexWrap(value: string): NativeQssFlexWrapValue | undefined {
  const normalized = value.trim().toLowerCase()
  return normalized === 'wrap' || normalized === 'nowrap' || normalized === 'wrap-reverse'
    ? normalized
    : undefined
}

/** Equal tracks: `repeat(3, 1fr)` or `1fr 1fr 1fr`. Returns the track count. */
export function parseNativeQssGridTemplate(value: string): number | undefined {
  const normalized = value.trim().toLowerCase().replace(/\s+/g, ' ')
  const repeat = /^repeat\(\s*(\d+)\s*,\s*1fr\s*\)$/.exec(normalized)
  const count = repeat ? Number(repeat[1]) : /^1fr( 1fr)*$/.test(normalized) ? normalized.split(' ').length : undefined
  return count !== undefined && Number.isInteger(count) && count >= 1 && count <= 64 ? count : undefined
}

export function splitTopLevelWhitespace(value: string): string[] {
  const parts: string[] = []
  let current = ''
  let depth = 0
  let quote: '"' | '\'' | undefined
  for (const ch of value.trim()) {
    if (quote) {
      current += ch
      if (ch === quote)
        quote = undefined
      continue
    }
    if (ch === '"' || ch === '\'') {
      quote = ch
      current += ch
      continue
    }
    if (ch === '(') {
      depth += 1
      current += ch
      continue
    }
    if (ch === ')') {
      depth -= 1
      if (depth < 0)
        return []
      current += ch
      continue
    }
    if (/\s/.test(ch) && depth === 0) {
      if (current) {
        parts.push(current)
        current = ''
      }
      continue
    }
    current += ch
  }
  if (quote || depth !== 0)
    return []
  if (current)
    parts.push(current)
  return parts
}
