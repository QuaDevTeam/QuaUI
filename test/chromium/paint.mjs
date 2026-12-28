import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

/** The native wgpu test reads the same premultiplied samples on a clear target. */
export async function checkNativeBoxes(browser) {
  const { css, premultiplied, overlap } = JSON.parse(await readFile(new URL('../fixtures/box-pixels.json', import.meta.url), 'utf8'))
  const page = await browser.newPage()
  try {
    await page.setViewportSize({ width: 80 * (css.length + 1), height: 60 })
    await page.setContent('<style>body{margin:0;display:flex}div{box-sizing:border-box;width:80px;height:60px}</style>'
      + css.map(style => `<div style="${style}"></div>`).join('')
      + `<div style="position:relative">
          <div style="width:60px;background:#ff000080;opacity:0.5">
            <div style="width:50px;background:blue;opacity:0.5">
              <div style="width:25px;background:lime"></div>
            </div>
          </div>
          <div style="position:absolute;left:40px;top:0;width:40px;background:white;opacity:0.5">
            <div style="width:20px;background:black"></div>
          </div>
        </div>`)
    premultiplied.push(...overlap.map(([x, ...rest]) => [x + css.length * 80, ...rest]))
    const png = await page.screenshot({ omitBackground: true })
    const pixels = await page.evaluate(async ({ data, points }) => {
      const img = new Image()
      img.src = `data:image/png;base64,${data}`
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0)
      return points.map(([x, y]) => {
        const [r, g, b, a] = ctx.getImageData(x, y, 1, 1).data
        return [x, y, ...[r, g, b].map(v => Math.round(v * a / 255)), a]
      })
    }, { data: png.toString('base64'), points: premultiplied })
    for (const [i, expected] of premultiplied.entries()) {
      const alpha = expected[5]
      const tolerance = alpha > 0 && alpha < 255 ? 1 : 0
      assert(expected.every((v, c) => Math.abs(v - pixels[i][c]) <= tolerance), `CSS ${pixels[i]} vs ${expected}`)
    }
    return pixels.length
  } finally {
    await page.close()
  }
}

/** Borders, backgrounds, filters and scaled nodes must paint the same pixels as independently authored CSS. */
export async function checkPaint(page) {
  const cases = await page.evaluate(async () => {
    const { Box } = await import('/dist/jsx/index.js')
    const { analyzeQssSource, compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const { createDomSurface } = await import('/dist/web/surface.js')
    // Nine flat cells, so a wrong slice, width or repeat changes the picture.
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 24
    const ctx = canvas.getContext('2d')
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = `hsl(${i * 40} 80% 50%)`
      ctx.fillRect(i % 3 * 8, Math.floor(i / 3) * 8, 8, 8)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(i % 3 * 8, Math.floor(i / 3) * 8, 3, 3)
    }
    const url = canvas.toDataURL()
    const child = 'position: absolute; left: 12px; top: 10px; width: 30px; height: 20px; background-color: #cc3344; border: 2px solid #111111'
    const text = 'position: absolute; left: 4px; top: 4px; width: 60px; height: 20px; color: #203040; font-size: 14px; line-height: 20px; font-family: Arial'
    // Each entry is the CSS of a box, then that of a child and its text.
    const cases = [
      ['border-left: 10px solid #c03040'],
      ['border-top: 4px dashed #2060c0'],
      ['border: 6px solid; color: #207040'],
      ['border: 3px solid #333333; border-right-width: 12px; border-right-color: #cc8800'],
      ['border: 8px solid #000000; border-image: IMAGE 8 fill'],
      ['border: 8px solid #000000; border-image: IMAGE 8 / 4px 12px repeat'],
      ['border-image: IMAGE 8 fill / 8px'],
      ['border: 8px solid #336699; border-image: IMAGE 8; border-image: none'],
      ['background-image: IMAGE'],
      ['background-image: IMAGE; border: 6px solid #333333'],
      ['background-image: IMAGE; background-repeat: no-repeat'],
      ['background-image: IMAGE; background-repeat: repeat-x; background-position: center'],
      ['background-image: IMAGE; background-size: contain; background-position: right bottom'],
      ['background-image: IMAGE; background-size: cover; background-position: center'],
      ['background-image: linear-gradient(90deg, #ff0000, #0000ff)'],
      ['filter: grayscale(1) sepia(1); background-color: #cc3344', child],
      ['filter: sepia(1) grayscale(1); background-color: #cc3344', child],
      ['filter: invert(1) brightness(0.5) hue-rotate(90deg) contrast(2); background-color: #cc3344', child],
      ['filter: brightness(0.5) invert(1) brightness(0.5); background-color: #cc3344', child],
      ['filter: blur(2px) contrast(3); background-color: #88aacc', child],
      ['scale: 0.5; border: 6px solid #336699; border-radius: 12px', child],
      ['scale: 1.4 0.8; transform-origin: left top; border: 4px solid #336699; box-shadow: 4px 4px 0 2px #999999', child],
      ['scale: 1.5; transform-origin: left top; overflow: hidden', `${child}; left: 80px`],
      ['scale: 1.5; transform-origin: left top', text, 'Scaled'],
      ['transform: scale(0.8) rotate(20deg); border: 4px solid #336699', `${child}; scale: 1.5`],
      ['rotate: 30deg; transform-origin: left top; border: 4px solid #336699', child],
      ['rotate: -15deg; transform-origin: 100% 75%; overflow: hidden', `${child}; left: 80px`],
      ['scale: 0.6 1.2; rotate: 25deg; transform-origin: right top; border: 4px solid #336699', `${child}; rotate: 90deg; transform-origin: left bottom`],
      ['transform: rotate(90deg) translate(15px, -20px); border: 4px solid #336699', child],
      ['transform: translate(20px, 5px) rotate(90deg) translate(-10px, 25%) scale(0.5); border: 4px solid #336699', child],
      ['transform: scale(0.5, 0.25) rotate(90deg) translate(-20px, 50%); border: 4px solid #336699', child],
      ['translate: 10px; rotate: 20deg; scale: 0.5; transform: scale(1.5) rotate(-50deg); border: 4px solid #336699', child],
      ['scale: 0.75; filter: blur(3px); background-color: #cc3344', child],
      ['scale: 0; border: 4px solid #336699', child],
      ['box-shadow: 0 0 20px #000000'],
    ]
    const stage = document.body.appendChild(document.createElement('main'))
    stage.id = 'paint'
    stage.style.cssText = `all: initial; position: absolute; left: 0; top: 900px; width: 200px; height: ${cases.length * 100}px; background: #ffffff`
    const reset = 'all: initial; position: absolute;'
    cases.forEach(([css, inner, content], i) => {
      // Both are drawn at the same place in turn, so equal means every byte.
      const reference = stage.appendChild(document.createElement('div'))
      reference.style.cssText = `${reset} left: 10px; top: ${i * 100 + 10}px; width: 100px; height: 60px; background-color: #eeeeee; ${css.replace('IMAGE', `url(${url})`)}`
      if (inner) {
        const element = reference.appendChild(document.createElement('div'))
        element.style.cssText = `${reset} ${inner}`
        element.textContent = content ?? ''
      }
      const container = stage.appendChild(document.createElement('section'))
      container.style.cssText = `position: absolute; left: 10px; top: ${i * 100 + 10}px`
      const qss = analyzeQssSource(`#box { width: 100px; height: 60px; background-color: #eeeeee; ${css.replace('IMAGE', 'asset("frame.png")')}; } #inner { ${inner ?? 'width: 0'}; }`)
      if (qss.diagnostics.length) throw new Error(`${css}: ${JSON.stringify(qss.diagnostics)}`)
      const tree = Box({ id: 'box', children: inner && Box({ id: 'inner', text: content }) })
      createDomSurface({ container, acquireAsset: (_image, _provenance, _revision, ready) => (ready(url), { dispose() {} }) })
        .update(compileQuiTsxProjection(tree, { qss }).root)
    })
    return cases.map(([css]) => css)
  })
  const stage = page.locator('#paint')
  const top = await stage.evaluate(element => element.getBoundingClientRect().top + scrollY)
  const shoot = async (hidden) => {
    // `display` also hides descendants that set their own visibility.
    await stage.evaluate((element, hidden) => {
      for (const child of element.children) child.style.display = child.matches(hidden) ? 'none' : 'block'
    }, hidden)
    const shots = []
    for (const i of cases.keys())
      shots.push(await page.screenshot({ fullPage: true, clip: { x: 0, y: top + i * 100, width: 190, height: 100 } }))
    return shots
  }
  const actual = await shoot('div'), expected = await shoot('section')
  cases.forEach((css, i) => assert(actual[i].equals(expected[i]), `${css} differs from CSS`))
  assert(!actual[0].equals(actual[1]), 'the cases are visible')
  await stage.evaluate(element => element.remove())
  return cases.length
}

/** Transform functions apply in the order written, after `translate`, `rotate` and `scale`. */
export async function checkTransformOrder(page) {
  const results = await page.evaluate(async () => {
    const { Box } = await import('/dist/jsx/index.js')
    const { analyzeQssSource, compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const { createDomSurface } = await import('/dist/web/surface.js')
    const cases = [
      'transform: rotate(30deg) translate(40px, -10px)',
      'transform: translate(40px, -10px) rotate(30deg)',
      'transform: rotate(-70deg) translate(25%, 50%) scale(1.5, 0.5) translate(10px, 10px)',
      'transform: scale(2) rotate(45deg) translateY(-50%) rotate(300deg); transform-origin: 100% 0%',
      'transform: scale(2, 0.5) rotate(270deg) translate(12px, 10%) rotate(180deg) scaleY(0.4)',
      'translate: 10px -25%; rotate: 20deg; scale: 0.8; transform: translateX(50%) rotate(-50deg) scale(0.75, 1.2)',
      'scale: 1.5 0.5; transform: translate(10px, 10px) scale(0.5); transform-origin: left bottom',
      'transform: translate(10px) translate(calc(50% - 5px), 3px) translateY(4px)',
    ]
    const main = document.body.appendChild(document.createElement('main'))
    // The corners of an element and of a child in it, so every turn, scale and flip shows.
    const corners = element => [element, element.firstElementChild].flatMap(e => e.getBoundingClientRect().toJSON()).flatMap(r => [r.left, r.top, r.right, r.bottom])
    const out = cases.map((css) => {
      const box = `position: absolute; left: 100px; top: 50px; width: 80px; height: 40px; ${css}`
      const child = 'position: absolute; left: 60px; top: 0px; width: 20px; height: 10px'
      main.innerHTML = `<div style="all: initial; position: fixed; left: 0; top: 0"><div style="${box}"><div style="${child}"></div></div></div><section style="all: initial; position: fixed; left: 0; top: 0"></section>`
      const qss = analyzeQssSource(`#box { ${box} } #child { ${child} }`)
      const tree = Box({ id: 'stage', style: { width: 400, height: 300 }, children: Box({ id: 'box', children: Box({ id: 'child' }) }) })
      const surface = createDomSurface({ container: main.lastElementChild })
      surface.update(compileQuiTsxProjection(tree, { qss }).root)
      const node = main.lastElementChild.querySelector('[data-qui-id="box"]')
      return { css, diagnostics: qss.diagnostics, expected: corners(main.firstElementChild.firstElementChild), actual: node && corners(node) }
    })
    main.remove()
    return out
  })
  for (const { css, diagnostics, expected, actual } of results) {
    assert.deepEqual(diagnostics, [], css)
    // Chromium keeps `left` and `top` in 64ths of a pixel, and a transform does not.
    actual.forEach((v, i) => assert(Math.abs(v - expected[i]) <= 0.05, `${css}: ${actual} vs ${expected}`))
  }
  return results.length
}

/** The color matrices native hosts apply must give the browser's own filtered colors. */
export async function checkFilterSteps(page) {
  const filters = [
    'brightness(1.5)', 'contrast(2)', 'contrast(0.4)', 'grayscale(0.6)', 'hue-rotate(75deg)', 'hue-rotate(-200deg)', 'invert(0.8)', 'saturate(3)', 'saturate(0.2)', 'sepia(0.7)',
    'grayscale(1) sepia(1)', 'sepia(1) grayscale(1)', 'brightness(3) brightness(0.5)', 'saturate(8) hue-rotate(120deg) invert(1) contrast(0.5)',
  ]
  const colors = [[204, 51, 68], [32, 160, 240], [250, 220, 90], [18, 18, 18]]
  const predicted = await page.evaluate(async ({ filters, colors }) => {
    const { analyzeQssSource, nativeUiFilterSteps, resolveNativeQssDeclarations } = await import('/dist/compiler/runtime.js')
    const stage = document.body.appendChild(document.createElement('main'))
    stage.id = 'filters'
    stage.style.cssText = 'all: initial; position: absolute; left: 0; top: 0; z-index: 9999; background: #ffffff'
    return filters.flatMap((filter, row) => {
      const document = analyzeQssSource(`Box { filter: ${filter}; }`)
      const steps = nativeUiFilterSteps(resolveNativeQssDeclarations(document.rules[0].declarations).style)
      return colors.map((color, column) => {
        const cell = stage.appendChild(window.document.createElement('div'))
        cell.style.cssText = `all: initial; position: absolute; left: ${column * 10}px; top: ${row * 10}px; width: 10px; height: 10px; background: rgb(${color}); filter: ${filter}`
        const rgb = steps.reduce((rgb, { matrix }) =>
          matrix.map(([r, g, b, offset]) => Math.min(1, Math.max(0, r * rgb[0] + g * rgb[1] + b * rgb[2] + offset))), color.map(v => v / 255))
        return [`${filter} on ${color}`, column * 10 + 5, row * 10 + 5, rgb.map(v => v * 255)]
      })
    })
  }, { filters, colors })
  const shot = await page.screenshot({ clip: { x: 0, y: 0, width: 40, height: 150 } })
  const shown = await page.evaluate(async ({ data, points }) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    document.querySelector('#filters').remove()
    return points.map(([x, y]) => [...context.getImageData(x, y, 1, 1).data])
  }, { data: shot.toString('base64'), points: predicted.map(([, x, y]) => [x, y]) })
  predicted.forEach(([name, , , rgb], i) => {
    // The browser rounds to bytes after every step, which later steps amplify.
    assert(rgb.every((v, channel) => Math.abs(v - shown[i][channel]) <= 4), `${name}: ${rgb} vs ${shown[i]}`)
  })
  return predicted.length
}

/** Clicks land on scaled and turned nodes where they are painted, and report positions in the node's own box. */
export async function checkTransformedPointer(page) {
  await page.evaluate(async () => {
    const { Box } = await import('/dist/jsx/index.js')
    const { analyzeQssSource, compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const { createDomSurface } = await import('/dist/web/surface.js')
    const container = document.body.appendChild(document.createElement('main'))
    container.id = 'scaled-pointer'
    container.style.cssText = 'all: initial; position: fixed; left: 0; top: 0; z-index: 9999; width: 400px; height: 300px; background: #ffffff'
    const qss = analyzeQssSource(`#outer { position: absolute; left: 20px; top: 10px; width: 100px; height: 80px; scale: 2; transform-origin: left top; }
      #inner { position: absolute; left: 30px; top: 20px; width: 40px; height: 40px; scale: 0.5; }
      #hinge { position: absolute; left: 300px; top: 20px; width: 100px; height: 40px; scale: 1.5; rotate: 90deg; transform-origin: left top; }
      #tab { position: absolute; left: 60px; top: 10px; width: 20px; height: 20px; rotate: -45deg; }`)
    const tree = [Box({ id: 'outer', children: Box({ id: 'inner', onPointerDown: 'press' }) }),
      Box({ id: 'hinge', children: Box({ id: 'tab', onPointerDown: 'press' }) })]
    window.scaledPointer = []
    createDomSurface({ container, onIntent: intent => window.scaledPointer.push([intent.metadata.x, intent.metadata.y]) })
      .update(compileQuiTsxProjection(Box({ id: 'both', style: { width: 400, height: 300 }, children: tree }), { qss }).root)
  })
  // The inner box is painted at half of double its size, from (100, 70) to (140, 110).
  await page.mouse.click(110, 100)
  await page.mouse.click(96, 66)
  // The hinge hangs from (300, 20), so the tab's center is at (270, 125), turned by 45 degrees.
  await page.mouse.click(270, 125)
  await page.mouse.click(270 - 15, 125)
  await page.mouse.click(270 - 14, 125 - 14)
  const points = await page.evaluate(() => {
    document.querySelector('#scaled-pointer').remove()
    return window.scaledPointer
  })
  assert.deepEqual(points.map(point => point.map(v => Math.round(v * 100) / 100)), [[10, 30], [10, 10], [2.93, 17.07]])
}

/** Exercise retained elements with real pointer input and style invalidation. */
export async function checkRetainedPaint(page) {
  await page.mouse.move(300, 140)
  await page.evaluate(async () => {
    const { Box, Button, Checkbox, Text, Span } = await import('/dist/jsx/index.js')
    const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const { createDomSurface } = await import('/dist/web/surface.js')
    const container = document.body.appendChild(document.createElement('section'))
    container.style.cssText = 'position:fixed;inset:0;z-index:999999'
    const leases = []
    const dom = createDomSurface({
      container,
      acquireAsset({ assetName }, _, __, ready) {
        leases.push(assetName)
        ready('/media/picture.png#' + assetName)
        return { dispose() { leases.push('-' + assetName) } }
      },
    })
    const view = (clear = false) => compileQuiTsxProjection(Box({
      id: 'stage', width: 200, height: 140, children: [
        Button({ id: 'box', children: 'Show', onClick: 'show', style: { width: 100, height: 40,
          backgroundImage: 'asset("base.png")', ':hover': { backgroundImage: clear ? 'none' : 'asset("hover.png")' } } }),
        Text({ id: 'message', width: 100, height: 20, children: clear ? undefined : ['See ', Span({ id: 'link', children: 'details' })] }),
        Checkbox({ id: 'check', checked: true, width: 24, height: 24, style: { backgroundImage: 'asset("tile.png")' } }),
      ],
    })).root
    dom.update(view())
    const button = container.querySelector('button')
    const message = container.querySelector('[data-qui-id="message"]')
    const check = container.querySelector('[data-qui-id="check"]')
    window.readRetainedPaint = () => {
      try {
        const hover = getComputedStyle(button).backgroundImage
        const observer = new MutationObserver(() => {})
        observer.observe(button, { attributes: true, attributeFilter: ['style'] })
        dom.update(view())
        const writes = observer.takeRecords().length
        observer.disconnect()
        dom.update(view(true))
        return { hover, writes, cleared: getComputedStyle(button).backgroundImage, leases: [...leases],
          text: message.textContent, retained: message === container.querySelector('[data-qui-id="message"]'),
          check: getComputedStyle(check).backgroundImage }
      } finally {
        dom.dispose()
        container.remove()
        delete window.readRetainedPaint
      }
    }
  })
  await page.mouse.move(30, 20)
  const result = await page.evaluate(() => window.readRetainedPaint())
  assert.match(result.hover, /hover\.png/)
  assert.equal(result.cleared, 'none')
  assert.deepEqual(result.leases, ['base.png', 'tile.png', '-base.png', 'hover.png', '-hover.png'])
  assert.equal(result.text, '')
  assert(result.retained)
  assert.match(result.check, /image\/svg\+xml/)
  assert.match(result.check, /tile\.png/)
  assert.equal(result.writes, 0)
}
