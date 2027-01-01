import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { chromium } from 'playwright'
import { checkAnimations } from './chromium/animation.mjs'
import { checkCanvasRendering } from './chromium/canvas.mjs'
import { checkControls } from './chromium/controls.mjs'
import { checkComponentApi } from './chromium/components.mjs'
import { checkLists } from './chromium/lists.mjs'
import { checkFiles } from './chromium/files.mjs'
import { checkFocus } from './chromium/focus.mjs'
import { checkOverlays } from './chromium/overlays.mjs'
import { checkLazyImages } from './chromium/lazy-images.mjs'
import { checkComponentLifetime } from './chromium/lifecycle.mjs'
import { checkMotion } from './chromium/motion.mjs'
import { checkFilterSteps, checkNativeBoxes, checkPaint, checkRetainedPaint, checkTransformedPointer, checkTransformOrder } from './chromium/paint.mjs'
import { checkPointer } from './chromium/pointer.mjs'
import { checkSticky } from './chromium/sticky.mjs'
import { checkSvgImages } from './chromium/svg.mjs'
import { checkText } from './chromium/text.mjs'
import { checkViewportDensity } from './chromium/viewport.mjs'

const fixture = new URL('./fixtures/', import.meta.url)
const root = JSON.parse(await readFile(new URL('authoring.json', fixture), 'utf8')).root
const reference = `<!doctype html><style>
  * { margin: 0; padding: 0; border: 0 solid transparent; }
  #actual, #reference { position:absolute; top:0; width:200px; height:150px; isolation:isolate; }
  #reference { left:210px; }
  #root { position:relative; width:160px; height:120px; border-width:4px; padding:8px; background:#fff; }
  #plain,#group,#raised,#peer,#nested,#negative {position:absolute;left:10px;top:8px;width:80px;height:36px;}
  #plain {padding:3px;background:#aaa} #group {z-index:0;background:#d33}
  #nested {z-index:99;left:0;top:0;background:#d80} #peer {z-index:2;background:#393}
  #raised {z-index:3;left:0;top:0;background:#06c} #negative {z-index:-1;left:0;top:0;background:#609}
  #badge {position:absolute;right:6px;bottom:4px;width:50px;height:24px;padding:2px;box-sizing:border-box;}
  #thumbnail, #movie {position:absolute;top:0;left:0;}
  #thumbnail {left:12px;}
  </style><main id="actual"></main><aside id="reference"><section id="root">
  <div id="plain"><div id="raised"></div><div id="negative"></div></div>
  <div id="group"><div id="nested"></div></div><div id="peer"></div><div id="badge"></div>
  <img id="thumbnail" src="/media/picture.png" width="4" height="3" alt="Preview">
  <video id="movie" src="/media/movie.mp4" width="6" height="4" autoplay muted loop></video></section></aside>`
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname
    if (path === '/') { res.setHeader('Content-Type', 'text/html'); res.end(reference); return }
    const base = path.startsWith('/dist/') ? new URL('../', import.meta.url) : fixture
    if (!/^\/(dist\/[\w/-]+\.js|media\/[\w-]+\.(wav|mp4|png|svg))$/.test(path)) { res.writeHead(404).end(); return }
    const types = { js: 'text/javascript', mp4: 'video/mp4', png: 'image/png', svg: 'image/svg+xml', wav: 'audio/wav' }
    res.setHeader('Content-Type', types[path.split('.').pop()])
    res.end(await readFile(new URL(path.slice(1), base)))
  } catch { res.writeHead(404).end() }
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  const page = await browser.newPage({ viewport: { width: 420, height: 160 } })
  await page.goto(`http://127.0.0.1:${server.address().port}`)
  const { bounds, hits } = await page.evaluate(async (root) => {
    const { createDomSurface } = await import('/dist/web/surface.js')
    const actual = document.querySelector('#actual')
    window.surface = createDomSurface({ container: actual })
    window.surface.update(root)
    const rect = (element, origin) => {
      const b = element.getBoundingClientRect()
      return [b.x - origin, b.y, b.width, b.height]
    }
    const bounds = [...document.querySelectorAll('#reference [id]')].map(el => [
      el.id, rect(el, 210), rect(actual.querySelector(`[data-qui-id="${el.id}"]`), 0),
    ])
    const hits = [[16,17],[32,32],[92,46]].map(([x,y]) => [
      document.elementFromPoint(x+210,y)?.id,
      document.elementFromPoint(x,y)?.dataset.quiId,
    ])
    return { bounds, hits }
  }, root)
  for (const [id, expected, observed] of bounds) assert.deepEqual(observed, expected, id)
  assert.equal(hits[0][0], 'raised')
  assert.deepEqual(hits[0], ['raised', 'raised'])
  assert.deepEqual(hits[1], ['raised', 'raised'])
  const borderBoxes = await page.evaluate(async () => {
    const { Box } = await import('/dist/jsx/index.js')
    const { analyzeQssSource, compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const { createDomSurface } = await import('/dist/web/surface.js')
    const marker = document.createElement('section')
    document.body.append(marker)
    const tree = createDomSurface({ container: marker })
    const results = []
    for (const css of ['width:20px;height:12px;border-width:8px', 'width:20px;height:12px;border-style:solid',
      'width:2px;height:2px;padding:5px;border:3px solid;box-sizing:border-box',
      'width:calc(160px - 16px);aspect-ratio:16 / 9;border:2px solid #334;box-sizing:border-box']) {
      const oracle = document.createElement('div')
      oracle.style.cssText = 'all:initial;position:absolute;display:block;' + css
      document.body.append(oracle)
      const root = compileQuiTsxProjection(Box({ id: 'case' }), { qss: analyzeQssSource('Box {' + css + ';}') }).root
      tree.update(root)
      results.push([oracle.offsetWidth, oracle.offsetHeight, ...[root.bounds.width, root.bounds.height], marker.firstChild.offsetWidth, marker.firstChild.offsetHeight])
      oracle.remove()
    }
    tree.dispose()
    marker.remove()
    return results
  })
  for (const [w,h,rw,rh,pw,ph] of borderBoxes) assert.deepEqual([rw,rh,pw,ph], [w,h,w,h])
  const extendedBoxes = await page.evaluate(async () => {
    const { Box, Column, Grid, Row } = await import('/dist/jsx/index.js')
    const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const host = document.createElement('div')
    host.style.cssText = 'all:initial;position:absolute;left:0;top:700px;'
    host.innerHTML = `
      <div id="g-root" style="display:grid;width:200px;grid-template-columns:50px 1fr 2fr;grid-auto-rows:20px;column-gap:10px;row-gap:6px">
        <div id="g-a" style="height:20px"></div>
        <div id="g-b" style="grid-column:span 2"></div>
        <div id="g-c" style="grid-column:1 / -1;width:80px;justify-self:center"></div>
      </div>
      <div id="w-root" style="display:flex;width:100px;height:100px;flex-wrap:wrap-reverse;align-content:space-between">
        <div id="w-a" style="width:60px;height:20px"></div>
        <div id="w-b" style="width:60px;height:10px"></div>
      </div>
      <div id="t-root" style="position:relative;width:200px;height:100px">
        <div id="t-c" style="position:absolute;left:50%;top:50%;width:60px;height:30px;translate:-50% -50%"></div>
      </div>
    `
    document.body.append(host)
    const rel = (rootId, childId) => {
      const o = host.querySelector('#' + rootId).getBoundingClientRect()
      const r = host.querySelector('#' + childId).getBoundingClientRect()
      return [r.x - o.x, r.y - o.y, r.width, r.height]
    }
    const gTree = compileQuiTsxProjection(Grid({ id: 'g-root', style: { width: 200, gridTemplateColumns: '50px 1fr 2fr', gridAutoRows: 20, columnGap: 10, rowGap: 6 }, children: [
      Box({ id: 'g-a', style: { height: 20 } }),
      Box({ id: 'g-b', style: { gridColumn: 'span 2' } }),
      Box({ id: 'g-c', style: { gridColumn: '1 / -1', width: 80, justifySelf: 'center' } }),
    ] })).root
    const wTree = compileQuiTsxProjection(Row({ id: 'w-root', style: { width: 100, height: 100, flexWrap: 'wrap-reverse', alignContent: 'space-between' }, children: [
      Box({ id: 'w-a', style: { width: 60, height: 20 } }),
      Box({ id: 'w-b', style: { width: 60, height: 10 } }),
    ] })).root
    const tTree = compileQuiTsxProjection(Box({ id: 't-root', style: { width: 200, height: 100 }, children: [
      Box({ id: 't-c', style: { position: 'absolute', left: '50%', top: '50%', width: 60, height: 30, translate: '-50% -50%' } }),
    ] })).root
    const rectOf = n => [n.bounds.x, n.bounds.y, n.bounds.width, n.bounds.height]
    const out = [
      ['g-a', rel('g-root', 'g-a'), rectOf(gTree.children[0])],
      ['g-b', rel('g-root', 'g-b'), rectOf(gTree.children[1])],
      ['g-c', rel('g-root', 'g-c'), rectOf(gTree.children[2])],
      ['w-a', rel('w-root', 'w-a'), rectOf(wTree.children[0])],
      ['w-b', rel('w-root', 'w-b'), rectOf(wTree.children[1])],
      ['t-c', rel('t-root', 't-c'), rectOf(tTree.children[0])],
    ]
    host.remove()
    return out
  })
  for (const [id, expected, observed] of extendedBoxes)
    observed.forEach((v, i) => assert(Math.abs(v - expected[i]) < 0.05, `${id}: ${observed} vs CSS ${expected}`))
  // Content sizing: text measured with the DOM's fonts must give the boxes an
  // independently authored CSS flex layout gives, and fit what the DOM paints.
  const contentBoxes = await page.evaluate(async () => {
    const { Button, Column, Row, Text } = await import('/dist/jsx/index.js')
    const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const { createDomSurface, createDomTextMeasure } = await import('/dist/web/surface.js')
    const font = "font-family:'Noto Sans';font-size:24px;"
    const oracle = document.createElement('div')
    oracle.style.cssText = 'all:initial;position:absolute;left:0;top:300px;'
    oracle.innerHTML = `<div id="o-panel" style="all:initial;display:flex;flex-direction:column;width:180px;padding:6px;gap:4px;${font}">
      <div id="o-title" style="${font}font-size:18px">A long title that has to wrap twice here</div>
      <div id="o-bar" style="display:flex;gap:6px">
        <div id="o-label" style="${font}font-size:16px">Volume</div>
        <div id="o-ok" style="${font}white-space:nowrap;padding:4px 10px">OK</div>
        <div id="o-name" style="${font}font-size:14px">Player one</div>
      </div></div>`
    document.body.append(oracle)
    const measureText = createDomTextMeasure()
    const root = compileQuiTsxProjection(Column({ id: 'panel', style: { width: 180, padding: 6, gap: 4 }, children: [
      Text({ id: 'title', style: { fontSize: 18 }, children: 'A long title that has to wrap twice here' }),
      Row({ id: 'bar', style: { gap: 6 }, children: [
        Text({ id: 'label', style: { fontSize: 16 }, children: 'Volume' }),
        Button({ id: 'ok', style: { paddingTop: 4, paddingBottom: 4, paddingLeft: 10, paddingRight: 10 }, children: 'OK' }),
        Text({ id: 'name', style: { fontSize: 14 }, children: 'Player one' }),
      ] }),
    ] }), { measureText }).root
    const origin = oracle.firstElementChild.getBoundingClientRect()
    const find = (node, id) => node.id === id ? node : node.children?.map(child => find(child, id)).find(Boolean)
    const boxes = ['panel', 'title', 'bar', 'label', 'ok', 'name'].map((id) => {
      const r = oracle.querySelector('#o-' + id).getBoundingClientRect()
      const b = find(root, id).bounds
      return [id, [r.x - origin.x, r.y - origin.y, r.width, r.height], [b.x, b.y, b.width, b.height]]
    })
    const stage = document.createElement('section')
    stage.style.cssText = 'position:absolute;left:0;top:500px;'
    document.body.append(stage)
    const surface = createDomSurface({ container: stage })
    surface.update(root)
    const painted = ['title', 'ok', 'name'].map(id => stage.querySelector(`[data-qui-id="${id}"]`))
    const fits = painted.every(el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1)
    surface.dispose()
    measureText.dispose()
    oracle.remove()
    stage.remove()
    return { boxes, fits, wrapped: find(root, 'title').bounds.height >= 2 * 18 }
  })
  for (const [id, expected, observed] of contentBoxes.boxes)
    observed.forEach((value, i) => assert(Math.abs(value - expected[i]) < 0.05, `${id}: ${observed} vs CSS ${expected}`))
  assert(contentBoxes.fits, 'measured text fits the boxes the DOM paints')
  assert(contentBoxes.wrapped, 'the title wraps onto at least two lines inside its column')
  await page.waitForFunction(() => [...document.querySelectorAll('video')].every(v => v.videoWidth && v.currentTime > 0)
    && [...document.querySelectorAll('img')].every(i => i.naturalWidth > 0) && document.querySelector('audio').currentTime > 0)
  const shot = await page.screenshot()
  const samples = await page.evaluate(async (data) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + data
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.width; canvas.height = img.height
    const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0)
    return [[16,17],[32,32],[96,46],[93,50],[10,10],[140,90],[17,5],[6,5]].map(([x,y]) =>
      [[...ctx.getImageData(x,y,1,1).data], [...ctx.getImageData(x+210,y,1,1).data]])
  }, shot.toString('base64'))
  for (const [actual, expected] of samples) assert.deepEqual(actual, expected)
  assert.deepEqual(samples.at(-2)[0], [171, 24, 114, 255])
  const [red, green, blue] = samples.at(-1)[0]
  assert(green > 150 && red < 75 && blue < 130, 'expected the decoded green movie frame')
  assert.equal(await page.evaluate(root => {
    const video = document.querySelector('video'), audio = document.querySelector('audio')
    const source = video.currentSrc
    window.surface.update(root)
    const retained = document.querySelector('video') === video && video.currentSrc === source && audio.playbackRate === 1.25
    window.surface.update({ ...root, visible: false })
    window.surface.dispose()
    return retained && video.paused && audio.paused && !video.hasAttribute('src') && !audio.hasAttribute('src')
  }, root), true)
  const retained = await page.evaluate(async () => {
    const { createDomSurface } = await import('/dist/web/surface.js')
    const container = document.body.appendChild(document.createElement('section'))
    const surface = createDomSurface({ container })
    const child = { id: 'item', kind: 'Box', visible: true, bounds: { x: 24, y: 28, width: 40, height: 16 }, style: { color: 'red' } }
    const root = { id: 'outer', kind: 'Panel', visible: true, bounds: { x: 10, y: 10, width: 120, height: 60 },
      style: { borderStyle: 'solid', borderWidth: 2 }, children: [child] }
    surface.update(root)
    const outer = container.firstElementChild, item = outer.firstElementChild
    const changes = new MutationObserver(() => {})
    changes.observe(outer, { subtree: true, attributes: true, attributeFilter: ['style'] })
    surface.update(structuredClone(root))
    const unchangedWrites = changes.takeRecords().length
    changes.disconnect()
    surface.update(root)
    child.bounds.x = 39
    root.style.borderWidth = 5
    delete child.style.color
    surface.update(root)
    const moved = [item.style.left, item.style.top, getComputedStyle(item).color]
    item.style.width = '2px'
    surface.update(root)
    const restoredWidth = item.style.width
    item.style.setProperty('--external', '1')
    await Promise.resolve()
    surface.update(root)
    const result = { unchangedWrites, moved, restoredWidth, external: item.style.getPropertyValue('--external'),
      isolation: outer.style.isolation, sameElement: item === outer.firstElementChild }
    surface.dispose()
    container.remove()
    return result
  })
  assert.deepEqual(retained, { unchangedWrites: 0, moved: ['24px', '13px', 'rgb(255, 255, 255)'],
    restoredWidth: '40px', external: '', isolation: 'isolate', sameElement: true })
  await checkRetainedPaint(page)
  await checkCanvasRendering(page)
  await checkSvgImages(page)
  await checkLazyImages(page)
  await checkComponentLifetime(page)
  await checkControls(page)
  await checkFiles(page)
  await checkLists(page)
  await checkComponentApi(page)
  await checkFocus(page)
  await checkOverlays(page)
  const dragged = await checkPointer(page)
  const stuck = await checkSticky(page)
  const placed = await checkText(page)
  const painted = await checkPaint(page)
  const nativeSamples = await checkNativeBoxes(browser)
  const filtered = await checkFilterSteps(page)
  await checkTransformedPointer(page)
  const ordered = await checkTransformOrder(page)
  const motionFrames = await checkMotion(page)
  const animationFrames = await checkAnimations(page)
  await checkViewportDensity(page.url())
  console.log(`Chromium ${browser.version()} matched ${bounds.length + borderBoxes.length + contentBoxes.boxes.length} CSS boxes and ${samples.length} paint samples and checked ${nativeSamples} native RGBA reference points. ${painted} boxes painted the same pixels as CSS, and ${filtered} filtered colors matched the native color matrices. ${ordered} transform lists placed boxes where CSS does. ${motionFrames} transition frames and ${animationFrames} animation frames matched the browser's own. Resized paint and hit tests matched CSS at five display densities. Sticky boxes and tables matched CSS at ${stuck} places. Focus followed the shared sequences and returned from modals. ${dragged} pointer steps took real mouse, wheel and key input, and touch drags left scrolling alone. ${placed} characters of mixed text sat where the browser put them, and links took real input. Lazy image requests, package leases, image decode, audio/video playback and teardown passed.`)
} finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
}
