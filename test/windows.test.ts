import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { floatingWindow, resolveWindowOptions, WindowRegistry } from '@quajs/quaui/runtime'

const fixture = JSON.parse(readFileSync(new URL('./fixtures/windows.json', import.meta.url), 'utf8'))

it('resolves the same desktop contract as Rust through the built runtime entry', () => {
  expect(resolveWindowOptions(fixture.palette)).toEqual(fixture.palette)
  expect(resolveWindowOptions(fixture.fullscreen).mode).toBe('fullscreen')
  for (const options of fixture.invalid) expect(() => resolveWindowOptions(options)).toThrow()
  expect(resolveWindowOptions(floatingWindow({ width: 320, height: 200 }))).toMatchObject({
    mode: 'windowed', decorations: false, alwaysOnTop: true, resizable: false, closable: true,
  })
  expect(resolveWindowOptions({ title: undefined, mode: 'headless', cornerRadius: 20 })).toMatchObject({ title: 'QuaUI', mode: 'headless' })
  expect(() => resolveWindowOptions({ cornerRadius: NaN })).toThrow()
})

it('keeps per-window state, delivery order and reopened endpoints isolated', () => {
  const windows = new WindowRegistry<string, number>()
  const main = windows.open('main'), palette = windows.open('palette')
  expect([...windows.entries()]).toEqual([[main, 'main'], [palette, 'palette']])
  expect(windows.post(main, palette, 1)).toBe(true)
  windows.post(main, palette, 2)
  expect(windows.takeMessages(main)).toEqual([])
  expect(windows.close(main)).toBe('main')
  expect(windows.takeMessages(palette)).toEqual([{ from: main, payload: 1 }, { from: main, payload: 2 }])
  const next = windows.open('main')
  expect(windows.post(main, palette, 3)).toBe(false)
  expect(windows.post(palette, main, 4)).toBe(false)
  windows.post(next, palette, 5)
  windows.close(palette)
  expect(windows.takeMessages(palette)).toBeUndefined()
  expect(windows.takeMessages(next)).toEqual([])
  expect(windows.size).toBe(1)
})
