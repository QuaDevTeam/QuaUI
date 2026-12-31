// @vitest-environment happy-dom
/** @jsxImportSource @quajs/quaui */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Checkbox, Label, Progress, Radio, Select, Slider, Switch, TextArea, TextField } from '@quajs/quaui'
import { analyzeQssSource, compileQuiTsxProjection, nativeUiSurfaceIndicator, type NativeUiSurfaceNodeProjection as Node } from '@quajs/quaui/runtime'
import { paintSceneNode, renderSceneSurface } from '@quajs/quaui/scene'
import { createDomSurface } from '@quajs/quaui/web'
import { describe, expect, it, vi } from 'vitest'
import { compiled } from './fixtures/controls'

// happy-dom replaces the global URL, so build the path from the module's file name.
const fixture = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/controls.json')
const find = (node: Node, id: string): Node | undefined =>
  node.id === id ? node : node.children?.map(child => find(child, id)).find(Boolean)

describe('base form tags', () => {
  it('compiles the TSX fixture consumed by the native Rust parity test', () => {
    const json = JSON.parse(JSON.stringify(compiled))
    if (process.env.UPDATE_FIXTURES || !existsSync(fixture))
      writeFileSync(fixture, `${JSON.stringify(json, null, 2)}\n`)
    expect(json).toEqual(JSON.parse(readFileSync(fixture, 'utf8')))
  })

  it('carries state in controls and resolves :checked beneath interaction states', () => {
    const root = compiled.root!
    const agree = find(root, 'agree')!
    expect(agree.kind).toBe('Checkbox')
    expect(agree.control).toEqual({ kind: 'checkbox', checked: true, change: { event: 'ui/intent', action: 'agree', metadata: { form: 1 } } })
    expect(agree.style).toMatchObject({ backgroundColor: '#a34161', borderColor: '#a34161' })
    // Hover changes only the border and keeps the checked fill.
    expect(agree.stateStyles?.hover?.style).toMatchObject({ backgroundColor: '#a34161', borderColor: '#85344f' })
    expect(find(root, 'some')!.style?.backgroundColor).toBe('#ffffff')
    expect(find(root, 'some')!.control).toMatchObject({ checked: false, indeterminate: true })
    const locked = find(root, 'locked')!
    expect([locked.style?.backgroundColor, locked.stateStyles, locked.accessibility]).toEqual(['#a34161', undefined, { disabled: true }])
    expect(find(root, 'large')!.control).toMatchObject({ kind: 'radio', name: 'size', checked: true })
    expect(find(root, 'pending')!.control).toEqual({ kind: 'progress', max: 1 })
    expect(find(root, 'notes')!.control).toMatchObject({ kind: 'textField', multiline: true, value: 'Line one\nLine two' })
    expect(find(root, 'agree-label')).toMatchObject({ kind: 'Label', labelFor: 'agree', text: 'I agree' })
  })

  it('places each mark inside the content box with shared geometry', () => {
    const root = compiled.root!
    const mark = (id: string) => nativeUiSurfaceIndicator(find(root, id)!)
    // agree: a 20 px box at (8, 10) with border 2 and padding 3 has a 10 px content box at (13, 15).
    expect(mark('agree')).toEqual({ kind: 'check', strokeWidth: 1.5, points: [[13 + 1.8, 15 + 5.2], [13 + 4.2, 15 + 7.4], [13 + 8.2, 15 + 2.8]].map(p => p.map(v => expect.closeTo(v, 9))) })
    expect(mark('some')).toEqual({ kind: 'dash', rect: { x: expect.closeTo(14.8, 9), y: expect.closeTo(49.25, 9), width: expect.closeTo(6.4, 9), height: 1.5 } })
    expect(mark('small')).toBeUndefined()
    expect(mark('large')).toEqual({ kind: 'dot', rect: { x: 42, y: 102, width: 8, height: 8 } })
    expect(mark('upload')).toEqual({ kind: 'fill', rect: { x: 8, y: 124, width: 168, height: 8 }, radius: 4 })
    expect(mark('pending')).toBeUndefined()
  })

  it('keeps tiny progress values and treats non-finite progress as indeterminate', () => {
    const qss = analyzeQssSource('Progress:indeterminate { color: #ffaa00; }')
    const max = 2e-10
    const bar = (value: number) => compileQuiTsxProjection(<Progress value={value} max={max} style={{ width: 100, height: 10 }} />, { qss }).root!
    expect(nativeUiSurfaceIndicator(bar(1e-10))).toMatchObject({ kind: 'fill', rect: { width: 50 } })
    for (const value of [NaN, Infinity, -Infinity]) {
      const node = bar(value)
      expect(node.control).toEqual({ kind: 'progress', max })
      expect(node.style?.color).toBe('#ffaa00')
      expect(nativeUiSurfaceIndicator(node)).toBeUndefined()
      expect(nativeUiSurfaceIndicator({ ...node, control: { kind: 'progress', max, value } })).toBeUndefined()
    }
  })

  it('renders real inputs whose look is authored and whose state the application owns', () => {
    const intents = vi.fn()
    // Inputs toggle and report changes only while connected to a document.
    const container = document.body.appendChild(document.createElement('div'))
    const dom = createDomSurface({ container, onIntent: intents })
    dom.update(compiled.root)
    const byId = <T extends HTMLElement>(id: string) => container.querySelector<T>(`[data-qui-id="${id}"]`)!
    const agree = byId<HTMLInputElement>('agree')
    expect([agree.tagName, agree.type, agree.checked, agree.style.appearance]).toEqual(['INPUT', 'checkbox', true, 'none'])
    expect(agree.style.backgroundImage).toContain('polyline')
    expect(agree.getAttribute('aria-label')).toBe('I agree')
    expect(byId<HTMLInputElement>('some').indeterminate).toBe(true)

    // Clicking requests the opposite state; the input keeps showing the application's state.
    agree.click()
    expect(intents).toHaveBeenLastCalledWith({ event: 'ui/intent', action: 'agree', metadata: { form: 1, checked: false } })
    expect(agree.checked).toBe(true)
    // A label activates its control.
    byId('agree-label').click()
    expect(intents).toHaveBeenCalledTimes(2)
    byId<HTMLInputElement>('locked').click()
    expect(intents).toHaveBeenCalledTimes(2)

    const [small, large] = [byId<HTMLInputElement>('small'), byId<HTMLInputElement>('large')]
    expect(small.name).toBe(large.name)
    expect(small.name).toMatch(/:size$/)
    small.click()
    expect(intents).toHaveBeenLastCalledWith({ event: 'ui/intent', action: 'size', metadata: { size: 's', checked: true } })
    expect([small.checked, large.checked]).toEqual([false, true])

    const upload = byId('upload')
    expect([upload.getAttribute('role'), upload.getAttribute('aria-valuenow'), upload.getAttribute('aria-valuemax')]).toEqual(['progressbar', '3', '4'])
    expect(upload.querySelector<HTMLElement>('[data-qui-progress-fill]')!.style.width).toBe('168px')
    expect(byId('pending').hasAttribute('aria-valuenow')).toBe(false)
    expect(byId('pending').querySelector('[data-qui-progress-fill]')).toBeNull()

    const notes = byId<HTMLTextAreaElement>('notes')
    expect([notes.tagName, notes.value, notes.maxLength]).toEqual(['TEXTAREA', 'Line one\nLine two', 500])
    notes.value = 'Line one\nLine two\n'
    notes.dispatchEvent(new Event('input'))
    expect(intents).toHaveBeenLastCalledWith({ event: 'ui/intent', action: 'notes', metadata: { value: 'Line one\nLine two\n' } })
    dom.dispose()
    container.remove()
  })

  it('carries field types and a numeric slider', () => {
    const root = compiled.root!
    expect(find(root, 'secret')!.control).toMatchObject({ type: 'password', value: 'hunter2' })
    expect(find(root, 'amount')!.control).toMatchObject({ type: 'number', min: 0, max: 10, step: 0.5 })
    expect(find(root, 'serial')!.control).toMatchObject({ readOnly: true })
    expect(find(root, 'volume')).toMatchObject({ kind: 'Box', control: {
      kind: 'range', options: [], selectedIndex: 0, scale: { value: 40, min: 0, max: 200, step: 5 },
      change: { action: 'volume', metadata: { bus: 'music' } }, commit: { action: 'volume-save' },
      parts: { thumb: 'volume-thumb', progress: 'volume-fill', value: 'slider-value' },
    } })
    expect(find(root, 'balance')!.control).toMatchObject({ scale: { value: -0.25, min: -1, max: 1, step: 0 } })
    const scale = (props: object) => (compileQuiTsxProjection(<Slider value={7} {...props} />).root!.control as { scale: unknown }).scale
    expect(scale({})).toEqual({ value: 7, min: 0, max: 100, step: 1 })
    expect(scale({ value: Number.NaN, min: 2, step: -1 })).toEqual({ value: 2, min: 2, max: 100, step: 1 })
    // Limits belong to number fields and `text` is the default.
    expect(compileQuiTsxProjection(<TextField value="" type="text" min={1} step={2} />).root!.control).toEqual({ kind: 'textField', value: '' })
  })

  it('only reveals a password on an explicit true and clears retained scene text', () => {
    const value = 'é🔐字'
    const field = (passwordVisible?: boolean, text = value, placeholder?: string) =>
      compileQuiTsxProjection(<TextField type="password" value={text} passwordVisible={passwordVisible} placeholder={placeholder} />).root!
    let drawn: string | undefined
    const nodes = { setNodeTransform: vi.fn(), setNodeText: (_: string, text: string) => { drawn = text } }
    const paint = (node: Node) => {
      paintSceneNode(nodes, node, 'same-handle', { x: 0, y: 0 })
      return drawn
    }
    const { control, ...rest } = field()
    expect(control).toEqual({ kind: 'textField', type: 'password', value })
    expect(JSON.stringify(rest)).not.toContain(value)
    expect(paint(field())).toBe('•••')
    expect(paint(field(true))).toBe(value)
    expect(paint(field(false))).toBe('•••')
    expect(paint(field('true' as unknown as boolean))).toBe('•••')
    expect(paint(field(true, '', 'Password'))).toBe('Password')
    expect(paint(field(true))).toBe(value)
    expect(paint(field(false, ''))).toBe('')
  })

  it('only projects option indices and text limits representable on native hosts', () => {
    const options = [{ label: 'a', intent: 'a' }, { label: 'b', intent: 'b' }] as const
    for (const selectedIndex of [-1, 0.5, NaN, Infinity, 0xffff_ffff, 2 ** 32]) {
      for (const Tag of [Select, Switch, Slider])
        expect(compileQuiTsxProjection(<Tag selectedIndex={selectedIndex} options={options} />).root!.control).toBeUndefined()
    }
    const select = compileQuiTsxProjection(<Select selectedIndex={0xffff_fffe} options={options} />)
    expect(select.root!.control).toHaveProperty('selectedIndex', 0xffff_fffe)
    const length = (maxLength: number) => compileQuiTsxProjection(<TextField value="" maxLength={maxLength} />).root!.control
    expect(length(0xffff_ffff)).toHaveProperty('maxLength', 0xffff_ffff)
    expect(length(2 ** 32)).not.toHaveProperty('maxLength')
  })

  it('renders field types as inputs that report text', () => {
    const intents = vi.fn()
    const container = document.body.appendChild(document.createElement('div'))
    const dom = createDomSurface({ container, onIntent: intents })
    dom.update(compiled.root)
    const input = (id: string) => container.querySelector<HTMLInputElement>(`[data-qui-id="${id}"]`)!
    expect([input('secret').type, input('secret').value]).toEqual(['password', 'hunter2'])
    expect([input('email').inputMode, input('serial').readOnly, input('email').readOnly]).toEqual(['email', true, false])
    const amount = input('amount')
    expect([amount.type, amount.inputMode, amount.getAttribute('role'), amount.getAttribute('aria-valuenow'), amount.getAttribute('aria-valuemax')])
      .toEqual(['text', 'decimal', 'spinbutton', '1.5', '10'])
    amount.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }))
    expect(intents).toHaveBeenLastCalledWith({ event: 'ui/intent', action: 'amount', metadata: { value: '2' } })
    amount.value = '2x5'
    amount.dispatchEvent(new Event('input'))
    expect([amount.value, intents.mock.lastCall![0].metadata]).toEqual(['25', { value: '25' }])
    const volume = input('volume')
    expect([volume.type, volume.min, volume.max, volume.step, volume.value]).toEqual(['range', '0', '200', '5', '40'])
    volume.value = '45'
    volume.dispatchEvent(new Event('input'))
    volume.dispatchEvent(new Event('change'))
    expect(intents.mock.calls.slice(-2).map(([intent]) => [intent.action, intent.metadata])).toEqual([['volume', { bus: 'music', value: 45 }], ['volume-save', { value: 45 }]])
    // The same element becomes an ordinary field again.
    dom.update(compileQuiTsxProjection(<TextField id="amount" value="a" />).root)
    expect([input('amount').hasAttribute('role'), input('amount').hasAttribute('aria-valuenow'), input('amount').hasAttribute('inputmode')]).toEqual([false, false, false])
    dom.dispose()
    container.remove()
  })

  it('paints a bare select in scene hosts with stable, scoped part IDs', async () => {
    const options = [{ label: 'One', intent: 'one' }, { label: 'Two', intent: 'two' }]
    const qss = analyzeQssSource('Select::part(chevron) { color: #ffaabb; }')
    const select = (id: string, selectedIndex: number, width: number) =>
      compileQuiTsxProjection(<Select id={id} selectedIndex={selectedIndex} options={options} style={{ width, height: 24 }} />, { qss }).root!
    const nodes = { createNode: (_: string, { name }: { name?: string }) => name!, setNodeTransform: vi.fn(), setNodeText: vi.fn(), setNodeSprite: vi.fn() }
    for (const index of [0, 1]) {
      await renderSceneSurface(select('a', index, 120), 'host', { nodes })
      expect(nodes.setNodeText).toHaveBeenCalledWith('a:select-value', options[index]!.label, expect.objectContaining({ verticalAlign: 'center', wrap: false }))
      expect(nodes.setNodeText).toHaveBeenCalledWith('a:select-chevron', '▾', expect.objectContaining({ color: '#ffaabb' }))
    }
    expect(select('b', 1, 5).children).toMatchObject([
      { id: 'b:select-value', bounds: { width: 0 } },
      { id: 'b:select-chevron', bounds: { x: 0, width: 5 } },
    ])
  })

  it('hands marks to scene hosts in local coordinates', async () => {
    const setNodeIndicator = vi.fn()
    const nodes = { createNode: (_: string, { name }: { name?: string }) => name!, setNodeTransform: vi.fn(), setNodeText: vi.fn(), setNodeSprite: vi.fn(), setNodeIndicator }
    const root = compileQuiTsxProjection(<Radio id="r" checked style={{ width: 20, height: 20, padding: 4, boxSizing: 'border-box', color: '#123456' }} />).root!
    await renderSceneSurface(root, 'host', { nodes })
    expect(setNodeIndicator).toHaveBeenCalledWith('r', { kind: 'dot', rect: { x: 4, y: 4, width: 12, height: 12 } }, '#123456')
  })

  it('ignores props that do not apply and keeps defaults small', () => {
    expect(compileQuiTsxProjection(<Progress value={2} max={-1} />).root?.control).toEqual({ kind: 'progress', value: 2, max: 1 })
    expect(compileQuiTsxProjection(<Checkbox checked={false} />).root?.control).toEqual({ kind: 'checkbox', checked: false })
    expect(compileQuiTsxProjection(<TextArea value="" onSubmit="ignored" {...{} as object} />).root?.control).toEqual({ kind: 'textField', value: '', multiline: true })
    expect(compileQuiTsxProjection(<Label for="x">Name</Label>).root?.labelFor).toBe('x')
  })
})
