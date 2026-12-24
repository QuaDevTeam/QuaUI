import type { NativeQssResolvedStyle } from '../model/qss.js'
import type { NativeUiSurfaceTextRunProjection } from '../model/surface.js'
import { measureTextRuns } from '../shared/text-layout.js'

/** The size of a laid-out run of text in logical pixels. */
export interface NativeUiTextSize {
  width: number
  height: number
}

/**
 * Measures text for layout with the fonts a host paints. `maxWidth` is the
 * width lines must wrap to: `undefined` asks for the max-content size and `0`
 * for the min-content size. Apply the style's `whiteSpace`, font, letter
 * spacing, line height and text transform. Results are snapped to 1/64 px.
 * Mirrors the Rust `quaui::text::TextMeasure` trait.
 */
export interface NativeUiTextMeasure {
  (text: string, style: NativeQssResolvedStyle, maxWidth?: number): NativeUiTextSize
  /** From the top of a line of this height to its baseline. Without it, a font reaches 0.8 em above the baseline and 0.2 em below. */
  baseline?: (style: NativeQssResolvedStyle, lineHeight: number) => number
  /** Measures a paragraph of mixed styles in a host that wraps those itself. Without it, `nativeUiTextLayout` does. */
  runs?: (runs: readonly NativeUiSurfaceTextRunProjection[], style: NativeQssResolvedStyle, maxWidth?: number) => NativeUiTextSize
}

/** The font size hosts paint when a style sets none. */
export const DEFAULT_FONT_SIZE = 24
/** CSS `line-height: normal` as a multiple of the font size. */
export const NORMAL_LINE_HEIGHT = 1.2

function fontSize(style: NativeQssResolvedStyle): number {
  const size = style.fontSize
  return typeof size === 'number' && Number.isFinite(size) && size > 0 ? size : DEFAULT_FONT_SIZE
}

function lineHeight(style: NativeQssResolvedStyle): number {
  const height = style.lineHeight
  return typeof height === 'number' && Number.isFinite(height) && height > 0 ? height : fontSize(style) * NORMAL_LINE_HEIGHT
}

/** Snap to 1/64 px so the TSX and Rust (f32) layout engines see identical inputs. */
export function snapTextLength(value: number): number {
  return Number.isFinite(value) ? Math.round(Math.max(0, value) * 64) / 64 : 0
}

/** An East Asian character that takes a whole em and can end or start a line. */
export function isWideCharacter(code: number): boolean {
  return (code >= 0x1100 && code <= 0x115F)
    || (code >= 0x2E80 && code <= 0x303E)
    || (code >= 0x3041 && code <= 0x33FF)
    || (code >= 0x3400 && code <= 0x4DBF)
    || (code >= 0x4E00 && code <= 0x9FFF)
    || (code >= 0xA000 && code <= 0xA4CF)
    || (code >= 0xAC00 && code <= 0xD7A3)
    || (code >= 0xF900 && code <= 0xFAFF)
    || (code >= 0xFE30 && code <= 0xFE4F)
    || (code >= 0xFF00 && code <= 0xFF60)
    || (code >= 0xFFE0 && code <= 0xFFE6)
    || (code >= 0x20000 && code <= 0x3FFFD)
}

/**
 * Font-independent metrics for layout without a host, identical to Rust's
 * `EstimatedText`: a wide East Asian character advances 1 em, a space 0.25 em
 * and any other character 0.5 em, plus letter spacing. Lines are
 * `lineHeight` tall, 1.2 em by default. Wrapping follows CSS `white-space`,
 * breaking after spaces and around wide characters.
 */
export function estimateTextSize(text: string, style: NativeQssResolvedStyle, maxWidth?: number): NativeUiTextSize {
  const size = fontSize(style)
  const spacing = typeof style.letterSpacing === 'number' && Number.isFinite(style.letterSpacing) ? style.letterSpacing : 0
  const advance = (ch: string) => {
    const em = ch === ' ' ? 0.25 : isWideCharacter(ch.codePointAt(0)!) ? 1 : 0.5
    return em * size + spacing
  }
  const sum = (segment: string) => {
    let total = 0
    for (const ch of segment)
      total += advance(ch)
    return total
  }
  const whiteSpace = style.whiteSpace ?? 'normal'
  const wraps = whiteSpace !== 'nowrap' && whiteSpace !== 'pre'
  const collapseSpaces = whiteSpace !== 'pre' && whiteSpace !== 'pre-wrap'
  const keepNewlines = whiteSpace !== 'normal' && whiteSpace !== 'nowrap'
  const limit = wraps ? maxWidth : undefined

  let width = 0
  let lines = 0
  for (const hardLine of hardLines(text, collapseSpaces, keepNewlines)) {
    lines += 1
    // Greedy fill. Spaces at the end of a line hang and add no width.
    let line = 0
    let pendingSpace = 0
    for (const segment of segments(hardLine)) {
      if (segment.startsWith(' ')) {
        pendingSpace += sum(segment)
        continue
      }
      const segmentWidth = sum(segment)
      if (limit !== undefined && line > 0 && line + pendingSpace + segmentWidth > limit) {
        width = Math.max(width, line)
        lines += 1
        line = segmentWidth
        pendingSpace = 0
        continue
      }
      line += pendingSpace + segmentWidth
      pendingSpace = 0
    }
    width = Math.max(width, line)
  }
  return { width, height: lines * lineHeight(style) }
}

function hardLines(text: string, collapseSpaces: boolean, keepNewlines: boolean): string[] {
  let normalized = text.replaceAll('\r\n', '\n').replaceAll('\t', ' ')
  if (!keepNewlines)
    normalized = normalized.replaceAll('\n', ' ')
  return normalized.split('\n').map((line) => {
    if (!collapseSpaces)
      return line
    let collapsed = ''
    for (const ch of line) {
      if (!(ch === ' ' && collapsed.endsWith(' ')))
        collapsed += ch
    }
    return collapsed.replace(/^ +| +$/g, '')
  })
}

function segments(line: string): string[] {
  const result: string[] = []
  let current = ''
  let last: number | undefined
  for (const ch of line) {
    const cls = ch === ' ' ? 0 : isWideCharacter(ch.codePointAt(0)!) ? 1 : 2
    if (current && (last !== cls || cls === 1)) {
      result.push(current)
      current = ''
    }
    current += ch
    last = cls
  }
  if (current)
    result.push(current)
  return result
}

/** Kinds measured from their `text` when an axis has no explicit size. */
export function isMeasuredTextKind(kind: string): boolean {
  return kind === 'Text' || kind === 'Button' || kind === 'Label'
}

/**
 * Measure a node's text with the effective style: a button keeps its label on
 * one line unless its style says otherwise, as the DOM backend paints it.
 */
export function measureNodeText(
  measure: NativeUiTextMeasure,
  kind: string,
  text: string,
  style: NativeQssResolvedStyle,
  maxWidth?: number,
  runs?: readonly NativeUiSurfaceTextRunProjection[],
): NativeUiTextSize {
  const effective = kind === 'Button' && style.whiteSpace === undefined ? { ...style, whiteSpace: 'nowrap' as const } : style
  const size = runs?.length ? measureTextRuns(runs, effective, maxWidth, measure) : measure(text, effective, maxWidth)
  return { width: snapTextLength(size.width), height: snapTextLength(size.height) }
}
