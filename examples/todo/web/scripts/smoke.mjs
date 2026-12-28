// Drive the built app in Chromium with real keyboard and pointer input.
// Run `pnpm build` first. Set TODO_SCREENSHOTS=<dir> to keep screenshots.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'

const server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'warn' })
const url = server.resolvedUrls.local[0]
const shots = process.env.TODO_SCREENSHOTS
if (shots) await mkdir(shots, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
try {
  const page = await browser.newPage({ viewport: { width: 520, height: 700 }, deviceScaleFactor: 2 })
  const errors = []
  page.on('pageerror', error => errors.push(error))
  await page.goto(url)
  const node = id => page.locator(`[data-qui-id="${id}"]`)
  const field = node('draft')

  // Type with the keyboard and submit with Enter; the input keeps focus.
  await field.click()
  await page.keyboard.type('Buy oat milk')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Water the plants')
  await node('add').click()
  for (const title of ['Book the dentist', 'Call grandma']) {
    await field.fill(title)
    await field.press('Enter')
  }
  assert.equal(await field.inputValue(), '')
  assert.equal(await node('title-4').textContent(), 'Call grandma')
  assert.equal(await node('remaining').textContent(), '4 items left')

  // Keyboard focus reaches the checkbox and Space toggles it; the title is its label.
  await node('toggle-2').focus()
  await page.keyboard.press('Space')
  assert.equal(await node('toggle-2').isChecked(), true)
  assert.equal(await node('toggle-2').getAttribute('aria-label'), 'Water the plants')
  await node('title-3').click()
  assert.equal(await node('toggle-3').isChecked(), true)
  await node('title-3').click()
  assert.equal(await node('toggle-3').isChecked(), false)
  assert.equal(await node('progress').getAttribute('aria-valuenow'), '1')
  await field.fill('Plan the week')
  if (shots) await page.screenshot({ path: `${shots}/list.png` })

  // The browser lays out the resolved boxes. A 520 x 700 window gives a
  // 488 x 668 stage: padding 24, list border 1, inset 8, row padding 12,
  // handle 16.
  const box = await node('title-2').boundingBox()
  const stage = await page.locator('#stage').boundingBox()
  const listTop = 24 + 40 + 16 + 44 + 16 + 36 + 16 + 6 + 16
  assert.deepEqual([box.x - stage.x, box.y - stage.y, box.width, box.height],
    [24 + 1 + 8 + 12 + 16 + 12 + 28 + 12, listTop + 1 + 8 + 52 + 6, 488 - 48 - 2 - 16 - 132, 52])

  // The order is a real <select>.
  const top = async id => (await node(id).boundingBox()).y
  await node('sort').selectOption('Newest first')
  assert(await top('title-4') < await top('title-1'))
  if (shots) await page.screenshot({ path: `${shots}/sorted.png` })
  assert.equal(await node('grip-1').count(), 0)
  await node('sort').selectOption('My order')
  assert(await top('title-1') < await top('title-4'))

  // Drag the last task to the top by its handle. Escape would have put it back.
  const middle = async (id) => {
    const { x, y, width, height } = await node(id).boundingBox()
    return [x + width / 2, y + height / 2]
  }
  const tasks = () => page.locator('[data-qui-id^="title-"]').allTextContents()
  const carry = async (from, to) => {
    await page.mouse.move(...await middle(from))
    await page.mouse.down()
    await page.mouse.move(...await middle(to), { steps: 6 })
  }
  await carry('grip-4', 'title-1')
  if (shots) await page.screenshot({ path: `${shots}/dragging.png` })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  assert.deepEqual(await tasks(), ['Buy oat milk', 'Water the plants', 'Book the dentist', 'Call grandma'])
  await carry('grip-4', 'title-1')
  await page.mouse.up()
  assert.deepEqual(await tasks(), ['Call grandma', 'Buy oat milk', 'Water the plants', 'Book the dentist'])
  assert.equal(await node('toggle-1').isChecked(), false)

  // The menu opens where it was asked for, takes focus and gives it back.
  await node('title-4').click({ button: 'right', position: { x: 30, y: 20 } })
  const label = await node('title-4').boundingBox(), menu = await node('menu').boundingBox()
  assert.deepEqual([menu.x - label.x, menu.y - label.y], [30, 20])
  if (shots) await page.screenshot({ path: `${shots}/menu.png` })
  const focused = () => page.evaluate(() => document.activeElement.dataset.quiId)
  assert.equal(await focused(), 'menu-toggle')
  await page.mouse.click(5, 5)
  assert.equal(await node('menu').count(), 1, 'the page around the stage is not the app')
  await page.mouse.click(stage.x + 5, stage.y + 5)
  assert.equal(await node('menu').count(), 0)
  await node('remove-4').focus()
  await page.keyboard.press('ContextMenu')
  await page.keyboard.press('Tab')
  assert.equal(await focused(), 'menu-down')
  await page.keyboard.press('Enter')
  assert.deepEqual((await tasks()).slice(0, 2), ['Buy oat milk', 'Call grandma'])
  assert.equal(await focused(), 'remove-4')

  await node('filter-done').click()
  assert.equal(await node('title-2').textContent(), 'Water the plants')
  assert.equal(await node('title-1').count(), 0)
  await node('filter-all').click()
  await node('remove-1').click()
  await node('clear-done').click()
  assert.equal(await node('remaining').textContent(), '2 items left')

  // State survives a reload through localStorage; the draft does too.
  await page.reload()
  assert.equal(await node('title-3').textContent(), 'Book the dentist')
  assert.equal(await field.inputValue(), 'Plan the week')

  // Enough tasks overflow the list, which the browser scrolls natively.
  for (let i = 1; i <= 8; i++) {
    await field.fill(`Task ${i}`)
    await field.press('Enter')
  }
  const list = node('list')
  await list.hover()
  await page.mouse.wheel(0, 400)
  await page.waitForFunction(id => document.querySelector(`[data-qui-id="${id}"]`).scrollTop > 0, 'list')
  if (shots) await page.screenshot({ path: `${shots}/scrolled.png` })

  // Resize the same mounted session. Input identity, selection and scroll survive.
  await field.fill('Plan the week')
  await field.evaluate(el => { el.focus({ preventScroll: true }); el.setSelectionRange(2, 7); window.savedField = el })
  const checkLayout = async (width, height) => {
    await page.waitForFunction(([w, h]) => {
      const r = document.querySelector('[data-qui-id="todo-app"]').getBoundingClientRect()
      return r.width === w && r.height === h
    }, [width, height])
    assert(await page.evaluate(() => {
      const host = document.querySelector('#stage').getBoundingClientRect()
      const field = document.activeElement
      return field === window.savedField && field.selectionStart === 2 && field.selectionEnd === 7
        && document.documentElement.scrollWidth === innerWidth && document.documentElement.scrollHeight === innerHeight
        && ['add', 'toggle-all', 'filter-done', 'clear-done'].every(id => {
          const el = document.querySelector(`[data-qui-id="${id}"]`), b = el.getBoundingClientRect()
          return b.left >= host.left && b.right <= host.right && b.bottom <= host.bottom
            && el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
        })
    }))
  }
  for (const [w, h, sw, sh] of [[320, 568, 288, 536], [640, 320, 560, 288], [272, 288, 240, 256], [520, 700, 488, 668]]) {
    await page.setViewportSize({ width: w, height: h })
    await checkLayout(sw, sh)
    assert(await list.evaluate(el => el.scrollTop > 0))
    const png = await page.screenshot(shots ? { path: `${shots}/web-${w}x${h}-2x.png` } : {})
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [w * 2, h * 2])
  }
  // A split pane or embedded host can change size without a window resize event.
  await page.locator('#stage').evaluate(el => { el.style.width = '300.5px'; el.style.height = '456.25px' })
  await checkLayout(300.5, 456.25)
  await page.setViewportSize({ width: 272, height: 288 })
  await page.evaluate(() => localStorage.removeItem('quaui-todo'))
  await page.reload()
  await page.waitForFunction(() => document.querySelector('[data-qui-id="todo-app"]')?.getBoundingClientRect().width === 240)
  assert.equal(await field.getAttribute('placeholder'), 'New task')
  assert(await node('empty').evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight))
  await field.fill('Milk')
  await field.press('Enter')
  const row = await node('task-1').boundingBox()
  const viewport = await list.boundingBox()
  assert(row.y >= viewport.y && row.y + row.height <= viewport.y + viewport.height)
  for (const id of ['title', 'toggle-all', 'clear-done']) {
    assert(await node(id).evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight), id)
  }
  if (shots) await page.screenshot({ path: `${shots}/minimum.png` })
  await node('filter-done').click()
  assert(await node('empty').evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight))
  await node('show-all').click()
  assert(await node('task-1').isVisible())
  assert.deepEqual(errors, [])
  console.log('todo smoke test passed')
}
finally {
  await browser.close()
  await server.close()
}
