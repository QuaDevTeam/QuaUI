// Opt-in rendering benchmark. Snapshot creation is outside the timed region.
import { chromium } from 'playwright'
import { compileQuiTsxProjection } from '@quajs/quaui/runtime'
import { it } from 'vitest'
import { list } from './scenes.js'

declare global {
  interface Window { createDomSurface: typeof import('@quajs/quaui/web').createDomSurface }
}

it.runIf(process.env.QUAUI_DOM_BENCH).each(['shared styles', 'distinct colors'] as const)('measures DOM reconciliation through layout with %s', async (paint) => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 640 } })
    await page.route('http://quaui.test/**', route => {
      const { pathname } = new URL(route.request().url())
      if (pathname === '/')
        return route.fulfill({ contentType: 'text/html', body: `<!doctype html><main></main>
          <script type="module">import { createDomSurface } from '/dist/web/surface.js'
          window.createDomSurface = createDomSurface</script>` })
      if (!/^\/dist\/[\w/-]+\.js$/.test(pathname)) return route.abort()
      return route.fulfill({ path: '.' + pathname, contentType: 'text/javascript' })
    })
    await page.goto('http://quaui.test/')
    const root = compileQuiTsxProjection(list(200)).root!
    if (paint === 'distinct colors') {
      let index = 0
      const colorNode = (node: typeof root) => {
        node.style ??= {}
        node.style.backgroundColor = '#' + (++index * 37).toString(16).padStart(6, '0')
        node.children?.forEach(colorNode)
      }
      colorNode(root)
    }
    const result = await page.evaluate(root => {
      const { createDomSurface } = window
      const container = document.querySelector('main')!
      const samples: Record<string, number[]> = { mount: [], update: [], restyle: [] }
      const recolor = (node: typeof root) => {
        node.style ??= {}
        node.style.color = '#342012'
        node.children?.forEach(recolor)
      }
      for (let i = 0; i < 25; i++) {
        const surface = createDomSurface({ container })
        const edited = structuredClone(root)
        const title = edited.children![0].children![0]
        title.text = 'Updated inbox'
        title.style!.color = '#840025'
        const restyled = structuredClone(edited)
        recolor(restyled)
        for (const [phase, tree] of [['mount', root], ['update', edited], ['restyle', restyled]] as const) {
          const start = performance.now()
          surface.update(tree)
          container.getBoundingClientRect()
          if (i >= 5) samples[phase].push(performance.now() - start)
        }
        surface.dispose()
        container.getBoundingClientRect()
      }
      return Object.fromEntries(Object.entries(samples).map(([phase, times]) => {
        times.sort((a, b) => a - b)
        return [phase, { medianMs: times[times.length >> 1], p95Ms: times[Math.floor(times.length * 0.95)] }]
      }))
    }, root)
    console.table(Object.entries(result).map(([phase, timing]) => ({ paint, phase, ...timing })))
  }
  finally {
    await browser.close()
  }
}, 120_000)
