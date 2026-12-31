import type { NativeQssGridTrack, NativeQssResolvedBounds, NativeQssResolvedLayout, NativeQssResolvedNodeStyle } from '../model/qss.js'
import type { NativeUiSurfaceRect } from '../model/surface.js'
import type { NativeUiCompilerSurfaceNodeProjection as Node } from './layout.js'
import type { QuiNode } from './tsx-compiler.js'
import { layoutBox } from '../shared/space.js'
import { shift } from './flow.js'
import { gridLayout, MAX_GRID_TRACKS, type TsxLayoutConstraint } from './intrinsic.js'

interface TableRow {
  node: QuiNode
  /** Its cells with their first column, from 1. */
  cells: { node: QuiNode, column: number, span: number }[]
}

/** A `Table` whose rows and cells are being compiled as the items of one grid. */
export interface Table {
  layout: NativeQssResolvedLayout
  columns: number
  rows: TableRow[]
}

/** What a `TableRow` needs to compile its cells into the grid of its table. */
export interface TableRowPlace {
  row: TableRow
  /** The grid row, from 1. */
  line: number
  paddingBox: NativeUiSurfaceRect
  constraint: TsxLayoutConstraint
  /** Receives the cells. */
  cells: Node[]
}

function named(node: QuiNode): string {
  return node.id ? `${node.kind} "${node.id}"` : node.kind
}

function flatten(owner: QuiNode, children: readonly QuiNode[], kind: string): QuiNode[] {
  return children.flatMap((child) => {
    if (child.kind === 'Fragment') return flatten(owner, child.children, kind)
    if (child.kind !== kind) throw new TypeError(`${named(owner)} can only contain ${kind}, not ${child.kind}`)
    return [child]
  })
}

/** The longest row adds `auto` columns. Excess cells share the last track. */
export function tableFromNode(node: QuiNode, authored: NativeQssResolvedLayout | undefined): Table {
  const layout = gridLayout(node.props, authored)
  const tracks = [...layout.gridTemplateColumns
    ?? Array.from({ length: layout.gridColumns ?? 0 }, (): NativeQssGridTrack => ({ kind: 'fr', value: 1 }))]
  const rows = flatten(node, node.children, 'TableRow').map((row) => {
    let column = 1
    const cells = flatten(row, row.children, 'TableCell').map((cell) => {
      const { colSpan } = cell.props
      if (cell.props.rowSpan !== undefined) throw new TypeError(`${named(cell)} cannot have rowSpan`)
      const requested = Number.isInteger(colSpan) ? Math.max(1, Number(colSpan)) : 1
      if (requested > 1 && cell.props.onResize !== undefined) throw new TypeError(`${named(cell)} cannot have both colSpan and onResize`)
      const start = Math.min(column, MAX_GRID_TRACKS)
      const span = Math.min(requested, MAX_GRID_TRACKS + 1 - start)
      column = start + span
      // The accessibility projection reads colSpan from the authored props.
      const node = span === requested ? cell : { ...cell, props: { ...cell.props, colSpan: span } }
      return { node, column: start, span }
    })
    while (tracks.length < column - 1) tracks.push({ kind: 'auto' })
    return { node: row, cells }
  })
  if (!tracks.length) tracks.push({ kind: 'auto' })
  return {
    layout: { ...layout, display: 'grid', gridColumns: undefined, gridTemplateColumns: tracks, gridRows: undefined, gridTemplateRows: undefined },
    columns: tracks.length,
    rows,
  }
}

/** Like excess cells, excess rows stay mounted on the last track. */
export function gridArea(row: number, column: number, span: number): Pick<NativeQssResolvedLayout, 'gridColumn' | 'gridRow'> {
  return {
    gridRow: { start: { kind: 'line', value: Math.min(row, MAX_GRID_TRACKS) }, end: { kind: 'span', value: 1 } },
    gridColumn: { start: { kind: 'line', value: column }, end: { kind: 'span', value: span } },
  }
}

/** A row always covers its grid row, so of its own box only a minimum height counts. */
export function rowBox(resolved: NativeQssResolvedBounds | undefined, layout: NativeQssResolvedLayout | undefined, height: unknown) {
  const inFlow = layout?.position !== 'absolute' && layout?.position !== 'fixed'
  const insets = <T>(values?: { left?: T, top?: T, right?: T, bottom?: T }) =>
    values && { left: values.left, top: values.top, right: values.right, bottom: values.bottom }
  const minimum = [typeof height === 'number' ? height : resolved?.height, layout?.minHeight].filter(value => value !== undefined)
  return {
    resolved: inFlow && resolved ? { x: resolved.x, y: resolved.y, right: resolved.right, bottom: resolved.bottom } : undefined,
    layout: {
      ...(inFlow ? { position: layout?.position, percent: insets(layout?.percent), calc: insets(layout?.calc) } : {}),
      ...(minimum.length ? { minHeight: Math.max(...minimum) } : {}),
      boxSizing: layout?.boxSizing,
      displayNone: layout?.displayNone,
      paddingCalc: layout?.paddingCalc,
      transform: layout?.transform,
      alignSelf: 'stretch',
      justifySelf: 'stretch',
    } satisfies NativeQssResolvedLayout,
  }
}

/**
 * Neither `flow.ts` nor Taffy has `subgrid`, so the grid lays out a row as an
 * empty item behind its cells. Move the cells into the rows, whose offsets and
 * transforms they follow.
 */
export function nestCells(items: readonly Node[]): Node[] {
  const rows: Node[] = []
  for (const item of items) {
    if (item.intrinsic?.tableRow) {
      rows.push({ ...item, children: undefined })
      continue
    }
    const row = rows.at(-1)!, { box } = row.intrinsic!
    ;(row.children ??= []).push(shift(item, row.bounds.x - box.x, row.bounds.y - box.y))
  }
  for (const row of rows) {
    if (row.children) row.children.forEach((handle, index, cells) => finishResizeHandle(handle, cells[index - 1]))
    else delete row.children
  }
  return rows
}

/** The handle that `onResize` puts over the right edge of a cell, as the next item of the same grid area. */
export function resizeHandle({ props }: QuiNode, cell: Node): QuiNode {
  const range = typeof props.resize === 'object' && props.resize ? props.resize : {}
  return {
    kind: 'Box',
    id: `${cell.id}:resize`,
    key: null,
    classes: ['resize-handle'],
    props: { drag: { axis: 'x', size: { ...range, value: 0 } }, onDrag: props.onResize, disabled: props.disabled, show: props.show },
    children: [],
  }
}

/** Its style without rules for the class `resize-handle`. */
export function resizeHandleStyle({ bounds, layout, style, ...resolved }: NativeQssResolvedNodeStyle): NativeQssResolvedNodeStyle {
  return {
    ...resolved,
    bounds: { ...layout?.percent?.width === undefined && layout?.calc?.width === undefined ? { width: 8 } : {}, ...bounds },
    layout: { justifySelf: 'end', alignSelf: 'stretch', ...layout },
    style: { cursor: 'col-resize', ...style },
  }
}

/** The width it changes and its name come from its cell, once that is laid out. */
function finishResizeHandle(handle: Node, cell: Node | undefined) {
  if (handle.intrinsic?.resizes === undefined || !cell) return
  if (handle.drag?.size) handle.drag = { ...handle.drag, size: { ...handle.drag.size, value: layoutBox(cell.bounds, cell.style).width } }
  const label = cell.accessibility?.label ?? cell.text
  if (label) handle.accessibility = { ...handle.accessibility, label }
  if (cell.visible === false) handle.visible = false
  handle.zIndex ??= cell.zIndex
}
