import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const surface = JSON.parse(await readFile(new URL('../fixtures/controls.json', import.meta.url), 'utf8'))
const { rangePrecision } = JSON.parse(await readFile(new URL('../fixtures/control-rules.json', import.meta.url), 'utf8'))

/** Sliders, number fields and passwords driven by real input. The application applies each value it is sent. */
export async function checkControls(page) {
  page.setDefaultTimeout(2000)
  await page.evaluate(async (surface) => {
    const { createDomSurface } = await import('/dist/web/surface.js')
    const host = document.createElement('div')
    host.id = 'controls-host'
    host.style.cssText = 'position:absolute;left:0;top:-200px;width:300px;height:430px;z-index:99;background:#fff'
    document.body.append(host)
    const find = (node, id) => node.id === id ? node : node.children?.map(child => find(child, id)).find(Boolean)
    const test = window.controlsTest = { log: [], host, find: id => find(surface.root, id) }
    test.dom = createDomSurface({
      container: host,
      onIntent: ({ action, metadata }) => {
        test.log.push([action, metadata?.value])
        const id = { volume: 'volume', amount: 'amount', secret: 'secret' }[action]
        if (!id) return
        const { control } = test.find(id)
        if (control.scale) control.scale.value = metadata.value
        else control.value = metadata.value
        test.dom.update(surface.root)
      },
    })
    test.dom.update(surface.root)
  }, surface)
  const sent = () => page.evaluate(() => controlsTest.log.splice(0))
  const node = id => page.locator(`#controls-host [data-qui-id="${id}"]`)
  const box = await node('volume').boundingBox()
  const middle = box.y + box.height / 2

  // The value is where the pointer is, up to both edges, unlike a native range.
  await page.mouse.move(box.x + 50, middle)
  await page.mouse.down()
  assert.deepEqual(await sent(), [['volume', 50]])
  await page.mouse.move(box.x + 51, middle)
  assert.deepEqual(await sent(), [])
  // The drag continues outside the control.
  await page.mouse.move(box.x + 100, middle + 80)
  await page.mouse.move(box.x + 500, middle)
  assert.deepEqual(await sent(), [['volume', 100], ['volume', 200]])
  // The browser's own thumb would be at 5 here.
  await page.mouse.move(box.x + 14, middle)
  assert.deepEqual(await sent(), [['volume', 15]])
  assert.equal(await node('volume').inputValue(), '15')
  await page.mouse.move(box.x + 500, middle)
  await page.mouse.up()
  assert.deepEqual(await sent(), [['volume', 200], ['volume-save', 200]])
  assert.equal(await node('volume').inputValue(), '200')
  // A press that changes nothing sends nothing.
  await page.mouse.click(box.x + 199, middle)
  assert.deepEqual(await sent(), [])
  assert.equal(await page.evaluate(() => document.activeElement.dataset.quiId), 'volume')
  for (const [key, value] of [['ArrowLeft', 195], ['PageDown', 175], ['Home', 0]]) {
    await page.keyboard.press(key)
    assert.deepEqual(await sent(), [['volume', value], ['volume-save', value]], key)
  }
  await page.keyboard.press('ArrowDown')
  assert.deepEqual(await sent(), [])

  // Chromium handles keys, while the shared rules set the initial value and track drags.
  for (const { scale, position, right, end } of rangePrecision) {
    await page.evaluate((scale) => {
      controlsTest.find('volume').control.scale = scale
      controlsTest.dom.update(controlsTest.find('form'))
    }, scale)
    assert.equal(Number(await node('volume').inputValue()), position)
    await page.keyboard.press('ArrowRight')
    assert.deepEqual(await sent(), [['volume', right], ['volume-save', right]])
    await page.mouse.click(box.x + box.width - 1, middle)
    assert.deepEqual(await sent(), [['volume', end], ['volume-save', end]])
  }

  // A number field keeps partial text, refuses letters and steps.
  await node('amount').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('-')
  await page.keyboard.type('x1')
  assert.deepEqual(await sent(), [['amount', '-'], ['amount', '-1']])
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  assert.deepEqual(await sent(), [['amount', '0'], ['amount', '0.5']])
  // A refused character leaves the caret where it was.
  await page.keyboard.press('Home')
  await page.keyboard.type('z4')
  assert.deepEqual(await sent(), [['amount', '40.5']])
  assert.equal(await node('amount').inputValue(), '40.5')

  assert.equal(await node('secret').getAttribute('type'), 'password')
  await node('secret').click()
  await page.keyboard.press('End')
  await page.keyboard.type('!')
  await page.keyboard.press('Enter')
  assert.deepEqual(await sent(), [['secret', 'hunter2!'], ['sign-in', 'hunter2!']])
  await node('serial').click()
  await page.keyboard.type('x')
  await page.keyboard.press('Enter')
  assert.deepEqual(await sent(), [['copy', 'QUA-1']])
  await page.evaluate(() => { controlsTest.dom.dispose(); controlsTest.host.remove() })
  await checkSelectLabel(page)
}

/** A select paints its label on one line, in the middle, from where the author put it. */
async function checkSelectLabel(page) {
  await page.evaluate(async () => {
    const { createDomSurface } = await import('/dist/web/surface.js')
    const host = document.createElement('div')
    host.id = 'select-host'
    host.style.cssText = 'position:fixed;left:0;top:0;width:200px;height:60px;z-index:99;background:#fff'
    document.body.append(host)
    const label = 'HHHH HHHH'
    window.selectTest = { host, dom: createDomSurface({ container: host, onIntent() {} }) }
    selectTest.dom.update({
      id: 'pick', kind: 'Button', visible: true, bounds: { x: 0, y: 0, width: 120, height: 60 },
      style: { backgroundColor: '#ffffff' },
      control: { kind: 'select', options: [{ label, intent: { action: 'pick' } }], parts: { value: 'pick-value' }, selectedIndex: 0 },
      children: [{ id: 'pick-value', kind: 'Text', text: label, visible: true, bounds: { x: 12, y: 0, width: 80, height: 60 }, style: { color: '#000000', fontSize: 14, fontFamily: ['Arial'] } }],
    })
  })
  const shot = await page.locator('#select-host').screenshot()
  const ink = await page.evaluate(async (png) => {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    const scale = image.width / 200
    // Leave the browser's arrow out.
    const { data, width, height } = context.getImageData(0, 0, 95 * scale, image.height)
    const found = { left: width, top: height, bottom: 0 }
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4] > 128) continue
        found.left = Math.min(found.left, x)
        found.top = Math.min(found.top, y)
        found.bottom = Math.max(found.bottom, y + 1)
      }
    }
    return Object.fromEntries(Object.entries(found).map(([side, value]) => [side, value / scale]))
  }, shot.toString('base64'))
  assert(ink.bottom - ink.top < 14, `one line: ${JSON.stringify(ink)}`)
  assert(Math.abs((ink.top + ink.bottom) / 2 - 30) <= 2, `centered: ${JSON.stringify(ink)}`)
  assert(ink.left >= 12 && ink.left <= 18, `starts at the label: ${JSON.stringify(ink)}`)
  await page.evaluate(() => { selectTest.dom.dispose(); selectTest.host.remove() })
}
