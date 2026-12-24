/** @jsxImportSource @quajs/quaui */
// Layout queries over a TSX-compiled surface. The fixture records the answers;
// native/tests/query.rs requires the Rust functions to give the same ones.
// Regenerate with UPDATE_QUERY_FIXTURE=1 after an intentional change.
import { readFileSync, writeFileSync } from 'node:fs'
import { Box, Button, Column, Row, Scroll } from '@quajs/quaui'
import { compileQuiTsxProjection, nativeUiClientRect, nativeUiLayoutChanges, nativeUiLocalPoint, nativeUiNodeAt, nativeUiPaintOrder, nativeUiPointerTarget, nativeUiScrollAt, nativeUiScrollIntoView, nativeUiScrollMetrics, nativeUiSurfaceNode } from '@quajs/quaui/runtime'
import { expect, it } from 'vitest'

function scene(version: 1 | 2) {
  const rows = version === 1 ? 20 : 18
  return <Column id="root" style={{ width: 400, height: 300, padding: 10, gap: 10 }}>
    <Row id="header" style={{ width: 380, height: 40, gap: 8 }}>
      <Button id="a" style={{ width: version === 1 ? 100 : 120, height: 40 }}>A</Button>
      <Button id="b" style={{ width: 100, height: 40 }}>B</Button>
    </Row>
    <Scroll id="list" scrollY={30} style={{ width: 380, height: 150, boxSizing: 'border-box', borderWidth: 2, borderStyle: 'solid' }}>
      <Column id="rows" style={{ position: 'absolute', left: 0, top: 0, width: 376, height: rows * 30 }}>
        {Array.from({ length: rows }, (_, i) => <Row key={i} style={{ width: 376, height: 30 }}>
          <Box id={`cell-${i}`} style={{ width: 50, height: 20 }} />
        </Row>)}
      </Column>
      <Scroll id="inner" scrollY={10} style={{ position: 'absolute', left: 200, top: 100, width: 100, height: 60 }}>
        <Column style={{ position: 'absolute', left: 0, top: 0, width: 100, height: 200, gap: 20 }}>
          <Box id="first" style={{ width: 100, height: 20 }} />
          <Box id="deep" style={{ width: 100, height: 20 }} />
          <Box id="deeper" style={{ width: 100, height: 20 }} />
        </Column>
      </Scroll>
    </Scroll>
    <Column id="overlay" onClick="overlay" style={{ width: 380, height: 60 }}>
      <Box id="under" style={{ position: 'absolute', left: 0, top: 0, width: 100, height: 50, zIndex: 1 }} />
      <Box id="over" style={{ position: 'absolute', left: 50, top: 10, width: 100, height: 50 }} />
      <Scroll id="padded" scrollY={20} style={{ position: 'absolute', left: 160, top: 0, width: 30, height: 60, scrollPadding: '12px 0 4px', scrollPaddingLeft: 5 }}>
        <Box id="padded-top" style={{ height: 25 }} />
        <Box id="padded-row" style={{ height: 20 }} />
        <Box id="padded-rest" style={{ width: 80, height: 100 }} />
      </Scroll>
      <Box id="faded" style={{ position: 'absolute', left: 200, top: 0, width: 60, height: 40, opacity: 0.5 }} />
      <Box id="zoomed" style={{ position: 'absolute', left: 280, top: 0, width: 40, height: 30, scale: '2 1.5', transformOrigin: 'left top', overflow: 'hidden' }}>
        <Scroll id="zoomed-list" scrollY={8} style={{ position: 'absolute', left: 5, top: 4, width: 20, height: 20, boxSizing: 'border-box', borderWidth: 1, borderStyle: 'solid', scale: 0.5, transformOrigin: 'left top' }}>
          <Box id="zoomed-row" style={{ position: 'absolute', left: 2, top: 12, width: 10, height: 10 }} />
          <Box id="zoomed-tall" style={{ position: 'absolute', left: 0, top: 30, width: 10, height: 10, scale: 2, transformOrigin: 'left top' }} />
        </Scroll>
      </Box>
      <Box id="turned" style={{ position: 'absolute', left: 320, top: 20, width: 60, height: 20, rotate: '90deg', transformOrigin: 'left top' }}>
        <Box id="turned-end" style={{ position: 'absolute', left: 40, top: 0, width: 20, height: 20 }} />
        <Box id="tilted" style={{ position: 'absolute', left: 0, top: 0, width: 20, height: 10, rotate: '30deg', scale: 2 }} />
      </Box>
    </Column>
  </Column>
}

it('keeps document-order spans across zero-level contexts and hidden subtrees', () => {
  const root = compileQuiTsxProjection(<Box id="root">
    <Box id="context" style={{ zIndex: 0 }}>
      <Box id="hidden" show={false}><Box id="invisible" /></Box>
      <Box id="faded" style={{ opacity: 0.5 }}><Box id="leaf" /></Box>
    </Box>
    <Box id="sibling" />
  </Box>).root!
  const spans = () => [...nativeUiPaintOrder(root)].map(([node, span]) => [node.id, span.start, span.last])
  const expected = [['root', 0, 4], ['context', 1, 3], ['faded', 2, 3], ['leaf', 3, 3], ['sibling', 4, 4]]
  expect(spans()).toEqual(expected)
  // The root's own stack level does not affect ordering within it.
  root.zIndex = 3
  expect(spans()).toEqual(expected)
})

it('answers layout queries the same way as the Rust surface API', () => {
  const surface = JSON.parse(JSON.stringify(compileQuiTsxProjection(scene(1))))
  const next = JSON.parse(JSON.stringify(compileQuiTsxProjection(scene(2))))
  const ids = ['a', 'cell-0', 'cell-5', 'deep', 'under', 'zoomed', 'zoomed-list', 'zoomed-row', 'zoomed-tall', 'turned', 'turned-end', 'tilted', 'missing']
  const spans = nativeUiPaintOrder(surface.root)
  const rank = (id: string) => spans.get(nativeUiSurfaceNode(surface, id)!)?.start
  const answers = {
    clientRect: Object.fromEntries(ids.map(id => [id, nativeUiClientRect(surface, id) ?? null])),
    scrollMetrics: Object.fromEntries(['list', 'inner', 'zoomed-list', 'rows'].map(id => [id, nativeUiScrollMetrics(surface, id) ?? null])),
    scrollIntoView: ([['list', 'Row:12', 'start'], ['list', 'Row:12', 'center'], ['list', 'Row:12', 'end'], ['list', 'Row:12', 'nearest'],
      ['list', 'cell-2', 'nearest'], ['list', 'Row:0', 'nearest'], ['list', 'Row:19', 'start'], ['list', 'deep', 'start'],
      ['inner', 'deeper', 'nearest'], ['inner', 'first', 'end'], ['zoomed-list', 'zoomed-tall', 'end'], ['zoomed-list', 'zoomed-row', 'start'], ['list', 'list', 'start'], ['a', 'b', 'start'],
      ['padded', 'padded-row', 'start'], ['padded', 'padded-row', 'nearest'], ['padded', 'padded-row', 'end'], ['padded', 'padded-row', 'center'], ['padded', 'padded-top', 'nearest']] as const)
      .map(([scroll, target, how]) => ({ scroll, target, how, offset: nativeUiScrollIntoView(surface, scroll, target, how) ?? null })),
    nodeAt: [[15, 15], [205, 15], [20, 82], [20, 64], [215, 165], [215, 140], [60, 230], [120, 245], [220, 230], [390, 290], [-5, 5], [305, 232], [310, 238], [368, 260], [306, 240],
      [322, 281], [340, 281], [322, 301], [325, 250], [316, 264], [337, 266]]
      .map(([x, y]) => ({ x, y, id: nativeUiNodeAt(surface, x!, y!)?.id ?? null })),
    pointerTarget: ([[15, 15], [205, 15], [20, 82], [215, 165], [60, 230], [390, 290], [322, 281], [60, 230, 'overlay'], [15, 15, 'a']] as const)
      .map(([x, y, skip]) => ({ x, y, skip: skip ?? null, id: nativeUiPointerTarget(surface, x, y, id => id === skip)?.id ?? null })),
    scrollAt: [[15, 15], [20, 82], [215, 165], [215, 230], [305, 232], [294, 236], [310, 238]]
      .map(([x, y]) => ({ x, y, id: nativeUiScrollAt(surface, x!, y!)?.id ?? null })),
    localPoint: ([['a', 15, 15], ['cell-5', 20, 182], ['deep', 230, 180], ['zoomed-row', 310, 238], ['turned', 325, 250], ['tilted', 325, 250], ['missing', 0, 0]] as const)
      .map(([id, x, y]) => ({ id, x, y, point: nativeUiLocalPoint(surface, id, x, y) ?? null })),
    paintRanks: Object.fromEntries(['root', 'list', 'inner', 'deep', 'overlay', 'under', 'over', 'faded'].map(id => [id, rank(id)])),
    layoutChanges: nativeUiLayoutChanges(next, surface),
  }
  const file = new URL('./fixtures/query.json', import.meta.url)
  if (process.env.UPDATE_QUERY_FIXTURE)
    writeFileSync(file, `${JSON.stringify({ surface, next, answers }, null, 1)}\n`)
  expect({ surface, next, answers }).toEqual(JSON.parse(readFileSync(file, 'utf8')))
})
