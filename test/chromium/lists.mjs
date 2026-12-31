import assert from 'node:assert/strict'

export async function checkLists(page) {
  await page.evaluate(async () => {
    const { Button, List, ListItem, VirtualList } = await import('/dist/jsx/index.js')
    const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const { createDomSurface } = await import('/dist/web/surface.js')
    const host = document.createElement('div')
    host.id = 'lists'
    host.style.cssText = 'position:fixed;inset:0;z-index:150'
    document.body.append(host)
    const log = []
    let count = 10000
    const surface = createDomSurface({
      container: host,
      onIntent({ action, metadata }) {
        if (action === 'scroll') render(metadata.scrollY)
        else log.push(action)
      },
    })
    function render(scrollY, size = count) {
      count = size
      const list = VirtualList({
        id: 'feed', ariaLabel: 'Files', width: 180, height: 60, itemCount: count,
        itemHeight: 20, scrollY, onScroll: 'scroll', overscan: 1,
        renderItem: i => ListItem({ id: 'item-' + i, style: { paddingLeft: 8 }, children:
          Button({ id: 'open-' + i, onClick: 'select-' + i, width: 100, height: 20, children: 'File ' + i }) }),
      })
      surface.update(compileQuiTsxProjection(list).root)
    }
    function plain() {
      surface.update(compileQuiTsxProjection(List({ id: 'feed', width: 180, height: 60, children: [
        ListItem({ id: 'item-0', children: Button({ id: 'open-0', onClick: 'open', children: 'File' }) }),
        ListItem({ children: 'Summary', height: 50 }),
      ] })).root)
    }
    render(0)
    window.lists = { host, surface, render, log, plain }
  })
  const host = page.locator('#lists')
  const view = host.getByRole('list', { name: 'Files' })
  const at = () => page.evaluate(() => document.activeElement.dataset.quiId)
  const metrics = () => view.evaluate(e => [e.clientHeight, e.scrollHeight, e.scrollTop])
  const node = id => host.locator(`[data-qui-id="${id}"]`)
  assert.deepEqual(await metrics(), [60, 200000, 0])
  assert.equal(await view.getByRole('listitem').count(), 4)
  await view.focus()
  await page.keyboard.press('Tab')
  assert.equal(await at(), 'open-0')
  await page.keyboard.press('Enter')
  assert.deepEqual(await page.evaluate(() => lists.log.splice(0)), ['select-0'])
  // Scroll through a row boundary, retaining focus on an overlapping row.
  await node('open-2').focus()
  await view.hover()
  await page.mouse.wheel(0, 40)
  await node('open-5').waitFor({ state: 'attached' })
  assert.deepEqual(await metrics(), [60, 200000, 40])
  assert.equal(await at(), 'open-2')
  // Unmount a focused item by scrolling far enough to replace the whole window.
  await page.mouse.wheel(0, 1960)
  await node('open-100').waitFor({ state: 'attached' })
  assert.deepEqual(await metrics(), [60, 200000, 2000])
  assert.equal(await at(), 'feed')
  assert.equal(await node('item-100').getAttribute('aria-posinset'), '101')
  assert.equal(await node('item-100').getAttribute('aria-setsize'), '10000')
  assert.equal(await view.getByRole('listitem').count(), 5)
  await page.mouse.click(22, 10)
  assert.deepEqual(await page.evaluate(() => lists.log.splice(0)), ['select-100'])
  await page.evaluate(() => lists.render(300000))
  assert.deepEqual(await metrics(), [60, 200000, 199940])
  await page.mouse.click(22, 51)
  assert.deepEqual(await page.evaluate(() => lists.log.splice(0)), ['select-9999'])
  await page.evaluate(() => lists.render(300000, 2))
  assert.deepEqual(await metrics(), [60, 60, 0])
  assert.equal(await node('item-0').getAttribute('aria-setsize'), '2')
  await page.evaluate(() => lists.plain())
  assert.equal(await host.getByRole('listitem').count(), 2)
  assert.equal(await node('item-0').getAttribute('aria-setsize'), null)
  assert.equal(await node('item-0').getAttribute('aria-posinset'), null)
  await page.evaluate(() => { lists.surface.dispose(); lists.host.remove(); delete window.lists })
}
