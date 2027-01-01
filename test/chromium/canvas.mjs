import assert from 'node:assert/strict'

/**
 * Verifies real Chromium `<Canvas>` 2D pixel rendering (solid rects, gradients,
 * donut arcs, clipped shapes, viewBox scaling, overlaid QuaUI children) and
 * zero-DOM-style-write `dom.setCanvas` hot updates.
 */
export async function checkCanvasRendering(page) {
  const result = await page.evaluate(async () => {
    const { Box, Canvas, Text, canvasLinearGradient } = await import('/dist/jsx/index.js')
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
        // Empty clips and circles must not paint or mask the red bar's hitId.
        c.save().clipRect(25, 0, -20, 50).fillRect(0, 0, 100, 50, 'blue').hit('empty-clip').restore()
        c.fillCircle(15, 25, 0, 'blue').hit('empty-circle')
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

    // Compare the same two-pixel line and its hit across coordinate scales.
    const strokes = [1e-12, 0.01, 1e7, 1e40].map((unit) => {
      surface.update(compileQuiTsxProjection(Canvas({
        id: 'chart', width: 100, height: 100,
        viewBox: { x: 0, y: 0, width: 100 * unit, height: 100 * unit },
        draw(c) {
          c.clipRect(10 * unit, 10 * unit, 80 * unit, 80 * unit)
          c.translate(0, 10 * unit)
          c.line(10 * unit, 40 * unit, 90 * unit, 40 * unit, { paint: 'red', width: 2 * unit }).hit('trace')
          c.line(10 * unit, 10 * unit, 90 * unit, 10 * unit, { paint: 'blue', width: 0 }).hit('empty')
        },
      })).root)
      return [50, 20].map(y => [sample(50, y)[3], surface.canvasHitTest('chart', 50, y)])
    })

    // A nested quarter-turn swaps which parent scale magnifies each local
    // axis. A narrow stripe should still resolve to a solid physical pixel.
    const scaled = compileQuiTsxProjection(Box({
      id: 'zoom', width: 80, height: 80,
      style: { scale: '2 1', ':hover': { scale: '3 2' } },
      children: Box({
        id: 'turn', width: 60, height: 60, style: { rotate: '90deg' },
        children: Canvas({
          id: 'detail', width: 24, height: 12, style: { scale: '1.5' },
          draw(c) { c.fillRect(0, 0, 24, 1 / 3, '#ff0000') },
        }),
      }),
    })).root
    surface.update(scaled)
    const zoom = stage.querySelector('[data-qui-id="zoom"]')
    const detail = stage.querySelector('canvas.qui-canvas-surface')
    const bitmap = () => [detail.width, detail.height]
    const normal = bitmap()
    const detailContext = detail.getContext('2d')
    const stripe = [...detailContext.getImageData(4, 0, 1, 1).data]
    let redraws = 0
    const clear = detailContext.clearRect.bind(detailContext)
    detailContext.clearRect = (...args) => { redraws++; clear(...args) }
    zoom.dispatchEvent(new PointerEvent('pointerenter'))
    const hovered = bitmap()
    surface.update(scaled)
    const retained = bitmap()
    zoom.dispatchEvent(new PointerEvent('pointerleave'))
    const restored = bitmap()
    surface.update({ ...scaled, visible: false })
    surface.setCanvas('detail', c => c.fillRect(0, 0, 24, 12, '#00ff00'))
    const hiddenRedraws = redraws
    surface.update({ ...scaled, visible: true })
    const revealed = [...detailContext.getImageData(4, 0, 1, 1).data]
    // A hidden intermediate size must not outlive the frame that set it.
    const cssSize = () => [detail.style.width, detail.style.height]
    const visibleSize = cssSize()
    const hidden = structuredClone(scaled)
    hidden.visible = false
    hidden.children[0].children[0].bounds.width *= 2
    const beforeResize = redraws
    surface.update(hidden)
    surface.update(scaled)
    const roundTrip = { visibleSize, restored: cssSize(), redraws: redraws - beforeResize }
    // The content size stays fixed when only the trailing padding grows.
    const rounded = compileQuiTsxProjection(Canvas({
      id: 'detail', width: 24, height: 12, style: { borderRadius: '6px' },
      draw(c) { c.fillRect(0, 0, 24, 12, '#0000ff') },
    })).root
    surface.update(rounded)
    const beforePadding = redraws
    const radius = () => getComputedStyle(detail).borderTopRightRadius
    const corners = [radius()]
    surface.update({
      ...rounded, bounds: { ...rounded.bounds, width: rounded.bounds.width + 8 },
      style: { ...rounded.style, padding: { left: 0, top: 0, right: 8, bottom: 0 } },
    })
    corners.push(radius())
    surface.update(rounded)
    corners.push(radius())
    const paddingRedraws = redraws - beforePadding
    surface.update(compileQuiTsxProjection(Canvas({
      id: 'detail', width: 4800, height: 12, style: { scale: '2 1' },
      draw(c) { c.fillRect(0, 0, 4800, 12, '#0000ff') },
    })).root)
    const extreme = bitmap()
    surface.dispose()

    // A fitted stage scales the container from outside. Its bitmap needs one
    // pixel per screen pixel, so a stripe half a logical pixel tall stays solid.
    const fitted = []
    for (const scale of [2, 0.5]) {
      stage.style.transform = `scale(${scale})`
      const scaledSurface = createDomSurface({ container: stage })
      scaledSurface.update(compileQuiTsxProjection(Canvas({
        id: 'fitted', width: 40, height: 20,
        draw(c) { c.fillRect(0, 0, 40, 1 / scale, '#ff0000') },
      })).root)
      scaledSurface.setPixelRatio(devicePixelRatio * scale)
      const canvas = stage.querySelector('canvas.qui-canvas-surface')
      const box = canvas.getBoundingClientRect()
      const context = canvas.getContext('2d')
      fitted.push({
        bitmap: [canvas.width, canvas.height],
        screen: [box.width * devicePixelRatio, box.height * devicePixelRatio],
        stripe: [...context.getImageData(5, 0, 1, 1).data],
        below: context.getImageData(5, 1, 1, 1).data[3],
      })
      scaledSurface.dispose()
    }
    stage.remove()
    return { fitted, before, after, strokes, normal, hovered, retained, restored, hiddenRedraws, stripe, revealed, roundTrip, corners, paddingRedraws, extreme }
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
  for (const stroke of result.strokes)
    assert.deepEqual(stroke, [[255, 'trace'], [0, undefined]])
  assert.deepEqual(result.normal, [36, 36])
  assert.deepEqual(result.stripe, [255, 0, 0, 255])
  assert.deepEqual(result.hovered, [72, 54])
  assert.deepEqual(result.retained, result.hovered)
  assert.deepEqual(result.restored, result.normal)
  assert.equal(result.hiddenRedraws, 2, 'only changed physical sizes repaint the visible canvas')
  assert.deepEqual(result.revealed, [0, 255, 0, 255])
  assert.deepEqual(result.roundTrip.restored, result.roundTrip.visibleSize)
  assert.equal(result.roundTrip.redraws, 0)
  assert.deepEqual(result.corners, ['6px', '0px', '6px'])
  assert.equal(result.paddingRedraws, 0)
  assert.deepEqual(result.extreme, [8192, 12])
  for (const { bitmap, screen, stripe, below } of result.fitted) {
    assert.deepEqual(bitmap, screen)
    assert.deepEqual(stripe, [255, 0, 0, 255])
    assert.equal(below, 0)
  }
}
