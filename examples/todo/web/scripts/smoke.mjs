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
  const page = await browser.newPage({ viewport: { width: 520, height: 700 } })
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
  // 488 x 668 stage: padding 24, list border 1, inset 8, row padding 12.
  const box = await node('title-2').boundingBox()
  const stage = await page.locator('#stage').boundingBox()
  const listTop = 24 + 40 + 16 + 44 + 16 + 36 + 16 + 6 + 16
  assert.deepEqual([box.x - stage.x, box.y - stage.y, box.width, box.height],
    [24 + 1 + 8 + 12 + 28 + 12, listTop + 1 + 8 + 52 + 6, 488 - 48 - 2 - 16 - 104, 52])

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
  assert.deepEqual(errors, [])
  console.log('todo smoke test passed')
}
finally {
  await browser.close()
  await server.close()
}
