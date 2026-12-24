import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const cases = JSON.parse(await readFile(new URL('../fixtures/sticky.json', import.meta.url), 'utf8'))

const box = (id, css) => `<div id="${id}" style="${css}"></div>`
const row = (id, cells, css = '') => `<div id="${id}" class="tr" style="${css}">${cells}</div>`
/**
 * The trees of test/fixtures/sticky.tsx in ordinary HTML and CSS. QuaUI paints
 * siblings of one level in document order, as CSS does positioned ones, so the
 * boxes after a sticky one with `z-index: 0` are `relative` here, and the
 * sticky ones above those say `z-index: 1` as the compiler does.
 */
const references = {
  sections: `<div id="scroll" class="s" style="width:200px;height:100px;padding:10px">${['a', 'b', 'c'].map(name =>
    `<div id="${name}" style="padding:5px;margin-bottom:6px">${box(`${name}-head`, 'height:20px;position:sticky;top:0;margin-bottom:4px')}${box(`${name}-body`, 'height:70px')}</div>`).join('')}</div>`,
  edges: `<div id="scroll" class="s" style="width:200px;height:100px;padding:8px">${box('before', 'height:60px')}${box('both', 'width:80px;height:30px;position:sticky;top:10%;bottom:12px;margin:7px 0 3px')}${box('after', 'height:200px')}${box('foot', 'height:24px;position:sticky;bottom:0')}</div>`,
  tall: `<div id="scroll" class="s" style="width:100px;height:60px">${box('before', 'height:20px')}${box('tall', 'width:40px;height:80px;position:sticky;top:5px;bottom:5px')}${box('after', 'height:150px')}</div>`,
  corner: `<div id="scroll" class="s" style="width:120px;height:90px;padding:6px"><div id="wide" style="width:400px;height:300px;padding:10px">${box('start', 'width:30px;height:20px;position:sticky;left:4px;top:2px')}${box('end', 'width:30px;height:20px;position:sticky;right:6px;margin-left:340px')}${box('none', 'width:30px;height:20px;position:sticky')}</div></div>`,
  grid: `<div id="scroll" class="s" style="width:160px;height:80px"><div id="grid" style="display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:3px;align-items:start">${box('side', 'height:20px;position:sticky;top:1px')}${box('one', 'height:90px')}${box('two', 'height:90px')}${box('three', 'height:90px')}</div></div>`,
  nested: `<div id="scroll" class="s" style="width:160px;height:120px"><div id="outer" style="position:sticky;top:10px;height:80px;z-index:0">${box('gap', 'height:15px')}${box('inner', 'height:20px;position:sticky;top:30px')}</div>
    <div id="panel" style="position:sticky;top:0;z-index:1"><div id="list" class="s" style="width:90px;height:40px">${box('list-head', 'height:10px;position:sticky;top:0')}${box('list-body', 'height:100px')}</div></div>${box('after', 'height:300px;position:relative')}</div>`,
  captured: `<div id="scroll" class="s" style="width:100px;height:60px"><div id="clip" style="overflow:hidden">${box('head', 'height:10px;position:sticky;top:0')}${box('body', 'height:200px')}</div></div>`,
  moved: `<div id="scroll" class="s" style="width:120px;height:80px">${box('head', 'width:60px;height:20px;position:sticky;top:6px;translate:5px 8px')}${box('foot', 'width:60px;height:20px;position:sticky;bottom:4px;transform:scale(1.5);transform-origin:0 0')}${box('body', 'height:200px')}</div>`,
  stacking: `<div id="page" style="position:relative;width:160px;height:100px"><div id="scroll" class="s" style="width:160px;height:100px;isolation:isolate">${box('head', 'height:20px;position:sticky;top:0;z-index:1')}${box('row', 'height:90px')}${box('low', 'height:20px;position:sticky;top:0;z-index:0')}${box('lifted', 'height:90px;position:relative;z-index:2')}${box('last', 'height:90px;position:relative')}</div>${box('dialog', 'position:absolute;left:10px;top:10px;width:60px;height:60px')}</div>`,
  table: `<div id="scroll" class="s" style="width:200px;height:100px;padding:4px"><div id="table" style="display:grid;grid-template-columns:60px minmax(80px,1fr) auto;column-gap:6px;row-gap:2px">${
    row('head', `<div id="h1" style="position:sticky;left:0">${box('h1-box', 'width:20px;height:10px')}</div><div id="h2">${box('h2-box', 'width:20px;height:10px')}</div><div id="h3">${box('h3-box', 'width:90px;height:10px')}</div>`, 'min-height:24px;position:sticky;top:0;z-index:1')}${
    [1, 2, 3, 4, 5].map(n => row(`r${n}`, `<div id="r${n}c1" style="position:sticky;left:0">${box(`r${n}-box`, `width:30px;height:${20 + n * 3}px`)}</div><div id="r${n}c2" style="align-self:end;height:10px"></div><div id="r${n}c3" style="padding:3px">${box(`r${n}-end`, 'width:70px;height:8px')}</div>`)).join('')}</div></div>`,
  spans: `<div id="table" style="display:grid;width:240px;padding:6px;grid-template-columns:40px 1fr auto;gap:4px">${
    row('r1', `<div id="a">${box('a-box', 'width:10px;height:12px')}</div><div id="b" style="grid-column:span 2">${box('b-box', 'width:90px;height:12px')}</div>`)}${
    row('r2', `<div id="c" style="grid-column:span 3">${box('c-box', 'width:20px;height:8px')}</div>`)}${
    row('empty', '', 'min-height:30px')}${row('r3', `<div id="d">${box('d-box', 'width:10px;height:12px')}</div>`, 'min-height:36px')}</div>`,
}

/** Sticky boxes and tables must be where CSS puts them, on the DOM backend and in the layout queries. */
export async function checkSticky(page) {
  await page.setViewportSize({ width: 900, height: 600 })
  const report = await page.evaluate(async ({ cases, references }) => {
    const { createDomSurface } = await import('/dist/web/surface.js')
    const host = document.createElement('section')
    host.innerHTML = `<style>
      #sticky-css, #sticky-dom { position: absolute; inset: 0; background: #fff; isolation: isolate; z-index: 1000; }
      #sticky-css .s { overflow: auto; scrollbar-width: none; }
      #sticky-css div { box-sizing: content-box; }
      #sticky-css .tr { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; }
      [data-qui-kind=Scroll] { scrollbar-width: none !important; }
    </style><div id="sticky-css"></div><div id="sticky-dom"></div>`
    document.body.append(host)
    const css = host.querySelector('#sticky-css'), dom = host.querySelector('#sticky-dom')
    const differences = []
    let compared = 0
    const near = (a, b) => a.every((value, index) => Math.abs(value - b[index]) < 0.02)
    const rect = (element) => {
      const { x, y, width, height } = element.getBoundingClientRect()
      return [x, y, width, height]
    }
    for (const [name, reference] of Object.entries(references)) {
      const { root, views } = cases[name]
      css.innerHTML = reference
      const surface = createDomSurface({ container: dom })
      surface.update(root)
      const find = id => dom.querySelector(`[data-qui-id="${id}"]`)
      for (const { scroll, rects, hits } of views) {
        const elements = [...css.querySelectorAll('[id]')]
        for (const [id, [x, y]] of Object.entries(scroll)) {
          for (const element of [css.querySelector(`#${id}`), find(id)]) element.scrollTo(x, y)
        }
        const at = `${name} ${JSON.stringify(scroll)}`
        for (const element of elements) {
          const expected = rect(element)
          compared++
          if (!near(expected, rects[element.id])) differences.push(`${at} query ${element.id}: ${rects[element.id]} instead of ${expected}`)
          if (!near(expected, rect(find(element.id)))) differences.push(`${at} DOM ${element.id}: ${rect(find(element.id))} instead of ${expected}`)
        }
        // Everything catches the pointer here, as in the reference.
        for (const element of dom.querySelectorAll('[data-qui-id]')) element.style.pointerEvents = 'auto'
        const probe = (layer, other, id) => {
          layer.style.visibility = 'visible'
          other.style.display = 'none'
          const found = []
          for (let y = 5; y < 130; y += 20) {
            for (let x = 5; x < 260; x += 20) {
              const element = document.elementFromPoint(x, y)
              found.push(layer.contains(element) && element !== layer ? id(element) : '')
            }
          }
          other.style.display = ''
          return found
        }
        const expected = probe(css, dom, element => element.id)
        const actual = probe(dom, css, element => element.dataset.quiId ?? `wrapper of ${element.dataset.quiSticky}`)
        expected.forEach((id, index) => {
          compared++
          const point = [5 + index % 13 * 20, 5 + Math.floor(index / 13) * 20]
          if (hits[index] !== id) differences.push(`${at} node at ${point}: ${hits[index]} instead of ${id}`)
          if (actual[index] !== id) differences.push(`${at} DOM at ${point}: ${actual[index]} instead of ${id}`)
        })
      }
      surface.dispose()
    }
    // Attributes, and an element that starts and stops sticking.
    const { Box, Scroll } = await import('/dist/jsx/index.js')
    const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const surface = createDomSurface({ container: dom, onIntent: ({ action }) => clicks.push(action) })
    const clicks = []
    surface.update(cases.table.root)
    const attributes = (id, ...names) => names.map(attribute => dom.querySelector(`[data-qui-id="${id}"]`).getAttribute(attribute))
    const table = [attributes('table', 'role', 'aria-label', 'aria-rowcount'), attributes('head', 'role'), attributes('h1', 'role', 'aria-sort'), attributes('r1', 'role', 'aria-rowindex'), attributes('r1c1', 'role')]
    dom.querySelector('[data-qui-id=scroll]').scrollTo(0, 30)
    // The header has no action of its own, and must not pass a click to the row under it.
    for (const [x, y] of [[100, 10], [100, 60], [20, 10]]) document.elementFromPoint(x, y).click()
    const toggle = (position, focus) => {
      surface.update(compileQuiTsxProjection(Scroll({ id: 'scroll', style: { width: 100, height: 50 }, children: [
        Box({ id: 'first', style: { height: 10 } }),
        Box({ id: 'head', onClick: 'head', style: { position, top: 0, height: 10 } }),
        Box({ id: 'body', style: { height: 200 } }),
      ] })).root)
      const element = dom.querySelector('[data-qui-id=head]')
      if (focus) element.focus()
      dom.querySelector('[data-qui-id=scroll]').scrollTo(0, 100)
      const { y } = element.getBoundingClientRect()
      dom.querySelector('[data-qui-id=scroll]').scrollTo(0, 0)
      return [y, document.activeElement === element, dom.querySelectorAll('[data-qui-sticky]').length]
    }
    const toggled = [toggle('relative', true), toggle('sticky'), toggle('sticky'), toggle('relative')]
    surface.update({ id: 'root', kind: 'Box', visible: true, bounds: { x: 0, y: 0, width: 1, height: 1 } })
    const left = dom.querySelectorAll('[data-qui-sticky]').length
    surface.dispose()
    host.remove()
    return { compared, differences, table, clicks, toggled, left }
  }, { cases, references })
  assert.deepEqual(report.differences.slice(0, 12), [], `${report.differences.length} of ${report.compared} differ`)
  assert.deepEqual(report.table, [['table', 'Files', '40'], ['row'], ['columnheader', 'ascending'], ['row', '2'], ['cell']])
  assert.deepEqual(report.clicks, ['open-3', 'sort'])
  assert.deepEqual(report.toggled, [[-90, true, 0], [0, true, 1], [0, true, 1], [-90, true, 0]])
  assert.equal(report.left, 0)
  return report.compared
}
