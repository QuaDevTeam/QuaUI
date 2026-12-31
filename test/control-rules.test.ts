import { readFileSync } from 'node:fs'
import {
  nativeUiDeleteText, nativeUiFieldNumber, nativeUiFieldText, nativeUiFileIntent, nativeUiInsertText, nativeUiPaintedText, nativeUiRangeAt, nativeUiRangeFraction,
  nativeUiRangeKey, nativeUiRangeKeyIntents, nativeUiRangePosition, nativeUiStepNumber, nativeUiToggleIntent, RangeDrag, SelectPopup,
  type NativeUiSurfaceControlProjection as Control, type NativeUiSurfaceNodeProjection as Node, type NativeUiSurfaceRect as Rect,
} from '@quajs/quaui/runtime'
import { describe, expect, it } from 'vitest'

// The same table runs in native/tests/control_rules.rs.
const rules = JSON.parse(readFileSync(new URL('./fixtures/control-rules.json', import.meta.url), 'utf8'))
const intent = (action: string) => ({ event: 'ui/intent' as const, action })
type Range = Extract<Control, { kind: 'range' }>
type Field = Extract<Control, { kind: 'textField' }>
const parts = { progress: 'p', thumb: 't', value: 'v' }
const range = (scale: Range['scale']): Range => ({ kind: 'range', options: [], selectedIndex: 0, parts, scale, change: intent('move'), commit: intent('rest') })
const options = (count: number) => Array.from({ length: count }, (_, i) => ({ label: `${i}`, intent: intent(`option-${i}`) }))
const field = (extra: Partial<Field>): Field => ({ kind: 'textField', value: '', ...extra })
const rect = ([x, y, width, height]: number[]) => ({ x, y, width, height }) as Rect

describe('shared control rules', () => {
  it.each(rules.files)('select files multiple=%s names=%j', (multiple, names, expected) => {
    const change = { ...intent('open'), metadata: { form: 2 } }
    expect(nativeUiFileIntent({ kind: 'file', multiple: multiple || undefined, change, cancel: intent('dismiss') }, names)).toEqual(expected)
  })
  it.each([...rules.rangePrecision, ...rules.rangeExtremes])('keeps the step and the offset from min for $scale', ({ scale, position, right, end }) => {
    const control = range(scale)
    expect(nativeUiRangePosition(control)).toBe(position)
    expect(nativeUiRangeAt(control, 1)).toBe(end)
    expect(nativeUiRangeKey(control, 'End')).toBe(end)
    expect(nativeUiRangeKey(control, 'Home')).toBe(scale.min)
    expect(nativeUiRangeKey(control, 'ArrowRight')).toBe(right)
    expect(nativeUiRangeKeyIntents(control, 'ArrowRight')).toEqual([
      { ...intent('move'), metadata: { value: right } },
      { ...intent('rest'), metadata: { value: right } },
    ])
  })
  it.each(rules.walk)('walks distinct values both ways from $min', ({ values, ...limits }) => {
    const input = field({ type: 'number', ...limits })
    for (const [i, value] of values.entries()) {
      const control = range({ ...limits, value })
      expect(nativeUiRangePosition(control)).toBe(value)
      for (const up of [true, false]) {
        const next = values[i + (up ? 1 : -1)]
        const intents = nativeUiRangeKeyIntents(control, up ? 'ArrowUp' : 'ArrowDown')
        expect(intents?.map(intent => intent.metadata?.value)).toEqual(next === undefined ? [] : [next, next])
        const text = nativeUiStepNumber(input, String(value), up)
        expect(text === undefined ? undefined : Number(text)).toBe(next)
      }
    }
  })
  it.each(rules.rangeKeys)('range %j %s', (scale, key, expected) => expect(nativeUiRangeKey(range(scale), key) ?? null).toBe(expected))
  it.each(rules.rangeAt)('range %j at %d', (scale, at, expected) => expect(nativeUiRangeAt(range(scale), at)).toBe(expected))
  it.each(rules.rangeFraction)('range %j fraction', (scale, expected) => expect(nativeUiRangeFraction(range(scale), scale.value)).toBe(expected))
  it.each(rules.stepNumber)('step %j %j up=%s', (extra, text, up, expected) =>
    expect(nativeUiStepNumber(field({ type: 'number', ...extra }), text, up) ?? null).toBe(expected))
  it.each(rules.fieldNumber)('number %j', (text, expected) => expect(nativeUiFieldNumber(text) ?? null).toBe(expected))
  it.each(rules.insertText)('insert %j %j %d-%d %j', (extra, text, start, end, inserted, expected) => {
    const result = nativeUiInsertText(field(extra), text, start, end, inserted)
    expect(result ? [result.text, result.caret] : null).toEqual(expected)
  })
  it.each(rules.deleteText)('delete %j %j %d-%d', (extra, text, start, end, expected) => {
    const result = nativeUiDeleteText(field(extra), text, start, end)
    expect(result ? [result.text, result.caret] : null).toEqual(expected)
  })

  it('hides a password but not its placeholder', () => {
    for (const [text, painted] of rules.password)
      expect(nativeUiFieldText(field({ type: 'password' }), text)).toBe(painted)
    const node = (control: Field) => ({ kind: 'TextField', control }) as unknown as Node
    expect(nativeUiPaintedText(node(field({ type: 'password', value: 'ab', placeholder: 'Secret' })))).toEqual({ text: '••', placeholder: false })
    expect(nativeUiPaintedText(node(field({ type: 'password', placeholder: 'Secret' })))).toEqual({ text: 'Secret', placeholder: true })
  })

  it('reports a drag as it moves and once when it rests elsewhere', () => {
    const control = range(rules.drag.scale)
    const run = (moves: number[]) => {
      const drag = new RangeDrag(control)
      return [...moves.flatMap(at => drag.move(control, at)), ...drag.end(control)].map(sent => [sent.action, sent.metadata!.value])
    }
    expect(run(rules.drag.moves)).toEqual(rules.drag.sent)
    expect(run(rules.drag.stay)).toEqual(rules.drag.staySent)
    expect(nativeUiRangeKeyIntents(control, 'End')!.map(sent => [sent.action, sent.metadata!.value])).toEqual([['move', 100], ['rest', 100]])
    expect(nativeUiRangeKeyIntents(control, 'x')).toBeUndefined()
  })

  it('commits on the current grid if the scale changed during a drag', () => {
    const { from, to, fraction, change, commit } = rules.dragLimits
    const drag = new RangeDrag(range(from))
    expect(drag.move(range(from), fraction)).toEqual([{ ...intent('move'), metadata: { value: change } }])
    expect(drag.end(range(to))).toEqual([{ ...intent('rest'), metadata: { value: commit } }])
  })

  it('moves a stepped slider over its options', () => {
    const control: Range = { kind: 'range', options: options(3), selectedIndex: 1, parts }
    expect(nativeUiRangeKeyIntents(control, 'End')).toEqual([intent('option-2')])
    expect(nativeUiRangeKeyIntents({ ...control, selectedIndex: 2 }, 'End')).toEqual([])
    const drag = new RangeDrag(control)
    expect([...drag.move(control, 0), ...drag.move(control, 0.1), ...drag.end(control)]).toEqual([intent('option-0')])
  })

  it.each(rules.select)('places a select %j', (rule) => {
    const popup = new SelectPopup()
    popup.toggle('s', { kind: 'select', options: options(rule.options), selectedIndex: rule.selected, parts: { value: 'v', chevron: 'c' } })
    const place = () => popup.layout(rect(rule.anchor), rect(rule.area), rule.rowHeight)!
    place()
    for (const key of rule.keys) popup.key(key)
    const { bounds, rows } = place()
    expect(bounds).toEqual(rect(rule.bounds))
    expect(rows.map(row => row.index)).toEqual(rule.rows)
    if (rule.row0) expect(rows[0]!.bounds).toEqual(rect(rule.row0))
    if (rule.highlighted !== undefined) expect(popup.highlighted).toBe(rule.highlighted)
  })

  it.each(rules.selectCommit)('follows a selection unless the highlight has moved %j', (rule) => {
    const popup = new SelectPopup()
    const control = { kind: 'select' as const, options: options(3), selectedIndex: rule.selected, parts: { value: 'v', chevron: 'c' } }
    popup.toggle('s', control)
    for (const key of rule.keys) popup.key(key)
    popup.commit({ ...control, options: options(rule.options), selectedIndex: rule.next })
    expect(popup.highlighted).toBe(rule.highlighted)
    expect(popup.choose()?.action ?? null).toBe(rule.action)
  })

  it('keeps invalid geometry and highlights out of a popup', () => {
    const popup = new SelectPopup()
    popup.toggle('s', { kind: 'select', options: options(3), selectedIndex: 1, parts: { value: 'v', chevron: 'c' } })
    const area = rect([0, 0, 100, 100])
    for (const bad of [0, -1, Infinity, NaN]) {
      expect(popup.layout(area, area, bad)).toBeUndefined()
      expect(popup.layout(area, { ...area, width: bad }, 20)).toBeUndefined()
    }
    popup.highlight(NaN)
    popup.highlight(1.5)
    expect(popup.highlighted).toBe(1)
  })

  it.each(rules.selectKeys)('select keys %j', (keys, action, handled) => {
    const popup = new SelectPopup()
    popup.toggle('s', { kind: 'select', options: options(3), selectedIndex: 1, parts: { value: 'v', chevron: 'c' } })
    const last = keys.map((key: string) => popup.key(key)).at(-1)
    expect([last.handled, last.intent?.action ?? null, popup.id]).toEqual([handled, action, undefined])
    expect(popup.key('Enter')).toBeUndefined()
  })

  it('closes a select that left the surface, and toggles a switch', () => {
    const select: Control = { kind: 'select', options: options(3), selectedIndex: 2, parts: { value: 'v', chevron: 'c' } }
    const popup = new SelectPopup()
    popup.toggle('s', select)
    popup.commit({ ...select, options: options(2), selectedIndex: 0 })
    expect([popup.id, popup.highlighted]).toEqual(['s', 1])
    popup.commit(undefined)
    expect(popup.id).toBeUndefined()
    popup.toggle('s', select)
    popup.toggle('s', select)
    expect(popup.id).toBeUndefined()
    const music: Control = { kind: 'switch', options: options(2) , selectedIndex: 1, parts: { track: 'k', thumb: 't', value: 'v' } }
    expect([nativeUiToggleIntent(music), nativeUiToggleIntent({ ...music, selectedIndex: 0 })]).toEqual([intent('option-0'), intent('option-1')])
  })
})
