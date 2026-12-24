import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const { surfaces, sequences } = JSON.parse(await readFile(new URL('../fixtures/focus.json', import.meta.url), 'utf8'))

/** Real browser focus must follow the shared focus sequences, and roles must reach the accessibility tree. */
export async function checkFocus(page) {
  // A control that cannot be reached is a failure, not something to wait for.
  page.setDefaultTimeout(2000)
  await page.evaluate(async (surfaces) => {
    const { createDomSurface } = await import('/dist/web/surface.js')
    const before = Object.assign(document.createElement('button'), { id: 'outside', textContent: 'Outside' })
    const host = document.createElement('div')
    host.id = 'focus-host'
    host.style.cssText = 'position:absolute;left:0;top:0;width:400px;height:300px;z-index:99;background:#fff'
    const after = Object.assign(document.createElement('button'), { id: 'after', textContent: 'After' })
    document.body.append(before, host, after)
    window.focusTest = {
      surfaces, host, log: [],
      dom: createDomSurface({
        container: host,
        resolveEmbed: () => undefined,
        onIntent: ({ action, metadata }) => focusTest.log.push(`${action}${metadata?.focusVisible ? '!' : ''}`),
      }),
    }
  }, surfaces)
  const show = name => page.evaluate(name => focusTest.dom.update(name ? focusTest.surfaces[name] : undefined), name)
  const at = () => page.evaluate(() => document.activeElement.dataset.quiId ?? (document.activeElement.id || document.activeElement.tagName))
  const sent = () => page.evaluate(() => focusTest.log.splice(0))
  const node = id => page.locator(`#focus-host [data-qui-id="${id}"]`)
  const reset = async () => {
    await show(null)
    await page.evaluate(() => document.activeElement.blur())
    await sent()
  }

  // Tab visits the stops the session lists, in the same order.
  await show('form')
  await page.evaluate(() => document.getElementById('outside').focus())
  const visited = []
  for (let index = 0; index < 6; index++) {
    await page.keyboard.press('Tab')
    visited.push(await at())
  }
  assert.deepEqual(visited, sequences['stops follow document order and wrap'][0].order)
  await page.keyboard.press('Tab')
  assert.equal(await at(), 'after')
  // A press focuses the nearest stop, and pressing nothing clears focus.
  await sent()
  await node('label').click()
  assert.equal(await at(), 'card')
  await node('name').click()
  await node('save').click()
  assert.deepEqual(await sent(), ['card', '+name!', '-name', '+save', 'save'])
  await reset()

  // A dialog takes focus, keeps it, and gives it back.
  await show('page')
  await node('open').click()
  assert.deepEqual(await sent(), ['+open', 'open'])
  await show('dialog')
  assert.equal(await at(), 'no')
  assert.equal(await page.evaluate(() => document.activeElement.matches(':focus-visible')), false)
  assert.deepEqual(await sent(), ['-open', '+no'])
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  assert.equal(await at(), 'no')
  await page.keyboard.press('Shift+Tab')
  assert.equal(await at(), 'yes')
  assert.deepEqual((await sent()).filter(action => action !== 'ask-key'), ['-no', '+yes!', '-yes', '+no!', '-no', '+yes!'])
  // The key reaches the dialog's container, and an update in between is silent.
  await page.keyboard.press('Escape')
  await show('dialog')
  assert.deepEqual(await sent(), ['ask-key'])
  assert.equal(await page.evaluate(() => focusTest.dom.focus('more')), false)
  await page.evaluate(() => document.querySelector('#focus-host [data-qui-id="more"]').focus())
  assert.equal(await at(), 'yes')
  assert.deepEqual(await sent(), [])
  await show('page')
  assert.equal(await at(), 'open')
  assert.deepEqual(await sent(), ['+open!'])

  // Without autoFocus the container has focus, unmarked. Shift+Tab still wraps.
  await show('plainDialog')
  assert.equal(await at(), 'ask')
  assert.equal(await page.evaluate(() => document.activeElement.style.outlineStyle), 'none')
  await page.keyboard.press('Shift+Tab')
  assert.equal(await at(), 'yes')
  await node('ask-backdrop').click({ position: { x: 390, y: 140 } })
  assert.equal(await at(), 'ask')
  await reset()

  // Focus that came from outside the surface returns there.
  await page.evaluate(() => document.getElementById('outside').focus())
  await show('dialog')
  assert.equal(await at(), 'no')
  await show('page')
  assert.equal(await at(), 'outside')
  await show('dialog')
  await page.evaluate(() => document.getElementById('after').focus())
  await show('page')
  assert.equal(await at(), 'after')
  await reset()

  // Nested modals, hidden and disabled nodes.
  await show('page')
  await page.evaluate(() => focusTest.dom.focus('open'))
  await show('dialog')
  await show('nested')
  assert.equal(await at(), 'really')
  const marked = () => page.evaluate(() => [...document.querySelectorAll('[data-qui-modal]')].map(el => el.dataset.quiId))
  assert.deepEqual(await marked(), ['sure'])
  await show('dialog')
  assert.equal(await at(), 'no')
  await show('page')
  assert.equal(await at(), 'open')
  assert.deepEqual(await marked(), [])
  await sent()
  await show('pageHidden')
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
  assert.equal(await at(), 'BODY')
  assert.deepEqual(await sent(), ['-open'])
  await show('page')
  await page.evaluate(() => focusTest.dom.focus('open'))
  await sent()
  await show('pageDisabled')
  assert.equal(await at(), 'BODY')
  assert.deepEqual(await sent(), [])
  await reset()

  // A window that loses and regains its focus reports nothing. The headless
  // shell never loses focus, so replay what Chromium does: both events fire on
  // the focused element, which stays the active one.
  await show('page')
  await page.evaluate(() => focusTest.dom.focus('open'))
  await sent()
  await page.evaluate(() => {
    for (const type of ['blur', 'focusout', 'focus', 'focusin'])
      document.activeElement.dispatchEvent(new FocusEvent(type, { bubbles: type.length > 5 }))
  })
  assert.deepEqual(await sent(), [])
  await page.evaluate(() => document.activeElement.blur())
  assert.deepEqual(await sent(), ['-open'])

  // Roles, names and states reach assistive technology; paint hints do not.
  await page.evaluate(async () => {
    const { Box, Button, Panel, Stack, Text } = await import('/dist/jsx/index.js')
    const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const style = { width: 100, height: 20 }
    focusTest.dom.update(compileQuiTsxProjection(Stack({ id: 'root', children: [
      Stack({ id: 'about', modal: true, role: 'alertdialog', ariaLabel: 'About', children: [
        Text({ id: 'title', role: 'heading', ariaLevel: 3, children: 'Version' }),
        Text({ id: 'subtitle', role: 'heading', children: 'Changes' }),
        Panel({ id: 'tabs', role: 'tablist', children: [
          Box({ id: 'tab', role: 'tab', ariaSelected: true, onClick: 'tab', style, children: [Text({ children: 'News' })] }),
          Button({ id: 'more', role: 'menuitem', ariaExpanded: false, onClick: 'menu', children: 'More' }),
        ] }),
        Box({ id: 'plain', onClick: 'plain', style, children: [Text({ children: 'Plain' })] }),
        Box({ id: 'chevron', role: 'ui-chevron-right', style }),
      ] }),
    ] })).root)
  })
  const count = (role, options) => page.locator('#focus-host').getByRole(role, options).count()
  assert.equal(await count('alertdialog', { name: 'About' }), 1)
  assert.equal(await count('heading', { level: 3, name: 'Version' }), 1)
  assert.equal(await count('heading', { level: 2, name: 'Changes' }), 1)
  assert.equal(await count('tab', { selected: true, name: 'News' }), 1)
  assert.equal(await count('menuitem', { expanded: false, name: 'More' }), 1)
  assert.equal(await count('button', { name: 'Plain' }), 1)
  assert.deepEqual(await page.evaluate(() => {
    const get = id => document.querySelector(`#focus-host [data-qui-id="${id}"]`)
    return [get('about').getAttribute('aria-modal'), get('chevron').hasAttribute('role'),
      [...document.querySelectorAll('#focus-host [data-qui-control]')].map(el => el.dataset.quiId)]
  }), ['true', false, ['tab', 'more', 'plain']])

  await page.evaluate(() => {
    focusTest.dom.dispose()
    focusTest.host.remove()
    document.getElementById('outside').remove()
    document.getElementById('after').remove()
    delete window.focusTest
  })
  page.setDefaultTimeout(30000)
}
