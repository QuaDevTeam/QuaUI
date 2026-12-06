// @vitest-environment happy-dom
/** @jsxImportSource @quajs/quaui */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { Box, Column, Scroll, Text } from '../src/jsx/index.js'
import { compileQuiTsxProjection } from '../src/compiler/runtime.js'
import type { NativeUiSurfaceIntentProjection as Intent } from '../src/compiler/model/surface.js'
import { createDomSurface } from '../src/web/surface.js'
import { compiled } from './fixtures/events'

const fixture = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/events.json')

describe('keyboard, pointer and scroll intents', () => {
  it('compiles the TSX fixture consumed by the native Rust parity test', () => {
    const json = JSON.parse(JSON.stringify(compiled))
    if (process.env.UPDATE_FIXTURES || !existsSync(fixture))
      writeFileSync(fixture, `${JSON.stringify(json, null, 2)}\n`)
    expect(json).toEqual(JSON.parse(readFileSync(fixture, 'utf8')))
    expect(json.root.children[2].events).toBeUndefined()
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
