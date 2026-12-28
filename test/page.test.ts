import { expect, it } from 'vitest'
import { PageTransition } from '../src/compiler/runtime.js'
import rows from './fixtures/page.json'

it('replays page fades and interruptions on the host clock', () => {
  let page = PageTransition.enter(0, 0)
  for (const [action, time, duration, opacity, done] of rows as [string, number, number, number, boolean][]) {
    if (action === 'enter') page = PageTransition.enter(time, duration)
    if (action === 'exit') page = PageTransition.exit(time, duration)
    if (action === 'reverse') page = page.reverse(time, duration)
    expect(page.opacity(time)).toBeCloseTo(opacity, 9)
    expect(page.done(time)).toBe(done)
  }
})
