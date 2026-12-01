// W3C CSS Color 4 & 5 parser and sRGB canonicalizer for QSS.
// Preserves legacy hex, comma-separated rgb/rgba, `transparent`, `currentColor`,
// and the 16 CSS1 basic keywords verbatim, while canonicalizing CSS Color 4
// named colors, space-separated rgb/rgba, hsl/hsla, hwb, oklab, oklch, and
// color-mix() into `#rrggbb` or `rgba(r, g, b, a)` for every backend.

const PRESERVED_KEYWORDS = new Set([
  'aqua', 'black', 'blue', 'currentcolor', 'fuchsia', 'gray', 'green', 'lime',
  'maroon', 'navy', 'olive', 'orange', 'purple', 'red', 'silver', 'teal',
  'transparent', 'white', 'yellow',
])

/** All 148 W3C CSS Color 4 named colors as 24-bit `0xRRGGBB` integers. */
const CSS_NAMED_COLORS: Readonly<Record<string, number>> = {
  aliceblue: 0xF0F8FF, antiquewhite: 0xFAEBD7, aqua: 0x00FFFF, aquamarine: 0x7FFFD4,
  azure: 0xF0FFFF, beige: 0xF5F5DC, bisque: 0xFFE4C4, black: 0x000000,
  blanchedalmond: 0xFFEBCD, blue: 0x0000FF, blueviolet: 0x8A2BE2, brown: 0xA52A2A,
  burlywood: 0xDEB887, cadetblue: 0x5F9EA0, chartreuse: 0x7FFF00, chocolate: 0xD2691E,
  coral: 0xFF7F50, cornflowerblue: 0x6495ED, cornsilk: 0xFFF8DC, crimson: 0xDC143C,
  cyan: 0x00FFFF, darkblue: 0x00008B, darkcyan: 0x008B8B, darkgoldenrod: 0xB8860B,
  darkgray: 0xA9A9A9, darkgreen: 0x006400, darkgrey: 0xA9A9A9, darkkhaki: 0xBDB76B,
  darkmagenta: 0x8B008B, darkolivegreen: 0x556B2F, darkorange: 0xFF8C00, darkorchid: 0x9932CC,
  darkred: 0x8B0000, darksalmon: 0xE9967A, darkseagreen: 0x8FBC8F, darkslateblue: 0x483D8B,
  darkslategray: 0x2F4F4F, darkslategrey: 0x2F4F4F, darkturquoise: 0x00CED1, darkviolet: 0x9400D3,
  deeppink: 0xFF1493, deepskyblue: 0x00BFFF, dimgray: 0x696969, dimgrey: 0x696969,
  dodgerblue: 0x1E90FF, firebrick: 0xB22222, floralwhite: 0xFFFAF0, forestgreen: 0x228B22,
  fuchsia: 0xFF00FF, gainsboro: 0xDCDCDC, ghostwhite: 0xF8F8FF, gold: 0xFFD700,
  goldenrod: 0xDAA520, gray: 0x808080, green: 0x008000, greenyellow: 0xADFF2F,
  grey: 0x808080, honeydew: 0xF0FFF0, hotpink: 0xFF69B4, indianred: 0xCD5C5C,
  indigo: 0x4B0082, ivory: 0xFFFFF0, khaki: 0xF0E68C, lavender: 0xE6E6FA,
  lavenderblush: 0xFFF0F5, lawngreen: 0x7CFC00, lemonchiffon: 0xFFFACD, lightblue: 0xADD8E6,
  lightcoral: 0xF08080, lightcyan: 0xE0FFFF, lightgoldenrodyellow: 0xFAFAD2, lightgray: 0xD3D3D3,
  lightgreen: 0x90EE90, lightgrey: 0xD3D3D3, lightpink: 0xFFB6C1, lightsalmon: 0xFFA07A,
  lightseagreen: 0x20B2AA, lightskyblue: 0x87CEFA, lightslategray: 0x778899, lightslategrey: 0x778899,
  lightsteelblue: 0xB0C4DE, lightyellow: 0xFFFFE0, lime: 0x00FF00, limegreen: 0x32CD32,
  linen: 0xFAF0E6, magenta: 0xFF00FF, maroon: 0x800000, mediumaquamarine: 0x66CDAA,
  mediumblue: 0x0000CD, mediumorchid: 0xBA55D3, mediumpurple: 0x9370DB, mediumseagreen: 0x3CB371,
  mediumslateblue: 0x7B68EE, mediumspringgreen: 0x00FA9A, mediumturquoise: 0x48D1CC, mediumvioletred: 0xC71585,
  midnightblue: 0x191970, mintcream: 0xF5FFFA, mistyrose: 0xFFE4E1, moccasin: 0xFFE4B5,
  navajowhite: 0xFFDEAD, navy: 0x000080, oldlace: 0xFDF5E6, olive: 0x808000,
  olivedrab: 0x6B8E23, orange: 0xFFA500, orangered: 0xFF4500, orchid: 0xDA70D6,
  palegoldenrod: 0xEEE8AA, palegreen: 0x98FB98, paleturquoise: 0xAFEEEE, palevioletred: 0xDB7093,
  papayawhip: 0xFFEFD5, peachpuff: 0xFFDAB9, peru: 0xCD853F, pink: 0xFFC0CB,
  plum: 0xDDA0DD, powderblue: 0xB0E0E6, purple: 0x800080, rebeccapurple: 0x663399,
  red: 0xFF0000, rosybrown: 0xBC8F8F, royalblue: 0x4169E1, saddlebrown: 0x8B4513,
  salmon: 0xFA8072, sandybrown: 0xF4A460, seagreen: 0x2E8B57, seashell: 0xFFF5EE,
  sienna: 0xA0522D, silver: 0xC0C0C0, skyblue: 0x87CEEB, slateblue: 0x6A5ACD,
  slategray: 0x708090, slategrey: 0x708090, snow: 0xFFFAFA, springgreen: 0x00FF7F,
  steelblue: 0x4682B4, tan: 0xD2B48C, teal: 0x008080, thistle: 0xD8BFD8,
  tomato: 0xFF6347, turquoise: 0x40E0D0, violet: 0xEE82EE, wheat: 0xF5DEB3,
  white: 0xFFFFFF, whitesmoke: 0xF5F5F5, yellow: 0xFFFF00, yellowgreen: 0x9ACD32,
}

/** Normalized sRGB channels `r, g, b` in `0..1` and straight `a` in `0..1`. */
export interface SrgbColor {
  r: number
  g: number
  b: number
  a: number
}

export function parseNativeQssColor(value: string): string | undefined {
  const normalized = value.trim()
  if (!normalized)
    return undefined

  if (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(normalized))
    return normalized

  const keyword = normalized.toLowerCase()
  if (PRESERVED_KEYWORDS.has(keyword))
    return normalized

  const hex = CSS_NAMED_COLORS[keyword]
  if (hex !== undefined)
    return `#${hex.toString(16).padStart(6, '0')}`

  // Preserve valid legacy comma-separated rgb(...) / rgba(...) strings verbatim.
  if (isLegacyCommaRgb(normalized))
    return normalized

  const parsed = parseCssColorToSrgb(normalized)
  return parsed ? formatSrgbColor(parsed) : undefined
}

function isLegacyCommaRgb(value: string): boolean {
  const match = /^rgba?\(([^/]*)\)$/i.exec(value)
  if (!match || !match[1].includes(','))
    return false
  const parts = match[1].split(',').map(part => part.trim())
  const isRgba = value.toLowerCase().startsWith('rgba')
  if (parts.length !== (isRgba ? 4 : 3))
    return false
  const [r, g, b, a] = parts
  if (![r, g, b].every(isRgbNumberChannel))
    return false
  if (a !== undefined && !isUnitNumberAlpha(a))
    return false
  return true
}

function isRgbNumberChannel(value: string): boolean {
  if (!/^\d+(?:\.\d+)?$/.test(value))
    return false
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 && n <= 255
}

function isUnitNumberAlpha(value: string): boolean {
  if (!/^(?:0|1|0?\.\d+)$/.test(value))
    return false
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 && n <= 1
}

export function parseCssColorToSrgb(value: string): SrgbColor | undefined {
  const trimmed = value.trim()
  const lower = trimmed.toLowerCase()
  if (lower === 'transparent')
    return { r: 0, g: 0, b: 0, a: 0 }

  const named = CSS_NAMED_COLORS[lower]
  if (named !== undefined) {
    return {
      r: ((named >> 16) & 0xFF) / 255,
      g: ((named >> 8) & 0xFF) / 255,
      b: (named & 0xFF) / 255,
      a: 1,
    }
  }

  if (trimmed.startsWith('#'))
    return parseHexColor(trimmed)

  const fnMatch = /^([a-z-]+)\((.*)\)$/i.exec(trimmed)
  if (!fnMatch)
    return undefined
  const fnName = fnMatch[1].toLowerCase()
  const body = fnMatch[2].trim()

  switch (fnName) {
    case 'rgb':
    case 'rgba':
      return parseRgbFunction(body)
    case 'hsl':
    case 'hsla':
      return parseHslFunction(body)
    case 'hwb':
      return parseHwbFunction(body)
    case 'oklab':
      return parseOklabFunction(body)
    case 'oklch':
      return parseOklchFunction(body)
    case 'color-mix':
      return parseColorMixFunction(body)
    default:
      return undefined
  }
}

function parseHexColor(hex: string): SrgbColor | undefined {
  const raw = hex.slice(1)
  if (raw.length === 3 || raw.length === 4) {
    if (!/^[0-9a-f]+$/i.test(raw))
      return undefined
    const r = Number.parseInt(raw[0] + raw[0], 16) / 255
    const g = Number.parseInt(raw[1] + raw[1], 16) / 255
    const b = Number.parseInt(raw[2] + raw[2], 16) / 255
    const a = raw.length === 4 ? Number.parseInt(raw[3] + raw[3], 16) / 255 : 1
    return { r, g, b, a }
  }
  if (raw.length === 6 || raw.length === 8) {
    if (!/^[0-9a-f]+$/i.test(raw))
      return undefined
    const r = Number.parseInt(raw.slice(0, 2), 16) / 255
    const g = Number.parseInt(raw.slice(2, 4), 16) / 255
    const b = Number.parseInt(raw.slice(4, 6), 16) / 255
    const a = raw.length === 8 ? Number.parseInt(raw.slice(6, 8), 16) / 255 : 1
    return { r, g, b, a }
  }
  return undefined
}

function splitColorArgs(body: string): { channels: string[], alpha?: string, comma: boolean } | undefined {
  if (body.includes(',')) {
    if (body.includes('/'))
      return undefined
    const parts = splitTopLevelByChar(body, ',')
    if (!parts || (parts.length !== 3 && parts.length !== 4))
      return undefined
    return { channels: parts.slice(0, 3), alpha: parts[3], comma: true }
  }
  const slashParts = splitTopLevelByChar(body, '/')
  if (!slashParts || slashParts.length > 2)
    return undefined
  const channels = slashParts[0].trim().split(/\s+/).filter(Boolean)
  if (channels.length !== 3)
    return undefined
  const alpha = slashParts[1]?.trim()
  if (slashParts.length === 2 && !alpha)
    return undefined
  return { channels, alpha, comma: false }
}

function parseRgbFunction(body: string): SrgbColor | undefined {
  const split = splitColorArgs(body)
  if (!split)
    return undefined
  const isPct = split.channels.map(ch => ch.endsWith('%'))
  // Legacy comma syntax forbids mixing numbers and percentages across R, G, B.
  if (split.comma && isPct.some(Boolean) && !isPct.every(Boolean))
    return undefined
  const rgb = split.channels.map((token) => {
    if (token.endsWith('%')) {
      const pct = parseBoundedNumber(token.slice(0, -1), 0, 100)
      return pct === undefined ? undefined : pct / 100
    }
    const ch = parseBoundedNumber(token, 0, 255)
    return ch === undefined ? undefined : ch / 255
  })
  if (rgb.includes(undefined))
    return undefined
  const a = split.alpha === undefined ? 1 : parseAlphaValue(split.alpha)
  if (a === undefined)
    return undefined
  return { r: rgb[0]!, g: rgb[1]!, b: rgb[2]!, a }
}

function parseHslFunction(body: string): SrgbColor | undefined {
  const split = splitColorArgs(body)
  if (!split)
    return undefined
  const h = parseHueDegrees(split.channels[0])
  const s = parseStrictPercentage(split.channels[1], 0, 100)
  const l = parseStrictPercentage(split.channels[2], 0, 100)
  const a = split.alpha === undefined ? 1 : parseAlphaValue(split.alpha)
  if (h === undefined || s === undefined || l === undefined || a === undefined)
    return undefined
  return hslToSrgb(h, s / 100, l / 100, a)
}

function parseHwbFunction(body: string): SrgbColor | undefined {
  const split = splitColorArgs(body)
  if (!split || split.comma)
    return undefined
  const h = parseHueDegrees(split.channels[0])
  const w = parseStrictPercentage(split.channels[1], 0, 100)
  const b = parseStrictPercentage(split.channels[2], 0, 100)
  const a = split.alpha === undefined ? 1 : parseAlphaValue(split.alpha)
  if (h === undefined || w === undefined || b === undefined || a === undefined)
    return undefined
  let wf = w / 100
  let bf = b / 100
  if (wf + bf >= 1) {
    const gray = wf / (wf + bf)
    return { r: gray, g: gray, b: gray, a }
  }
  const base = hslToSrgb(h, 1, 0.5, a)
  const factor = 1 - wf - bf
  return {
    r: base.r * factor + wf,
    g: base.g * factor + wf,
    b: base.b * factor + wf,
    a,
  }
}

function parseOklabFunction(body: string): SrgbColor | undefined {
  const split = splitColorArgs(body)
  if (!split || split.comma)
    return undefined
  const L = parseOklabLightness(split.channels[0])
  const aVal = parseOklabAxis(split.channels[1])
  const bVal = parseOklabAxis(split.channels[2])
  const alpha = split.alpha === undefined ? 1 : parseAlphaValue(split.alpha)
  if (L === undefined || aVal === undefined || bVal === undefined || alpha === undefined)
    return undefined
  return oklabToSrgb(L, aVal, bVal, alpha)
}

function parseOklchFunction(body: string): SrgbColor | undefined {
  const split = splitColorArgs(body)
  if (!split || split.comma)
    return undefined
  const L = parseOklabLightness(split.channels[0])
  const C = parseOklchChroma(split.channels[1])
  const H = split.channels[2].toLowerCase() === 'none' ? 0 : parseHueDegrees(split.channels[2])
  const alpha = split.alpha === undefined ? 1 : parseAlphaValue(split.alpha)
  if (L === undefined || C === undefined || H === undefined || alpha === undefined)
    return undefined
  const rad = (H * Math.PI) / 180
  return oklabToSrgb(L, C * Math.cos(rad), C * Math.sin(rad), alpha)
}

function parseColorMixFunction(body: string): SrgbColor | undefined {
  const parts = splitTopLevelByChar(body, ',')
  if (!parts || parts.length !== 3)
    return undefined
  const spaceMatch = /^in\s+(srgb|srgb-linear|hsl|oklab|oklch)$/i.exec(parts[0].trim())
  if (!spaceMatch)
    return undefined
  const space = spaceMatch[1].toLowerCase() as 'srgb' | 'srgb-linear' | 'hsl' | 'oklab' | 'oklch'
  const stop1 = parseColorMixStop(parts[1].trim())
  const stop2 = parseColorMixStop(parts[2].trim())
  if (!stop1 || !stop2)
    return undefined

  let p1: number
  let p2: number
  if (stop1.percent === undefined && stop2.percent === undefined) {
    p1 = 50
    p2 = 50
  }
  else if (stop1.percent === undefined) {
    p2 = stop2.percent!
    p1 = 100 - p2
  }
  else if (stop2.percent === undefined) {
    p1 = stop1.percent
    p2 = 100 - p1
  }
  else {
    p1 = stop1.percent
    p2 = stop2.percent
  }
  if (p1 + p2 <= 0)
    return undefined

  const sum = p1 + p2
  const alphaScale = sum < 100 ? sum / 100 : 1
  const w1 = p1 / sum
  const w2 = p2 / sum
  return mixColors(space, stop1.color, stop2.color, w1, w2, alphaScale)
}

function parseColorMixStop(raw: string): { color: SrgbColor, percent?: number } | undefined {
  // Optional trailing or leading percentage (`#5ac8fa 70%` or `70% #5ac8fa`).
  const trailing = /^(\S(?:.*\S)?)\s+(\d+(?:\.\d+)?)%$/.exec(raw)
  if (trailing) {
    const pct = Number(trailing[2])
    const color = parseCssColorToSrgb(trailing[1])
    return color && Number.isFinite(pct) && pct >= 0 && pct <= 100 ? { color, percent: pct } : undefined
  }
  const leading = /^(\d+(?:\.\d+)?)%\s+(\S(?:.*\S)?)$/.exec(raw)
  if (leading) {
    const pct = Number(leading[1])
    const color = parseCssColorToSrgb(leading[2])
    return color && Number.isFinite(pct) && pct >= 0 && pct <= 100 ? { color, percent: pct } : undefined
  }
  const color = parseCssColorToSrgb(raw)
  return color ? { color } : undefined
}

function mixColors(
  space: 'srgb' | 'srgb-linear' | 'hsl' | 'oklab' | 'oklch',
  c1: SrgbColor,
  c2: SrgbColor,
  w1: number,
  w2: number,
  alphaScale: number,
): SrgbColor {
  const outAlpha = c1.a * w1 + c2.a * w2
  const finalAlpha = clamp01(outAlpha * alphaScale)
  if (outAlpha <= 1e-7)
    return { r: 0, g: 0, b: 0, a: 0 }

  if (space === 'srgb') {
    return {
      r: clamp01((c1.r * c1.a * w1 + c2.r * c2.a * w2) / outAlpha),
      g: clamp01((c1.g * c1.a * w1 + c2.g * c2.a * w2) / outAlpha),
      b: clamp01((c1.b * c1.a * w1 + c2.b * c2.a * w2) / outAlpha),
      a: finalAlpha,
    }
  }
  if (space === 'srgb-linear') {
    const r = srgbToLinear(c1.r) * c1.a * w1 + srgbToLinear(c2.r) * c2.a * w2
    const g = srgbToLinear(c1.g) * c1.a * w1 + srgbToLinear(c2.g) * c2.a * w2
    const b = srgbToLinear(c1.b) * c1.a * w1 + srgbToLinear(c2.b) * c2.a * w2
    return {
      r: linearToSrgb(r / outAlpha),
      g: linearToSrgb(g / outAlpha),
      b: linearToSrgb(b / outAlpha),
      a: finalAlpha,
    }
  }
  if (space === 'hsl') {
    const [h1, s1, l1] = srgbToHsl(c1)
    const [h2, s2, l2] = srgbToHsl(c2)
    const h = interpolateHueShorter(h1, s1 < 1e-6, h2, s2 < 1e-6, w1, w2)
    const s = (s1 * c1.a * w1 + s2 * c2.a * w2) / outAlpha
    const l = (l1 * c1.a * w1 + l2 * c2.a * w2) / outAlpha
    return hslToSrgb(h, clamp01(s), clamp01(l), finalAlpha)
  }
  const lab1 = srgbToOklab(c1)
  const lab2 = srgbToOklab(c2)
  if (space === 'oklab') {
    const L = (lab1.L * c1.a * w1 + lab2.L * c2.a * w2) / outAlpha
    const a = (lab1.a * c1.a * w1 + lab2.a * c2.a * w2) / outAlpha
    const b = (lab1.b * c1.a * w1 + lab2.b * c2.a * w2) / outAlpha
    return oklabToSrgb(L, a, b, finalAlpha)
  }
  // oklch
  const cChroma1 = Math.hypot(lab1.a, lab1.b)
  const cChroma2 = Math.hypot(lab2.a, lab2.b)
  const h1 = ((Math.atan2(lab1.b, lab1.a) * 180) / Math.PI + 360) % 360
  const h2 = ((Math.atan2(lab2.b, lab2.a) * 180) / Math.PI + 360) % 360
  const L = (lab1.L * c1.a * w1 + lab2.L * c2.a * w2) / outAlpha
  const C = (cChroma1 * c1.a * w1 + cChroma2 * c2.a * w2) / outAlpha
  const H = interpolateHueShorter(h1, cChroma1 < 1e-5, h2, cChroma2 < 1e-5, w1, w2)
  const rad = (H * Math.PI) / 180
  return oklabToSrgb(L, C * Math.cos(rad), C * Math.sin(rad), finalAlpha)
}

function interpolateHueShorter(h1: number, powerless1: boolean, h2: number, powerless2: boolean, w1: number, w2: number): number {
  if (powerless1 && powerless2) return 0
  if (powerless1) return h2
  if (powerless2) return h1
  let diff = h2 - h1
  if (diff > 180) diff -= 360
  else if (diff < -180) diff += 360
  return ((h1 + diff * (w2 / (w1 + w2))) % 360 + 360) % 360
}

function hslToSrgb(hDeg: number, s: number, l: number, a: number): SrgbColor {
  const h = ((hDeg % 360) + 360) % 360
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  let [r1, g1, b1] = [0, 0, 0]
  if (h < 60) [r1, g1, b1] = [c, x, 0]
  else if (h < 120) [r1, g1, b1] = [x, c, 0]
  else if (h < 180) [r1, g1, b1] = [0, c, x]
  else if (h < 240) [r1, g1, b1] = [0, x, c]
  else if (h < 300) [r1, g1, b1] = [x, 0, c]
  else [r1, g1, b1] = [c, 0, x]
  return { r: clamp01(r1 + m), g: clamp01(g1 + m), b: clamp01(b1 + m), a }
}

function srgbToHsl(c: SrgbColor): [number, number, number] {
  const max = Math.max(c.r, c.g, c.b)
  const min = Math.min(c.r, c.g, c.b)
  const d = max - min
  const l = (max + min) / 2
  if (d === 0) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  let h = 0
  if (max === c.r) h = ((c.g - c.b) / d) % 6
  else if (max === c.g) h = (c.b - c.r) / d + 2
  else h = (c.r - c.g) / d + 4
  return [(h * 60 + 360) % 360, s, l]
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function linearToSrgb(c: number): number {
  const clamped = clamp01(c)
  return clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055
}

function oklabToSrgb(L: number, a: number, b: number, alpha: number): SrgbColor {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b
  const l = l_ * l_ * l_
  const m = m_ * m_ * m_
  const s = s_ * s_ * s_
  const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  return {
    r: linearToSrgb(rLin),
    g: linearToSrgb(gLin),
    b: linearToSrgb(bLin),
    a: alpha,
  }
}

function srgbToOklab(c: SrgbColor): { L: number, a: number, b: number } {
  const r = srgbToLinear(c.r)
  const g = srgbToLinear(c.g)
  const b = srgbToLinear(c.b)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return {
    L: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  }
}

export function formatSrgbColor(c: SrgbColor): string {
  const r = Math.round(clamp01(c.r) * 255)
  const g = Math.round(clamp01(c.g) * 255)
  const b = Math.round(clamp01(c.b) * 255)
  const a = Math.round(clamp01(c.a) * 10000) / 10000
  if (a >= 1)
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
  return `rgba(${r}, ${g}, ${b}, ${a})`
}

function parseBoundedNumber(raw: string, min: number, max: number): number | undefined {
  if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw))
    return undefined
  const n = Number(raw)
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined
}

function parseStrictPercentage(raw: string, min: number, max: number): number | undefined {
  if (!raw.endsWith('%'))
    return undefined
  return parseBoundedNumber(raw.slice(0, -1), min, max)
}

function parseAlphaValue(raw: string): number | undefined {
  if (raw.endsWith('%')) {
    const pct = parseBoundedNumber(raw.slice(0, -1), 0, 100)
    return pct === undefined ? undefined : pct / 100
  }
  return parseBoundedNumber(raw, 0, 1)
}

function parseHueDegrees(raw: string): number | undefined {
  const match = /^(-?(?:\d+(?:\.\d+)?|\.\d+))(deg|rad|turn|grad)?$/i.exec(raw)
  if (!match)
    return undefined
  const n = Number(match[1])
  if (!Number.isFinite(n))
    return undefined
  const unit = (match[2] || 'deg').toLowerCase()
  const deg = unit === 'rad' ? n * (180 / Math.PI) : unit === 'turn' ? n * 360 : unit === 'grad' ? n * 0.9 : n
  return ((deg % 360) + 360) % 360
}

function parseOklabLightness(raw: string): number | undefined {
  if (raw.endsWith('%')) {
    const pct = parseBoundedNumber(raw.slice(0, -1), 0, 100)
    return pct === undefined ? undefined : pct / 100
  }
  return parseBoundedNumber(raw, 0, 1)
}

function parseOklabAxis(raw: string): number | undefined {
  if (raw.endsWith('%')) {
    const pct = parseBoundedNumber(raw.slice(0, -1), -200, 200)
    return pct === undefined ? undefined : (pct / 100) * 0.4
  }
  return parseBoundedNumber(raw, -1, 1)
}

function parseOklchChroma(raw: string): number | undefined {
  if (raw.endsWith('%')) {
    const pct = parseBoundedNumber(raw.slice(0, -1), 0, 200)
    return pct === undefined ? undefined : (pct / 100) * 0.4
  }
  return parseBoundedNumber(raw, 0, 2)
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n))
}

function splitTopLevelByChar(value: string, delimiter: string): string[] | undefined {
  const parts: string[] = []
  let current = ''
  let depth = 0
  for (const ch of value) {
    if (ch === '(') {
      depth += 1
      current += ch
    }
    else if (ch === ')') {
      depth -= 1
      if (depth < 0)
        return undefined
      current += ch
    }
    else if (ch === delimiter && depth === 0) {
      if (!current.trim())
        return undefined
      parts.push(current.trim())
      current = ''
    }
    else {
      current += ch
    }
  }
  if (depth !== 0 || !current.trim())
    return undefined
  parts.push(current.trim())
  return parts
}
