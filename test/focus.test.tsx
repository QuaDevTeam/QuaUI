import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { SurfaceNodeIntent } from '../src/compiler/runtime.js'
import { SurfaceFocus } from '../src/compiler/runtime.js'
import type { Step } from './fixtures/focus'
import { sequences, surfaces } from './fixtures/focus'

const fixture = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/focus.json')

function run(focus: SurfaceFocus, step: Step): SurfaceNodeIntent[] {
  if ('show' in step) {
    if (step.show === null) return focus.commit(undefined)
    if (typeof step.show === 'string') return focus.commit(surfaces[step.show])
    return focus.commitAll(Object.entries(step.show).map(([prefix, name]) => ({ prefix, root: surfaces[name]! })))
  }
  if ('focus' in step) return focus.focus(step.focus ?? undefined)
  if ('press' in step) return focus.press(step.press ?? undefined)
  if ('step' in step) return focus.step(step.step === 'next' ? 1 : -1)
  if ('release' in step) return focus.release()
  focus.setKeyboard(step.keyboard)
  return []
}

describe('focus session', () => {
  it('writes the sequences replayed by the native Rust test', () => {
    const json = JSON.parse(JSON.stringify({ surfaces, sequences }))
    if (process.env.UPDATE_FIXTURES || !existsSync(fixture))
      writeFileSync(fixture, `${JSON.stringify(json, null, 2)}\n`)
    expect(json).toEqual(JSON.parse(readFileSync(fixture, 'utf8')))
  })

  for (const [name, steps] of Object.entries(sequences)) {
    it(name, () => {
      const focus = new SurfaceFocus()
      steps.forEach((step, index) => {
        const sent = run(focus, step).map(({ id, intent: { action, metadata } }) => {
          expect(id.split('/').at(-1)).toBe(action!.slice(1))
          return `${action}${metadata?.focusVisible ? '!' : ''}`
        })
        const binding = focus.keyBinding()
        const dismiss = focus.dismiss()
        const actual: Record<string, unknown> = {
          current: focus.current ?? null,
          holder: focus.holder ?? null,
          scope: focus.scope ?? null,
          visible: focus.focusVisible,
          order: focus.order(),
          key: binding ? [binding.id, binding.intent.action] : null,
          dismiss: dismiss ? [dismiss.id, dismiss.intent.action] : null,
        }
        const at = `step ${index + 1}: ${JSON.stringify(step)}`
        expect(sent, at).toEqual(step.sent ?? [])
        for (const field of Object.keys(actual)) {
          if (field in step) expect(actual[field], `${field} after ${at}`).toEqual(step[field as keyof Step])
        }
      })
    })
  }

  it('leaves out stops the host cannot reach', () => {
    const focus = new SurfaceFocus()
    focus.commit(surfaces.form)
    const reachable = (id: string) => id !== 'form' && id !== 'medium'
    expect(focus.order(reachable)).toEqual(['save', 'name', 'small', 'log', 'card'])
    expect(focus.focusable()).toEqual(['form', 'save', 'name', 'small', 'medium', 'large', 'log', 'card'])
    focus.step(-1, reachable)
    expect(focus.current).toBe('card')
  })
})
