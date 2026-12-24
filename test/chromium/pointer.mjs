import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const { surfaces, sequences } = JSON.parse(await readFile(new URL('../fixtures/pointer.json', import.meta.url), 'utf8'))

// Intents do not say which node sent them, so each carries its node's id.
for (const root of Object.values(surfaces)) {
  const mark = (node) => {
    for (const intent of Object.values(node.events ?? {})) intent.metadata = { ...intent.metadata, on: node.id }
    if (node.intent) node.intent.metadata = { ...node.intent.metadata, on: node.id }
    node.children?.forEach(mark)
  }
  mark(root)
}

/** What a real mouse cannot do. Touch and double-clicks have checks of their own below. */
const SKIPPED = new Set([
  'another finger changes nothing, and a lost release cancels',
  'an axis leaves the other direction to scrolling',
  'two quick clicks in one place are a double-click',
  'a resting finger opens a context menu',
])
const ORIGIN = [40, 30]

const mount = (page, zoom) => page.evaluate(async ({ surfaces, origin, zoom }) => {
  const { createDomPointer, createDomSurface } = await import('/dist/web/surface.js')
  document.getElementById('pointer-test')?.remove()
  const stage = Object.assign(document.createElement('div'), { id: 'pointer-test' })
  // A border that is not inline moves the stage inside it.
  stage.innerHTML = '<style>#pointer-test > div { position: absolute; border: 3px solid transparent; transform-origin: 0 0; }</style>'
  stage.style.cssText = 'position:absolute;inset:0;z-index:2000;background:#fff;'
  document.body.append(stage)
  const pointer = createDomPointer()
  const log = []
  const mounted = {}
  // Before a drag listens, which keeps its Escape from everyone after it.
  window.addEventListener('keydown', event => setTimeout(() => { pointerTest.used = event.defaultPrevented }), true)
  window.pointerTest = {
    log, stage,
    // Several surfaces have a container each, one over the other.
    show(roots) {
      for (const [prefix, dom] of Object.entries(mounted)) if (!(prefix in roots)) dom.surface.update(undefined)
      for (const [prefix, name] of Object.entries(roots)) {
        if (!mounted[prefix]) {
          const container = document.createElement('div')
          container.style.cssText = `left:${origin[0] - 3 * zoom}px;top:${origin[1] - 3 * zoom}px;scale:${zoom};pointer-events:none;`
          stage.append(container)
          mounted[prefix] = { container, surface: createDomSurface({
            container, pointer,
            onIntent: ({ action, metadata: { on, ...data } }) => log.push([prefix + on, action, data]),
          }) }
        }
        mounted[prefix].surface.update(surfaces[name])
      }
    },
    used: false,
    node: id => stage.querySelector(`[data-qui-id="${id}"]`),
  }
}, { surfaces, origin: ORIGIN, zoom })

const near = (actual, expected) => typeof expected === 'number' ? Math.abs(actual - expected) < 0.05 : actual === expected

async function replay(page, zoom) {
  await mount(page, zoom)
  let steps = 0
  const at = ([x, y]) => [ORIGIN[0] + x * zoom, ORIGIN[1] + y * zoom]
  for (const [name, sequence] of Object.entries(sequences)) {
    if (SKIPPED.has(name)) continue
    let dragging = null
    for (const [index, step] of sequence.entries()) {
      const where = `${name}, step ${index + 1} at ${zoom}: ${JSON.stringify(step)}`
      const button = step.button === 2 ? 'right' : step.button === 1 ? 'middle' : 'left'
      // The browser asks for menus of links at the link, and headless ones know no Shift+F10.
      if (step.key === 'F10' || step.on === 'a-link') continue
      if ('show' in step) await page.evaluate(roots => pointerTest.show(roots), step.show === null ? {} : typeof step.show === 'string' ? { '': step.show } : step.show)
      else if ('press' in step) {
        await page.mouse.move(...at(step.press))
        await page.mouse.down({ button })
        if (button !== 'left') await page.mouse.up({ button })
      }
      else if ('move' in step) await page.mouse.move(...at(step.move))
      else if ('release' in step) {
        await page.mouse.move(...at(step.release))
        await page.mouse.up({ button })
      }
      else if ('cancel' in step) await page.evaluate(() => { window.dispatchEvent(new Event('blur')) })
      else if ('wheel' in step) {
        await page.mouse.move(...at(step.wheel))
        const before = await page.evaluate(() => pointerTest.node('log').scrollTop)
        if (step.shift) await page.keyboard.down('Shift')
        await page.mouse.wheel(...step.by.map(value => value * zoom))
        if (step.scroll) await page.waitForFunction(before => pointerTest.node('log').scrollTop !== before, before)
        else await page.waitForTimeout(50)
        if (step.shift) await page.keyboard.up('Shift')
      }
      else if ('key' in step) {
        await page.evaluate((id) => {
          pointerTest.used = false
          document.activeElement.blur()
          if (id) {
            const node = pointerTest.node(id)
            if (node.tabIndex < 0) node.tabIndex = -1
            node.focus()
          }
        }, step.on)
        await page.keyboard.press(step.key)
        if (step.key !== 'ContextMenu') assert.equal(await page.evaluate(() => new Promise(done => setTimeout(() => done(pointerTest.used)))), step.used, `used after ${where}`)
      }
      else {
        const [x, y] = at(step.point)
        const cursor = await page.evaluate(({ dragging, x, y }) =>
          getComputedStyle(dragging ? pointerTest.node(dragging) : document.elementFromPoint(x, y)).cursor, { dragging, x, y })
        assert.equal(cursor === 'auto' ? 'default' : cursor, step.cursor, where)
      }
      if ('dragging' in step) dragging = step.dragging
      else if (step.sent?.some(([, action]) => action === 'dragStart')) dragging = step.sent[0][0]
      const sent = (await page.evaluate(() => pointerTest.log.splice(0))).filter(([, action]) => action !== 'amount')
      // The browser turns the wheel sideways while Shift is down.
      if (step.shift && 'wheel' in step) step.sent = [['map', 'wheel', { x: 150, deltaX: 20, deltaY: 0, shift: true }]]
      const expected = step.sent ?? []
      assert.deepEqual(sent.map(([id, action]) => [id, action]), expected.map(([id, action]) => [id, action]), where)
      expected.forEach(([,, data = {}], index) => {
        for (const [key, value] of Object.entries(data)) assert.ok(near(sent[index][2][key], value), `${key} is ${sent[index][2][key]} in ${where}`)
      })
      steps++
    }
    await page.mouse.up()
    await page.evaluate(() => { pointerTest.show({}); pointerTest.log.length = 0 })
  }
  return steps
}

/** Drags with a finger, which the browser may take for scrolling. */
async function checkTouch(browser, url) {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 500, height: 400 } })
  const page = await context.newPage()
  await page.goto(url)
  await mount(page, 1)
  const client = await context.newCDPSession(page)
  const touch = (type, ...points) => client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x: ORIGIN[0] + x, y: ORIGIN[1] + y })) })
  const swipe = async (...path) => {
    await touch('touchStart', path[0])
    for (const point of path.slice(1)) await touch('touchMove', point)
    await touch('touchEnd')
    return page.evaluate(() => pointerTest.log.splice(0).map(([id, action, { dx, cancelled }]) => [id, action, ...cancelled === undefined ? [] : [cancelled], ...dx === undefined ? [] : [dx]]))
  }
  await page.evaluate(() => pointerTest.show({ '': 'sizes' }))
  assert.deepEqual(await swipe([50, 270], [56, 270], [70, 271], [90, 275]), [['row', 'drag', 20], ['row', 'drag', 40]])
  // Across its axis a finger scrolls the page.
  assert.deepEqual(await swipe([50, 270], [50, 240], [50, 200], [90, 160]), [])
  await page.evaluate(() => pointerTest.show({ '': 'board' }))
  const vertical = await swipe([50, 20], [50, 28], [50, 38], [50, 60])
  assert.deepEqual(vertical.map(([id, action]) => `${id} ${action}`), ['one dragStart', 'one drag', 'todo dragEnter', 'one drag', 'todo dragLeave', 'two dragEnter', 'two drop', 'one dragEnd'])
  assert.equal(vertical.at(-1)[2], false)
  await context.close()
}

/** Double-clicks, menus and nested wheels arrive when they do in plain HTML. */
async function checkNative(page) {
  await mount(page, 1)
  await page.evaluate(() => pointerTest.show({ '': 'files' }))
  const sent = () => page.evaluate(() => pointerTest.log.splice(0).map(([id, action, { x, y, button }]) => [id, action, x, y, button]))
  const at = (x, y) => [ORIGIN[0] + x, ORIGIN[1] + y]
  await page.mouse.dblclick(...at(12, 11))
  assert.deepEqual(await sent(), [['a', 'doubleClick', 12, 11, 0]])
  // Browsers open their own menu where nothing is bound.
  const prevented = () => page.evaluate(() => new Promise((done) => {
    window.addEventListener('contextmenu', event => setTimeout(() => done(event.defaultPrevented)), { once: true })
    pointerTest.asked = true
  }))
  const asked = async (x, y) => {
    const result = prevented()
    await page.waitForFunction(() => pointerTest.asked)
    await page.mouse.click(...at(x, y), { button: 'right' })
    await page.evaluate(() => { pointerTest.asked = false })
    return result
  }
  assert.equal(await asked(10, 10), true)
  assert.equal(await asked(300, 10), false)
  assert.deepEqual(await sent(), [['a', 'contextMenu', 10, 10, 2]])

  // A splitter tells assistive technology what it is.
  await page.evaluate(() => pointerTest.show({ '': 'sizes' }))
  const split = await page.evaluate(() => Object.fromEntries(['role', 'tabindex', 'aria-orientation', 'aria-valuenow', 'aria-valuemin', 'aria-valuemax']
    .map(name => [name, pointerTest.node('split').getAttribute(name)])))
  assert.deepEqual(split, { 'role': 'separator', 'tabindex': '0', 'aria-orientation': 'vertical', 'aria-valuenow': '100', 'aria-valuemin': '60', 'aria-valuemax': '160' })

  // Text and pictures in a draggable node are not selected or dragged by the browser.
  await page.evaluate(() => {
    pointerTest.show({ '': 'board' })
    pointerTest.node('one').append('Some text to select')
    pointerTest.node('one').draggable = true
    window.addEventListener('dragstart', event => pointerTest.log.push(['window', 'native', { prevented: event.defaultPrevented }]))
    // The page learns whose press it was before the drag reports its end.
    pointerTest.stage.addEventListener('pointerup', (event) => { pointerTest.claimed = event.defaultPrevented })
  })
  await page.mouse.move(...at(30, 5))
  await page.mouse.down()
  await page.mouse.move(...at(60, 25))
  await page.mouse.move(...at(90, 30))
  await page.mouse.up()
  assert.equal(await page.evaluate(() => getSelection().toString()), '')
  assert.equal(await page.evaluate(() => pointerTest.claimed), true)
  await page.mouse.click(...at(400, 300))
  assert.equal(await page.evaluate(() => pointerTest.claimed), false)
  assert.deepEqual((await sent()).map(([, action]) => action).filter(action => action !== 'drag'), ['dragStart', 'dragEnter', 'drop', 'dragEnd'])

  // Focus leaves room for a sticky header.
  const scrolled = await page.evaluate(() => {
    const node = (id, y, extra) => ({ id, kind: 'Box', bounds: { x: 0, y, width: 80, height: 20 }, visible: true, ...extra })
    pointerTest.stage.lastElementChild.remove()
    const container = document.createElement('div')
    pointerTest.stage.append(container)
    return import('/dist/web/surface.js').then(({ createDomSurface }) => {
      const surface = createDomSurface({ container })
      surface.update({ ...node('list', 0), kind: 'Scroll', bounds: { x: 0, y: 0, width: 80, height: 60 }, scrollOffsetY: 100, style: { scrollPadding: { top: 24, right: 0, bottom: 0, left: 0 } },
        children: [node('first', 40, { intent: { event: 'ui/intent', action: 'first' } }), node('end', 300)] })
      surface.focus('first')
      const { scrollTop } = pointerTest.stage.querySelector('[data-qui-id=list]')
      surface.dispose()
      return scrollTop
    })
  })
  assert.ok(scrolled <= 40 - 24 && scrolled >= 0, `scrolled to ${scrolled}`)
}

export async function checkPointer(page) {
  await page.setViewportSize({ width: 900, height: 700 })
  const steps = await replay(page, 1) + await replay(page, 1.5)
  await checkNative(page)
  await checkTouch(page.context().browser(), page.url())
  await page.evaluate(() => { document.getElementById('pointer-test').remove() })
  return steps
}
