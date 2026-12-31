import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const surface = JSON.parse(await readFile(new URL('../fixtures/controls.json', import.meta.url), 'utf8'))
const { rangePrecision, rangeExtremes, dragLimits, walk, insertText } = JSON.parse(await readFile(new URL('../fixtures/control-rules.json', import.meta.url), 'utf8'))
const pageScale = { min: 0.51, max: 2.01, step: 0.1, value: 0.51 }
const middleScale = { min: 0.02, max: 0.32, step: 0.1, value: 0.02 }

/** Compare with an independent input, without the surface's keyboard or drag handlers. */
async function checkNativeRange(page) {
  await page.evaluate(() => {
    const input = document.createElement('input')
    input.type = 'range'
    input.id = 'native-range'
    input.style.cssText = 'position:fixed;left:10px;top:10px;width:200px;height:20px;z-index:999'
    document.body.append(input)
  })
  const input = page.locator('#native-range')
  const reset = scale => input.evaluate((el, { min, max, step, value }) => {
    Object.assign(el, { min, max, step: step || 'any', value })
  }, scale)
  for (const { scale, position, right, end } of rangePrecision) {
    await reset(scale)
    assert.equal(Number(await input.inputValue()), position)
    await input.press('ArrowRight')
    assert.equal(Number(await input.inputValue()), right)
    await input.press('End')
    assert.equal(Number(await input.inputValue()), end)
  }
  await reset(pageScale)
  await input.press('PageUp')
  assert.equal(Number(await input.inputValue()), 0.71)
  await reset(middleScale)
  await input.click()
  assert.equal(Number(await input.inputValue()), 0.22)
  await input.evaluate(el => el.remove())
}

/** Sliders, number fields and passwords driven by real input. */
export async function checkControls(page) {
  page.setDefaultTimeout(2000)
  await checkNativeRange(page)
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
        if (!id || test.defer) return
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
  const setScale = scale => page.evaluate((scale) => {
    controlsTest.find('volume').control.scale = scale
    controlsTest.dom.update(controlsTest.find('form'))
  }, scale)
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

  // The DOM value, keyboard changes and pointer commits agree on these scales.
  for (const { scale, position, right, end } of rangePrecision) {
    await setScale(scale)
    assert.equal(Number(await node('volume').inputValue()), position)
    await page.keyboard.press('ArrowRight')
    assert.deepEqual(await sent(), [['volume', right], ['volume-save', right]])
    await page.mouse.click(box.x + box.width - 1, middle)
    assert.deepEqual(await sent(), [['volume', end], ['volume-save', end]])
  }
  await setScale(pageScale)
  await page.keyboard.press('PageUp')
  assert.deepEqual(await sent(), [['volume', 0.71], ['volume-save', 0.71]])
  await setScale(middleScale)
  await page.mouse.click(box.x + box.width / 2, middle)
  assert.deepEqual(await sent(), [['volume', 0.22], ['volume-save', 0.22]])
  await setScale(dragLimits.from)
  await page.mouse.move(box.x + box.width * dragLimits.fraction, middle)
  await page.mouse.down()
  await setScale(dragLimits.to)
  await page.mouse.up()
  assert.deepEqual(await sent(), [['volume', dragLimits.change], ['volume-save', dragLimits.commit]])
  assert.equal(Number(await node('volume').inputValue()), dragLimits.commit)

  // Chromium rounds a native range's value to 15 significant digits. Keep the
  // actual position for keys, including repeats before the application paints.
  const exactValue = () => node('volume').evaluate(input => Number(input.getAttribute('aria-valuetext') ?? input.value))
  const { values, ...limits } = walk[0]
  await setScale({ ...limits, value: values[0] })
  for (const value of values.slice(1)) {
    await page.keyboard.press('ArrowRight')
    assert.deepEqual(await sent(), [['volume', value], ['volume-save', value]])
    assert.equal(await exactValue(), value)
  }
  await page.keyboard.press('ArrowRight')
  assert.deepEqual(await sent(), [])
  for (const { scale, position, right, end } of rangeExtremes) {
    await setScale(scale)
    assert.equal(await exactValue(), position)
    await page.keyboard.press('ArrowRight')
    assert.deepEqual(await sent(), [['volume', right], ['volume-save', right]])
    assert.equal(await exactValue(), right)
    await page.keyboard.press('End')
    assert.deepEqual(await sent(), right === end ? [] : [['volume', end], ['volume-save', end]])
    assert.equal(await exactValue(), end)
  }
  // Native input/change can also supply a rounded value below min.
  const min = 100000000000000.1
  await setScale({ min, max: 100000000000000.9, step: 0.1, value: 100000000000000.7 })
  await node('volume').evaluate((input) => {
    input.value = input.min
    input.dispatchEvent(new Event('input'))
    input.dispatchEvent(new Event('change'))
  })
  assert.deepEqual(await sent(), [['volume', min], ['volume-save', min]])
  await page.evaluate(() => {
    const volume = controlsTest.find('volume')
    volume.control.scale = { min: 0, max: 1, step: 1e-16, value: 0.5 }
    volume.events = { keyDown: { event: 'ui/intent', action: 'key' } }
    controlsTest.dom.update(controlsTest.find('form'))
    controlsTest.defer = true
  })
  for (const value of [0.5000000000000001, 0.5000000000000002]) {
    await page.keyboard.press('ArrowRight')
    assert.deepEqual(await sent(), [['key', undefined], ['volume', value], ['volume-save', value]])
    assert.equal(await exactValue(), value)
    await page.mouse.move(box.x - 1, middle)
  }
  await node('volume').evaluate(input => { input.dir = 'rtl' })
  await page.keyboard.press('ArrowRight')
  assert.deepEqual(await sent(), [['key', undefined], ['volume', 0.5000000000000001], ['volume-save', 0.5000000000000001]])
  await page.evaluate(() => {
    controlsTest.defer = false
    const volume = controlsTest.find('volume')
    delete volume.events
    volume.control.scale.value = 0.1234567890123456
    controlsTest.dom.update(controlsTest.find('form'))
  })
  assert.equal(await exactValue(), 0.1234567890123456)
  await page.keyboard.press('ArrowUp')
  assert.deepEqual(await sent(), [['volume', 0.1234567890123457], ['volume-save', 0.1234567890123457]])
  await page.keyboard.press('Home')
  assert.deepEqual(await sent(), [['volume', 0], ['volume-save', 0]])
  assert.equal(await node('volume').getAttribute('aria-valuetext'), null)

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

  // The surface can carry an unsigned 32-bit length. Both DOM setters take signed longs.
  await page.evaluate(() => {
    controlsTest.find('amount').control.maxLength = 2 ** 31
    controlsTest.find('notes').control.maxLength = 2 ** 32 - 1
    controlsTest.dom.update(controlsTest.find('form'))
  })
  for (const id of ['amount', 'notes'])
    assert.equal(await node(id).evaluate(input => input.maxLength), 2 ** 31 - 1)
  await page.keyboard.type('1')
  assert.deepEqual(await sent(), [['amount', '410.5']])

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
  await checkFieldEditing(page)
  await checkPasswordVisibility(page)
  await checkSelectLabel(page)
  await checkSelectInteractions(page)
  await checkControlFocus(page)
}

/** Length and insertion rules count Unicode scalars, while DOM selections count UTF-16 units. */
async function checkFieldEditing(page) {
  await page.evaluate(async () => {
    const { createDomSurface } = await import('/dist/web/surface.js')
    const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const { Box, Button, Switch, TextArea, TextField } = await import('/dist/jsx/index.js')
    const host = document.createElement('div')
    host.id = 'editing'
    host.style.cssText = 'position:fixed;inset:0;z-index:999'
    document.body.append(host)
    const test = window.editing = { host, sent: [] }
    test.dom = createDomSurface({ container: host, onIntent: ({ action, metadata }) => {
      test.sent.push(metadata?.value ?? action)
      if (action === 'edit' && !test.props.defer) test.render({ ...test.props, value: metadata.value })
    } })
    test.render = (props = test.props) => {
      test.props = props
      const { area, value, type, maxLength, readOnly, disabled } = props
      const Field = area ? TextArea : TextField
      test.dom.update(compileQuiTsxProjection(Box({ width: 380, height: 90, children: [
        Field({ id: 'field', value, type, maxLength, readOnly, onChange: 'edit', width: 170, height: 42 }),
        Switch({ id: 'toggle', disabled, x: 180, y: 2, width: 60, height: 32,
          selectedIndex: 0, options: [{ label: 'Off', intent: 'off' }, { label: 'On', intent: 'on' }] }),
        Button({ id: 'next', x: 250, y: 2, width: 60, height: 32, onClick: 'next', children: 'Next' }),
      ] })).root)
    }
  })
  const field = page.locator('#editing [data-qui-id="field"]')
  const toggle = page.locator('#editing [data-qui-id="toggle"]')
  const render = async props => {
    await page.evaluate(props => editing.render(props), props)
    await field.focus()
  }
  const select = (from, to = from) => field.evaluate((el, [from, to]) => el.setSelectionRange(from, to), [from, to])
  const state = () => field.evaluate(el => [el.value, el.selectionStart, el.selectionEnd, editing.sent.splice(0)])
  const offset = (text, at) => Array.from(text).slice(0, at).join('').length
  for (const [props, original, from, to, text, result] of insertText) {
    if (from > to) continue // DOM selectionStart cannot exceed selectionEnd.
    await render({ ...props, value: original, area: props.multiline, defer: props.multiline })
    const start = offset(original, from), end = offset(original, to)
    await select(start, end)
    // Simulate the original clipboard payload without modifying the system clipboard.
    const intercepted = text.includes('\n') && await field.evaluate((el, text) => {
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', text)
      return !el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, cancelable: true }))
    }, text)
    if (!intercepted) await page.keyboard.insertText(text)
    const [value, caret] = result ?? [original, from]
    const at = offset(value, caret)
    const [actual, first, last, sent] = await state()
    assert.deepEqual([actual, sent], [value, result ? [value] : []], text)
    if (!props.readOnly) assert.deepEqual([first, last], [at, result ? at : end], text)
  }
  for (const area of [false, true]) {
    await render({ area, value: '', maxLength: 1 })
    await page.keyboard.insertText('😀')
    await page.keyboard.type('x')
    assert.deepEqual(await state(), ['😀', 2, 2, ['😀']])
    await page.keyboard.press('Backspace')
    assert.deepEqual(await state(), ['', 0, 0, ['']])
    await render({ area, value: 'A😀B', maxLength: 4 })
    await select(1, 3)
    await page.keyboard.insertText('字🎵Z')
    assert.deepEqual(await state(), ['A字🎵B', 4, 4, ['A字🎵B']])
    await select(1, 2)
    await page.keyboard.press('Delete')
    assert.deepEqual(await state(), ['A🎵B', 1, 1, ['A🎵B']])
  }
  await render({ value: '12', type: 'number', maxLength: 4, defer: true })
  await select(0, 2)
  await page.keyboard.type('a')
  assert.deepEqual(await state(), ['12', 0, 2, []])
  await select(1)
  await page.keyboard.insertText('xx3y45')
  assert.deepEqual(await state(), ['1342', 3, 3, ['1342']])
  await select(1, 3)
  await page.keyboard.insertText('?!')
  assert.deepEqual(await state(), ['1342', 1, 3, []])
  // Exercise paste events without modifying the user's system clipboard.
  await field.evaluate((el) => {
    const paste = { inputType: 'insertFromPaste', data: 'a6🌐78' }
    if (el.dispatchEvent(new InputEvent('beforeinput', { ...paste, cancelable: true }))) {
      el.setRangeText(paste.data, el.selectionStart, el.selectionEnd, 'end')
      el.dispatchEvent(new InputEvent('input', paste))
    }
  })
  assert.deepEqual(await state(), ['1672', 3, 3, ['1672']])
  await render({ value: '0', type: 'number', maxLength: 0 })
  await select(0, 1)
  await page.keyboard.type('7')
  assert.deepEqual(await state(), ['0', 0, 1, []])

  if (page.context().browser()?.browserType().name() === 'chromium') {
    const client = await page.context().newCDPSession(page)
    try {
      for (const area of [false, true]) {
        await render({ area, value: 'A😀B', maxLength: 3 })
        await select(1, 3)
        await client.send('Input.imeSetComposition', { text: 'ni', selectionStart: 2, selectionEnd: 2 })
        await page.evaluate(() => editing.render())
        assert.deepEqual(await state(), ['AniB', 3, 3, []])
        await client.send('Input.insertText', { text: '你好' })
        assert.deepEqual(await state(), ['A你B', 2, 2, ['A你B']])
      }
      await render({ type: 'number', value: '12' })
      await select(0, 2)
      await client.send('Input.imeSetComposition', { text: 'ni', selectionStart: 2, selectionEnd: 2 })
      await client.send('Input.insertText', { text: '你' })
      assert.deepEqual(await state(), ['12', 0, 2, []])
    }
    finally { await client.detach() }
  }
  await render({ value: '', disabled: true })
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(() => document.activeElement.dataset.quiId), 'next')
  await page.mouse.click(210, 18)
  assert.equal(await toggle.evaluate(el => el === document.activeElement), false)
  await render({ value: '' })
  await page.keyboard.press('Tab')
  assert.equal(await toggle.evaluate(el => el === document.activeElement), true)
  await page.evaluate(() => editing.render({ value: '', disabled: true }))
  assert.equal(await toggle.evaluate(el => el === document.activeElement), false)
  assert.deepEqual(await page.evaluate(() => editing.sent), [])
  await page.evaluate(() => { editing.dom.dispose(); editing.host.remove(); delete window.editing })
}

/** Recompile the same field when a button or keyboard command changes visibility. */
async function checkPasswordVisibility(page) {
  await page.evaluate(async () => {
    const { createDomSurface } = await import('/dist/web/surface.js')
    const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const { Box, Button, TextField } = await import('/dist/jsx/index.js')
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:50px;z-index:999;background:white'
    document.body.append(host)
    const test = window.passwordTest = { host, value: 'é🔐字', submits: [] }
    test.dom = createDomSurface({
      container: host,
      onIntent({ action, metadata }) {
        if (action === 'toggle') test.show(!test.visible)
        if (action === 'key' && metadata.key === 'Escape') test.show(false)
        if (action === 'edit') test.show(test.visible, metadata.value)
        if (action === 'submit') test.submits.push(metadata.value)
      },
    })
    test.show = (visible, value = test.value) => {
      Object.assign(test, { visible, value })
      test.dom.update(compileQuiTsxProjection(Box({ width: 300, height: 50, children: [
        TextField({ id: 'pass', type: 'password', passwordVisible: visible, value, placeholder: 'Password',
          onChange: 'edit', onSubmit: 'submit', onKeyDown: 'key', x: 8, y: 8, width: 160, height: 30 }),
        Button({ id: 'toggle', onClick: 'toggle', children: visible ? 'Hide' : 'Show',
          x: 174, y: 8, width: 100, height: 30 }),
      ] })).root)
    }
    test.show()
    test.original = host.querySelector('input')
  })
  const input = page.locator('[data-qui-id="pass"]')
  const selection = () => input.evaluate(el => [
    el === passwordTest.original, el === document.activeElement, el.type, el.value,
    el.selectionStart, el.selectionEnd, el.selectionDirection,
  ])
  assert.equal(await input.getAttribute('type'), 'password')
  assert.equal(await input.evaluate(el => el.outerHTML.includes(el.value)), false)
  await input.focus()
  await input.evaluate(el => el.setSelectionRange(1, 3, 'backward'))
  for (const visible of [true, false]) {
    await page.evaluate(show => passwordTest.show(show), visible)
    assert.deepEqual(await selection(), [true, true, visible ? 'text' : 'password', 'é🔐字', 1, 3, 'backward'])
  }
  await page.keyboard.insertText('中')
  await page.keyboard.press('Enter')
  assert.deepEqual(await page.evaluate(() => passwordTest.submits), ['é中字'])
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space')
  assert.equal(await input.getAttribute('type'), 'text')
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Escape')
  assert.equal(await input.getAttribute('type'), 'password')
  assert.equal(await input.inputValue(), 'é中字')

  // Switching the native input type mid-composition discards the browser's
  // replacement range, so a later commit would duplicate the preedit text.
  if (page.context().browser()?.browserType().name() === 'chromium') {
    const client = await page.context().newCDPSession(page)
    try {
      for (const visible of [true, false]) {
        await page.evaluate(show => passwordTest.show(show, 'é🔐字'), !visible)
        await input.evaluate(el => el.setSelectionRange(1, 3))
        await client.send('Input.imeSetComposition', { text: '你好', selectionStart: 1, selectionEnd: 1 })
        await page.evaluate(show => passwordTest.show(show), visible)
        if (!visible)
          assert.equal(await input.evaluate(el => getComputedStyle(el).webkitTextSecurity), 'disc')
        await client.send('Input.insertText', { text: '中国' })
        assert.deepEqual((await selection()).slice(0, 6), [true, true, visible ? 'text' : 'password', 'é中国字', 3, 3])
        assert.equal(await page.evaluate(() => passwordTest.value), 'é中国字')
      }
    }
    finally { await client.detach() }
  }
  // A browser without the temporary CSS mask must switch to a real password
  // input straight away, even during a composition.
  await input.evaluate((el) => {
    passwordTest.show(true)
    el.dispatchEvent(new CompositionEvent('compositionstart'))
    const supports = CSS.supports
    try {
      CSS.supports = () => false
      passwordTest.show(false)
    }
    finally { CSS.supports = supports }
  })
  assert.equal(await input.getAttribute('type'), 'password')
  await input.evaluate(el => el.dispatchEvent(new CompositionEvent('compositionend')))
  await page.evaluate(() => { passwordTest.dom.dispose(); passwordTest.host.remove(); delete window.passwordTest })
}

/** A pointer can focus a control without showing its keyboard treatment. */
async function checkControlFocus(page) {
  await page.evaluate(async () => {
    const { createDomSurface } = await import('/dist/web/surface.js')
    const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const { Box, Button, Dialog, Panel, Slider } = await import('/dist/jsx/index.js')
    const host = document.createElement('div')
    host.id = 'rings'
    host.style.cssText = 'position:fixed;left:0;top:0;width:400px;height:150px;z-index:999;background:white'
    document.body.append(host)
    const test = window.rings = { host, sent: [] }
    test.dom = createDomSurface({ container: host, onIntent: ({ action }) => test.sent.push(action) })
    const style = { width: 180, height: 24, color: '#123', backgroundColor: '#eee' }
    test.show = (covered, value = 10) => test.dom.update(compileQuiTsxProjection(Box({ width: 400, height: 150, children: [
      Button({ id: 'hover', x: 8, y: 8, onClick: 'button', children: 'Button',
        style: { ...style, ':hover': { backgroundColor: '#ddd' } } }),
      Slider({ id: 'level', x: 8, y: 48, value, onChange: 'level', onCommit: 'save', parts: { thumb: 'knob' }, style, children: [
        Box({ id: 'track', style: { position: 'absolute', top: 8, width: 180, height: 8, backgroundColor: '#aae' } }),
        Box({ id: 'knob', style: { position: 'absolute', left: 10, top: 4, width: 16, height: 16, backgroundColor: '#307' } }),
      ] }),
      Slider({ id: 'bare', x: 8, y: 88, value: 40, onChange: 'bare', style: { ...style, zIndex: 0 } }),
      Button({ id: 'custom', x: 200, y: 8, onClick: 'custom', children: 'Custom',
        style: { ...style, ':focus-visible': { backgroundColor: '#cfc' } } }),
      covered === true && Panel({ id: 'cover', x: 0, y: 40, onClick: 'cover', style: { width: 200, height: 84, backgroundColor: '#ccd', zIndex: 1 } }),
      covered === 'dialog' && Dialog({ id: 'dialog', stage: { width: 400, height: 150 }, width: 300, height: 120, onDismiss: 'close' }),
      covered === 'manual' && Box({ id: 'scope', modal: true, x: 300, y: 8, width: 40, height: 40 }),
    ] })).root)
    test.show(false)
  })
  const item = id => page.locator(`#rings [data-qui-id="${id}"]`)
  const outline = id => item(id).evaluate(el => getComputedStyle(el).outlineStyle)
  await item('hover').click()
  assert.equal(await outline('hover'), 'none')
  await page.keyboard.press('x')
  assert.equal(await outline('hover'), 'solid')
  await page.keyboard.press('Tab')
  assert.equal(await outline('knob'), 'solid')
  await page.evaluate(() => rings.show(false))
  assert.equal(await outline('knob'), 'solid')
  await page.keyboard.press('Tab')
  assert.equal(await outline('knob'), 'none')
  assert.deepEqual(await item('bare').evaluate((input) => {
    const s = getComputedStyle(input.parentElement)
    return [input.matches(':focus-visible'), s.outlineStyle, s.opacity, s.zIndex]
  }), [true, 'solid', '1', '0'])
  await item('custom').click()
  assert.equal(await outline('custom'), 'none')
  await page.keyboard.press('x')
  assert.equal(await item('custom').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(204, 255, 204)')
  assert.equal(await outline('custom'), 'none')
  // The transparent input covers its own thumb and track, but not a later panel.
  const hits = () => page.evaluate(() => [[26, 60], [98, 60], [98, 100]].map(([x, y]) => document.elementFromPoint(x, y)?.dataset.quiId))
  assert.deepEqual(await hits(), ['level', 'level', 'bare'])
  await page.mouse.click(98, 60)
  assert.equal(await outline('knob'), 'none')
  await page.evaluate(() => { rings.show(true); rings.sent.length = 0 })
  assert.deepEqual(await hits(), ['cover', 'cover', 'cover'])
  await page.mouse.click(98, 60)
  assert.deepEqual(await page.evaluate(() => rings.sent), ['cover'])
  // A dialog interrupts an already captured drag, even if it closes before release.
  for (const close of [false, true]) {
    await page.evaluate(() => { rings.show(false); rings.sent.length = 0 })
    await page.mouse.down()
    assert.deepEqual(await page.evaluate(() => rings.sent.splice(0)), ['level'])
    await page.evaluate((close) => {
      rings.show('dialog', 50)
      if (close) rings.show(false, 50)
    }, close)
    await page.mouse.move(152, 60)
    await page.mouse.up()
    assert.deepEqual(await page.evaluate(() => rings.sent), [])
    assert.equal(await item('level').inputValue(), '50')
    await page.mouse.move(98, 60)
  }
  // A manual focus scope without a backdrop still allows a new pointer gesture.
  await page.evaluate(() => rings.show('manual'))
  await page.mouse.down()
  await page.evaluate(() => rings.show('manual', 50))
  await page.mouse.move(152, 60)
  await page.mouse.up()
  assert.deepEqual(await page.evaluate(() => rings.sent), ['level', 'level', 'save'])
  assert.equal(await item('level').inputValue(), '80')
  await page.evaluate(() => { rings.dom.dispose(); rings.host.remove(); delete window.rings })
}

/** The selected value supplies type, while the select owns the box and native list. */
async function checkSelectInteractions(page) {
  await page.evaluate(async () => {
    const { createDomSurface } = await import('/dist/web/surface.js')
    const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const { Box, Select, Text } = await import('/dist/jsx/index.js')
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;left:0;top:0;z-index:999'
    const before = document.createElement('button'), after = document.createElement('button')
    document.body.append(before, host, after)
    const test = window.pickTest = { host, before, after, sent: [] }
    test.dom = createDomSurface({ container: host, onIntent: ({ action }) => test.sent.push(action) })
    const picker = (disabled, plain = false) => Select({
      id: 'pick', ariaLabel: 'Order', disabled, selectedIndex: 0,
      options: [{ label: 'Long value that reaches the native arrow', intent: 'long' }, { label: 'Two', intent: 'two' }],
      style: plain ? {
        width: 40, height: 24, boxSizing: 'border-box', fontSize: 13, padding: '0 3px',
        ':focus-visible': { fontSize: 15, color: '#2266bb' },
      } : {
        width: 160, height: 36, borderRadius: 10, backgroundColor: '#eee', cursor: 'move',
        ':hover': { cursor: 'grab' }, ':focus-visible': { cursor: 'pointer', backgroundColor: '#abc' },
        ':disabled': { cursor: 'not-allowed', opacity: 0.4 },
      },
      children: plain ? undefined : [
        Text({ id: 'select-value', children: 'Value', style: {
          width: 90, height: 36, fontSize: 14, fontWeight: 600, color: '#222',
          cursor: 'text', backgroundColor: '#f00', opacity: 0.2, scale: 1.2, borderRadius: 0,
        } }),
        Text({ id: 'select-chevron', children: '▾' }),
      ],
    })
    test.show = (disabled, plain = false) => {
      const root = compileQuiTsxProjection(picker(disabled, plain)).root
      test.dom.update(root)
      return root.children?.map(child => child.text)
    }
    test.nested = () => test.dom.update(compileQuiTsxProjection(Box({
      id: 'row', onClick: 'row-click', onKeyDown: 'row-key', style: { width: 200, height: 48 },
      children: [picker(false, true)],
    })).root)
    test.show(false)
    before.focus()
  })
  const pick = page.getByRole('combobox', { name: 'Order' })
  const state = () => pick.evaluate((el) => {
    const s = getComputedStyle(el)
    return [el.value, s.cursor, s.backgroundColor, s.opacity, s.borderRadius, s.scale]
  })
  await page.mouse.move(300, 100)
  assert.deepEqual(await state(), ['0', 'move', 'rgb(238, 238, 238)', '1', '10px', 'none'])
  assert.deepEqual(await pick.evaluate((el) => {
    const s = getComputedStyle(el)
    return [el.tagName, el.options.length, s.appearance, s.fontWeight, s.fontSize, s.textOverflow]
  }), ['SELECT', 2, 'auto', '600', '14px', 'ellipsis'])
  await pick.hover()
  assert.equal((await state())[1], 'grab')
  await page.keyboard.press('Tab')
  assert.deepEqual(await state(), ['0', 'pointer', 'rgb(170, 187, 204)', '1', '10px', 'none'])
  await page.keyboard.press('t')
  assert.equal(await pick.getByRole('option', { name: 'Two', selected: true }).count(), 1)
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(() => document.activeElement === pickTest.after), true)
  // Repainting for blur, hover or focus cannot rewind a choice before the next surface.
  assert.equal(await pick.inputValue(), '1')
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Space')
  assert.equal(await pick.evaluate(el => el.matches(':open')), true)
  await pick.blur()
  await pick.click()
  assert.equal(await pick.evaluate(el => el.matches(':open')), true)
  await pick.blur()
  await pick.selectOption('0')
  await pick.selectOption('0')
  assert.deepEqual(await page.evaluate(() => pickTest.sent), ['two', 'long'])
  await page.evaluate(() => { pickTest.show(true); pickTest.before.focus() })
  assert.equal(await pick.isDisabled(), true)
  assert.deepEqual(await state(), ['0', 'not-allowed', 'rgb(238, 238, 238)', '0.4', '10px', 'none'])
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(() => document.activeElement === pickTest.after), true)
  assert.deepEqual(await page.evaluate(() => pickTest.show(false, true)), ['Long value that reaches the native arrow', '▾'])
  assert.deepEqual(await pick.evaluate((el) => {
    const s = getComputedStyle(el)
    return [el.offsetWidth, s.paddingLeft, s.paddingRight, s.fontSize, s.color !== s.backgroundColor,
      s.appearance, [...el.children].map(child => child.tagName)]
  }), [40, '3px', '3px', '13px', true, 'auto', ['OPTION', 'OPTION']])
  await page.keyboard.press('Shift+Tab')
  assert.deepEqual(await pick.evaluate(el => [getComputedStyle(el).fontSize, getComputedStyle(el).color]), ['15px', 'rgb(34, 102, 187)'])
  // A select owns the click. Its unbound keys still reach a listening ancestor.
  await page.evaluate(() => { pickTest.sent.length = 0; pickTest.nested() })
  await pick.click()
  assert.equal(await pick.evaluate(el => el.matches(':open')), true)
  await pick.blur()
  await pick.focus()
  await page.keyboard.press('t')
  assert.deepEqual(await page.evaluate(() => pickTest.sent), ['row-key', 'two'])
  await page.evaluate(() => {
    const { dom, host, before, after } = pickTest
    dom.dispose()
    for (const element of [host, before, after]) element.remove()
    delete window.pickTest
  })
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
