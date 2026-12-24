/** @jsxImportSource @quajs/quaui */
// Sticky boxes and tables. native/tests/sticky.rs builds the same trees and
// must resolve identical surfaces, rects and hits at every scroll offset;
// test/chromium/sticky.mjs compares them with independently written CSS.
import { action, Box, Button, Column, Grid, Scroll, Span, Table, TableCell, TableRow } from '../../src/jsx/index.js'
import type { QuiNode, UiStyle } from '../../src/jsx/types.js'
import { compileQuiTsxProjection, nativeUiClientRect, nativeUiNodeAt, nativeUiScrollMetrics } from '../../src/compiler/runtime.js'
import type { NativeUiSurfaceNodeProjection } from '../../src/compiler/runtime.js'

type Offsets = Record<string, [number, number]>
interface Case { tree: QuiNode, scroll?: Offsets[] }

const box = (id: string, width: number | undefined, height: number, style: UiStyle = {}) =>
  <Box id={id} style={{ ...(width === undefined ? {} : { width }), height, ...style }} />
const sticky = (style: UiStyle): UiStyle => ({ position: 'sticky', ...style })
const down = (id: string, ...offsets: number[]): Offsets[] => offsets.map(y => ({ [id]: [0, y] }))

export const cases: Record<string, Case> = {
  sections: {
    tree: (
      <Scroll id="scroll" style={{ width: 200, height: 100, padding: 10 }}>
        {['a', 'b', 'c'].map(name => (
          <Box key={name} id={name} style={{ padding: 5, marginBottom: 6 }}>
            {box(`${name}-head`, undefined, 20, sticky({ top: 0, marginBottom: 4 }))}
            {box(`${name}-body`, undefined, 70)}
          </Box>
        ))}
      </Scroll>
    ),
    scroll: down('scroll', 0, 4, 40, 85, 100, 130, 999),
  },
  edges: {
    tree: (
      <Scroll id="scroll" style={{ width: 200, height: 100, padding: 8 }}>
        {box('before', undefined, 60)}
        {box('both', 80, 30, sticky({ top: '10%', bottom: 12, marginTop: 7, marginBottom: 3 }))}
        {box('after', undefined, 200)}
        {box('foot', undefined, 24, sticky({ bottom: 0 }))}
      </Scroll>
    ),
    scroll: down('scroll', 0, 30, 70, 150, 999),
  },
  tall: {
    tree: (
      <Scroll id="scroll" style={{ width: 100, height: 60 }}>
        {box('before', undefined, 20)}
        {box('tall', 40, 80, sticky({ top: 5, bottom: 5 }))}
        {box('after', undefined, 150)}
      </Scroll>
    ),
    scroll: down('scroll', 0, 10, 60, 999),
  },
  corner: {
    tree: (
      <Scroll id="scroll" style={{ width: 120, height: 90, padding: 6 }}>
        <Box id="wide" style={{ width: 400, height: 300, padding: 10 }}>
          {box('start', 30, 20, sticky({ left: 4, top: 2 }))}
          {box('end', 30, 20, sticky({ right: 6, marginLeft: 340 }))}
          {box('none', 30, 20, { position: 'sticky' })}
        </Box>
      </Scroll>
    ),
    scroll: [[0, 0], [15, 0], [200, 40], [999, 999]].map(([x, y]) => ({ scroll: [x, y] })),
  },
  grid: {
    tree: (
      <Scroll id="scroll" style={{ width: 160, height: 80 }}>
        <Grid id="grid" columns={2} style={{ gap: 4, padding: 3, alignItems: 'start' }}>
          {box('side', undefined, 20, sticky({ top: 1 }))}
          {box('one', undefined, 90)}
          {box('two', undefined, 90)}
          {box('three', undefined, 90)}
        </Grid>
      </Scroll>
    ),
    scroll: down('scroll', 0, 50, 999),
  },
  nested: {
    tree: (
      <Scroll id="scroll" style={{ width: 160, height: 120 }}>
        <Box id="outer" style={sticky({ top: 10, height: 80, zIndex: 0 })}>
          {box('gap', undefined, 15)}
          {box('inner', undefined, 20, sticky({ top: 30 }))}
        </Box>
        <Box id="panel" style={sticky({ top: 0 })}>
          <Scroll id="list" style={{ width: 90, height: 40 }}>
            {box('list-head', undefined, 10, sticky({ top: 0 }))}
            {box('list-body', undefined, 100)}
          </Scroll>
        </Box>
        {box('after', undefined, 300)}
      </Scroll>
    ),
    scroll: [{ scroll: [0, 0] }, { scroll: [0, 15], list: [0, 20] }, { scroll: [0, 60], list: [0, 999] }, { scroll: [0, 999], list: [0, 5] }],
  },
  captured: {
    tree: (
      <Scroll id="scroll" style={{ width: 100, height: 60 }}>
        <Box id="clip" style={{ overflow: 'hidden' }}>
          {box('head', undefined, 10, sticky({ top: 0 }))}
          {box('body', undefined, 200)}
        </Box>
      </Scroll>
    ),
    scroll: down('scroll', 0, 50),
  },
  moved: {
    tree: (
      <Scroll id="scroll" style={{ width: 120, height: 80 }}>
        {box('head', 60, 20, sticky({ top: 6, translate: '5px 8px' }))}
        {box('foot', 60, 20, sticky({ bottom: 4, transform: 'scale(1.5)', transformOrigin: 'left top' }))}
        {box('body', undefined, 200)}
      </Scroll>
    ),
    scroll: down('scroll', 0, 30, 999),
  },
  stacking: {
    tree: (
      <Box id="page" style={{ width: 160, height: 100 }}>
        <Scroll id="scroll" style={{ width: 160, height: 100 }}>
          {box('head', undefined, 20, sticky({ top: 0 }))}
          {box('row', undefined, 90)}
          {box('low', undefined, 20, sticky({ top: 0, zIndex: 0 }))}
          {box('lifted', undefined, 90, { position: 'relative', zIndex: 2 })}
          {box('last', undefined, 90)}
        </Scroll>
        {box('dialog', 60, 60, { position: 'absolute', left: 10, top: 10 })}
      </Box>
    ),
    scroll: down('scroll', 0, 15, 110, 125, 999),
  },
  table: {
    tree: (
      <Scroll id="scroll" style={{ width: 200, height: 100, padding: 4 }}>
        <Table id="table" columns="60px minmax(80px, 1fr) auto" columnGap={6} rowGap={2} ariaRowCount={40} ariaLabel="Files">
          <TableRow id="head" header style={sticky({ top: 0, height: 24 })}>
            <TableCell id="h1" ariaSort="ascending" onClick="sort" style={sticky({ left: 0 })}>{box('h1-box', 20, 10)}</TableCell>
            <TableCell id="h2">{box('h2-box', 20, 10)}</TableCell>
            <TableCell id="h3">{box('h3-box', 90, 10)}</TableCell>
          </TableRow>
          {[1, 2, 3, 4, 5].map(row => (
            <TableRow key={row} id={`r${row}`} ariaRowIndex={row + 1} onClick={`open-${row}`}>
              <TableCell id={`r${row}c1`} style={sticky({ left: 0 })}>{box(`r${row}-box`, 30, 20 + row * 3)}</TableCell>
              <TableCell id={`r${row}c2`} style={{ alignSelf: 'end', height: 10 }} />
              <TableCell id={`r${row}c3`} style={{ padding: 3 }}>{box(`r${row}-end`, 70, 8)}</TableCell>
            </TableRow>
          ))}
        </Table>
      </Scroll>
    ),
    scroll: [[0, 0], [30, 20], [999, 60], [999, 999]].map(([x, y]) => ({ scroll: [x, y] })),
  },
  spans: {
    tree: (
      <Table id="table" columns="40px 1fr" gap={4} style={{ width: 240, padding: 6 }}>
        <TableRow id="r1"><TableCell id="a">{box('a-box', 10, 12)}</TableCell><TableCell id="b" colSpan={2}>{box('b-box', 90, 12)}</TableCell></TableRow>
        <TableRow id="gone" style={{ display: 'none' }}><TableCell id="gone-cell">{box('gone-box', 200, 50)}</TableCell></TableRow>
        <TableRow id="r2"><TableCell id="c" colSpan={3}>{box('c-box', 20, 8)}</TableCell></TableRow>
        <TableRow id="empty" style={{ height: 30 }} />
        <TableRow id="r3" style={{ minHeight: 26, padding: 5, backgroundImage: 'radial-gradient(circle, #ff0000, #0000ff)' }}><TableCell id="d">{box('d-box', 10, 12)}</TableCell></TableRow>
      </Table>
    ),
  },
  // Column handles cover the right edge of their cell, and stick with it.
  resize: {
    tree: (
      <Scroll id="scroll" style={{ width: 200, height: 60 }}>
        <Table id="table" columns="60px 1fr auto 90px 90px" columnGap={4}>
          <TableRow id="head" header style={sticky({ top: 0 })}>
            <TableCell id="name" ariaLabel="File name" onResize="resize" resize={{ min: 40, max: 90 }} style={sticky({ left: 3, height: 20 })}>{box('name-box', 20, 10)}</TableCell>
            <TableCell id="size" onResize={action('resize', { table: 'files' })} style={{ zIndex: 3 }}>{box('size-box', 70, 26)}</TableCell>
            <TableCell id="kind" disabled onResize="resize" resize={{ min: 10 }}>{box('kind-box', 30, 10)}</TableCell>
            <TableCell id="date" resize={{ min: 10 }}>{box('date-box', 30, 10)}</TableCell>
            <TableCell id="owner" show={false} onResize="resize" style={{ scale: 2 }}>{box('owner-box', 30, 10)}</TableCell>
          </TableRow>
          <TableRow id="gone" style={{ display: 'none' }}><TableCell id="gone-cell" onResize="resize">{box('gone-box', 20, 10)}</TableCell></TableRow>
          <TableRow id="row"><TableCell id="wide" colSpan={2}>{box('wide-box', 20, 100)}</TableCell></TableRow>
        </Table>
      </Scroll>
    ),
    scroll: [[0, 0], [100, 30], [999, 999]].map(([x, y]) => ({ scroll: [x, y] })),
  },
  // Sizes from the shared text estimate, so only the two compilers compare these.
  textTable: {
    tree: (
      <Column style={{ width: 300, fontSize: 16 }}>
        <Table gap={2}>
          <TableRow header><TableCell onResize="resize">Name</TableCell><TableCell>Size</TableCell></TableRow>
          <TableRow><TableCell>a rather <Span style={{ color: '#ff0000' }}>long</Span> file name that wraps</TableCell><TableCell style={{ padding: 4, textAlign: 'right' }}>{12}</TableCell></TableRow>
          <TableRow ariaSelected style={{ position: 'relative', left: 3, transform: 'translate(2px, 4px)' }}><TableCell colSpan={2}><Button>Open</Button></TableCell><TableCell role="gridcell">extra</TableCell></TableRow>
        </Table>
        <Table columns={2} id="equal"><TableRow><TableCell>one</TableCell><TableCell>two</TableCell><TableCell>three</TableCell></TableRow><TableRow /></Table>
        <Table />
      </Column>
    ),
  },
}

/** Every rect, and the node under each point of a 20px raster. */
function measure(root: NativeUiSurfaceNodeProjection, offsets: Offsets) {
  const surface = { root: structuredClone(root) }
  const rects: Record<string, number[]> = {}
  const nodes: NativeUiSurfaceNodeProjection[] = []
  const scroll: Offsets = {}
  const walk = (node: NativeUiSurfaceNodeProjection) => {
    nodes.push(node)
    if (offsets[node.id]) {
      const { maxScrollX, maxScrollY } = nativeUiScrollMetrics(surface, node.id)!
      node.scrollOffsetX = Math.min(maxScrollX, offsets[node.id][0])
      node.scrollOffsetY = Math.min(maxScrollY, offsets[node.id][1])
      scroll[node.id] = [node.scrollOffsetX, node.scrollOffsetY]
    }
    node.children?.forEach(walk)
  }
  walk(surface.root)
  for (const { id } of nodes) {
    const { x, y, width, height } = nativeUiClientRect(surface, id)!
    rects[id] = [x, y, width, height]
  }
  const hits: string[] = []
  for (let y = 5; y < 130; y += 20) {
    for (let x = 5; x < 260; x += 20) hits.push(nativeUiNodeAt(surface, x, y)?.id ?? '')
  }
  return { scroll, rects, hits }
}

export const compiled = Object.fromEntries(Object.entries(cases).map(([name, { tree, scroll = [{}] }]) => {
  const { root } = compileQuiTsxProjection(tree)
  return [name, { root: root!, views: scroll.map(offsets => measure(root!, offsets)) }]
}))
