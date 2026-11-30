import type { NativeQssEdgeInsetsValue, NativeQssResolvedLayout } from '../../model/types.js'

const BASIC_COLOR_KEYWORDS = new Set([
  'aqua',
  'black',
  'blue',
  'currentcolor',
  'fuchsia',
  'gray',
  'green',
  'lime',
  'maroon',
  'navy',
  'olive',
  'orange',
  'purple',
  'red',
  'silver',
  'teal',
  'transparent',
  'white',
  'yellow',
])

export function parseNativeQssLogicalNumber(value: string): number | undefined {
  const match = /^(-?\d+(?:\.\d+)?)(?:px)?$/.exec(value.trim())
  if (!match)
    return undefined
  const number = Number(match[1])
  return Number.isFinite(number) && number >= 0 ? number : undefined
}

export function parseNativeQssCoordinateNumber(value: string): number | undefined {
  const match = /^(-?\d+(?:\.\d+)?)(?:px)?$/.exec(value.trim())
  if (!match)
    return undefined
  const number = Number(match[1])
  return Number.isFinite(number) ? number : undefined
}

export function parseNativeQssEdgeInsets(value: string): NativeQssEdgeInsetsValue | undefined {
  const parts = value.split(/\s+/).map(item => item.trim()).filter(Boolean)
  if (parts.length < 1 || parts.length > 4)
    return undefined

  const numbers = parts.map(parseNativeQssLogicalNumber)
  if (numbers.includes(undefined))
    return undefined

  const [top, right = top, bottom = top, left = right] = numbers as [number, number?, number?, number?]
  return { top, right, bottom, left }
}

export function parseNativeQssGap(value: string): NativeQssResolvedLayout | undefined {
  const parts = value.split(/\s+/).map(item => item.trim()).filter(Boolean)
  if (parts.length < 1 || parts.length > 2)
    return undefined

  const numbers = parts.map(parseNativeQssLogicalNumber)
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
  const match = /^-?\d+$/.exec(value.trim())
  if (!match)
    return undefined
  const number = Number(value)
  return Number.isSafeInteger(number) ? number : undefined
}

export function parseNativeQssOpacity(value: string): number | undefined {
  const number = Number(value)
  if (!Number.isFinite(number))
    return undefined
  return Math.min(1, Math.max(0, number))
}

export function parseNativeQssLetterSpacing(value: string): number | undefined {
  return value.toLowerCase() === 'normal'
    ? 0
    : parseNativeQssLogicalNumber(value)
}

export function parseNativeQssColor(value: string): string | undefined {
  const normalized = value.trim()
  if (!normalized)
    return undefined

  if (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(normalized))
    return normalized

  const keyword = normalized.toLowerCase()
  if (BASIC_COLOR_KEYWORDS.has(keyword))
    return normalized

  const rgb = normalized.match(/^rgba?\((.*)\)$/i)
  if (!rgb)
    return undefined

  const parts = rgb[1].split(',').map(part => part.trim())
  if (parts.length !== (keyword.startsWith('rgba') ? 4 : 3))
    return undefined

  const [red, green, blue, alpha] = parts
  if (![red, green, blue].every(isNativeQssRgbChannel))
    return undefined
  if (alpha !== undefined && !isNativeQssAlphaChannel(alpha))
    return undefined

  return normalized
}

export function parseNativeQssFontFamilyList(value: string): string[] | undefined {
  const families = value
    .split(',')
    .map(item => item.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean)

  return families.length > 0 ? families : undefined
}

function isNativeQssRgbChannel(value: string): boolean {
  if (!/^\d+(?:\.\d+)?$/.test(value))
    return false
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 && number <= 255
}

function isNativeQssAlphaChannel(value: string): boolean {
  if (!/^(?:0|1|0?\.\d+)$/.test(value))
    return false
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 && number <= 1
}

/** A CSS percentage as a fraction: `50%` → 0.5. Negative only where allowed. */
export function parseNativeQssPercent(value: string, allowNegative = false): number | undefined {
  const match = /^(-?(?:\d+(?:\.\d+)?|\.\d+))%$/.exec(value.trim())
  if (!match)
    return undefined
  const percent = Number(match[1])
  return Number.isFinite(percent) && (allowNegative || percent >= 0) ? percent / 100 : undefined
}

/** `margin` with logical px or `auto` on each side, in CSS shorthand order. */
export function parseNativeQssMargin(value: string):
  { insets: NativeQssEdgeInsetsValue, auto: Partial<Record<keyof NativeQssEdgeInsetsValue, true>> } | undefined {
  const parts = value.split(/\s+/).map(item => item.trim()).filter(Boolean)
  if (parts.length < 1 || parts.length > 4)
    return undefined
  const sides = parts.map(part => part.toLowerCase() === 'auto' ? 'auto' as const : parseNativeQssLogicalNumber(part))
  if (sides.includes(undefined))
    return undefined
  const [top, right = top, bottom = top, left = right] = sides as Array<number | 'auto'>
  const insets = { top: 0, right: 0, bottom: 0, left: 0 }
  const auto: Partial<Record<keyof NativeQssEdgeInsetsValue, true>> = {}
  for (const [side, size] of [['top', top], ['right', right], ['bottom', bottom], ['left', left]] as const) {
    if (size === 'auto')
      auto[side] = true
    else
      insets[side] = size
  }
  return { insets, auto }
}

export function parseNativeQssFlexWrap(value: string): 'nowrap' | 'wrap' | undefined {
  const normalized = value.trim().toLowerCase()
  return normalized === 'wrap' || normalized === 'nowrap' ? normalized : undefined
}

/** Equal tracks: `repeat(3, 1fr)` or `1fr 1fr 1fr`. Returns the track count. */
export function parseNativeQssGridTemplate(value: string): number | undefined {
  const normalized = value.trim().toLowerCase().replace(/\s+/g, ' ')
  const repeat = /^repeat\(\s*(\d+)\s*,\s*1fr\s*\)$/.exec(normalized)
  const count = repeat ? Number(repeat[1]) : /^1fr( 1fr)*$/.test(normalized) ? normalized.split(' ').length : undefined
  return count !== undefined && Number.isInteger(count) && count >= 1 && count <= 64 ? count : undefined
}
