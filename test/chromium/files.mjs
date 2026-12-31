import assert from 'node:assert/strict'

/** Intercept the real browser chooser. All files live in memory. */
export async function checkFiles(page) {
  let opened = 0
  const count = () => opened++
  page.on('filechooser', count)
  await page.evaluate(async () => {
    const { Button, Dialog, FilePicker, Label, Panel, Stack, Text } = await import('/dist/jsx/index.js')
    const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const { createDomSurface, pickFiles } = await import('/dist/web/surface.js')
    const host = document.createElement('div')
    host.id = 'files'
    host.style.cssText = 'position:fixed;inset:0;z-index:150'
    document.body.append(host)
    const log = [], started = [], requests = []
    let view = {}
    const surface = createDomSurface({
      container: host,
      onIntent: ({ action, metadata }) => {
        if (action === 'direct') {
          const controller = new AbortController()
          picker.controller = controller
          requests.push(pickFiles({ accept: '.txt', multiple: true, signal: controller.signal }).then(
            files => Promise.all(files.map(async file => [file instanceof File, file.name, await file.text()])),
            error => error.name))
          return
        }
        if (action === 'by-id') {
          started.push(surface.openFilePicker('pick'))
          return
        }
        const files = surface.files(action === 'inside' ? 'inside' : 'pick')
        log.push([action, metadata ?? null, files.map(file => file.name)])
        if (action === 'picked' && view.throwOnChange) throw new Error('File callback failed')
        if (action === 'picked' && view.trigger === 'by-id')
          render({ ...view, title: files[0].name })
      },
    })
    const stage = { width: 400, height: 150 }
    const size = { width: 144, height: 32 }
    function render(props = {}) {
      view = props
      const { remove, custom, label, hidden, disabled, modal, accept = '.txt,text/plain', trigger, title } = props
      surface.update(compileQuiTsxProjection(Stack({ id: 'page', ...stage, children: [
        Button({ id: 'before', ...size, onClick: trigger ?? 'before', children: title ?? 'Before',
          style: { backgroundColor: '#314159', color: '#ffffff', cursor: 'grab' } }),
        !remove && FilePicker({
          id: 'pick', ...size, y: 38, accept, multiple: true, onChange: 'picked', onCancel: 'cancel',
          show: hidden === true ? false : undefined, disabled, ariaLabel: custom === 'icon' ? 'Browse' : undefined,
          style: hidden === 'display' ? { display: 'none' } : { ':hover': { backgroundColor: '#314159', cursor: 'grab' } },
          children: custom === 'panel'
            ? Panel({ id: 'graphic', ...size, children: Text({ ...size, children: 'Upload' }) })
            : custom ? Text({ ...size, children: custom === 'icon' ? '+' : 'Upload' }) : 'Choose files',
        }),
        label && Label({ id: 'label', for: 'pick', x: 162, y: 38, ...size, children: 'Attachments' }),
        Button({ id: 'after', y: 80, ...size, onClick: 'after', children: 'After' }),
        modal && Dialog({
          id: 'modal', stage, width: 200, height: 100, onDismiss: 'dismiss',
          children: FilePicker({ id: 'inside', ...size, autoFocus: true, onChange: 'inside', children: 'Open' }),
        }),
      ] })).root)
    }
    render()
    window.picker = { surface, host, log, render, started, requests }
  })
  const node = id => page.locator(`#files [data-qui-id="${id}"]`)
  const render = props => page.evaluate(props => picker.render(props), props)
  const at = () => page.evaluate(() => document.activeElement.dataset.quiId)
  const sent = () => page.evaluate(() => picker.log.splice(0))
  const selection = () => page.evaluate(() => Promise.all(picker.surface.files('pick').map(async file =>
    [file instanceof File, file.name, await file.text()])))
  const pick = node('pick')
  const choose = async (activate = () => pick.click()) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 3000 }), activate()])
    return chooser
  }
  const file = name => ({ name, mimeType: 'text/plain', buffer: Buffer.from('contents of ' + name) })
  const a = file('文.txt'), b = file('b.txt')
  const changed = ['picked', { count: 2, name: a.name }, [a.name, b.name]]
  const contents = [a, b].map(f => [true, f.name, f.buffer.toString()])
  assert.equal(await pick.textContent(), 'Choose files')
  assert.equal(await page.getByRole('button', { name: 'Choose files' }).count(), 1)
  await node('before').focus()
  await page.keyboard.press('Tab')
  assert.equal(await at(), 'pick')
  assert.deepEqual(await pick.evaluate(el => [getComputedStyle(el).cursor, el.matches(':focus-visible')]), ['pointer', true])
  assert.equal(opened, 0)
  assert.deepEqual(await selection(), [])
  const first = await choose(() => page.keyboard.press('Enter'))
  assert.deepEqual(await first.element().evaluate(el => [el.type, el.accept, el.multiple]), ['file', '.txt,text/plain', true])
  await render()
  await first.setFiles([a, b])
  assert.deepEqual(await sent(), [changed])
  assert.deepEqual(await selection(), contents)
  await (await choose(() => page.keyboard.press('Space'))).setFiles([a, b])
  assert.deepEqual(await sent(), [changed])
  await page.keyboard.press('Tab')
  assert.equal(await at(), 'after')
  await render({ custom: 'text' })
  assert.equal(await page.getByRole('button', { name: 'Upload' }).count(), 1)
  const cancel = await choose()
  await cancel.element().dispatchEvent('cancel')
  await render({ label: true, custom: 'icon' })
  assert.equal(await pick.getAttribute('aria-label'), 'Browse')
  await (await choose(() => node('label').click())).setFiles([])
  assert.equal(await at(), 'pick')
  assert.deepEqual(await sent(), Array(2).fill(['cancel', null, [a.name, b.name]]))
  assert.deepEqual(await selection(), contents)
  assert.equal(opened, 4)

  // Older responses, even after the original props return, must not alter the selection.
  for (const props of [{ hidden: true }, { disabled: true }, { modal: true }, { accept: '.png' }]) {
    const old = await choose()
    const before = opened
    await render(props)
    if (!props.accept) {
      await pick.evaluate(el => el.click())
      assert.equal(opened, before)
    }
    if (props.modal) {
      assert.equal(await at(), 'inside')
      const inside = await choose(() => page.keyboard.press('Enter'))
      assert.equal(inside.isMultiple(), false)
      await inside.setFiles(b)
      assert.deepEqual(await sent(), [['inside', { count: 1, name: b.name }, [b.name]]])
      // A programmatic FileList can contain more than one file on a single picker.
      const single = await choose(() => page.keyboard.press('Space'))
      await single.element().evaluate(input => {
        const transfer = new DataTransfer()
        for (const name of ['first', 'second']) transfer.items.add(new File([], name))
        input.files = transfer.files
        input.dispatchEvent(new Event('change'))
      })
      assert.deepEqual(await sent(), [['inside', { count: 1, name: 'first' }, ['first']]])
    }
    await render()
    await old.setFiles(b)
    assert.deepEqual(await sent(), [])
    assert.deepEqual(await selection(), contents)
  }
  const old = await choose()
  const newer = await choose()
  await old.setFiles(a)
  await newer.setFiles(b)
  assert.deepEqual(await sent(), [['picked', { count: 1, name: b.name }, [b.name]]])
  const removed = await choose()
  const previous = await pick.elementHandle()
  await render({ remove: true })
  await render()
  await removed.setFiles(a)
  const before = opened
  await previous.evaluate(button => button.click())
  assert.equal(opened, before)
  assert.deepEqual(await sent(), [])
  assert.deepEqual(await selection(), [])

  // A regular button can use the standalone API with no FilePicker in the tree.
  const trigger = node('before')
  const result = () => page.evaluate(() => picker.requests.shift())
  await render({ remove: true, trigger: 'direct' })
  assert.equal(await pick.count(), 0)
  assert.deepEqual(await trigger.evaluate(el => [getComputedStyle(el).backgroundColor, getComputedStyle(el).cursor]),
    ['rgb(49, 65, 89)', 'grab'])
  const direct = await choose(() => trigger.click())
  assert.deepEqual(await direct.element().evaluate(el => [el.type, el.accept, el.multiple]), ['file', '.txt', true])
  await direct.setFiles([a, b])
  assert.deepEqual(await result(), contents)
  await trigger.focus()
  const cancelled = await choose(() => page.keyboard.press('Enter'))
  await cancelled.element().dispatchEvent('cancel')
  assert.deepEqual(await result(), [])
  const aborted = await choose(() => page.keyboard.press('Space'))
  await page.evaluate(() => picker.controller.abort())
  assert.equal(await result(), 'AbortError')
  await aborted.setFiles(b)
  const stale = await choose(() => trigger.click())
  const replacement = await choose(() => trigger.click())
  assert.equal(await result(), 'AbortError')
  await stale.setFiles(a)
  await replacement.setFiles(b)
  assert.deepEqual(await result(), contents.slice(1))

  // An explicit request leaves focus on the custom trigger, even for a hidden picker.
  const byId = { trigger: 'by-id', hidden: true }
  const started = () => page.evaluate(() => picker.started.splice(0))
  await render(byId)
  assert.equal(await pick.isVisible(), false)
  await trigger.focus()
  await page.keyboard.press('Tab')
  assert.equal(await at(), 'after')
  await page.keyboard.press('Shift+Tab')
  const hidden = await choose(() => page.keyboard.press('Enter'))
  assert.equal(await at(), 'before')
  assert.deepEqual(await started(), [true])
  await render(byId)
  await hidden.setFiles([a, b])
  assert.equal(await trigger.textContent(), a.name)
  assert.deepEqual(await sent(), [changed])
  assert.deepEqual(await selection(), contents)
  await (await choose(() => page.keyboard.press('Space'))).setFiles([])
  assert.deepEqual(await sent(), [['cancel', null, [a.name, b.name]]])
  assert.equal(await trigger.textContent(), a.name)
  assert.deepEqual(await started(), [true])
  await render({ ...byId, hidden: 'display' })
  assert.equal(await pick.isVisible(), false)
  await (await choose(() => trigger.click())).setFiles([a, b])
  assert.deepEqual(await sent(), [changed])
  assert.deepEqual(await started(), [true])
  for (const props of [{ disabled: true }, { modal: true }]) {
    const invalidated = await choose(() => trigger.click())
    await render({ ...byId, ...props })
    assert.equal(await page.evaluate(() => picker.surface.openFilePicker('pick')), false)
    await render(byId)
    await invalidated.setFiles(a)
    assert.deepEqual(await sent(), [])
    assert.deepEqual(await selection(), contents)
  }
  assert.deepEqual(await page.evaluate(() => ['unknown', 'before'].map(id => picker.surface.openFilePicker(id))), [false, false])
  await render({ trigger: 'by-id' })
  await trigger.focus()
  const visible = await choose(() => page.keyboard.press('Space'))
  assert.equal(await at(), 'before')
  await visible.setFiles(b)
  assert.deepEqual(await sent(), [['picked', { count: 1, name: b.name }, [b.name]]])
  // Releasing the request before delivery keeps user errors from poisoning a later choice.
  await render({ throwOnChange: true })
  await page.evaluate(() => window.addEventListener('error', event => {
    if (event.error?.message !== 'File callback failed') return
    event.preventDefault()
    picker.threw = true
  }, { once: true }))
  await (await choose()).setFiles([a, b])
  assert.equal(await page.evaluate(() => picker.threw), true)
  assert.deepEqual(await sent(), [changed])
  await render({ custom: 'panel' })
  await page.mouse.move(360, 140)
  await pick.hover()
  assert.deepEqual(await pick.evaluate(el => [getComputedStyle(el).backgroundColor, getComputedStyle(el).cursor]),
    ['rgb(49, 65, 89)', 'grab'])
  await (await choose()).setFiles([a, b])
  assert.deepEqual(await sent(), [changed])
  const disposed = await choose()
  await page.evaluate(() => { picker.surface.dispose(); picker.host.remove() })
  assert.equal(await page.evaluate(() => picker.surface.openFilePicker('pick')), false)
  await disposed.setFiles(a)
  assert.deepEqual(await sent(), [])
  assert.deepEqual(await selection(), [])
  await page.evaluate(() => { delete window.picker })
  // An iframe that has received no user interaction cannot launch a picker.
  const errors = await page.evaluate(async () => {
    const frame = document.createElement('iframe')
    frame.srcdoc = `<script type="module">
      import { pickFiles, createDomSurface } from '/dist/web/surface.js'
      import { FilePicker } from '/dist/jsx/index.js'
      import { compileQuiTsxProjection } from '/dist/compiler/runtime.js'
      const surface = createDomSurface({ container: document.body })
      surface.update(compileQuiTsxProjection(FilePicker({ id: 'pick', show: false })).root)
      window.started = surface.openFilePicker('pick')
      surface.dispose()
      const controller = new AbortController()
      controller.abort()
      window.errors = []
      for (const options of [{ signal: controller.signal }, {}])
        pickFiles(options).catch(error => errors.push(error.name))
    </script>`
    await new Promise(resolve => { frame.onload = resolve; document.body.append(frame) })
    const errors = [frame.contentWindow.started, ...frame.contentWindow.errors]
    frame.remove()
    return errors
  })
  assert.deepEqual(errors, [false, 'AbortError', 'NotAllowedError'])
  page.off('filechooser', count)
}
