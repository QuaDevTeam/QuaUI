import assert from 'node:assert/strict'

/** Controls share activation and choice behavior, including with custom content. */
export async function checkComponentApi(page) {
  await page.evaluate(async () => {
    const { Button, Column, Label, Panel, Row, Select, Slider, Switch, TextField } = await import('/dist/jsx/index.js')
    const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const { createDomSurface } = await import('/dist/web/surface.js')
    const host = document.createElement('div')
    host.id = 'components'
    host.style.cssText = 'position:fixed;inset:0;z-index:150'
    document.body.append(host)
    const log = []
    const surface = createDomSurface({
      container: host,
      onIntent: ({ action, metadata }) => log.push([action, metadata?.selectedIndex ?? null]),
    })
    const size = { width: 120, height: 24 }
    const decoration = () => Panel({ ...size, style: { backgroundColor: '#eeeeee' } })
    const choice = { ...size, selectedIndex: 0, options: ['Small', 'Large'] }
    function render(disabled = false) {
      const root = Column({ width: 120, height: 192, children: [
        Button({ ...size, id: 'save', onClick: 'save', children: Row({ ...size, children: decoration() }) }),
        Row({ ...size, id: 'row', disabled, onClick: 'open', children: decoration() }),
        Row({ ...size, id: 'outer', onClick: 'outer', children: Panel({ ...size, id: 'inner', onClick: 'inner' }) }),
        Label({ ...size, id: 'caption', for: 'name', children: decoration() }),
        TextField({ ...size, id: 'name', value: '' }),
        Switch({ ...choice, id: 'switch', onChange: 'switch', children: decoration() }),
        Select({ ...choice, id: 'size', onChange: 'size' }),
        Slider({ ...choice, id: 'step', onChange: 'step', children: decoration() }),
      ] })
      surface.update(compileQuiTsxProjection(root).root)
    }
    render()
    window.components = { host, surface, render, log }
  })
  const node = id => page.locator(`#components [data-qui-id="${id}"]`)
  const at = () => page.evaluate(() => document.activeElement.dataset.quiId)
  const log = () => page.evaluate(() => components.log.splice(0))
  await node('save').click()
  await node('row').click()
  assert.equal(await node('row').evaluate(el => getComputedStyle(el).cursor), 'pointer')
  await node('row').press('Enter')
  await node('inner').click()
  assert.deepEqual(await log(), [['save', null], ['open', null], ['open', null], ['inner', null]])
  await node('caption').click()
  assert.equal(await at(), 'name')
  await page.keyboard.press('Tab')
  assert.equal(await at(), 'switch')
  await page.keyboard.press('Space')
  await node('switch').click()
  await node('size').selectOption('1')
  await node('step').press('ArrowRight')
  assert.deepEqual(await log(), [['switch', 1], ['switch', 1], ['size', 1], ['step', 1]])
  await page.evaluate(() => components.render(true))
  await node('save').focus()
  await page.keyboard.press('Tab')
  assert.equal(await at(), 'outer')
  await page.evaluate(() => {
    components.surface.dispose()
    components.host.remove()
    delete window.components
  })
}
