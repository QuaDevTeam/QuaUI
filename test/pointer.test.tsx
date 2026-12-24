import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { SurfaceFocusRoot, SurfaceNodeIntent } from '../src/compiler/runtime.js'
import { nativeUiPointerHost, SurfacePointer } from '../src/compiler/runtime.js'
import type { Step } from './fixtures/pointer'
import { sequences, surfaces } from './fixtures/pointer'

const fixture = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/pointer.json')
const rounded = (value: unknown) => typeof value === 'number' ? Math.round(value * 1e6) / 1e6 + 0 : value

function replay(steps: Step[]) {
  const pointer = new SurfacePointer()
  let roots: SurfaceFocusRoot[] = []
  steps.forEach((step, index) => {
    const at = `step ${index + 1}: ${JSON.stringify(step)}`
    const host = nativeUiPointerHost(roots)
    const input = ([x, y]: [number, number]) => {
      const { button, pointer, time = 0, touch } = step as { button?: number, pointer?: number, time?: number, touch?: boolean }
      return { x, y, button, pointer, time, touch }
    }
    const actual: Record<string, unknown> = {}
    let sent: SurfaceNodeIntent[] = []
    if ('show' in step) {
      roots = step.show === null ? []
        : typeof step.show === 'string' ? [{ prefix: '', root: surfaces[step.show]! }]
          : Object.entries(step.show).map(([prefix, name]) => ({ prefix, root: surfaces[name]! }))
      pointer.commitAll(roots)
    }
    else if ('press' in step) sent = pointer.press(host, input(step.press))
    else if ('move' in step) sent = pointer.move(host, input(step.move))
    else if ('release' in step) sent = pointer.release(host, input(step.release))
    else if ('tick' in step) sent = pointer.tick(host, step.tick)
    else if ('cancel' in step) sent = pointer.cancel(host)
    else if ('wheel' in step) {
      const { intents, scroll } = pointer.wheel(host, { x: step.wheel[0], y: step.wheel[1], deltaX: step.by[0], deltaY: step.by[1], shift: step.shift })
      sent = intents
      actual.scroll = scroll ?? null
    }
    else if ('key' in step) {
      const intents = pointer.key(host, step.on, step.key, { shift: step.shift })
      sent = intents ?? []
      actual.used = intents !== undefined
    }
    else actual.cursor = pointer.cursor(host, ...step.point)
    Object.assign(actual, {
      dragging: pointer.dragging ?? null,
      claimed: pointer.claimed(),
      deadline: pointer.deadline ?? null,
      captures: [pointer.captures(5, 0), pointer.captures(0, 5)],
    })
    const expected = step.sent ?? []
    expect(sent.map(({ id, intent }) => [id, intent.action]), at).toEqual(expected.map(([id, event]) => [id, event]))
    expected.forEach(([,, data = {}], index) => {
      const { metadata = {} } = sent[index]!.intent
      expect(Object.fromEntries(Object.keys(data).map(key => [key, rounded(metadata[key])])), at).toEqual(data)
    })
    for (const field of Object.keys(actual)) {
      if (field in step) expect(actual[field], `${field} after ${at}`).toEqual(step[field as keyof Step])
    }
  })
}

describe('pointer session', () => {
  it('writes the sequences replayed by the native Rust test', () => {
    const json = JSON.parse(JSON.stringify({ surfaces, sequences }))
    if (process.env.UPDATE_FIXTURES || !existsSync(fixture))
      writeFileSync(fixture, `${JSON.stringify(json, null, 2)}\n`)
    expect(json).toEqual(JSON.parse(readFileSync(fixture, 'utf8')))
  })

  for (const [name, steps] of Object.entries(sequences)) it(name, () => replay(steps))
})
