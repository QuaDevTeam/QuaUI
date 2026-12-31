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

/** Pass the selected file names, or an empty list when the chooser was cancelled. */
export function nativeUiFileIntent(control: Control | undefined, names: readonly string[]): Intent | undefined {
  if (control?.kind !== 'file') return
  if (!names.length) return control.cancel
  const name = names[0]!.split(/[/\\]/).at(-1)!
  const count = control.multiple ? names.length : 1
  return control.change && { ...control.change, metadata: { ...control.change.metadata, count, name } }
}

// ─── Ranges ─────────────────────────────────────────────────────────────────

/**
 * Work on the shortest decimals supplied by the author. The span and the
 * number of steps can overflow a double even when every input is finite.
 * Keep the decimal point outside the arithmetic until the final value.
 */
function decimalParts(value: number): [bigint, number] {
  if (!Number.isFinite(value))
    return [0n, 0]
  if (Number.isSafeInteger(value))
    return [BigInt(value), 0]
  const [mantissa, exponent] = value.toExponential().split('e')
  const fraction = mantissa.split('.')[1]?.length ?? 0
  return [BigInt(mantissa.replace('.', '')), fraction - Number(exponent)]
}

/** Integers in a common unit of 10^-places, optionally reserving digits for percentages. */
function decimalUnits(values: number[], extra = 0): [number, bigint[]] {
  const parts = values.map(decimalParts)
  const places = Math.max(0, ...parts.map(([, digits]) => digits)) + extra
  return [places, parts.map(([units, digits]) => units * 10n ** BigInt(places - digits))]
}

const asNumber = (units: bigint, places: number) => Number(`${units}e-${places}`)

/** The adjacent double, for grids with several steps per representable value. */
function adjacent(value: number, up: boolean): number {
  if (value === 0) return up ? Number.MIN_VALUE : -Number.MIN_VALUE
  const bits = new DataView(new ArrayBuffer(8))
  bits.setFloat64(0, value)
  bits.setBigUint64(0, bits.getBigUint64(0) + (up === (value > 0) ? 1n : -1n))
  return bits.getFloat64(0)
}

/** The nearest allowed value. Ties go up unless the next step exceeds max. */
function snap(min: bigint, max: bigint, step: bigint, value: bigint): bigint {
  if (value <= min || max <= min)
    return min
  const clamped = value > max ? max : value
  if (step <= 0n)
    return clamped
  const remainder = (clamped - min) % step
  const below = clamped - remainder
  return 2n * remainder >= step && below + step <= max ? below + step : below
}

/** Keep a previously emitted grid point when its shortest decimal happens
 * to lie closer to the other step. Pointer targets still use exact midpoints. */
function gridPosition(min: bigint, max: bigint, step: bigint, current: bigint, places: number): bigint {
  const nearest = snap(min, max, step, current)
  if (nearest === current || current <= min || current > max)
    return nearest
  const other = nearest + (current > nearest ? step : -step)
  if (other < min || other > max)
    return nearest
  const value = asNumber(current, places)
  return asNumber(other, places) === value && asNumber(nearest, places) !== value ? other : nearest
}

/** A stepped slider moves over its option indices as a numeric one does over its values. */
const scaleOf = (control: RangeControl) =>
  control.scale ?? { value: control.selectedIndex, min: 0, max: Math.max(0, control.options.length - 1), step: 1 }

/** The position a range shows: a value, or the option index of a stepped slider. */
export function nativeUiRangePosition(control: RangeControl): number {
  const scale = scaleOf(control)
  return positionOn(scale, scale.value)
}

function positionOn({ min, max, step }: NonNullable<RangeControl['scale']>, value: number): number {
  const clamped = Math.max(min, Math.min(max, value))
  if (!(step > 0) || clamped === min || (step === 1 && Number.isSafeInteger(min) && Number.isSafeInteger(clamped)))
    return clamped
  const [places, [low, high, stride, current]] = decimalUnits([min, max, step, clamped])
  return asNumber(gridPosition(low, high, stride, current, places), places)
}

/** How far along the control a position is, from 0 to 1. The thumb's center belongs there. */
export function nativeUiRangeFraction(control: RangeControl, position = nativeUiRangePosition(control)): number {
  const { min, max } = scaleOf(control)
  if (!(max > min && position > min)) return 0
  if (position >= max) return 1
  if (min === 0 || [min, max, position].every(Number.isSafeInteger))
    return (position - min) / (max - min)
  const [places, [low, high, current]] = decimalUnits([min, max, position])
  const width = asNumber(high - low, places)
  // Opposite finite endpoints can have an infinite difference.
  return Number.isFinite(width)
    ? asNumber(current - low, places) / width
    : (position / 2 - min / 2) / (max / 2 - min / 2)
}

/** The position under a pointer, a `fraction` of the way along the control. */
export function nativeUiRangeAt(control: RangeControl, fraction: number): number {
  const scale = scaleOf(control)
  if (!(fraction > 0)) return scale.min
  const [places, [min, max, step]] = decimalUnits([scale.min, scale.max, scale.step])
  const [digits, [part, whole]] = decimalUnits([Math.min(1, fraction), 1])
  // Interpolate before rounding so a pointer on a midpoint stays on it.
  const value = min * whole + part * (max - min)
  return asNumber(snap(min * whole, max * whole, step * whole, value), places + digits)
}

/** The position after a key, as in Chromium, or `undefined` for a key a range ignores. */
export function nativeUiRangeKey(control: RangeControl, key: string): number | undefined {
  const scale = scaleOf(control)
  const [places, [min, max, step, value]] = decimalUnits([scale.min, scale.max, scale.step, scale.value], 2)
  const span = max - min
  const arrow = step > 0n ? step : span / 100n
  const page = span / 10n > arrow ? span / 10n : arrow
  const from = gridPosition(min, max, step, value, places)
  const to = (target: bigint) => {
    const next = snap(min, max, step, target)
    const result = asNumber(next, places)
    if (next === from || result !== asNumber(from, places))
      return result
    // At a rounding tie the following step may skip a double. On even
    // finer grids, jump directly to the adjacent double in constant time.
    const up = next > from
    const limit = up ? snap(min, max, step, max) : min
    if (result === asNumber(limit, places))
      return result
    const after = asNumber(up ? next + step : next - step, places)
    return after !== result ? after : adjacent(result, up)
  }
  switch (key) {
    case 'ArrowUp': case 'ArrowRight': return to(from + arrow)
    case 'ArrowDown': case 'ArrowLeft': return to(from - arrow)
    case 'PageUp': return to(from + page)
    case 'PageDown': return to(from - page)
    case 'Home': return scale.min
    case 'End': return to(max)
  }
  return undefined
}

/** What a range sends at `position`: `change` while it moves, `commit` once it rests. A stepped slider has no commit. */
export function nativeUiRangeIntent(control: RangeControl, position: number, commit = false): Intent | undefined {
  if (!Number.isFinite(position))
    return undefined
  if (!control.scale)
    return commit ? undefined : control.options[position]?.intent
  const intent = commit ? control.commit : control.change
  // The application may have changed the scale between a move and a commit.
  return intent && { ...intent, metadata: { ...intent.metadata, value: positionOn(control.scale, position) } }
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
  if (control.readOnly || start < 0 || start > end)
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

/** Write the same plain decimal text as Rust, including large positive exponents. */
function decimalText(value: number): string {
  const text = String(value)
  if (!text.includes('e'))
    return text
  const [units, places] = decimalParts(value)
  if (places <= 0)
    return String(units) + '0'.repeat(-places)
  const digits = String(units).replace('-', '')
  return `${value < 0 ? '-' : ''}0.${digits.padStart(places, '0')}`
}

/** The step at or below a number, including negative values with no minimum. */
function floorStep(value: bigint, base: bigint, step: bigint): bigint {
  const remainder = (value - base) % step
  return value - (remainder < 0n ? remainder + step : remainder)
}

/**
 * The text of a number field after ArrowUp or ArrowDown, as HTML `stepUp()`:
 * the next step from `min`, within the limits. `undefined` when nothing changes.
 */
export function nativeUiStepNumber(control: TextControl, text: string, up: boolean): string | undefined {
  if (control.type !== 'number' || control.readOnly)
    return undefined
  const { min, max } = control
  if (min !== undefined && max !== undefined && max < min)
    return undefined
  const typed = nativeUiFieldNumber(text)
  const stride = control.step !== undefined && Number.isFinite(control.step) && control.step > 0 ? control.step : 1
  const [places, [base, limit, step, current]] = decimalUnits([min ?? 0, max ?? 0, stride, typed ?? 0])
  const any = control.step === 0
  const below = any ? current : floorStep(current, base, step)
  let next = up ? below + step : below === current ? below - step : below
  // Try the following grid point before falling back to the adjacent double.
  if (asNumber(next, places) === typed)
    next += up ? step : -step
  if (min !== undefined && next < base)
    next = base
  const highest = max === undefined ? undefined : any ? limit : floorStep(limit, base, step)
  if (highest !== undefined && next > highest)
    next = highest
  let value = asNumber(next, places)
  if (value === typed) {
    if (up && (highest === undefined || value < asNumber(highest, places)))
      value = adjacent(value, true)
    else if (!up && (min === undefined || value > min))
      value = adjacent(value, false)
  }
  if (!Number.isFinite(value) || (typed !== undefined && (up ? value <= typed : value >= typed)))
    return undefined
  const result = decimalText(value)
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

const popupRect = ({ x, y, width, height }: Rect) => width > 0 && height > 0 && Number.isFinite(x + width) && Number.isFinite(y + height)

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
    this.highlighted = Number.isInteger(control.selectedIndex) ? Math.max(0, Math.min(control.options.length - 1, control.selectedIndex)) : 0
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
    // Follow a changed selection while the user is still on it. Keep a
    // navigated highlight, or clamp to the remaining rows after removal.
    const follow = this.highlighted === this.control?.selectedIndex && this.highlighted < control.options.length
    this.control = control
    this.highlight(follow ? control.selectedIndex : this.highlighted)
  }

  /** Highlight an option and bring it into view. */
  highlight(index: number): void {
    const count = this.control?.options.length ?? 0
    if (!count || !Number.isInteger(index))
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
    if (!this.control || !Number.isFinite(rowHeight) || rowHeight <= 0 || !popupRect(anchor) || !popupRect(area))
      return undefined
    const below = area.y + area.height - (anchor.y + anchor.height) - POPUP_GAP
    const above = anchor.y - area.y - POPUP_GAP
    const rows = (space: number) => Math.min(this.control!.options.length, POPUP_ROWS, Math.floor((Math.min(area.height, space) - 2 * POPUP_PADDING) / rowHeight))
    const down = rows(below) >= 1 ? rows(below) >= rows(above) : below >= above
    this.shown = Math.max(1, rows(down ? below : above))
    this.highlight(this.highlighted)
    // If neither side fits one row, overlap the anchor and give the row
    // priority over padding. Keep the hit boxes inside the visible popup.
    const width = Math.min(anchor.width, area.width)
    const padX = Math.min(POPUP_PADDING, width / 4)
    const padY = Math.min(POPUP_PADDING, Math.max(0, (area.height - rowHeight) / 2))
    const itemHeight = Math.min(rowHeight, area.height)
    const height = this.shown * itemHeight + 2 * padY
    const x = Math.max(area.x, Math.min(anchor.x, area.x + area.width - width))
    const top = down ? anchor.y + anchor.height + POPUP_GAP : anchor.y - POPUP_GAP - height
    const y = Math.max(area.y, Math.min(top, area.y + area.height - height))
    return {
      bounds: { x, y, width, height },
      rows: Array.from({ length: this.shown }, (_, row) => ({
        index: this.first + row,
        bounds: { x: x + padX, y: y + padY + row * itemHeight, width: width - 2 * padX, height: itemHeight },
      })),
    }
  }
}
