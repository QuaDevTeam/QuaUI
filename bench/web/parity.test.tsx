// Writes the TSX side of the parity fixtures with UPDATE_BENCH_FIXTURES=1 and
// otherwise checks them. With QUAUI_BENCH=1 it also times TSX compilation of
// the full-size scenes for comparison with the Rust `layout only` numbers.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { analyzeQssSource, compileQuiTsxProjection, type CompileQuiTsxProjectionOptions } from '@quajs/quaui/runtime'
import { expect, it } from 'vitest'
import { probes } from './probes.js'
import { dashboard, list } from './scenes.js'
import { jumpTo, updateVirtualList, virtualList, virtualListSurface } from './virtual-list.js'

const fixtures = new URL('../fixtures/', import.meta.url)
const cases = { 'list-6': () => list(6), 'dashboard-2': () => dashboard(2) }

it.each(Object.entries(cases))('%s matches its fixture', (name, scene) => {
  const surface = JSON.parse(JSON.stringify(compileQuiTsxProjection(scene())))
  const file = new URL(`${name}.json`, fixtures)
  if (process.env.UPDATE_BENCH_FIXTURES) {
    mkdirSync(fixtures, { recursive: true })
    writeFileSync(file, `${JSON.stringify(surface, null, 1)}\n`)
  }
  expect(surface).toEqual(JSON.parse(readFileSync(file, 'utf8')))
})

// The virtual list after the host reports a scroll, then after a jump.
it('records the virtual list surfaces', () => {
  const list = virtualList(1000)
  const surfaces = [virtualListSurface(list)]
  expect(updateVirtualList(list, { event: 'ui/intent', action: 'list-scrolled', metadata: { scrollX: 0, scrollY: 1234.5 } })).toBe(true)
  surfaces.push(virtualListSurface(list))
  jumpTo(list, 990)
  surfaces.push(virtualListSurface(list))
  const json = JSON.parse(JSON.stringify(surfaces))
  const file = new URL('virtual-list.json', fixtures)
  if (process.env.UPDATE_BENCH_FIXTURES)
    writeFileSync(file, `${JSON.stringify(json, null, 1)}\n`)
  expect(json).toEqual(JSON.parse(readFileSync(file, 'utf8')))
})

// Probes record what TSX resolves today; `probes.rs` reports where Rust differs.
it('records the layout probes', () => {
  const surfaces = Object.fromEntries(Object.entries(probes).map(([name, probe]) =>
    [name, JSON.parse(JSON.stringify(compileQuiTsxProjection(probe() as never)))]))
  const file = new URL('probes.json', fixtures)
  if (process.env.UPDATE_BENCH_FIXTURES)
    writeFileSync(file, `${JSON.stringify(surfaces, null, 1)}\n`)
  expect(surfaces).toEqual(JSON.parse(readFileSync(file, 'utf8')))
})

it.runIf(process.env.QUAUI_BENCH)('times TSX compilation of the full scenes', () => {
  const time = (scene: () => ReturnType<typeof list>, options?: CompileQuiTsxProjectionOptions) => {
    for (let i = 0; i < 3; i++) compileQuiTsxProjection(scene(), options)
    const samples: number[] = []
    const start = performance.now()
    while (samples.length < 5 || (performance.now() - start < 3000 && samples.length < 200)) {
      const t = performance.now()
      compileQuiTsxProjection(scene(), options)
      samples.push((performance.now() - t) * 1000)
    }
    samples.sort((a, b) => a - b)
    return { medianUs: samples[samples.length >> 1], p95Us: samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.95))], frames: samples.length }
  }
  const qss = analyzeQssSource(`
    #list Row > Text { letter-spacing: 0.2px; }
    Row > Button, #refresh { border: 1px solid #aaa; }
    Button:hover, Button:focus-visible { color: #123456; }
    @media (min-width: 40rem) { #toolbar Button:active { opacity: 0.8; } }
  `)
  expect(qss.diagnostics).toEqual([])
  const results = [
    { case: 'list 1000 rows: author + layout', framework: 'QuaUI TSX', ...time(() => list(1000)) },
    { case: 'list 10000 rows: author + layout', framework: 'QuaUI TSX', ...time(() => list(10000)) },
    { case: 'dashboard 1000 cards: author + layout', framework: 'QuaUI TSX', ...time(() => dashboard(200)) },
    { case: 'list 1000 rows with QSS: author + layout', framework: 'QuaUI TSX', ...time(() => list(1000), { qss, viewport: { width: 960, height: 640 } }) },
  ]
  console.table(results)
  const out = new URL('../results/', import.meta.url)
  if (!existsSync(out)) mkdirSync(out, { recursive: true })
  writeFileSync(new URL('web.json', out), `${JSON.stringify(results, null, 2)}\n`)
}, 120_000)
