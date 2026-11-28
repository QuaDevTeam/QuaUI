import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { chromium } from 'playwright'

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
    if (!/^\/(dist\/[\w/-]+\.js|media\/[\w-]+\.(wav|mp4|png))$/.test(path)) { res.writeHead(404).end(); return }
    const types = { js: 'text/javascript', mp4: 'video/mp4', png: 'image/png', wav: 'audio/wav' }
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
      'width:2px;height:2px;padding:5px;border:3px solid;box-sizing:border-box']) {
      const oracle = document.createElement('div')
      oracle.style.cssText = 'all:initial;position:absolute;display:block;' + css
      document.body.append(oracle)
      const root = compileQuiTsxProjection(Box({ id: 'case' }), { qss: analyzeQssSource('Box {' + css.replace('border:3px solid', 'border-width:3px;border-style:solid') + ';}') }).root
      tree.update(root)
      results.push([oracle.offsetWidth, oracle.offsetHeight, ...[root.bounds.width, root.bounds.height], marker.firstChild.offsetWidth, marker.firstChild.offsetHeight])
      oracle.remove()
    }
    tree.dispose()
    marker.remove()
    return results
  })
  for (const [w,h,rw,rh,pw,ph] of borderBoxes) assert.deepEqual([rw,rh,pw,ph], [w,h,w,h])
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
  console.log(`Chromium ${browser.version()} matched ${bounds.length + borderBoxes.length} CSS boxes and ${samples.length} paint samples. Image decode, audio/video playback and teardown passed.`)
} finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
}
