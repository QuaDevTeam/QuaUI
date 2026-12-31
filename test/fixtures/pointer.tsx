/** @jsxImportSource @quajs/quaui */
// Pointer sequences. test/pointer.test.tsx replays them on SurfacePointer and
// native/tests/pointer.rs on quaui::pointer::Pointer. The expectations are
// written by hand, so neither language is the reference for the other.
import type { NativeUiSurfaceNodeProjection as Node } from '../../src/compiler/runtime.js'
import { Box, Button, Column, Label, Progress, Scroll, Slider, Span, Table, TableCell, TableRow, Text, TextField } from '../../src/jsx/index.js'
import { compileQuiTsxProjection } from '../../src/compiler/runtime.js'

// Actions are named after their event, so `sent` can list node and event.
const drags = { onDragStart: 'dragStart', onDrag: 'drag', onDragEnd: 'dragEnd' }
const drops = { onDragEnter: 'dragEnter', onDragLeave: 'dragLeave', onDrop: 'drop' }
const One = () => (
  <Box id="one" style={{ height: 40, cursor: 'grab', ':active': { cursor: 'grabbing' } }} drag={{ data: 'first' }} {...drags} {...drops}>
    <Button id="check" x={0} y={0} style={{ width: 20, height: 20 }} onClick="check" />
    <Slider id="amount" x={80} y={0} style={{ width: 20, height: 20 }} value={5} onChange="amount" />
  </Box>
)
const Two = () => <Box id="two" style={{ height: 40 }} {...drops} />
const gestures = (show: boolean) => (
  <Box id="container" show={show} style={{ width: 100, height: 100 }}>
    <Box id="source" style={{ width: 100, height: 100 }} onContextMenu="contextMenu" {...drags} />
  </Box>
)
const surface = (tree: Parameters<typeof compileQuiTsxProjection>[0]): Node => compileQuiTsxProjection(tree).root!
const Board = ({ children, done = true }: { children?: Parameters<typeof Column>[0]['children'], done?: boolean }) => (
  <Box id="board" style={{ width: 400, height: 300 }}>
    <Column id="todo" x={0} y={0} style={{ width: 100, height: 200 }} {...drops}>{children}</Column>
    {done && <Column id="done" x={200} y={0} style={{ width: 100, height: 200 }} {...drops} />}
    <Box id="plain" x={200} y={50} style={{ width: 100, height: 20 }} />
    <Box id="lid" x={200} y={100} style={{ width: 100, height: 100 }} onClick="lid" />
  </Box>
)

export const surfaces: Record<string, Node> = {
  gestures: surface(gestures(true)),
  concealed: surface(gestures(false)),
  controls: surface(
    <Column id="controls" style={{ width: 180, height: 120, cursor: 'move' }}>
      <Label id="caption" for="name" style={{ height: 24 }}>Name</Label>
      <TextField id="name" value="Read only" readOnly style={{ height: 24 }} />
      <TextField id="disabled" value="" disabled style={{ height: 24 }} />
      <Progress id="progress" value={0.5} style={{ height: 24 }} />
      <TextField id="override" value="" style={{ height: 24, cursor: 'not-allowed' }} />
    </Column>,
  ),
  board: surface(<Board><One /><Two /></Board>),
  boardMoved: surface(<Board><Two /><One /></Board>),
  boardWithoutOne: surface(<Board><Two /></Board>),
  boardWithoutDone: surface(<Board done={false}><One /><Two /></Board>),
  sizes: surface(
    <Box id="root" style={{ width: 400, height: 300 }}>
      <Box id="split" x={100} y={0} style={{ width: 8, height: 100 }} drag={{ size: { value: 100, min: 60, max: 160 } }} {...drags} />
      <Box id="shelf" x={0} y={200} style={{ width: 100, height: 8 }} drag={{ axis: 'y', size: { value: 200 } }} {...drags} />
      <Box id="target" x={150} y={0} style={{ width: 100, height: 100 }} {...drops} />
      <Box id="row" x={0} y={250} style={{ width: 100, height: 40 }} drag={{ axis: 'x' }} onDrag="drag" />
    </Box>,
  ),
  turned: surface(
    <Box id="root" style={{ width: 400, height: 300 }}>
      <Box id="big" x={20} y={20} style={{ width: 40, height: 40, scale: 2 }} onDrag="drag" onContextMenu="contextMenu" />
      <Box id="sideways" x={200} y={100} style={{ width: 100, height: 50, rotate: '90deg' }} onDrag="drag" />
    </Box>,
  ),
  files: surface(
    <Column id="files" style={{ width: 200, height: 200 }} onContextMenu="contextMenu">
      <Box id="a" style={{ height: 40 }} onDoubleClick="doubleClick" onContextMenu="contextMenu">
        <Text id="a-name" style={{ height: 20 }}>See <Span id="a-link" onClick="open">a.txt</Span></Text>
      </Box>
      <Box id="b" style={{ height: 40 }} onDoubleClick="doubleClick" />
      <Box id="c" style={{ height: 40 }} drag={{}} onContextMenu="contextMenu" onDragStart="dragStart" />
      <Button id="d" style={{ height: 40 }} disabled onClick="d" onContextMenu="contextMenu">d</Button>
    </Column>,
  ),
  map: surface(
    <Box id="map" style={{ width: 200, height: 200, cursor: 'move' }} onWheel="wheel">
      <Scroll id="log" x={0} y={0} style={{ width: 100, height: 100 }} scrollY={50}>
        <Box id="long" style={{ height: 160 }} />
      </Scroll>
      <Scroll id="short" x={100} y={0} style={{ width: 100, height: 100 }} />
      <Button id="stop" x={0} y={100} style={{ width: 100, height: 50 }} disabled onClick="stop" onWheel="wheel">Stop</Button>
      <Button id="go" x={100} y={100} style={{ width: 100, height: 50 }} onClick="go">Go</Button>
    </Box>,
  ),
  shelf: surface(<Box id="shelf" x={0} y={100} style={{ width: 100, height: 100 }} {...drops} />),
  bag: surface(<Box id="bag" x={0} y={0} style={{ width: 100, height: 50 }} drag={{ data: 'potion' }} onDragEnd="dragEnd" />),
  table: surface(
    <Table id="table" style={{ width: 300, gridTemplateColumns: 'auto 1fr' }}>
      <TableRow id="head" header>
        <TableCell id="name" style={{ width: 80, height: 30 }} resize={{ min: 40, max: 120 }} onResize="drag">Name</TableCell>
        <TableCell id="size">Size</TableCell>
      </TableRow>
    </Table>,
  ),
}

type Point = [number, number]
interface Input { time?: number, button?: number, pointer?: number, touch?: boolean }

/** Show a surface, several with prefixes, or none. Otherwise report input. */
type Action
  = | { show: string | Record<string, string> | null }
    | { press: Point } & Input
    | { move: Point } & Input
    | { release: Point } & Input
    | { tick: number }
    | { cancel: true }
    | { wheel: Point, by: Point, shift?: boolean }
    | { key: string, on?: string, shift?: boolean }
    | { point: Point }

export type Step = Action & {
  /** Node, event and some of its data. Omitted means nothing was sent. */
  sent?: [string, string, Record<string, unknown>?][]
  /** What must hold afterwards. A field left out is not checked. */
  dragging?: string | null
  claimed?: boolean
  deadline?: number | null
  /** The viewport the wheel moves. */
  scroll?: string | null
  /** The session had a use for the key. */
  used?: boolean
  /** The pointer shape after `point`. */
  cursor?: string
  /** Whether a finger moving right, and one moving down, drags. */
  captures?: [boolean, boolean]
}

export const sequences: Record<string, Step[]> = {
  'a press that moves four pixels is still a click': [
    { show: 'board' },
    { press: [50, 20], dragging: null, claimed: false },
    { move: [54, 20], dragging: null },
    { release: [54, 20], claimed: false },
  ],
  'a drag reports its distance and its targets': [
    { show: 'board' },
    { press: [50, 20] },
    { move: [55, 20], dragging: 'one', claimed: true, sent: [
      ['one', 'dragStart', { x: 55, y: 20, stageX: 55, stageY: 20, button: 0, dx: 5, dy: 0 }],
      ['one', 'drag', { dx: 5, dy: 0 }],
      // The dragged node is no target, but what it is in can be.
      ['todo', 'dragEnter', { x: 55, y: 20, source: 'one', data: 'first' }],
    ] },
    { move: [55, 20] },
    { move: [50, 60], sent: [['one', 'drag', { dx: 0, dy: 40 }], ['todo', 'dragLeave', { source: 'one' }], ['two', 'dragEnter', { x: 50, y: 20 }]] },
    { move: [250, 20], sent: [['one', 'drag', { x: 250 }], ['two', 'dragLeave', { x: 250, y: -20 }], ['done', 'dragEnter', { x: 50, stageX: 250 }]] },
    // A node without bindings covers nothing. One with a click does.
    { move: [250, 60], sent: [['one', 'drag']] },
    { move: [250, 120], sent: [['one', 'drag'], ['done', 'dragLeave']] },
    { move: [250, 90], sent: [['one', 'drag'], ['done', 'dragEnter']] },
    { release: [250, 90], dragging: null, claimed: true, sent: [
      ['done', 'drop', { x: 50, y: 90, source: 'one', data: 'first' }],
      ['one', 'dragEnd', { dx: 200, dy: 70, cancelled: false }],
    ] },
    { press: [350, 20], claimed: false },
    { release: [350, 20], claimed: false },
  ],
  'a release elsewhere moves first': [
    { show: 'board' },
    { press: [50, 20] },
    { release: [250, 20], sent: [['one', 'dragStart'], ['one', 'drag', { dx: 200 }], ['done', 'dragEnter'], ['done', 'drop'], ['one', 'dragEnd']] },
  ],
  'escape cancels, and the release does nothing': [
    { show: 'board' },
    { key: 'Escape', used: false },
    { press: [50, 20] },
    { key: 'Escape', used: false },
    { move: [250, 20], sent: [['one', 'dragStart'], ['one', 'drag'], ['done', 'dragEnter']] },
    { key: 'Escape', used: true, dragging: null, claimed: true, sent: [['done', 'dragLeave'], ['one', 'dragEnd', { dx: 200, cancelled: true }]] },
    { move: [50, 20] },
    { key: 'Escape', used: false },
    { release: [50, 20], claimed: true },
  ],
  'buttons in a node drag it, sliders do not': [
    { show: 'board' },
    { press: [10, 10] },
    { move: [10, 20], dragging: 'one', sent: [['one', 'dragStart'], ['one', 'drag', { dy: 10 }], ['todo', 'dragEnter']] },
    { cancel: true, sent: [['todo', 'dragLeave'], ['one', 'dragEnd', { cancelled: true }]] },
    { press: [90, 10] },
    { move: [90, 30], dragging: null },
    { release: [90, 30], claimed: false },
  ],
  'a drag follows its node to another place': [
    { show: 'board' },
    { press: [50, 20] },
    { move: [50, 60], sent: [['one', 'dragStart'], ['one', 'drag'], ['two', 'dragEnter']] },
    // `one` is under the pointer now, so its column is the target.
    { show: 'boardMoved', dragging: 'one' },
    { move: [50, 61], sent: [['one', 'drag', { y: 21, dy: 41 }], ['two', 'dragLeave'], ['todo', 'dragEnter']] },
    { release: [50, 61], sent: [['todo', 'drop'], ['one', 'dragEnd', { dy: 41 }]] },
  ],
  'a drag ends silently without its node': [
    { show: 'board' },
    { press: [50, 20] },
    { move: [250, 20], sent: [['one', 'dragStart'], ['one', 'drag'], ['done', 'dragEnter']] },
    { show: 'boardWithoutOne' },
    { move: [251, 20], dragging: null, claimed: true, sent: [['done', 'dragLeave', { source: 'one', data: 'first' }]] },
    { release: [251, 20], claimed: true },
  ],
  'hiding an ancestor releases the drag and its cursor': [
    { show: 'gestures' },
    { press: [20, 20] },
    { move: [40, 20], dragging: 'source', sent: [['source', 'dragStart'], ['source', 'drag']] },
    { show: 'concealed', dragging: null, captures: [false, false] },
    { move: [50, 20], dragging: null, claimed: true },
    { release: [50, 20], claimed: true },
  ],
  'a target can disappear': [
    { show: 'board' },
    { press: [50, 20] },
    { move: [250, 20], sent: [['one', 'dragStart'], ['one', 'drag'], ['done', 'dragEnter']] },
    { show: 'boardWithoutDone' },
    { release: [250, 20], sent: [['one', 'dragEnd', { cancelled: false }]] },
  ],
  'a drag reaches another surface': [
    { show: { 'a/': 'shelf', 'b/': 'bag' } },
    { press: [50, 20] },
    { move: [50, 120], dragging: 'b/bag', sent: [['a/shelf', 'dragEnter', { y: 20, source: 'bag', data: 'potion' }]] },
    { release: [50, 120], sent: [['a/shelf', 'drop', { source: 'bag' }], ['b/bag', 'dragEnd']] },
  ],
  'another finger changes nothing, and a lost release cancels': [
    { show: 'board' },
    { press: [50, 20], pointer: 0 },
    { press: [50, 60], pointer: 1 },
    { move: [250, 60], pointer: 1 },
    { move: [250, 20], sent: [['one', 'dragStart'], ['one', 'drag'], ['done', 'dragEnter']] },
    { press: [250, 20], button: 2 },
    { release: [250, 20], button: 2, dragging: 'one' },
    { press: [50, 20], dragging: null, claimed: false, sent: [['done', 'dragLeave'], ['one', 'dragEnd', { cancelled: true }]] },
    { release: [50, 20], claimed: false },
  ],
  'a size changes along its axis within its limits': [
    { show: 'sizes' },
    { press: [104, 50] },
    { move: [104, 90], dragging: null },
    { move: [124, 95], sent: [['split', 'dragStart', { dx: 20, dy: 0, size: 120 }], ['split', 'drag', { size: 120 }]] },
    // It has no drop targets.
    { move: [200, 50], sent: [['split', 'drag', { dx: 96, size: 160 }]] },
    { move: [10, 50], sent: [['split', 'drag', { dx: -94, size: 60 }]] },
    { release: [10, 50], sent: [['split', 'dragEnd', { size: 60, cancelled: false }]] },
    // Cancelling reports the size it started with.
    { press: [104, 50] },
    { move: [114, 50], sent: [['split', 'dragStart'], ['split', 'drag', { size: 110 }]] },
    { cancel: true, sent: [['split', 'drag', { dx: 0, size: 100 }], ['split', 'dragEnd', { dx: 0, size: 100, cancelled: true }]] },
    { press: [50, 204] },
    { move: [90, 104], sent: [['shelf', 'dragStart', { dx: 0, dy: -100, size: 100 }], ['shelf', 'drag']] },
    { move: [90, -900], sent: [['shelf', 'drag', { size: 0 }]] },
  ],
  'keys change a size': [
    { show: 'sizes' },
    { key: 'ArrowRight', used: false },
    { key: 'ArrowRight', on: 'row', used: false },
    { key: 'ArrowRight', on: 'split', used: true, sent: [['split', 'drag', { dx: 10, dy: 0, size: 110, button: -1, stageX: 104, stageY: 50 }], ['split', 'dragEnd', { size: 110, cancelled: false }]] },
    { key: 'ArrowLeft', on: 'split', used: true, sent: [['split', 'drag', { dx: -10, size: 90 }], ['split', 'dragEnd', { size: 90 }]] },
    { key: 'ArrowUp', on: 'split', used: false },
    { key: 'Home', on: 'split', used: true, sent: [['split', 'drag', { size: 60 }], ['split', 'dragEnd', { size: 60 }]] },
    { key: 'End', on: 'split', used: true, sent: [['split', 'drag', { size: 160 }], ['split', 'dragEnd', { size: 160 }]] },
    { key: 'ArrowUp', on: 'shelf', used: true, sent: [['shelf', 'drag', { dx: 0, dy: -10, size: 190 }], ['shelf', 'dragEnd', { size: 190 }]] },
    { key: 'Home', on: 'shelf', used: true, sent: [['shelf', 'drag', { size: 0 }], ['shelf', 'dragEnd', { size: 0 }]] },
    // There is no largest size.
    { key: 'End', on: 'shelf', used: false },
  ],
  'an axis leaves the other direction to scrolling': [
    { show: 'sizes' },
    { press: [50, 270], touch: true, captures: [true, false] },
    { move: [50, 285], touch: true, dragging: null },
    { move: [61, 285], touch: true, dragging: 'row', sent: [['row', 'drag', { dx: 11, dy: 0 }]], captures: [true, true] },
    { release: [61, 285], touch: true, captures: [false, false] },
    { show: 'board' },
    { press: [50, 20], touch: true, captures: [true, true] },
    { move: [50, 30], touch: true, dragging: null },
    { cancel: true, claimed: true, captures: [false, false] },
    { move: [250, 30], touch: true, dragging: null },
  ],
  'distances are in the pixels of the node': [
    { show: 'turned' },
    { press: [40, 40] },
    { move: [48, 40], dragging: null },
    { move: [50, 30], sent: [['big', 'drag', { x: 25, y: 15, dx: 5, dy: -5 }]] },
    { release: [50, 30] },
    // Its right side points down.
    { press: [250, 125] },
    { move: [260, 125], sent: [['sideways', 'drag', { x: 50, y: 15, dx: 0, dy: -10 }]] },
    { release: [260, 125] },
  ],
  'two quick clicks in one place are a double-click': [
    { show: 'files' },
    { press: [10, 10], time: 0 },
    { release: [10, 10], time: 80 },
    { press: [13, 14], time: 500 },
    { release: [13, 14], time: 580, sent: [['a', 'doubleClick', { x: 13, y: 14, button: 0 }]] },
    // A third click starts over.
    { press: [10, 10], time: 600 },
    { release: [10, 10], time: 610 },
    { press: [10, 10], time: 1101 },
    { release: [10, 10], time: 1110 },
    { press: [16, 10], time: 1200 },
    { release: [16, 10], time: 1210 },
    { press: [16, 38], time: 1300 },
    { release: [16, 38], time: 1310 },
    { press: [16, 42], time: 1400 },
    { release: [16, 42], time: 1410 },
    { press: [16, 42], time: 1500 },
    { release: [16, 10], time: 1510 },
    { press: [16, 42], time: 1600 },
    { release: [16, 42], time: 1610 },
    // Reusing an id after unmounting starts a fresh sequence.
    { show: null },
    { show: 'files' },
    { press: [16, 42], time: 1700 },
    { release: [16, 42], time: 1710 },
  ],
  'a right press opens a context menu': [
    { show: 'files' },
    { press: [10, 10], button: 2, claimed: false, sent: [['a', 'contextMenu', { x: 10, y: 10, stageX: 10, stageY: 10, button: 2 }]] },
    { release: [10, 10], button: 2 },
    { press: [10, 50], button: 2, sent: [['files', 'contextMenu', { x: 10, y: 50 }]] },
    // A disabled node leaves it to the nodes around it.
    { press: [10, 130], button: 2, sent: [['files', 'contextMenu']] },
    { press: [10, 90], button: 1 },
    { move: [90, 90], dragging: null },
    { press: [300, 10], button: 2 },
  ],
  'a resting finger opens a context menu': [
    { show: 'files' },
    { press: [10, 10], touch: true, time: 100, deadline: 600 },
    { move: [16, 18], touch: true, time: 200, deadline: 600 },
    { tick: 599, claimed: false },
    { tick: 600, claimed: true, deadline: null, sent: [['a', 'contextMenu', { x: 10, y: 10, button: 0 }]] },
    { release: [10, 10], touch: true, time: 700, claimed: true },
    { press: [10, 10], touch: true, time: 800, claimed: false },
    { move: [10, 21], touch: true, time: 900, deadline: null },
    { release: [10, 21], touch: true, time: 2000, claimed: false },
    { press: [10, 90], touch: true, time: 3000 },
    { move: [30, 90], touch: true, time: 3100, dragging: 'c', deadline: null, sent: [['c', 'dragStart']] },
    { release: [30, 90], touch: true, time: 4000 },
    // The host was late to ask.
    { press: [10, 90], touch: true, time: 5000 },
    { move: [30, 90], touch: true, time: 5600, dragging: null, sent: [['c', 'contextMenu', { x: 10 }]] },
    { release: [30, 90], touch: true, time: 5700 },
    { press: [10, 10], time: 6000, deadline: null },
    { release: [10, 10], time: 6100 },
    { show: 'gestures' },
    { press: [20, 20], touch: true, time: 7000, deadline: 7500 },
    { show: 'concealed', deadline: null },
    { show: 'gestures' },
    { tick: 7500, claimed: false },
    { release: [20, 20], touch: true, time: 7600 },
  ],
  'the menu key opens the menu of the focused node': [
    { show: 'files' },
    { key: 'ContextMenu', used: false },
    { key: 'ContextMenu', on: 'a', used: true, sent: [['a', 'contextMenu', { x: 100, y: 20, stageX: 100, stageY: 20, button: -1 }]] },
    { key: 'F10', on: 'a', used: false },
    { key: 'F10', shift: true, on: 'b', used: true, sent: [['files', 'contextMenu', { x: 100, y: 60, button: -1 }]] },
    // A link uses the middle of its text.
    { key: 'ContextMenu', on: 'a-link', used: true, sent: [['a', 'contextMenu', { x: 100, y: 10 }]] },
    { show: 'turned' },
    { key: 'ContextMenu', on: 'big', used: true, sent: [['big', 'contextMenu', { x: 20, y: 20, stageX: 40, stageY: 40 }]] },
    { key: 'ContextMenu', on: 'sideways', used: false },
  ],
  'the wheel scrolls until the end, then goes to onWheel': [
    { show: 'map' },
    { wheel: [50, 50], by: [0, 20], scroll: 'log' },
    { wheel: [50, 50], by: [0, -20], scroll: 'log' },
    { wheel: [50, 50], by: [20, 0], scroll: null, sent: [['map', 'wheel', { x: 50, y: 50, deltaX: 20, deltaY: 0, shift: false }]] },
    { wheel: [150, 50], by: [0, 20], shift: true, scroll: null, sent: [['map', 'wheel', { x: 150, deltaY: 20, shift: true, ctrl: false }]] },
    { wheel: [50, 120], by: [0, 5], sent: [['map', 'wheel', { y: 120 }]] },
    { wheel: [250, 50], by: [0, 20], scroll: null },
  ],
  'cursors come from the innermost node with one': [
    { show: 'controls' },
    { point: [50, 12], cursor: 'default' },
    { point: [50, 36], cursor: 'text' },
    { point: [50, 60], cursor: 'default' },
    { point: [50, 84], cursor: 'default' },
    { point: [50, 108], cursor: 'not-allowed' },
    { show: 'map' },
    { point: [50, 50], cursor: 'move' },
    { point: [50, 120], cursor: 'default' },
    { point: [150, 120], cursor: 'pointer' },
    { point: [250, 50], cursor: 'default' },
    { show: 'board' },
    { point: [50, 20], cursor: 'grab' },
    { point: [10, 10], cursor: 'pointer' },
    { press: [50, 20] },
    { move: [250, 120], sent: [['one', 'dragStart'], ['one', 'drag']] },
    { point: [250, 120], cursor: 'grabbing' },
  ],
  'a handle resizes a table column': [
    { show: 'table' },
    { point: [76, 10], cursor: 'col-resize' },
    { press: [76, 10] },
    { move: [96, 10], dragging: 'name:resize', sent: [['name:resize', 'drag', { column: 0, dx: 20, size: 100 }]] },
    { move: [276, 10], sent: [['name:resize', 'drag', { column: 0, size: 120 }]] },
    { release: [276, 10] },
    { key: 'ArrowLeft', on: 'name:resize', used: true, sent: [['name:resize', 'drag', { column: 0, size: 70 }]] },
  ],
}
