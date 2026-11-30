import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { replaySession } from '../src/session.js'

const fixture = new URL('../../fixtures/session.json', import.meta.url)

it('records the shared session the Rust app must reproduce', () => {
  const steps = JSON.parse(JSON.stringify(replaySession()))
  // `pnpm fixture` rewrites the file after an intentional change to the view.
  if (process.env.UPDATE_TODO_FIXTURE || !existsSync(fixture))
    writeFileSync(fixture, `{"steps":[\n${steps.map((step: object) => JSON.stringify(step)).join(',\n')}\n]}\n`)
  expect(steps).toEqual(JSON.parse(readFileSync(fixture, 'utf8')).steps)
})
