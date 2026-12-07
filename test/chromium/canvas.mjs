import assert from 'node:assert/strict'

/**
 * Verifies real Chromium `<Canvas>` 2D pixel rendering (solid rects, gradients,
 * donut arcs, clipped shapes, viewBox scaling, overlaid QuaUI children) and
 * zero-DOM-style-write `dom.setCanvas` hot updates.
 */
export async function checkCanvasRendering(page) {
  const result = await page.evaluate(async () => {
    const { Canvas, Text, canvasLinearGradient } = await import('/dist/jsx/index.js')
    const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const { createDomSurface } = await import('/dist/web/surface.js')

    const stage = document.createElement('section')
    stage.style.cssText = 'position:absolute;left:0;top:400px;width:240px;height:120px;'
    document.body.append(stage)

    const root = compileQuiTsxProjection(Canvas({
      id: 'chart',
      width: 200,
      height: 100,
      viewBox: { x: 0, y: 0, width: 100, height: 50 },
      draw(c) {
        // Left bar: solid red (#ff0000) in viewBox [5..25, 5..45] -> content [10..50, 10..90]
        c.fillRect(5, 5, 20, 40, '#ff0000').hit('bar-red')
        // Middle bar: vertical linear gradient green (#00ff00) to blue (#0000ff)
        c.fillRect(35, 5, 20, 40, canvasLinearGradient(35, 5, 35, 45, [
          { color: '#00ff00', position: 0 },
          { color: '#0000ff', position: 1 },
        ])).hit('bar-grad')
        // Donut right arc at (75, 25), outer 15, inner 7 -> content center (150, 50), outer 30, inner 14
        c.arc(75, 25, 15, -90, 90, { innerRadius: 7, fill: '#00ffff' }).hit('donut')
        // Clipped yellow rect: only x in [5..15] passes clip
        c.save()
        c.clipRect(5, 0, 10, 50)
        c.fillRect(5, 0, 30, 4, '#ffff00')
        c.restore()
      },
      children: [
        Text({ id: 'overlay', x: 8, y: 8, width: 48, height: 16, children: 'Q1' }),
      ],
    })).root

    const surface = createDomSurface({ container: stage })
    surface.update(root)

    const host = stage.querySelector('[data-qui-id="chart"]')
    const canvasEl = host.querySelector('canvas.qui-canvas-surface')
    const overlayEl = host.querySelector('[data-qui-id="overlay"]')
    const ctx = canvasEl.getContext('2d')
    const sample = (x, y) => [...ctx.getImageData(x, y, 1, 1).data]

    const before = {
      canvasFirst: host.firstElementChild === canvasEl,
      overlayPresent: overlayEl.textContent === 'Q1',
      size: [canvasEl.width, canvasEl.height],
      redBar: sample(30, 50),
      gradTop: sample(90, 12),
      gradBottom: sample(90, 88),
      donutRing: sample(172, 50),
      donutHole: sample(150, 50),
      clippedInside: sample(20, 4),
      clippedOutside: sample(50, 4),
      hitBar: surface.canvasHitTest('chart', 30, 50),
      hitDonut: surface.canvasHitTest('chart', 172, 50),
      hitHole: surface.canvasHitTest('chart', 150, 50),
    }

    // Observe DOM style mutations during a live `setCanvas` redraw.
    const observer = new MutationObserver(() => {})
    observer.observe(host, { subtree: true, attributes: true, attributeFilter: ['style'] })
    const updated = surface.setCanvas('chart', (c) => {
      c.fillRect(5, 5, 20, 40, '#00ff00').hit('bar-green')
    })
    const styleMutations = observer.takeRecords().length
    observer.disconnect()

    const after = {
      updated,
      styleMutations,
      greenBar: sample(30, 50),
      clearedGrad: sample(90, 50),
      hitGreen: surface.canvasHitTest('chart', 30, 50),
    }

    surface.dispose()
    stage.remove()
    return { before, after }
  })

  assert.equal(result.before.canvasFirst, true)
  assert.equal(result.before.overlayPresent, true)
  assert.deepEqual(result.before.size, [200, 100])
  assert.deepEqual(result.before.redBar, [255, 0, 0, 255])
  assert(result.before.gradTop[1] > 200 && result.before.gradTop[2] < 50, `gradTop: ${result.before.gradTop}`)
  assert(result.before.gradBottom[2] > 200 && result.before.gradBottom[1] < 50, `gradBottom: ${result.before.gradBottom}`)
  assert.deepEqual(result.before.donutRing, [0, 255, 255, 255])
  assert.equal(result.before.donutHole[3], 0, 'donut center hole should be transparent')
  assert.deepEqual(result.before.clippedInside, [255, 255, 0, 255])
  assert.equal(result.before.clippedOutside[3], 0, 'clipped area outside clipRect must remain transparent')
  assert.equal(result.before.hitBar, 'bar-red')
  assert.equal(result.before.hitDonut, 'donut')
  assert.equal(result.before.hitHole, undefined)

  assert.equal(result.after.updated, true)
  assert.equal(result.after.styleMutations, 0, 'setCanvas must redraw without mutating DOM styles')
  assert.deepEqual(result.after.greenBar, [0, 255, 0, 255])
  assert.equal(result.after.clearedGrad[3], 0, 'old commands must be cleared on setCanvas')
  assert.equal(result.after.hitGreen, 'bar-green')
}
