import type { NativeQssFilterFunction, NativeQssResolvedStyle as Style } from '../model/qss.js'
import { formatSrgbColor, parseCssColorToSrgb } from '../qss/style/color.js'

type Row = readonly [number, number, number, number]

/**
 * Red, green and blue rows of `[r, g, b, offset]` for straight-alpha sRGB.
 * Clamp each result to 0..1 before the next matrix.
 */
export type NativeUiColorMatrix = readonly [Row, Row, Row]

/** One step of a CSS `filter`, applied to the result of the step before it. */
export type NativeUiFilterStep
  /** Gaussian standard deviation in logical pixels, on premultiplied color. */
  = | { kind: 'blur', radius: number }
    | { kind: 'color', matrix: NativeUiColorMatrix }

/**
 * The steps of a style's `filter` in order, without the ones that change
 * nothing. Mirrors `quaui::paint::resolve_filter`.
 */
export function nativeUiFilterSteps(style: Style | undefined): NativeUiFilterStep[] {
  return (style?.filter ?? []).slice(0, 8).flatMap(fn => filterStep(fn) ?? [])
}

/** https://www.w3.org/TR/filter-effects-1/#ShorthandEquivalents */
function filterStep({ name, value }: NativeQssFilterFunction): NativeUiFilterStep | undefined {
  if (!Number.isFinite(value)) return undefined
  const color = (...matrix: [Row, Row, Row]): NativeUiFilterStep => ({ kind: 'color', matrix })
  const perChannel = (gain: number, offset: number) => color([gain, 0, 0, offset], [0, gain, 0, offset], [0, 0, gain, offset])
  const amount = Math.min(8, Math.max(0, value))
  const effect = Math.min(1, amount)
  const keep = 1 - effect
  switch (name) {
    case 'blur': return value > 0 ? { kind: 'blur', radius: Math.min(256, value) } : undefined
    case 'brightness': return amount === 1 ? undefined : perChannel(amount, 0)
    case 'contrast': return amount === 1 ? undefined : perChannel(amount, 0.5 - 0.5 * amount)
    case 'invert': return effect === 0 ? undefined : perChannel(1 - 2 * effect, effect)
    case 'grayscale': {
      if (effect === 0) return undefined
      const [r, g, b] = [0.2126, 0.7152, 0.0722]
      return color(
        [r + (1 - r) * keep, g - g * keep, b - b * keep, 0],
        [r - r * keep, g + (1 - g) * keep, b - b * keep, 0],
        [r - r * keep, g - g * keep, b + (1 - b) * keep, 0],
      )
    }
    case 'saturate': {
      if (amount === 1) return undefined
      const [r, g, b] = [0.213, 0.715, 0.072]
      return color(
        [r + (1 - r) * amount, g - g * amount, b - b * amount, 0],
        [r - r * amount, g + (1 - g) * amount, b - b * amount, 0],
        [r - r * amount, g - g * amount, b + (1 - b) * amount, 0],
      )
    }
    case 'sepia':
      if (effect === 0) return undefined
      return color(
        [0.393 + 0.607 * keep, 0.769 - 0.769 * keep, 0.189 - 0.189 * keep, 0],
        [0.349 - 0.349 * keep, 0.686 + 0.314 * keep, 0.168 - 0.168 * keep, 0],
        [0.272 - 0.272 * keep, 0.534 - 0.534 * keep, 0.131 + 0.869 * keep, 0],
      )
    case 'hue-rotate': {
      if (value % 360 === 0) return undefined
      const sin = Math.sin(value * Math.PI / 180), cos = Math.cos(value * Math.PI / 180)
      return color(
        [0.213 + cos * 0.787 - sin * 0.213, 0.715 - cos * 0.715 - sin * 0.715, 0.072 - cos * 0.072 + sin * 0.928, 0],
        [0.213 - cos * 0.213 + sin * 0.143, 0.715 + cos * 0.285 + sin * 0.140, 0.072 - cos * 0.072 - sin * 0.283, 0],
        [0.213 - cos * 0.213 - sin * 0.787, 0.715 - cos * 0.715 + sin * 0.715, 0.072 + cos * 0.928 + sin * 0.072, 0],
      )
    }
  }
}

/** The most matrices {@link mergeColorMatrices} returns, so that shaders can use a fixed array. */
export const MAX_COLOR_MATRICES = 8

function compose(first: NativeUiColorMatrix, then: NativeUiColorMatrix): NativeUiColorMatrix {
  const row = ([r, g, b, offset]: Row): Row => [0, 1, 2, 3].map(i =>
    r * first[0][i] + g * first[1][i] + b * first[2][i] + (i === 3 ? offset : 0)) as unknown as Row
  return [row(then[0]), row(then[1]), row(then[2])]
}

/** Whether every color stays a color, so that clamping the result changes nothing. */
const staysInRange = (matrix: NativeUiColorMatrix) => matrix.every(([r, g, b, offset]) => {
  const reach = [r, g, b].reduce(([low, high], v) => [low + Math.min(0, v), high + Math.max(0, v)], [offset, offset])
  return reach[0] >= -1e-9 && reach[1] <= 1 + 1e-9
})

/** The same color change in fewer matrices: neighbors combine unless a clamp between them matters. */
export function mergeColorMatrices(matrices: readonly NativeUiColorMatrix[]): NativeUiColorMatrix[] {
  const merged: NativeUiColorMatrix[] = []
  for (const matrix of matrices) {
    const last = merged.at(-1)
    if (last && (staysInRange(last) || merged.length === MAX_COLOR_MATRICES)) merged[merged.length - 1] = compose(last, matrix)
    else merged.push(matrix)
  }
  return merged
}

/** A CSS color after color matrices, in order. */
export function applyColorMatrices(color: string, matrices: readonly NativeUiColorMatrix[]): string {
  const source = matrices.length ? parseCssColorToSrgb(color) : undefined
  if (!source) return color
  const [r, g, b] = matrices.reduce<readonly number[]>((rgb, matrix) => matrix.map(row =>
    Math.min(1, Math.max(0, row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2] + row[3]))), [source.r, source.g, source.b])
  return formatSrgbColor({ r, g, b, a: source.a })
}
