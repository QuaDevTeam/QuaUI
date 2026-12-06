import { compileQuiTsxProjection, nativeUiPaintOrder } from '@quajs/quaui/runtime'
import { renderSceneSurface } from '@quajs/quaui/scene'
import { expect, it } from 'vitest'
import { list } from './scenes.js'

it.runIf(process.env.QUAUI_SCENE_BENCH)('times Scene rendering of a compiled 1,000-row list', async () => {
  const root = compileQuiTsxProjection(list(1000)).root!
  let calls = 0
  const count = () => ++calls
  const nodes = { createNode: count, setNodeTransform: count, setNodeBoxStyle: count, setNodeText: count, setNodeSprite: count }
  const phases = {
    render: () => renderSceneSurface(root, 0, { nodes }),
    order: () => nativeUiPaintOrder(root),
  }
  const results = []
  for (const [phase, run] of Object.entries(phases)) {
    for (let i = 0; i < 20; i++) await run()
    const times = []
    for (let i = 0; i < 151; i++) {
      const start = performance.now()
      await run()
      times.push(performance.now() - start)
    }
    times.sort((a, b) => a - b)
    results.push({ phase, medianMs: times[75], p95Ms: times[143] })
  }
  expect(calls).toBeGreaterThan(0)
  console.table(results)
})
