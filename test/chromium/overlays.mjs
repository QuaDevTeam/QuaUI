import assert from 'node:assert/strict'

/** Exercise the published constructors through real DOM keyboard, IME and pointer paths. */
export async function checkOverlays(page) {
  await page.evaluate(async () => {
    const { Box, Button, Checkbox, Column, Dialog, Drawer, Label, Popup, Progress, Radio, Select, Slider, Stack, Text, TextField } = await import('/dist/jsx/index.js')
    const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const { createDomSurface } = await import('/dist/web/surface.js')
    const host = document.createElement('div')
    host.id = 'overlays'
    host.style.cssText = 'position:fixed;inset:0;z-index:150'
    document.body.append(host)
    const stage = { width: 400, height: 156 }
    const log = []
    let value = '', dialog = false, layer
    const surface = createDomSurface({
      container: host,
      onIntent: ({ action, metadata }) => {
        log.push(action)
        if (action === 'edit') dialog = true
        else if (action === 'cancel') dialog = false
        else if (action === 'type') value = metadata.value
        else if (action === 'more' || action === 'tools') layer = action
        else if (action === 'hide') layer = undefined
        else return
        render()
      },
    })
    const control = { width: 90, height: 22 }
    function render() {
      const view = Stack({ id: 'page', ...stage, onKeyDown: 'outer', children: [
        Button({ id: 'open', onClick: 'edit', children: 'Edit', ...control }),
        Radio({ id: 'under', name: 'group', checked: true, x: 2, y: 54, width: 20, height: 20 }),
        dialog && Dialog({
          id: 'edit', stage, width: 320, height: 140, ariaLabel: 'Settings', onDismiss: 'cancel',
          children: [
            TextField({ id: 'field', value, onChange: 'type', onSubmit: 'save', autoFocus: true, ...control }),
            TextField({ id: 'readonly', value: 'read', readOnly: true, ...control }),
            Button({ id: 'locked', disabled: true, onClick: 'oops', ...control }),
            Checkbox({ id: 'check', checked: false, onChange: 'toggle', ...control }),
            Radio({ id: 'choice', name: 'group', checked: true, onChange: 'choose', ...control }),
            Select({ id: 'pick', selectedIndex: 0, options: [{ label: 'A', intent: 'a' }, { label: 'B', intent: 'b' }], ...control }),
            Slider({ id: 'level', value: 2, max: 4, x: 145, y: 12, ...control }),
            Button({ id: 'more', x: 145, y: 38, onClick: 'more', ...control }),
            Button({ id: 'tools', x: 145, y: 64, onClick: 'tools', ...control }),
            Progress({ id: 'progress', x: 145, y: 90, value: 0.6, ...control }),
            ...['check', 'pick', 'level', 'locked', 'self', 'under'].map((id, i) =>
              Label({ id: id === 'self' ? id : 'for-' + id, for: id, x: 256, y: 10 + 22 * i, ...control, children: id })),
          ],
        }),
        layer === 'more' && Popup({
          id: 'menu', stage, width: 110, height: 50, anchor: { x: 350, y: 130, height: 20 }, onDismiss: 'hide',
          style: { backgroundColor: '#336699' }, backdropStyle: { backgroundColor: '#11223366' },
          container: Column({ id: 'menu-list', width: 110, height: 50 }),
          header: Text({ id: 'menu-title', width: 70, height: 12, children: 'Menu' }),
          closeButton: Box({
            id: 'menu-close', ariaLabel: 'Close', width: 24, height: 24,
            style: { position: 'absolute', top: 0, right: 0 },
            children: Text({ width: 24, height: 24, children: '×' }),
          }),
          children: Button({ id: 'item', autoFocus: true, onClick: 'hide', width: 70, height: 18 }),
          footer: Button({ id: 'menu-footer', onClick: 'hide', width: 70, height: 20 }),
        }),
        layer === 'tools' && Drawer({ id: 'drawer', side: 'right', stage, size: 126, onDismiss: 'hide' }),
      ] })
      surface.update(compileQuiTsxProjection(view).root)
    }
    render()
    window.overlays = { surface, host, log }
  })
  const node = id => page.locator(`#overlays [data-qui-id="${id}"]`)
  const at = () => page.evaluate(() => document.activeElement.dataset.quiId)
  const sent = () => page.evaluate(() => overlays.log.splice(0))
  const key = async (name, id) => {
    await page.keyboard.press(name)
    assert.equal(await at(), id, name)
  }
  const click = async (name, id) => {
    await node(name).click()
    assert.equal(await at(), id, name)
  }
  await click('open', 'field')
  assert.equal(await node('edit').getAttribute('aria-modal'), 'true')
  assert.equal(await node('edit').getAttribute('aria-label'), 'Settings')
  assert.equal(await node('edit-panel').evaluate(el => el.offsetLeft), 40)
  const background = id => node(id).evaluate(el => getComputedStyle(el).backgroundColor)
  for (const id of ['edit-panel', 'edit-backdrop'])
    assert.equal(await background(id), 'rgba(0, 0, 0, 0)', id)
  assert.equal(await node('check').getAttribute('aria-label'), 'check')
  // WebKit needs explicit stops to include these controls in the same order.
  for (const id of ['open', 'check', 'pick', 'level', 'more'])
    assert.equal(await node(id).getAttribute('tabindex'), '0', id)
  assert.deepEqual(await page.evaluate(() => Array.from(overlays.host.querySelectorAll('input[type=radio]'), x => x.checked)), [true, true])
  await page.keyboard.type('hi')
  await key('Enter', 'field')
  assert.deepEqual(await sent(), ['edit', 'type', 'type', 'save'])
  await node('field').dispatchEvent('keydown', { key: 'Escape', isComposing: true })
  await node('field').dispatchEvent('keydown', { key: 'Escape', repeat: true })
  assert.deepEqual(await sent(), [])
  await key('Shift+Tab', 'tools')
  for (const id of ['field', 'readonly', 'check', 'choice', 'pick', 'level', 'more', 'tools', 'field'])
    await key('Tab', id)
  for (const [id, cursor] of Object.entries({ field: 'text', readonly: 'text', check: 'pointer', locked: 'default', pick: 'pointer', progress: 'default', 'edit-backdrop': 'default' }))
    assert.equal(await node(id).evaluate(el => getComputedStyle(el).cursor), cursor, id)
  await click('for-check', 'check')
  await click('for-level', 'level')
  await click('for-pick', 'pick')
  assert.deepEqual(await sent(), ['toggle'])
  await key('Space', 'pick')
  assert.equal(await node('pick').evaluate(el => el.matches(':open')), true)
  await key('Escape', 'pick')
  assert.deepEqual(await sent(), [])
  for (const id of ['for-locked', 'self', 'for-under']) await node(id).click()
  assert.deepEqual(await sent(), [])
  await click('more', 'item')
  assert.deepEqual(await node('menu-panel').evaluate(el => [el.offsetLeft, el.offsetTop]), [290, 80])
  assert.equal(await background('menu-panel'), 'rgb(51, 102, 153)')
  assert.equal(await background('menu-backdrop'), 'rgba(17, 34, 51, 0.4)')
  assert.equal(await node('menu-close').getAttribute('aria-label'), 'Close')
  assert.equal(await node('menu-close').getAttribute('role'), 'button')
  assert.deepEqual(await node('menu-list').evaluate(el => Array.from(el.children, child => child.dataset.quiId)),
    ['menu-title', 'menu-close', 'item', 'menu-footer'])
  for (const id of ['menu-footer', 'menu-close', 'item']) await key('Tab', id)
  await key('Escape', 'more')
  assert.deepEqual(await sent(), ['more', 'hide'])
  await click('more', 'item')
  await key('Shift+Tab', 'menu-close')
  await key('Enter', 'more')
  assert.deepEqual(await sent(), ['more', 'hide'])
  await click('more', 'item')
  await click('menu-close', 'more')
  assert.deepEqual(await sent(), ['more', 'hide'])
  await click('tools', 'drawer')
  await key('Tab', 'drawer')
  await node('drawer-panel').click()
  assert.equal(await at(), 'drawer')
  await page.mouse.click(10, 10)
  assert.equal(await at(), 'tools')
  assert.deepEqual(await sent(), ['tools', 'hide'])
  assert.equal(await node('field').inputValue(), 'hi')
  await key('Escape', 'open')
  assert.deepEqual(await sent(), ['cancel'])
  await click('open', 'field')
  await page.mouse.click(10, 10)
  assert.equal(await at(), 'open')
  assert.deepEqual(await sent(), ['edit', 'cancel'])
  // A close control can request confirmation or be unavailable. Escape
  // still resolves through the active backdrop in either case.
  for (const disabled of [false, true]) {
    await page.evaluate(async disabled => {
      const { Button, Drawer } = await import('/dist/jsx/index.js')
      const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
      overlays.surface.update(compileQuiTsxProjection(Drawer({
        id: 'confirm', stage: { width: 400, height: 156 }, side: 'left', size: 120, onDismiss: 'cancel',
        closeButton: Button({ id: 'exit', width: 72, height: 30, children: 'Exit', disabled, onClick: disabled ? undefined : 'ask' }),
      })).root)
    }, disabled)
    assert.equal(await node('exit').isDisabled(), disabled)
    await page.mouse.click(12, 12)
    assert.deepEqual(await sent(), disabled ? [] : ['ask'])
    await page.keyboard.press('Escape')
    assert.deepEqual(await sent(), ['cancel'])
  }
  // A disabled backdrop still shields a page while a form is busy.
  await page.evaluate(async () => {
    const { Backdrop, Button, Stack, TextArea } = await import('/dist/jsx/index.js')
    const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const size = { width: 400, height: 156 }
    overlays.surface.update(compileQuiTsxProjection(Stack({ id: 'page', ...size, children: [
      Button({ id: 'open', onClick: 'wrong', ...size }),
      Stack({ id: 'busy', modal: true, ...size, children: [
        Backdrop({ id: 'shield', disabled: true, onDismiss: 'wrong', ...size }),
        TextArea({ id: 'notes', x: 50, y: 20, width: 240, height: 100, value: '', onChange: 'note', autoFocus: true }),
      ] }),
    ] })).root)
  })
  await key('Enter', 'notes')
  assert.equal(await node('notes').inputValue(), '\n')
  await key('Tab', 'notes')
  await key('Escape', 'notes')
  await page.mouse.click(10, 10)
  assert.equal(await at(), 'busy')
  assert.deepEqual(await sent(), ['note'])
  await page.evaluate(() => {
    overlays.surface.dispose()
    overlays.host.remove()
    delete window.overlays
  })
}
