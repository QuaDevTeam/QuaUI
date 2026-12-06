import assert from 'node:assert/strict'

export async function checkComponentLifetime(page) {
  const result = await page.evaluate(async () => {
    const { createDomSurface } = await import('/dist/web/surface.js')
    const frame = document.body.appendChild(document.createElement('iframe'))
    const other = frame.contentDocument
    const main = document.body.appendChild(document.createElement('section'))
    const log = []
    const surfaces = [main, other.body].map((container, index) => createDomSurface({
      container, onIntent: intent => log.push([index, intent.metadata.phase]),
    }))
    const node = (id, kind, extra = {}) => ({
      id, kind, visible: true, bounds: { x: 0, y: 0, width: 40, height: 18 }, ...extra,
    })
    const hook = { event: 'ui/intent', action: 'record' }
    const item = node('move', 'Button', { text: 'Keep focus', intent: { event: 'ui/intent', action: 'open' }, lifecycle: { mount: hook, unmount: hook } })
    const tree = move => node('root', 'Box', { children: [
      node('left', 'Box', { children: move ? [] : [item] }), node('right', 'Box', { children: move ? [item] : [] }),
    ] })
    try {
      surfaces.forEach(surface => surface.update(tree(false)))
      const button = other.querySelector('button')
      button.focus()
      surfaces[1].update(tree(true))
      const retained = other.activeElement === button && other.querySelector('button') === button
      Object.defineProperty(other.querySelector('[data-qui-id="left"]'), 'moveBefore', { value: undefined })
      surfaces[1].update(tree(false))
      const fallback = other.activeElement === button
      surfaces[0].dispose()
      const isolated = other.body.contains(button) && button.ownerDocument === other
      surfaces[1].dispose()
      return { retained, fallback, isolated, log }
    }
    finally {
      surfaces.forEach(surface => surface.dispose())
      frame.remove()
      main.remove()
    }
  })
  assert.deepEqual(result, { retained: true, fallback: true, isolated: true, log: [[0, 'mount'], [1, 'mount'], [0, 'unmount'], [1, 'unmount']] })
}
