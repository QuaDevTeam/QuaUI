import assert from 'node:assert/strict'
import { chromium } from 'playwright'

/** Compare a resized surface with independently authored CSS at real device scales. */
export async function checkViewportDensity(url) {
  for (const scale of [1, 1.25, 1.5, 2, 3]) {
    // A CDP viewport override changes DPR but can leave device-pixel-content-box
    // at the host display's density. Set the actual Chromium backing scale.
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH, args: [`--force-device-scale-factor=${scale}`],
    })
    try {
      const page = await browser.newPage({ viewport: null })
      await page.goto(url)
      await page.evaluate(async () => {
        const { Box, Button } = await import('/dist/jsx/index.js')
        const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
        const { createDomSurface, observeDomViewport } = await import('/dist/web/surface.js')
        document.head.querySelector('style')?.remove()
        document.body.innerHTML = `<style>
          body { margin:0 }
          .chart { position:absolute; top:0; width:120px; height:60px; background:#eee }
          #reference { left:160px; overflow:hidden }
          #reference::before { content:''; position:absolute; right:-10px; top:4px;
            width:18px; height:8px; background:#843 }
          #line { position:absolute; right:8px; top:16px; width:24px; height:20px;
            box-sizing:border-box; background:#02468a; border:1px solid #cc3366 }
        </style><main class="chart"></main><aside class="chart" id="reference"><div id="line"></div></aside>`
        const host = document.querySelector('main')
        const dom = createDomSurface({ container: host })
        const root = Box({ id: 'chart', style: { width: '100%', height: '100%', backgroundColor: '#eee', overflow: 'hidden' },
          children: [
            Box({ id: 'clipped', style: { position: 'absolute', right: -10, top: 4, width: 18, height: 8, backgroundColor: '#843' } }),
            Button({ id: 'line', onClick: 'select', style: { position: 'absolute', right: 8, top: 16, width: 24, height: 20,
              boxSizing: 'border-box', backgroundColor: '#02468a', border: '1px solid #cc3366' } }),
          ] })
        window.sizes = []
        window.stopSizing = observeDomViewport(host, size => {
          window.sizes.push(size)
          dom.update(compileQuiTsxProjection(root, { viewport: size }).root)
        })
      })
      for (const width of [120, 133.5, 96, 120]) {
        await page.locator('.chart').evaluateAll((nodes, w) => nodes.forEach(n => { n.style.width = w + 'px' }), width)
        await page.waitForFunction(w => Math.abs((window.sizes.at(-1)?.width ?? 0) - w) < 0.03, width)
        const { actual, reference, hostSize, last, hit } = await page.evaluate(() => {
          const rect = e => e.getBoundingClientRect()
          const a = rect(document.querySelector('[data-qui-id="line"]')), r = rect(document.querySelector('#line'))
          return { actual: [a.x, a.y, a.width, a.height], reference: [r.x - 160, r.y, r.width, r.height],
            hostSize: [innerWidth, innerHeight], last: window.sizes.at(-1), hit: document.elementFromPoint(a.x + 5, a.y + 5).dataset.quiId }
        })
        assert.equal(hit, 'line')
        actual.forEach((v, i) => assert(Math.abs(v - reference[i]) < 0.03, `bounds at ${scale}x`))
        assert(Math.abs(last.devicePixelRatio - scale) < 0.001)
        assert(Math.abs(last.physicalWidth - width * scale) <= 1)
        assert.equal(last.physicalHeight, 60 * scale)
        const png = await page.screenshot()
        assert(Math.abs(png.readUInt32BE(16) - hostSize[0] * scale) <= 1)
        assert(Math.abs(png.readUInt32BE(20) - hostSize[1] * scale) <= 1)
        const mismatch = await page.evaluate(async ({ data, scale }) => {
          const img = new Image()
          img.src = 'data:image/png;base64,' + data
          await img.decode()
          const c = document.createElement('canvas')
          c.width = img.width
          c.height = img.height
          const ctx = c.getContext('2d')
          ctx.drawImage(img, 0, 0)
          const region = x => ctx.getImageData(x, 0, 144 * scale, 44 * scale).data
          const a = region(0), b = region(160 * scale)
          return a.findIndex((value, i) => value !== b[i])
        }, { data: png.toString('base64'), scale })
        assert.equal(mismatch, -1, `CSS paint differs at byte ${mismatch}, stage ${width} at ${scale}x`)
      }
      // Without device-pixel boxes, DPR alone must update a retained mount.
      if (scale === 1) {
        await page.evaluate(async () => {
          window.stopSizing()
          delete ResizeObserverEntry.prototype.devicePixelContentBoxSize
          const { observeDomViewport } = await import('/dist/web/surface.js')
          window.stopSizing = observeDomViewport(document.querySelector('main'), size => window.sizes.push(size))
        })
        const session = await page.context().newCDPSession(page)
        for (const ratio of [2, 1.5, 1]) {
          await session.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 600, deviceScaleFactor: ratio, mobile: false })
          await page.waitForFunction(r => window.sizes.at(-1)?.physicalWidth === 120 * r, ratio)
        }
      }
      await page.locator('main').evaluate(el => { el.style.writingMode = 'vertical-rl'; el.style.width = '104px' })
      await page.waitForFunction(s => window.sizes.at(-1)?.physicalWidth === 104 * s
        && window.sizes.at(-1)?.physicalHeight === 60 * s, scale)
      const stopped = await page.evaluate(async () => {
        window.stopSizing()
        const count = window.sizes.length
        document.querySelector('main').style.width = '90px'
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
        return count === window.sizes.length
      })
      assert(stopped)
    }
    finally { await browser.close() }
  }
}
