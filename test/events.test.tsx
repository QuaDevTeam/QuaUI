// @vitest-environment happy-dom
/** @jsxImportSource @quajs/quaui */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { Box, Button, Column, FilePicker, Label, Panel, Scroll, Slider, Span, Text, TextField } from '../src/jsx/index.js'
import {
  analyzeQssSource, compileQuiTsxProjection, nativeUiNodeAt, nativeUiPointerTarget, nativeUiScrollAt,
  nativeUiSurfaceNode, nativeUiTakesPointer, SurfaceFocus,
} from '../src/compiler/runtime.js'
import type { NativeUiSurfaceIntentProjection as Intent } from '../src/compiler/model/surface.js'
import { createDomSurface } from '../src/web/surface.js'
import { compiled } from './fixtures/events'

const fixture = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/events.json')

describe('keyboard, pointer and scroll intents', () => {
  it('styles the file picker as authored and measures its caption as a button', () => {
    const qss = analyzeQssSource('FilePicker { color: #225588 } FilePicker:focus-visible { color: #cc2266 }')
    expect(qss.diagnostics).toEqual([])
    const node = compileQuiTsxProjection(<FilePicker accept="  " onChange="pick">Choose</FilePicker>, { qss }).root!
    expect(node.kind).toBe('Button')
    expect(node.id).toBe('FilePicker:1')
    expect(node.style?.color).toBe('#225588')
    expect(node.stateStyles?.['focus-visible']?.style?.color).toBe('#cc2266')
    expect(node.bounds).toEqual(compileQuiTsxProjection(<Button>Choose</Button>).root!.bounds)
    expect(node.control).toEqual({ kind: 'file', change: { event: 'ui/intent', action: 'pick' } })
    const focus = new SurfaceFocus()
    focus.commit(node)
    expect(focus.order()).toEqual([node.id])
  })
  it('compiles the TSX fixture consumed by the native Rust parity test', () => {
    const json = JSON.parse(JSON.stringify(compiled))
    if (process.env.UPDATE_FIXTURES || !existsSync(fixture))
      writeFileSync(fixture, `${JSON.stringify(json, null, 2)}\n`)
    expect(json).toEqual(JSON.parse(readFileSync(fixture, 'utf8')))
    expect(json.root.children[2].events).toBeUndefined()
  })

  it('passes through pointer-events none on intrinsic targets but keeps child targets', () => {
    expect(nativeUiPointerTarget(compiled, 1, 1)?.id).toBe('inside')
    for (const x of [15, 31, 61, 91, 121]) {
      const node = nativeUiNodeAt(compiled, x, 1)!
      expect(node.pointerEventsNone, node.id).toBe(true)
      expect(nativeUiTakesPointer(node)).toBe(false)
      expect(nativeUiPointerTarget(compiled, x, 1)?.id).toBe('canvas')
    }
    expect(nativeUiScrollAt(compiled, 61, 1)).toBeUndefined()
    const button = nativeUiSurfaceNode(compiled, 'glass-button')!
    expect(button.intent).toBeUndefined()
    expect(button.events).toBeUndefined()
    expect(button.lifecycle?.mount?.action).toBe('mounted')
  })

  it('updates pointer-events on retained DOM controls, range wrappers and label spans', () => {
    const container = document.createElement('div')
    const surface = createDomSurface({ container })
    const tree = (
      <Panel class="glass" id="panel" width={200} height={180}>
        <Button id="inside" onClick="inside">Tap</Button>
        <Button class="glass" id="button" onClick="click">Click</Button>
        <Scroll class="glass" id="scroll" height={20} />
        <TextField class="glass" id="field" value="A" onChange="edit" />
        <Label class="glass" id="label" for="field"><Span style={{ ':hover': { color: 'red' } }}>A</Span></Label>
        <Slider class="glass" id="range" value={1} width={100} height={20} />
      </Panel>
    )
    const entry = (id: string) => container.querySelector<HTMLElement>(`[data-qui-id="${id}"]`)!
    for (const mode of ['auto', 'none', 'auto']) {
      const qss = analyzeQssSource(`.glass { pointer-events: ${mode}; }`)
      surface.update(compileQuiTsxProjection(tree, { qss }).root!)
      for (const id of ['panel', 'button', 'scroll', 'field', 'label', 'range'])
        expect(entry(id).style.pointerEvents, id).toBe(mode)
      expect(entry('range').parentElement!.style.pointerEvents).toBe(mode)
      expect(entry('label').querySelector('span')!.style.pointerEvents === 'auto').toBe(mode === 'auto')
      expect(entry('inside').style.pointerEvents).toBe('auto')
      expect((entry('field') as HTMLInputElement).disabled).toBe(false)
    }
    surface.dispose()
  })

  it('sends the innermost binding with key, pointer and scroll data', () => {
    const container = document.createElement('div')
    document.body.append(container)
    const received: Intent[] = []
    const surface = createDomSurface({ container, onIntent: intent => received.push(intent) })
    surface.update(compileQuiTsxProjection(
      <Column id="editor" style={{ width: 200, height: 160 }} onKeyDown="shortcut" onPointerDown="outer">
        <Box id="canvas" style={{ height: 60 }} onPointerDown="stroke" onKeyDown="canvas-key" />
        <Scroll id="log" style={{ height: 40 }} onScroll="scrolled"><Text>Saved</Text></Scroll>
      </Column>,
    ).root!)
    const element = (id: string) => container.querySelector<HTMLElement>(`[data-qui-id="${id}"]`)!
    const canvas = element('canvas')
    expect(canvas.style.pointerEvents).toBe('auto')
    expect(canvas.tabIndex).toBe(0)

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 's', code: 'KeyS', ctrlKey: true, bubbles: true }))
    element('editor').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    const outerRect = vi.spyOn(element('editor'), 'getBoundingClientRect')
    const innerRect = vi.spyOn(canvas, 'getBoundingClientRect')
    canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }))
    expect(innerRect).not.toHaveBeenCalled()
    canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: 0, clientY: 0, button: 0, bubbles: true }))
    expect(innerRect).toHaveBeenCalledTimes(1)
    expect(outerRect).not.toHaveBeenCalled()
    const log = element('log')
    log.scrollTop = 30
    log.dispatchEvent(new Event('scroll'))

    expect(received.map(intent => intent.action)).toEqual(['canvas-key', 'shortcut', 'stroke', 'scrolled'])
    expect(received[0].metadata).toMatchObject({ key: 's', code: 'KeyS', ctrl: true, shift: false })
    expect(received[2].metadata).toMatchObject({ button: 0 })
    expect(typeof received[2].metadata?.x).toBe('number')
    expect(received[3].metadata).toMatchObject({ scrollX: 0, scrollY: 30 })
    surface.dispose()
  })
})
