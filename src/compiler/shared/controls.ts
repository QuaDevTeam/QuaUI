import type {
  NativeUiSurfaceControlProjection as Control,
  NativeUiSurfaceIntentProjection as Intent,
  NativeUiSurfaceNodeProjection as Node,
  NativeUiSurfaceRangeControlProjection as RangeControl,
  NativeUiSurfaceRect as Rect,
  NativeUiSurfaceSelectControlProjection as SelectControl,
  NativeUiSurfaceTextFieldControlProjection as TextControl,
} from '../model/surface.js'

/**
 * What input does to a form control, for hosts that draw controls themselves.
 * Every function returns the intents to send and leaves the state to the
 * application. Mirrors `quaui::controls` in Rust. Text positions count Unicode
 * scalar values.
 */

// ─── Toggles ────────────────────────────────────────────────────────────────

/** What activating a checkbox, radio or switch sends. A checked radio sends nothing. */
export function nativeUiToggleIntent(control: Control | undefined): Intent | undefined {
  if (control?.kind === 'switch')
    return control.options[control.selectedIndex === 1 ? 0 : 1]?.intent
  if (control?.kind !== 'checkbox' && !(control?.kind === 'radio' && !control.checked))
    return undefined
  return control.change && { ...control.change, metadata: { ...control.change.metadata, checked: !control.checked } }
}

// ─── Ranges ─────────────────────────────────────────────────────────────────

/** Split the shortest round-tripping decimal into an integer and a power of ten. */
function decimalParts(value: number): [number, number] {
  const [mantissa, exponent] = value.toExponential().split('e')
  const fraction = mantissa.split('.')[1]?.length ?? 0
  return [Number(mantissa.replace('.', '')), Number(exponent) - fraction]
}

/** Add whole steps in common decimal units so neither the step nor the base gets rounded away. */
function gridValue(base: number, step: number, count: number): number {
  if (count === 0 || step === 0)
    return base
  const value = base + count * step
  if (!Number.isFinite(value) || (Number.isSafeInteger(base) && Number.isSafeInteger(step) && Number.isSafeInteger(value)))
    return value
  const [stride, stepPower] = decimalParts(step)
  const [start, basePower] = base === 0 ? [0, stepPower] : decimalParts(base)
  const power = Math.min(basePower, stepPower)
  const offset = start * 10 ** (basePower - power)
  const distance = stride * 10 ** (stepPower - power) * count
  const units = offset + distance
  return Number.isSafeInteger(offset) && Number.isSafeInteger(distance) && Number.isSafeInteger(units)
    ? Number(`${units}e${power}`)
    : value
}

/** If the nearest step crosses the upper limit, use the preceding step. */
function boundedStep(base: number, step: number, count: number, max: number): number {
  const value = gridValue(base, step, count)
  return value > max ? gridValue(base, step, count - 1) : value
}

/** The allowed value nearest to `value`: within the limits and a whole number of steps from `min`. */
function snap({ min, max, step }: { min: number, max: number, step: number }, value: number): number {
  const clamped = Math.max(min, Math.min(max, value))
  if (!(step > 0) || clamped === min)
    return clamped
  const index = (clamped - min) / step
  if (!Number.isFinite(index))
    return clamped
  // Compare the decimal midpoint directly. 0.15 / 0.1 falls just below 1.5.
  let steps = Math.floor(index)
  if (index > steps && clamped >= gridValue(min, step / 2, 2 * steps + 1))
    steps++
  const result = boundedStep(min, step, steps, max)
  return Math.max(min, Math.min(max, result))
}

/** A stepped slider moves over its option indices as a numeric one does over its values. */
const scaleOf = (control: RangeControl) =>
  control.scale ?? { value: control.selectedIndex, min: 0, max: Math.max(0, control.options.length - 1), step: 1 }

/** The position a range shows: a value, or the option index of a stepped slider. */
export function nativeUiRangePosition(control: RangeControl): number {
  const scale = scaleOf(control)
  return snap(scale, scale.value)
}

/** How far along the control a position is, from 0 to 1. The thumb's center belongs there. */
export function nativeUiRangeFraction(control: RangeControl, position = nativeUiRangePosition(control)): number {
  const { min, max } = scaleOf(control)
  return max > min ? Math.max(0, Math.min(1, (position - min) / (max - min))) : 0
}

/** The position under a pointer, a `fraction` of the way along the control. */
export function nativeUiRangeAt(control: RangeControl, fraction: number): number {
  const scale = scaleOf(control)
  return snap(scale, scale.min + Math.max(0, Math.min(1, fraction)) * (scale.max - scale.min))
}

/** The position after a key, as in Chromium, or `undefined` for a key a range ignores. */
export function nativeUiRangeKey(control: RangeControl, key: string): number | undefined {
  const scale = scaleOf(control)
  const step = scale.step > 0 ? scale.step : (scale.max - scale.min) / 100
  const page = Math.max((scale.max - scale.min) / 10, step)
  const from = nativeUiRangePosition(control)
  const by = (distance: number) => snap(scale, gridValue(from, distance, 1))
  switch (key) {
    case 'ArrowUp': case 'ArrowRight': return by(step)
    case 'ArrowDown': case 'ArrowLeft': return by(-step)
    case 'PageUp': return by(page)
    case 'PageDown': return by(-page)
    case 'Home': return snap(scale, scale.min)
    case 'End': return snap(scale, scale.max)
  }
  return undefined
}

/** What a range sends at `position`: `change` while it moves, `commit` once it rests. A stepped slider has no commit. */
export function nativeUiRangeIntent(control: RangeControl, position: number, commit = false): Intent | undefined {
  if (!control.scale)
    return commit ? undefined : control.options[position]?.intent
  const intent = commit ? control.commit : control.change
  return intent && { ...intent, metadata: { ...intent.metadata, value: position } }
}

const present = (...intents: (Intent | undefined)[]) => intents.filter(intent => intent !== undefined)

/** What a key sends to a focused range, or `undefined` for a key it ignores. At a limit it sends nothing. */
export function nativeUiRangeKeyIntents(control: RangeControl, key: string): Intent[] | undefined {
  const position = nativeUiRangeKey(control, key)
  if (position === undefined)
    return undefined
  return position === nativeUiRangePosition(control)
    ? []
    : present(nativeUiRangeIntent(control, position), nativeUiRangeIntent(control, position, true))
}

/**
 * One pointer dragging a range. Pass the pointer's place along the control as a
 * fraction, and the control as the current surface describes it.
 */
export class RangeDrag {
  /** Where the drag has moved the range, which can be ahead of the application. */
  position: number
  private readonly start: number

  constructor(control: RangeControl) {
    this.position = this.start = nativeUiRangePosition(control)
  }

  move(control: RangeControl, fraction: number): Intent[] {
    const position = nativeUiRangeAt(control, fraction)
    if (position === this.position)
      return []
    this.position = position
    return present(nativeUiRangeIntent(control, position))
  }

  /** The pointer left the control, or the system took it. */
  end(control: RangeControl): Intent[] {
    return this.position === this.start ? [] : present(nativeUiRangeIntent(control, this.position, true))
  }
}

// ─── Text entry ─────────────────────────────────────────────────────────────

const PASSWORD_MARK = '•'

/** The text of a field as painted: a password shows one mark for each character. */
export function nativeUiFieldText(control: TextControl, text = control.value): string {
  return control.type === 'password' ? PASSWORD_MARK.repeat(Array.from(text).length) : text
}

/** The text a host paints for a node, and whether it is a placeholder, which hosts mute. */
export function nativeUiPaintedText(node: Node): { text: string, placeholder: boolean } | undefined {
  const field = node.control?.kind === 'textField' ? node.control : undefined
  const placeholder = field?.value === ''
  const text = placeholder ? field.placeholder : field ? nativeUiFieldText(field) : node.text
  return text ? { text, placeholder } : undefined
}

/** The part of `text` a field accepts, before its length limit. */
export function nativeUiAcceptedText(control: TextControl, text: string): string {
  return Array.from(text).filter((char) => {
    const code = char.codePointAt(0)!
    if (code < 32 || (code >= 127 && code < 160))
      return control.multiline === true && char === '\n'
    return control.type !== 'number' || '0123456789+-.eE'.includes(char)
  }).join('')
}

/**
 * Replace the characters from `start` to `end` with typed or pasted text.
 * Returns the edited text and its caret, or `undefined` when the field takes
 * none of it: it is read-only, full, or a number field given letters.
 */
export function nativeUiInsertText(control: TextControl, text: string, start: number, end: number, inserted: string): { text: string, caret: number } | undefined {
  if (control.readOnly)
    return undefined
  const chars = Array.from(text)
  const [from, to] = [Math.min(start, chars.length), Math.min(end, chars.length)]
  const room = control.maxLength === undefined ? Infinity : Math.max(0, control.maxLength - (chars.length - (to - from)))
  const accepted = Array.from(nativeUiAcceptedText(control, inserted)).slice(0, room)
  if (!accepted.length)
    return undefined
  return { text: [...chars.slice(0, from), ...accepted, ...chars.slice(to)].join(''), caret: from + accepted.length }
}

/** Delete the characters from `start` to `end`. */
export function nativeUiDeleteText(control: TextControl, text: string, start: number, end: number): { text: string, caret: number } | undefined {
  const chars = Array.from(text)
  if (control.readOnly || start < 0 || start >= Math.min(end, chars.length))
    return undefined
  return { text: [...chars.slice(0, start), ...chars.slice(end)].join(''), caret: start }
}

/** A number field's text as a number, if it is one. */
export function nativeUiFieldNumber(text: string): number | undefined {
  return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text) && Number.isFinite(Number(text)) ? Number(text) : undefined
}

/** Expand small numbers as Rust's f64::to_string does, including any leading zeroes. */
function decimalText(value: number): string {
  const [coefficient, exponent] = String(value).split('e-')
  if (!exponent)
    return coefficient
  return `${value < 0 ? '-' : ''}0.${'0'.repeat(Number(exponent) - 1)}${coefficient.replace(/[-.]/g, '')}`
}

/**
 * The text of a number field after ArrowUp or ArrowDown, as HTML `stepUp()`:
 * the next step from `min`, within the limits. `undefined` when nothing changes.
 */
export function nativeUiStepNumber(control: TextControl, text: string, up: boolean): string | undefined {
  if (control.type !== 'number' || control.readOnly)
    return undefined
  const { min, max } = control
  const step = control.step === undefined || !(control.step > 0) ? 1 : control.step
  const base = min ?? 0
  const highest = max === undefined || control.step === 0 ? max : boundedStep(base, step, Math.round((max - base) / step), max)
  if (highest !== undefined && min !== undefined && highest < min)
    return undefined
  const typed = nativeUiFieldNumber(text)
  const current = typed ?? 0
  const direction = up ? 1 : -1
  let next: number
  if (control.step === 0) {
    next = gridValue(current, 1, direction)
  }
  else {
    const near = Math.round((current - base) / step)
    next = gridValue(base, step, near)
    if (up ? next <= current : next >= current)
      next = gridValue(base, step, near + direction)
  }
  if (min !== undefined && next < min)
    next = min
  if (highest !== undefined && next > highest)
    next = highest
  if (typed !== undefined && (up ? next <= typed : next >= typed))
    return undefined
  const result = decimalText(next)
  return result === text ? undefined : result
}

/** What a field sends after an edit, or on Enter with `submit`. */
export function nativeUiTextIntent(control: TextControl, text: string, submit = false): Intent | undefined {
  const intent = submit ? control.submit : control.change
  return intent && { ...intent, metadata: { ...intent.metadata, value: text } }
}

// ─── Select popups ──────────────────────────────────────────────────────────

const POPUP_ROWS = 8
const POPUP_GAP = 4
const POPUP_PADDING = 4

/** The boxes of an open select's popup, in the coordinates of its anchor. */
export interface SelectPopupLayout {
  bounds: Rect
  /** The options in view. */
  rows: { index: number, bounds: Rect }[]
}

/**
 * The open list of a select, for hosts that draw it. Choosing an option is the
 * only thing that reaches the application.
 */
export class SelectPopup {
  /** The open select, by the ID the host gave {@link toggle}. */
  id: string | undefined
  /** The option Enter would choose. */
  highlighted = 0
  private control: SelectControl | undefined
  private first = 0
  private shown = POPUP_ROWS

  /** Open `control`, or close it when it is already open. */
  toggle(id: string, control: Control | undefined): void {
    const same = this.id === id
    this.close()
    if (same || control?.kind !== 'select' || !control.options.length)
      return
    this.id = id
    this.control = control
    this.highlighted = Math.max(0, Math.min(control.options.length - 1, control.selectedIndex))
    this.shown = POPUP_ROWS
    this.first = Math.max(0, this.highlighted - POPUP_ROWS + 1)
  }

  close(): void {
    this.id = this.control = undefined
  }

  /** Follow a new surface. Pass the open select, or nothing if it is gone, hidden or disabled. */
  commit(control: Control | undefined): void {
    if (this.id === undefined)
      return
    if (control?.kind !== 'select' || !control.options.length)
      return this.close()
    this.control = control
    this.highlight(this.highlighted)
  }

  /** Highlight an option and bring it into view. */
  highlight(index: number): void {
    const count = this.control?.options.length ?? 0
    if (!count)
      return
    this.highlighted = Math.max(0, Math.min(count - 1, index))
    this.first = Math.max(this.highlighted - this.shown + 1, Math.min(this.first, this.highlighted, Math.max(0, count - this.shown)))
  }

  /** Close the popup and return what choosing `index` sends. The current option sends nothing. */
  choose(index = this.highlighted): Intent | undefined {
    const intent = this.control && this.control.selectedIndex !== index ? this.control.options[index]?.intent : undefined
    this.close()
    return intent
  }

  /** Handle a key while open. Returns what it sends, or `undefined` when the popup is closed. Tab closes it without being consumed. */
  key(key: string): { handled: boolean, intent?: Intent } | undefined {
    if (!this.control)
      return undefined
    switch (key) {
      case 'ArrowUp': case 'ArrowLeft': this.highlight(this.highlighted - 1); break
      case 'ArrowDown': case 'ArrowRight': this.highlight(this.highlighted + 1); break
      case 'PageUp': this.highlight(this.highlighted - this.shown); break
      case 'PageDown': this.highlight(this.highlighted + this.shown); break
      case 'Home': this.highlight(0); break
      case 'End': this.highlight(this.control.options.length - 1); break
      case 'Enter': case ' ': {
        const intent = this.choose()
        return { handled: true, ...(intent ? { intent } : {}) }
      }
      case 'Escape': this.close(); break
      case 'Tab': this.close(); return { handled: false }
    }
    return { handled: true }
  }

  /** Place the popup below `anchor`, or above it when that side of `area` has more room. */
  layout(anchor: Rect, area: Rect, rowHeight: number): SelectPopupLayout | undefined {
    if (!this.control || !(rowHeight > 0))
      return undefined
    const below = area.y + area.height - (anchor.y + anchor.height) - POPUP_GAP
    const above = anchor.y - area.y - POPUP_GAP
    const rows = (space: number) => Math.min(this.control!.options.length, POPUP_ROWS, Math.floor((space - 2 * POPUP_PADDING) / rowHeight))
    const down = rows(below) >= rows(above)
    this.shown = Math.max(1, rows(down ? below : above))
    this.highlight(this.highlighted)
    const height = this.shown * rowHeight + 2 * POPUP_PADDING
    const x = Math.max(area.x, Math.min(anchor.x, area.x + area.width - anchor.width))
    const y = down ? anchor.y + anchor.height + POPUP_GAP : anchor.y - POPUP_GAP - height
    return {
      bounds: { x, y, width: anchor.width, height },
      rows: Array.from({ length: this.shown }, (_, row) => ({
        index: this.first + row,
        bounds: { x: x + POPUP_PADDING, y: y + POPUP_PADDING + row * rowHeight, width: anchor.width - 2 * POPUP_PADDING, height: rowHeight },
      })),
    }
  }
}
