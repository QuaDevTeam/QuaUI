import type { NativeQssResolvedStyle as Style } from '../model/qss.js'
import type { NativeUiSurfaceNodeProjection as Node, NativeUiSurfaceRect as Rect, NativeUiSurfaceTextRunProjection as Run } from '../model/surface.js'
import { DEFAULT_FONT_SIZE, estimateTextSize, isWideCharacter, type NativeUiTextMeasure, type NativeUiTextSize } from '../projection/text-measure.js'
import type { NativeQssInteractivePseudoState as State } from '../model/qss.js'
import { contentBox } from './space.js'

/** The part of a run on one line. */
export interface NativeUiTextFragment {
  /** Index of the run. */
  run: number
  /** What to draw, with white space collapsed and `text-transform` applied. */
  text: string
  x: number
  width: number
  /** The top and height of the run's font, for its background and pointer input. Text drawn here with this line height sits on `baseline`. */
  top: number
  height: number
  baseline: number
}

export interface NativeUiTextLayout extends NativeUiTextSize {
  fragments: NativeUiTextFragment[]
}

/** Rounding in measured boxes must not wrap text that fits them. */
const SLACK = 1 / 64

/** Characters that cannot start a line. */
const NO_START = new Set('、。，．：；？！…‥・％‰）」』】〕〉》〗〙］｝’”々〻゛゜\u3099\u309Aゝゞヽヾ!%),.:;?]}')
/** Characters that cannot end a line. */
const NO_END = new Set('（「『【〔〈《〖〘［｛‘“$([{')
const LETTER = /\p{Alphabetic}/u
const LETTER_OR_NUMBER = /[\p{Alphabetic}\p{N}]/u

type Piece = { run: number, text: string }
type Placed = Piece & { width: number }
type Segment = { space: boolean, pieces: Piece[] }
type HardLine = { characters: Piece[], newline?: number }
/** `hung` lists runs that only have white space here, which takes no width but counts for the height. */
type Line = { items: Placed[], width: number, hung: number[] }

/** The style a run is painted with: its own over the text's, and its state's over both. */
export function nativeUiRunStyle(style: Style | undefined, run: Run, state?: State): Style {
  const own = { ...run.style, ...state && run.stateStyles?.[state] }
  const merged: Style = { ...style, backgroundColor: undefined, ...own }
  // A span cannot take away the decoration of the text around it.
  if (own.textDecoration === 'none' && style?.textDecoration)
    merged.textDecoration = style.textDecoration
  return merged
}

class RunFont {
  private margin?: number
  private readonly style: Style
  private box?: { above: number, below: number, normalAbove: number, normal: number }

  constructor(private readonly measure: NativeUiTextMeasure, style: Style) {
    this.style = { ...style, whiteSpace: 'pre', textTransform: undefined }
  }

  width(text: string): number {
    if (!text.startsWith(' ') && !text.endsWith(' ')) return this.measure(text, this.style).width
    // Hosts may leave out spaces at an edge, so measure them between two letters.
    this.margin ??= this.measure('xx', this.style).width
    return this.measure(`x${text}x`, this.style).width - this.margin
  }

  /** Add pieces to the end of a line. Fonts kern across words, so a run is measured whole. */
  static extend({ hung, items: before }: Line, pieces: readonly Piece[], fonts: readonly RunFont[]): Line {
    const items = [...before]
    for (const { run, text } of pieces) {
      const last = items.at(-1)
      const whole = last?.run === run ? items.pop()!.text + text : text
      items.push({ run, text: whole, width: fonts[run]!.width(whole) })
    }
    let width = 0
    for (const item of items) width += item.width
    return { items, width, hung }
  }

  /** What this font adds above and below the baseline, with its line height and without. */
  get extent() {
    if (!this.box) {
      const { lineHeight, fontSize } = this.style
      const size = typeof fontSize === 'number' && Number.isFinite(fontSize) && fontSize > 0 ? fontSize : DEFAULT_FONT_SIZE
      const line = this.measure('x', this.style).height
      const plain: Style = { ...this.style, lineHeight: undefined }
      const normal = lineHeight === undefined ? line : this.measure('x', plain).height
      const baseline = (style: Style, height: number) => this.measure.baseline?.(style, height) ?? height / 2 + size * 0.3
      const above = baseline(this.style, line)
      this.box = { above, below: line - above, normalAbove: lineHeight === undefined ? above : baseline(plain, normal), normal }
    }
    return this.box
  }
}

/**
 * Break the runs of one paragraph into lines, as CSS inline layout does.
 * White space collapses across runs, a run's edge is no place to break, and
 * the runs of a line share a baseline. `width` is the box to wrap and align
 * in; without one, lines end only at preserved newlines. Coordinates start at
 * the box's corner. Mirrors Rust `quaui::text::layout`.
 */
export function nativeUiTextLayout(runs: readonly Run[], style: Style | undefined, width?: number, measure: NativeUiTextMeasure = estimateTextSize): NativeUiTextLayout {
  return layout(runs, style ?? {}, width, measure, true)
}

/** The size {@link nativeUiTextLayout} takes, before alignment and ellipsis. */
export function measureTextRuns(runs: readonly Run[], style: Style, maxWidth: number | undefined, measure: NativeUiTextMeasure): NativeUiTextSize {
  if (measure.runs) return measure.runs(runs, style, maxWidth)
  const { height, width } = layout(runs, style, maxWidth, measure, false)
  return { width, height }
}

/**
 * Lay out a node's `runs` where a host paints them, in the coordinates of
 * `node.bounds`. Pass the painted style and bounds while the node is hovered or
 * moving. Returns nothing for a node without runs.
 */
export function nativeUiNodeTextLayout(node: Node, measure?: NativeUiTextMeasure, style: Style | undefined = node.style, bounds: Rect = node.bounds): NativeUiTextLayout | undefined {
  if (!node.runs?.length) return
  const button = node.kind === 'Button'
  const box = contentBox(bounds, style)
  const effective = button && style?.whiteSpace === undefined ? { ...style, whiteSpace: 'nowrap' as const } : style
  const text = nativeUiTextLayout(node.runs, effective, box.width, measure)
  const top = box.y + (button ? (box.height - text.height) / 2 : 0)
  return {
    ...text,
    fragments: text.fragments.map(item => ({ ...item, x: item.x + box.x, top: item.top + top, baseline: item.baseline + top })),
  }
}

/** The run at a point in the layout's coordinates. */
export function nativeUiRunAt({ fragments }: NativeUiTextLayout, x: number, y: number): number | undefined {
  return fragments.find(item => x >= item.x && x < item.x + item.width && y >= item.top && y < item.top + item.height)?.run
}

function layout(runs: readonly Run[], style: Style, width: number | undefined, measure: NativeUiTextMeasure, paint: boolean): NativeUiTextLayout {
  const fonts = runs.map(run => new RunFont(measure, nativeUiRunStyle(style, run)))
  const root = new RunFont(measure, style)
  const whiteSpace = style.whiteSpace ?? 'normal'
  const limit = whiteSpace === 'nowrap' || whiteSpace === 'pre' ? undefined : width

  const lines: Line[] = []
  for (const { characters, newline } of hardLines(runs, style, whiteSpace)) {
    let line: Line = { items: [], width: 0, hung: [] }
    let spaces: Piece[] = []
    for (const { pieces, space } of segments(characters)) {
      if (space) {
        spaces = pieces
        continue
      }
      const longer = RunFont.extend(line, [...spaces, ...pieces], fonts)
      if (limit !== undefined && line.width > 0 && longer.width > limit + SLACK) {
        // After a word wider than the box, spaces that collapse are not on its line.
        const dropped = line.width > limit + SLACK && whiteSpace !== 'pre-wrap'
        lines.push({ ...line, hung: dropped ? [] : spaces.map(piece => piece.run) })
        line = RunFont.extend({ items: [], width: 0, hung: [] }, pieces, fonts)
      }
      else line = longer
      spaces = []
    }
    lines.push({ ...line, hung: [...spaces.map(piece => piece.run), ...newline === undefined ? [] : [newline]] })
  }

  const fragments: NativeUiTextFragment[] = []
  let widest = 0, y = 0
  for (const line of lines) {
    widest = Math.max(widest, line.width)
    let { items } = line
    let used = line.width
    if (paint && width !== undefined && style.textOverflow === 'ellipsis' && used > width + SLACK) {
      items = elide(items, width, fonts)
      used = 0
      for (const item of items) used += item.width
    }
    let { above, below } = root.extent
    for (const run of [...items.map(item => item.run), ...line.hung]) {
      const extent = fonts[run]!.extent
      above = Math.max(above, extent.above)
      below = Math.max(below, extent.below)
    }
    const free = paint && width !== undefined ? Math.max(0, width - used) : 0
    let x = style.textAlign === 'center' ? free / 2 : style.textAlign === 'right' ? free : 0
    const baseline = y + above
    for (const item of items) {
      const { normal, normalAbove } = fonts[item.run]!.extent
      fragments.push({ run: item.run, text: item.text, x, width: item.width, top: baseline - normalAbove, height: normal, baseline })
      x += item.width
    }
    y += above + below
  }
  return { width: widest, height: y, fragments }
}

/** Cut a line at the last character that leaves room for an ellipsis. */
function elide(items: Placed[], width: number, fonts: readonly RunFont[]): Placed[] {
  let start = 0
  const starts = items.map((item) => {
    const at = start
    start += item.width
    return at
  })
  for (let index = items.length - 1; index >= 0; index--) {
    const item = items[index]!, font = fonts[item.run]!
    const characters = Array.from(item.text)
    const fitted = (count: number) => {
      const text = `${characters.slice(0, count).join('').trimEnd()}…`
      return { run: item.run, text, width: font.width(text) }
    }
    if (index > 0 && starts[index]! + fitted(1).width > width + SLACK) continue
    let low = index > 0 ? 1 : 0, high = characters.length
    while (low < high) {
      const middle = Math.ceil((low + high) / 2)
      if (starts[index]! + fitted(middle).width > width + SLACK) high = middle - 1
      else low = middle
    }
    return [...items.slice(0, index), fitted(low)]
  }
  return items
}

/** The paragraph's lines at preserved newlines, with white space collapsed and `text-transform` applied. */
function hardLines(runs: readonly Run[], style: Style, whiteSpace: NonNullable<Style['whiteSpace']>): HardLine[] {
  const collapse = whiteSpace !== 'pre' && whiteSpace !== 'pre-wrap'
  const keepNewlines = whiteSpace !== 'normal' && whiteSpace !== 'nowrap'
  const lines: HardLine[] = [{ characters: [] }]
  /** Whether the next letter continues a word, for `capitalize`. */
  let inWord = false
  runs.forEach((run, index) => {
    const transform = run.style?.textTransform ?? style.textTransform
    for (const source of run.text.replaceAll('\r\n', '\n')) {
      const char = source === '\t' || (source === '\n' && !keepNewlines) ? ' ' : source
      const { characters: line } = lines.at(-1)!
      if (char === '\n') {
        lines.at(-1)!.newline = index
        lines.push({ characters: [] })
        inWord = false
        continue
      }
      if (char === ' ' && collapse && (!line.length || line.at(-1)!.text === ' ')) continue
      const text = transform === 'uppercase' || (transform === 'capitalize' && !inWord) ? char.toUpperCase()
        : transform === 'lowercase' ? char.toLowerCase() : char
      inWord = LETTER_OR_NUMBER.test(char) || (inWord && (char === '\'' || char === '’'))
      line.push({ run: index, text })
    }
  })
  return lines
}

/** Runs of spaces and unbreakable pieces of text, in order. */
function segments(characters: readonly Piece[]): Segment[] {
  const result: Segment[] = []
  characters.forEach(({ run, text }, index) => {
    const space = text === ' '
    const before = characters[index - 1]?.text
    const last = result.at(-1)
    if (!last || last.space !== space || (!space && breaksBetween(characters[index - 2]?.text, before!, text))) {
      result.push({ space, pieces: [{ run, text }] })
      return
    }
    const piece = last.pieces.at(-1)!
    if (piece.run === run) piece.text += text
    else last.pieces.push({ run, text })
  })
  return result
}

/** Whether a line can end between two characters that are not spaces. */
function breaksBetween(earlier: string | undefined, before: string, after: string): boolean {
  if (NO_START.has(after) || NO_END.has(before)) return false
  return isWideCharacter(before.codePointAt(0)!) || isWideCharacter(after.codePointAt(0)!)
    || (before === '-' && earlier !== undefined && LETTER_OR_NUMBER.test(earlier) && LETTER.test(after))
}
