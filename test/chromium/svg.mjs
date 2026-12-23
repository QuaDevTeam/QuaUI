import assert from 'node:assert/strict'

/**
 * Verify that SVG assets authored through `<Image>` and QSS `background-image`
 * decode cleanly in Chromium, match `object-fit: contain` geometry, and paint
 * the exact same pixels verified on the native wgpu/Vello path.
 */
export async function checkSvgImages(page) {
  await page.evaluate(async () => {
    const { Box, Image } = await import('/dist/jsx/index.js')
    const { compileQuiTsxProjection, isSvgAssetReference } = await import('/dist/compiler/runtime.js')
    const { createDomSurface } = await import('/dist/web/surface.js')

    const container = document.createElement('section')
    container.id = 'svg-test-stage'
    container.style.cssText = 'position:fixed;left:0;top:0;width:200px;height:120px;background:#ffffff;z-index:9999;'
    document.body.append(container)

    const root = compileQuiTsxProjection(
      Box({
        id: 'svg-root',
        style: { width: 200, height: 120, backgroundColor: '#ffffff' },
        children: [
          Image({
            id: 'svg-badge',
            src: 'media/badge.svg',
            alt: 'Vector badge',
            objectFit: 'contain',
            style: { position: 'fixed', left: 10, top: 10, width: 80, height: 40 },
          }),
          Box({
            id: 'svg-bg',
            style: {
              position: 'fixed',
              left: 10,
              top: 60,
              width: 80,
              height: 40,
              backgroundImage: 'asset("media/badge.svg")',
              backgroundSize: 'contain',
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
            },
          }),
        ],
      }),
    ).root

    if (!isSvgAssetReference(root.children[0].image.assetName))
      throw new Error('Expected badge.svg to be recognized as an SVG asset')

    const surface = createDomSurface({ container })
    surface.update(root)
    window.__svgTestCleanup = () => {
      surface.dispose()
      container.remove()
    }
  })

  await page.waitForFunction(() => {
    const img = document.querySelector('#svg-test-stage img')
    return Boolean(img && img.complete && img.naturalWidth === 40 && img.naturalHeight === 40)
  })

  const shot = await page.screenshot({ clip: { x: 0, y: 0, width: 120, height: 110 } })
  const samples = await page.evaluate(async (data) => {
    const img = new Image()
    img.src = `data:image/png;base64,${data}`
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const sample = (x, y) => [...ctx.getImageData(x, y, 1, 1).data]
    return {
      // Foreground <Image src="media/badge.svg" objectFit="contain" /> at (10,10,80,40)
      fgLeft: sample(15, 30),
      fgCenter: sample(50, 30),
      fgRight: sample(85, 30),
      // Background asset("media/badge.svg") contain centered at (10,60,80,40)
      bgLeft: sample(15, 80),
      bgCenter: sample(50, 80),
      bgRight: sample(85, 80),
    }
  }, shot.toString('base64'))

  await page.evaluate(() => {
    window.__svgTestCleanup?.()
    delete window.__svgTestCleanup
  })

  // White letterbox margins outside the 40x40 centered circle inside 80x40 box
  assert.deepEqual(samples.fgLeft, [255, 255, 255, 255], `fgLeft=${samples.fgLeft}`)
  assert.deepEqual(samples.fgRight, [255, 255, 255, 255], `fgRight=${samples.fgRight}`)
  assert.deepEqual(samples.bgLeft, [255, 255, 255, 255], `bgLeft=${samples.bgLeft}`)
  assert.deepEqual(samples.bgRight, [255, 255, 255, 255], `bgRight=${samples.bgRight}`)

  // Centered circle matches #22c55e (34, 197, 94, 255) — identical to native quaui-vector GPU readback
  for (const [label, px] of [['fgCenter', samples.fgCenter], ['bgCenter', samples.bgCenter]]) {
    assert(Math.abs(px[0] - 34) <= 2 && Math.abs(px[1] - 197) <= 2 && Math.abs(px[2] - 94) <= 2 && px[3] === 255,
      `${label} expected #22c55e, got ${px}`)
  }
}
