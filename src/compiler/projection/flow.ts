// CSS layout for TSX surfaces. Each mode follows the CSS specification as
// Chromium and Taffy implement it, so a TSX tree resolves the same boxes as
// the same tree built with the Rust builder (see test/fixtures/layout.tsx).
import type {
  NativeQssAlignContentValue,
  NativeQssCalcExpr,
  NativeQssEdgeInsetsValue,
  NativeQssGridLine,
  NativeQssGridSpan,
  NativeQssGridTrack,
  NativeQssGridTrackBound,
  NativeQssJustifyContentValue,
  NativeQssResolvedLayout,
  NativeQssScaleValue,
  NativeQssTransformValue,
} from '../model/qss.js'
import type { NativeUiSurfaceRect as Rect } from '../model/surface.js'
import { evaluateCalcLength } from '../qss/style/units.js'
import { MIN_SCALE, placedBox } from '../shared/space.js'
import type { NativeUiCompilerSurfaceNodeProjection as Node, NativeUiInsets, NativeUiLayoutConstraint } from './layout.js'

export type FlowMode = 'row' | 'column' | 'block' | 'grid' | 'overlay'

/** Border-box limits in logical px. */
export interface SizeLimits {
  minWidth?: number
  maxWidth?: number
  minHeight?: number
  maxHeight?: number
}

/** What a parent needs to place a TSX child. Stored on `node.intrinsic`. */
export interface FlowItem {
  /** No width or height is authored, so content decides it. */
  autoWidth: boolean
  autoHeight: boolean
  limits: SizeLimits
  /** `position: relative` offset, applied after layout without moving siblings. */
  offset: { x: number, y: number }
  /** Percentage flex-basis, resolved against the container's main size. */
  basisPercent?: number
  /** Mixed calc() flex-basis, resolved against the container's main size. */
  basisCalc?: NativeQssCalcExpr
  /** The untransformed layout box; `bounds` adds the transform. */
  box: Rect
  transform?: NativeQssTransformValue
  stateTransforms?: Readonly<Record<string, NativeQssTransformValue | undefined>>
  /** A block child's collapsed margins that escape through its own edges. */
  escaped?: { top: number, bottom: number }
  scrollContainer?: boolean
  /** The authored insets of a `position: sticky` box, for the size of its viewport. */
  sticky?: (viewport: { width: number, height: number }) => { top?: number, right?: number, bottom?: number, left?: number }
  /** A `TableRow`, whose cells the grid of its table places. */
  tableRow?: boolean
  /** The handle that resizes the column of the cell before it, with that column from 0. */
  resizes?: number
  /** Placed at stage coordinates by the `x` / `y` props; ancestors do not move it. */
  stage?: boolean
  /** Sizes a parent imposed on this layout; later resizes keep them. */
  forced?: { width?: number, height?: number }
  minContentWidth: () => number
  contentHeight: () => number
  relayout?: (constraint: NativeUiLayoutConstraint) => Node
}

export interface FlowContainer {
  mode: FlowMode
  /** Border box; an auto axis is sized from the content. */
  box: Rect
  autoWidth: boolean
  autoHeight: boolean
  insets: NativeUiInsets
  layout?: NativeQssResolvedLayout
  /** First and last block children's margins may collapse through these edges. */
  collapseTop: boolean
  collapseBottom: boolean
}

export interface FlowResult {
  children: Node[]
  width: number
  height: number
  minContentWidth: number
  contentHeight: number
  escaped?: { top: number, bottom: number }
}

const ZERO: NativeQssEdgeInsetsValue = { top: 0, right: 0, bottom: 0, left: 0 }

export function clampSize(value: number, min = 0, max = Number.POSITIVE_INFINITY): number {
  // As in CSS, a minimum larger than the maximum wins.
  return Math.max(min, Math.min(max, value))
}

/** The painted scale of a transform, or undefined when it does not scale. */
export function resolvedScale(transform: NativeQssTransformValue | undefined): NativeQssScaleValue | undefined {
  if (!transform || (transform.scaleX === 1 && transform.scaleY === 1))
    return undefined
  return { x: Math.max(MIN_SCALE, transform.scaleX), y: Math.max(MIN_SCALE, transform.scaleY) }
}

/**
 * The box of a transformed node: moved (including by % of its own size), then
 * scaled and rotated about the origin. Hosts turn it about its center.
 */
export function transformRect(rect: Rect, transform: NativeQssTransformValue | undefined): Rect {
  if (!transform)
    return rect
  const moved = {
    ...rect,
    x: rect.x + transform.translateX + (transform.translatePercentX ?? 0) * rect.width + (transform.translateXByHeight ?? 0) * rect.height,
    y: rect.y + transform.translateY + (transform.translateYByWidth ?? 0) * rect.width + (transform.translatePercentY ?? 0) * rect.height,
  }
  return placedBox(moved, {
    scale: resolvedScale(transform),
    rotateDeg: transform.rotateDeg,
    transformOrigin: { x: transform.originX, y: transform.originY },
  })
}

function item(node: Node): FlowItem | undefined {
  return node.intrinsic as FlowItem | undefined
}

function margins(node: Node): NativeQssEdgeInsetsValue {
  return node.compilerLayout?.margin ?? ZERO
}

function autoMargins(node: Node) {
  return node.compilerLayout?.marginAuto ?? {}
}

function boxOf(node: Node): Rect {
  return item(node)?.box ?? node.bounds
}

function outsideFlow(node: Node): boolean {
  return node.compilerLayout?.position === 'absolute' || item(node)?.stage === true
    || (!node.visible && node.compilerLayout?.displayNone === true)
}

/**
 * Move a laid-out child to `rect` (its untransformed layout box at the final
 * position and size). Its transform, interaction-state transforms, relative
 * offset and the whole subtree follow.
 */
export function placeNode(node: Node, rect: Rect): Node {
  const flow = item(node)
  const offset = flow?.offset ?? { x: 0, y: 0 }
  const box = { ...rect, x: rect.x + offset.x, y: rect.y + offset.y }
  const previous = boxOf(node)
  const bounds = transformRect(box, flow?.transform)
  const dx = bounds.x - node.bounds.x
  const dy = bounds.y - node.bounds.y
  return {
    ...node,
    bounds,
    intrinsic: flow ? { ...flow, box } : node.intrinsic,
    children: dx === 0 && dy === 0 ? node.children : node.children?.map(child => shift(child, dx, dy)),
    stateStyles: node.stateStyles && Object.fromEntries(Object.entries(node.stateStyles).map(([state, variant]) => [
      state,
      variant && {
        ...variant,
        bounds: flow?.stateTransforms && state in flow.stateTransforms
          ? transformRect(box, flow.stateTransforms[state])
          : {
              ...variant.bounds,
              x: variant.bounds.x + bounds.x - node.bounds.x,
              y: variant.bounds.y + bounds.y - node.bounds.y,
              width: variant.bounds.width + box.width - previous.width,
              height: variant.bounds.height + box.height - previous.height,
            },
      },
    ])),
  }
}

export function shift(node: Node, dx: number, dy: number): Node {
  if ((dx === 0 && dy === 0) || item(node)?.stage)
    return node
  const flow = item(node)
  return {
    ...node,
    bounds: { ...node.bounds, x: node.bounds.x + dx, y: node.bounds.y + dy },
    intrinsic: flow ? { ...flow, box: { ...flow.box, x: flow.box.x + dx, y: flow.box.y + dy } } : node.intrinsic,
    children: node.children?.map(child => shift(child, dx, dy)),
    stateStyles: node.stateStyles && Object.fromEntries(Object.entries(node.stateStyles).map(([state, variant]) => [
      state,
      variant && { ...variant, bounds: { ...variant.bounds, x: variant.bounds.x + dx, y: variant.bounds.y + dy } },
    ])),
  }
}

/** Lay a child out again at imposed border-box sizes, keeping earlier ones. */
function resize(node: Node, size: { width?: number, height?: number }): Node {
  const box = boxOf(node)
  if ((size.width ?? box.width) === box.width && (size.height ?? box.height) === box.height)
    return node
  const flow = item(node)
  if (flow?.relayout) {
    const forced = { ...flow.forced, ...size }
    const again = flow.relayout(forced)
    return again.intrinsic ? { ...again, intrinsic: { ...again.intrinsic, forced } } : again
  }
  return placeNode(node, { ...box, width: size.width ?? box.width, height: size.height ?? box.height })
}

function limitsOf(node: Node): SizeLimits {
  return item(node)?.limits ?? {}
}

function collapse(...values: number[]): number {
  return Math.max(0, ...values) + Math.min(0, ...values)
}

/** Lay out the flow children of a container. Absolute children are returned unchanged. */
export function layoutFlowContainer(container: FlowContainer, children: readonly Node[]): FlowResult {
  switch (container.mode) {
    case 'row':
    case 'column':
      return layoutFlex(container, children)
    case 'grid':
      return layoutGrid(container, children)
    case 'overlay':
      return layoutOverlay(container, children)
    default:
      return layoutBlock(container, children)
  }
}

function contentBox(container: FlowContainer) {
  const { box, insets } = container
  return {
    x: box.x + insets.left,
    y: box.y + insets.top,
    width: container.autoWidth ? undefined : Math.max(0, box.width - insets.left - insets.right),
    height: container.autoHeight ? undefined : Math.max(0, box.height - insets.top - insets.bottom),
  }
}

function insetSums(container: FlowContainer) {
  const { insets } = container
  return { x: insets.left + insets.right, y: insets.top + insets.bottom }
}

/** Zero box at the container origin for display: none, as CSS and Taffy give. */
function collapsed(node: Node, x: number, y: number): Node {
  return {
    ...node,
    bounds: { x, y, width: 0, height: 0 },
    children: node.children?.map(child => collapsed(child, x, y)),
  }
}

function prepare(container: FlowContainer, children: readonly Node[]) {
  const items = children.map(child => child.compilerLayout?.displayNone && !child.visible
    ? collapsed(child, container.box.x, container.box.y)
    : child)
  const flow = items.map((child, index) => ({ child, index })).filter(({ child }) => !outsideFlow(child))
  return { items, flow }
}

/** The min-content width a child contributes to its container. */
function contribution(node: Node): number {
  const m = margins(node)
  const flow = item(node)
  const own = flow?.autoWidth ? clampSize(flow.minContentWidth(), flow.limits.minWidth, flow.limits.maxWidth) : boxOf(node).width
  return m.left + m.right + own
}

function normalizeAlignKeyword(value: string | undefined): 'flex-start' | 'center' | 'flex-end' | 'stretch' {
  if (value === 'center')
    return 'center'
  if (value === 'flex-end' || value === 'end')
    return 'flex-end'
  if (value === 'flex-start' || value === 'start')
    return 'flex-start'
  return 'stretch'
}

// ─── Block ─────────────────────────────────────────────────────────────────

function layoutBlock(container: FlowContainer, children: readonly Node[]): FlowResult {
  const { items, flow } = prepare(container, children)
  const content = contentBox(container)
  const sums = insetSums(container)
  const width = content.width ?? Math.max(0, ...flow.map(({ child }) => {
    const m = margins(child)
    return m.left + m.right + boxOf(child).width
  }))
  for (const entry of flow) {
    const flowItem = item(entry.child)
    const m = margins(entry.child)
    const hasRatioAndHeight = entry.child.compilerLayout?.aspectRatio !== undefined && !flowItem?.autoHeight
    if (flowItem?.autoWidth && !hasRatioAndHeight) {
      const limits = flowItem.limits
      entry.child = resize(entry.child, { width: clampSize(width - m.left - m.right, limits.minWidth, limits.maxWidth) })
    }
  }

  let cursor = 0
  let pending: number[] = []
  let escapedTop: number | undefined
  let first = true
  for (const entry of flow) {
    const child = entry.child
    const m = margins(child)
    const escaped = item(child)?.escaped
    const top = escaped ? collapse(m.top, escaped.top) : m.top
    const bottom = escaped ? collapse(m.bottom, escaped.bottom) : m.bottom
    const before = collapse(...pending, top)
    if (first && container.collapseTop) {
      escapedTop = before
    }
    else {
      cursor += before
    }
    first = false
    const box = boxOf(child)
    const auto = autoMargins(child)
    const free = width - m.left - m.right - box.width
    const left = auto.left && auto.right ? m.left + Math.max(0, free) / 2 : auto.left ? m.left + Math.max(0, free) : m.left
    items[entry.index] = placeNode(child, { x: content.x + left, y: content.y + cursor, width: box.width, height: box.height })
    cursor += box.height
    pending = [bottom]
  }
  let escapedBottom: number | undefined
  if (flow.length > 0) {
    if (container.collapseBottom && container.autoHeight)
      escapedBottom = collapse(...pending)
    else
      cursor += collapse(...pending)
  }
  const used = cursor
  return {
    children: items,
    width: width + sums.x,
    height: (content.height ?? used) + sums.y,
    minContentWidth: Math.max(0, ...flow.map(({ child }) => contribution(child))) + sums.x,
    contentHeight: used + sums.y,
    escaped: escapedTop !== undefined || escapedBottom !== undefined
      ? { top: escapedTop ?? 0, bottom: escapedBottom ?? 0 }
      : undefined,
  }
}

// ─── Overlay (Stack) ───────────────────────────────────────────────────────

function layoutOverlay(container: FlowContainer, children: readonly Node[]): FlowResult {
  const { items, flow } = prepare(container, children)
  const content = contentBox(container)
  const sums = insetSums(container)
  const outer = (node: Node) => {
    const m = margins(node)
    const box = boxOf(node)
    return { width: m.left + m.right + box.width, height: m.top + m.bottom + box.height }
  }
  const width = content.width ?? Math.max(0, ...flow.map(({ child }) => outer(child).width))
  for (const entry of flow) {
    const flowItem = item(entry.child)
    const m = margins(entry.child)
    if (flowItem?.autoWidth)
      entry.child = resize(entry.child, { width: clampSize(width - m.left - m.right, flowItem.limits.minWidth, flowItem.limits.maxWidth) })
  }
  const height = content.height ?? Math.max(0, ...flow.map(({ child }) => outer(child).height))
  for (const entry of flow) {
    const flowItem = item(entry.child)
    const m = margins(entry.child)
    if (flowItem?.autoHeight)
      entry.child = resize(entry.child, { height: clampSize(height - m.top - m.bottom, flowItem.limits.minHeight, flowItem.limits.maxHeight) })
    const box = boxOf(entry.child)
    items[entry.index] = placeNode(entry.child, { x: content.x + m.left, y: content.y + m.top, width: box.width, height: box.height })
  }
  return {
    children: items,
    width: width + sums.x,
    height: height + sums.y,
    minContentWidth: Math.max(0, ...flow.map(({ child }) => contribution(child))) + sums.x,
    contentHeight: Math.max(0, ...flow.map(({ child }) => outer(child).height)) + sums.y,
  }
}

// ─── Full CSS Grid ─────────────────────────────────────────────────────────

interface PlacedGridItem {
  flowIdx: number
  colStart: number
  colSpan: number
  rowStart: number
  rowSpan: number
}

function layoutGrid(container: FlowContainer, children: readonly Node[]): FlowResult {
  const { items, flow } = prepare(container, children)
  const content = contentBox(container)
  const sums = insetSums(container)
  const layout = container.layout
  const columnGap = layout?.columnGap ?? 0
  const rowGap = layout?.rowGap ?? 0
  const autoFlow = layout?.gridAutoFlow ?? 'row'
  const columnFlow = autoFlow.startsWith('column')
  const dense = autoFlow.includes('dense')

  const explicitColTracks: NativeQssGridTrack[] = layout?.gridTemplateColumns
    ?? (layout?.gridColumns ? Array.from({ length: layout.gridColumns }, (): NativeQssGridTrack => ({ kind: 'fr', value: 1 })) : [])
  const explicitRowTracks: NativeQssGridTrack[] = layout?.gridTemplateRows
    ?? (layout?.gridRows ? Array.from({ length: layout.gridRows }, (): NativeQssGridTrack => ({ kind: 'fr', value: 1 })) : [])
  const autoColTrack: NativeQssGridTrack = layout?.gridAutoColumns ?? { kind: 'auto' }
  const autoRowTrack: NativeQssGridTrack = layout?.gridAutoRows ?? { kind: 'auto' }

  const explicitCols = explicitColTracks.length
  const explicitRows = explicitRowTracks.length

  // Resolve definite spans/positions and determine initial grid dimensions.
  const specs = flow.map(({ child }) => ({
    col: resolveGridSpanSpec(child.compilerLayout?.gridColumn, explicitCols),
    row: resolveGridSpanSpec(child.compilerLayout?.gridRow, explicitRows),
  }))

  let numCols = Math.max(
    columnFlow ? 0 : 1,
    explicitCols,
    ...specs.map(s => (s.col.start !== undefined ? s.col.start + s.col.span : s.col.span)),
  )
  let numRows = Math.max(
    columnFlow ? 1 : 0,
    explicitRows,
    ...specs.map(s => (s.row.start !== undefined ? s.row.start + s.row.span : s.row.span)),
  )
  if (numCols === 0) numCols = 1
  if (numRows === 0 && flow.length > 0 && columnFlow) numRows = 1

  const occupied = new Set<string>()
  const keyOf = (r: number, c: number) => `${r},${c}`
  const fitsAt = (r: number, c: number, rSpan: number, cSpan: number) => {
    for (let dr = 0; dr < rSpan; dr++) {
      for (let dc = 0; dc < cSpan; dc++) {
        if (occupied.has(keyOf(r + dr, c + dc)))
          return false
      }
    }
    return true
  }
  const markOccupied = (r: number, c: number, rSpan: number, cSpan: number) => {
    numRows = Math.max(numRows, r + rSpan)
    numCols = Math.max(numCols, c + cSpan)
    for (let dr = 0; dr < rSpan; dr++) {
      for (let dc = 0; dc < cSpan; dc++)
        occupied.add(keyOf(r + dr, c + dc))
    }
  }

  const placed: Array<PlacedGridItem | undefined> = Array.from({ length: flow.length })

  // 1. Place items with both row and column definite.
  specs.forEach((spec, idx) => {
    if (spec.col.start !== undefined && spec.row.start !== undefined) {
      markOccupied(spec.row.start, spec.col.start, spec.row.span, spec.col.span)
      placed[idx] = { flowIdx: idx, colStart: spec.col.start, colSpan: spec.col.span, rowStart: spec.row.start, rowSpan: spec.row.span }
    }
  })

  // 2. Place items locked to the secondary axis (definite row in row flow, definite col in column flow).
  let cursorPrimary = 0
  let cursorSecondary = 0
  specs.forEach((spec, idx) => {
    if (placed[idx])
      return
    if (!columnFlow && spec.row.start !== undefined) {
      if (dense) cursorSecondary = 0
      let c = cursorSecondary
      while (c + spec.col.span > numCols || !fitsAt(spec.row.start, c, spec.row.span, spec.col.span)) {
        if (c + spec.col.span > numCols) {
          // If locked row cannot fit within current cols, only grow cols if item span > numCols; otherwise keep scanning? Wait: in row flow, columns are bounded by `numCols`, wait — locked row with auto col CAN create implicit columns at the end of that row!
          if (!fitsAt(spec.row.start, c, spec.row.span, spec.col.span)) {
            c += 1
            continue
          }
          break
        }
        c += 1
      }
      markOccupied(spec.row.start, c, spec.row.span, spec.col.span)
      placed[idx] = { flowIdx: idx, colStart: c, colSpan: spec.col.span, rowStart: spec.row.start, rowSpan: spec.row.span }
    }
    else if (columnFlow && spec.col.start !== undefined) {
      let r = dense ? 0 : cursorSecondary
      while (!fitsAt(r, spec.col.start, spec.row.span, spec.col.span))
        r += 1
      markOccupied(r, spec.col.start, spec.row.span, spec.col.span)
      placed[idx] = { flowIdx: idx, colStart: spec.col.start, colSpan: spec.col.span, rowStart: r, rowSpan: spec.row.span }
    }
  })

  // 3. Auto-place remaining items.
  cursorPrimary = 0
  cursorSecondary = 0
  specs.forEach((spec, idx) => {
    if (placed[idx])
      return
    if (dense) {
      cursorPrimary = 0
      cursorSecondary = 0
    }
    if (!columnFlow) {
      // Row-major auto-placement (bounded by `numCols`).
      let r = cursorPrimary
      let c = spec.col.start ?? cursorSecondary
      if (spec.col.start !== undefined && spec.col.start < cursorSecondary) {
        r += 1
      }
      while (true) {
        if (spec.col.start !== undefined) {
          c = spec.col.start
          if (fitsAt(r, c, spec.row.span, spec.col.span))
            break
          r += 1
        }
        else {
          if (c + spec.col.span > numCols) {
            r += 1
            c = 0
            continue
          }
          if (fitsAt(r, c, spec.row.span, spec.col.span))
            break
          c += 1
        }
      }
      markOccupied(r, c, spec.row.span, spec.col.span)
      placed[idx] = { flowIdx: idx, colStart: c, colSpan: spec.col.span, rowStart: r, rowSpan: spec.row.span }
      if (!dense) {
        cursorPrimary = r
        cursorSecondary = c + spec.col.span
      }
    }
    else {
      // Column-major auto-placement (bounded by `numRows`).
      let c = cursorPrimary
      let r = spec.row.start ?? cursorSecondary
      if (spec.row.start !== undefined && spec.row.start < cursorSecondary) {
        c += 1
      }
      while (true) {
        if (spec.row.start !== undefined) {
          r = spec.row.start
          if (fitsAt(r, c, spec.row.span, spec.col.span))
            break
          c += 1
        }
        else {
          if (r + spec.row.span > numRows) {
            c += 1
            r = 0
            continue
          }
          if (fitsAt(r, c, spec.row.span, spec.col.span))
            break
          r += 1
        }
      }
      markOccupied(r, c, spec.row.span, spec.col.span)
      placed[idx] = { flowIdx: idx, colStart: c, colSpan: spec.col.span, rowStart: r, rowSpan: spec.row.span }
      if (!dense) {
        cursorPrimary = c
        cursorSecondary = r + spec.row.span
      }
    }
  })

  const placedItems = placed.filter((p): p is PlacedGridItem => p !== undefined)
  const colTracks: NativeQssGridTrack[] = Array.from({ length: numCols }, (_, i) => explicitColTracks[i] ?? autoColTrack)
  const rowTracks: NativeQssGridTrack[] = Array.from({ length: Math.max(explicitRows, numRows) }, (_, i) => explicitRowTracks[i] ?? autoRowTrack)

  const outerWidth = (node: Node) => {
    const m = margins(node)
    return m.left + m.right + boxOf(node).width
  }
  const outerHeight = (node: Node) => {
    const m = margins(node)
    return m.top + m.bottom + boxOf(node).height
  }

  // Size columns first!
  const colSizes = sizeGridTracks(
    colTracks,
    placedItems.map((p) => {
      const child = flow[p.flowIdx].child
      return {
        start: p.colStart,
        span: p.colSpan,
        minSize: contribution(child),
        maxSize: outerWidth(child),
      }
    }),
    content.width,
    columnGap,
    layout?.justifyContent,
  )

  const totalColGaps = columnGap * Math.max(0, colSizes.length - 1)
  const usedColsWidth = colSizes.reduce((s, w) => s + w, 0) + totalColGaps
  const width = content.width ?? usedColsWidth

  const spanExtent = (sizes: readonly number[], gap: number, start: number, span: number) => {
    let sum = 0
    for (let i = start; i < start + span && i < sizes.length; i++)
      sum += sizes[i]
    return sum + gap * Math.max(0, span - 1)
  }

  // Stretch auto-width items to their column cell width before measuring row heights!
  for (const p of placedItems) {
    const entry = flow[p.flowIdx]
    const flowItem = item(entry.child)
    const m = margins(entry.child)
    const auto = autoMargins(entry.child)
    const justifySelf = entry.child.compilerLayout?.justifySelf
    const effJustify = normalizeAlignKeyword(justifySelf === undefined || justifySelf === 'auto' ? layout?.justifyItems : justifySelf)
    const cellWidth = spanExtent(colSizes, columnGap, p.colStart, p.colSpan)
    if (flowItem?.autoWidth && effJustify === 'stretch' && !auto.left && !auto.right) {
      entry.child = resize(entry.child, {
        width: clampSize(cellWidth - m.left - m.right, flowItem.limits.minWidth, flowItem.limits.maxWidth),
      })
    }
  }

  // Size rows next!
  const rowSizes = rowTracks.length === 0
    ? []
    : sizeGridTracks(
        rowTracks,
        placedItems.map((p) => {
          const child = flow[p.flowIdx].child
          const h = outerHeight(child)
          return {
            start: p.rowStart,
            span: p.rowSpan,
            minSize: h,
            maxSize: h,
          }
        }),
        content.height,
        rowGap,
        layout?.alignContent,
      )

  // Compute column and row offsets with `justify-content` and `align-content`.
  const colOffsets = computeTrackOffsets(colSizes, content.width, columnGap, layout?.justifyContent)
  const rowOffsets = computeTrackOffsets(rowSizes, content.height, rowGap, layout?.alignContent)
  const usedRowsHeight = rowSizes.length > 0
    ? rowSizes.reduce((s, h) => s + h, 0) + rowGap * Math.max(0, rowSizes.length - 1)
    : 0

  for (const p of placedItems) {
    const entry = flow[p.flowIdx]
    const flowItem = item(entry.child)
    const m = margins(entry.child)
    const auto = autoMargins(entry.child)
    const cellWidth = spanExtent(colSizes, columnGap, p.colStart, p.colSpan)
    const cellHeight = spanExtent(rowSizes, rowGap, p.rowStart, p.rowSpan)

    const alignSelf = entry.child.compilerLayout?.alignSelf
    const effAlign = normalizeAlignKeyword(alignSelf === undefined || alignSelf === 'auto' ? layout?.alignItems : alignSelf)
    if (flowItem?.autoHeight && effAlign === 'stretch' && !auto.top && !auto.bottom) {
      entry.child = resize(entry.child, {
        width: boxOf(entry.child).width,
        height: clampSize(cellHeight - m.top - m.bottom, flowItem.limits.minHeight, flowItem.limits.maxHeight),
      })
    }

    const box = boxOf(entry.child)
    const justifySelf = entry.child.compilerLayout?.justifySelf
    const effJustify = normalizeAlignKeyword(justifySelf === undefined || justifySelf === 'auto' ? layout?.justifyItems : justifySelf)

    const freeX = Math.max(0, cellWidth - m.left - m.right - box.width)
    const dx = auto.left && auto.right ? freeX / 2
      : auto.left ? freeX
        : auto.right ? 0
          : effJustify === 'center' ? freeX / 2 : effJustify === 'flex-end' ? freeX : 0

    const freeY = Math.max(0, cellHeight - m.top - m.bottom - box.height)
    const dy = auto.top && auto.bottom ? freeY / 2
      : auto.top ? freeY
        : auto.bottom ? 0
          : effAlign === 'center' ? freeY / 2 : effAlign === 'flex-end' ? freeY : 0

    items[entry.index] = placeNode(entry.child, {
      x: content.x + (colOffsets[p.colStart] ?? 0) + m.left + dx,
      y: content.y + (rowOffsets[p.rowStart] ?? 0) + m.top + dy,
      width: box.width,
      height: box.height,
    })
  }

  const minCols = sizeGridTracks(
    colTracks,
    placedItems.map((p) => {
      const child = flow[p.flowIdx].child
      const mc = contribution(child)
      return { start: p.colStart, span: p.colSpan, minSize: mc, maxSize: mc }
    }),
    undefined,
    columnGap,
    undefined,
  )
  const minContentWidth = minCols.reduce((s, w) => s + w, 0) + totalColGaps + sums.x

  return {
    children: items,
    width: width + sums.x,
    height: (content.height ?? usedRowsHeight) + sums.y,
    minContentWidth,
    contentHeight: usedRowsHeight + sums.y,
  }
}

function resolveGridSpanSpec(
  span: NativeQssGridSpan | undefined,
  explicitCount: number,
): { start?: number, span: number } {
  if (!span)
    return { span: 1 }
  const resolveLine = (line: NativeQssGridLine): number | undefined => {
    if (line.kind !== 'line')
      return undefined
    if (line.value > 0)
      return line.value - 1
    // Negative line `-1` refers to the end edge of the explicit grid (`explicitCount`).
    return Math.max(0, explicitCount + 1 + line.value)
  }
  const sLine = resolveLine(span.start)
  const eLine = resolveLine(span.end)
  const sSpan = span.start.kind === 'span' ? span.start.value : undefined
  const eSpan = span.end.kind === 'span' ? span.end.value : undefined

  if (sLine !== undefined && eLine !== undefined) {
    const lo = Math.min(sLine, eLine)
    const hi = Math.max(sLine, eLine)
    return { start: lo, span: Math.max(1, hi - lo) }
  }
  if (sLine !== undefined) {
    return { start: sLine, span: eSpan ?? 1 }
  }
  if (eLine !== undefined) {
    const count = sSpan ?? 1
    return { start: Math.max(0, eLine - count), span: count }
  }
  return { span: sSpan ?? eSpan ?? 1 }
}

function resolveTrackFixedPx(bound: NativeQssGridTrackBound, available: number | undefined): number | undefined {
  if (bound.kind === 'px')
    return bound.value
  if (bound.kind === 'percent')
    return available === undefined ? undefined : Math.max(0, bound.value * available)
  if (bound.kind === 'calc')
    return available === undefined ? undefined : Math.max(0, evaluateCalcLength(bound.expr, available))
  return undefined
}

function sizeGridTracks(
  tracks: readonly NativeQssGridTrack[],
  placements: ReadonlyArray<{ start: number, span: number, minSize: number, maxSize: number }>,
  available: number | undefined,
  gap: number,
  distributeMode: NativeQssAlignContentValue | NativeQssJustifyContentValue | undefined,
): number[] {
  const n = tracks.length
  if (n === 0)
    return []
  const totalGaps = gap * Math.max(0, n - 1)
  const innerAvailable = available === undefined ? undefined : Math.max(0, available - totalGaps)

  const minBounds = tracks.map<NativeQssGridTrackBound>(t =>
    t.kind === 'minmax' ? t.min : (t.kind === 'fr' ? { kind: 'auto' } : t))
  const maxBounds = tracks.map<NativeQssGridTrackBound>(t =>
    t.kind === 'minmax' ? t.max : t)

  const base = tracks.map((_, i) => resolveTrackFixedPx(minBounds[i], available) ?? 0)
  const limit = tracks.map((_, i) => {
    const fixedMax = resolveTrackFixedPx(maxBounds[i], available)
    return fixedMax !== undefined ? Math.max(base[i], fixedMax) : Number.POSITIVE_INFINITY
  })

  const isIntrinsicMin = (i: number) => resolveTrackFixedPx(minBounds[i], available) === undefined
  const isIntrinsicMax = (i: number) => maxBounds[i].kind !== 'fr' && resolveTrackFixedPx(maxBounds[i], available) === undefined

  // 1. Single-span items.
  for (const p of placements) {
    if (p.span !== 1 || p.start >= n)
      continue
    const i = p.start
    if (isIntrinsicMin(i)) {
      if (minBounds[i].kind === 'max-content')
        base[i] = Math.max(base[i], p.maxSize)
      else if (maxBounds[i].kind !== 'fr' || available !== undefined)
        base[i] = Math.max(base[i], p.minSize)
    }
    if (isIntrinsicMax(i)) {
      const target = maxBounds[i].kind === 'min-content' ? p.minSize : p.maxSize
      limit[i] = limit[i] === Number.POSITIVE_INFINITY ? Math.max(base[i], target) : Math.max(base[i], limit[i], target)
    }
  }

  for (let i = 0; i < n; i++) {
    if (maxBounds[i].kind !== 'fr' && limit[i] === Number.POSITIVE_INFINITY)
      limit[i] = base[i]
    if (limit[i] < base[i])
      limit[i] = base[i]
  }

  // 2. Multi-span items (ascending span).
  const multi = placements.filter(p => p.span > 1).sort((a, b) => a.span - b.span)
  for (const p of multi) {
    const indices: number[] = []
    for (let i = p.start; i < p.start + p.span && i < n; i++)
      indices.push(i)
    if (indices.length === 0)
      continue
    const spanGaps = gap * Math.max(0, indices.length - 1)
    const curBase = indices.reduce((s, i) => s + base[i], 0) + spanGaps
    if (p.minSize > curBase) {
      const growable = indices.filter(i => isIntrinsicMin(i) && maxBounds[i].kind !== 'fr')
      const targets = growable.length > 0 ? growable : indices.filter(isIntrinsicMin)
      if (targets.length > 0) {
        const share = (p.minSize - curBase) / targets.length
        for (const i of targets) {
          base[i] += share
          if (limit[i] < base[i]) limit[i] = base[i]
        }
      }
    }
    const curLimit = indices.reduce((s, i) => s + (limit[i] === Number.POSITIVE_INFINITY ? base[i] : limit[i]), 0) + spanGaps
    if (p.maxSize > curLimit) {
      const targets = indices.filter(isIntrinsicMax)
      if (targets.length > 0) {
        const share = (p.maxSize - curLimit) / targets.length
        for (const i of targets)
          limit[i] = (limit[i] === Number.POSITIVE_INFINITY ? base[i] : limit[i]) + share
      }
    }
  }

  // 3. Maximize non-fr tracks toward `limit`.
  if (innerAvailable === undefined) {
    for (let i = 0; i < n; i++) {
      if (maxBounds[i].kind !== 'fr' && Number.isFinite(limit[i]))
        base[i] = limit[i]
    }
  }
  else {
    let free = innerAvailable - base.reduce((s, b) => s + b, 0)
    const growable = new Set<number>()
    for (let i = 0; i < n; i++) {
      if (maxBounds[i].kind !== 'fr' && limit[i] > base[i])
        growable.add(i)
    }
    while (free > 1e-6 && growable.size > 0) {
      const share = free / growable.size
      let used = 0
      for (const i of [...growable]) {
        const room = limit[i] - base[i]
        if (room <= share) {
          base[i] = limit[i]
          used += room
          growable.delete(i)
        }
        else {
          base[i] += share
          used += share
        }
      }
      free -= used
    }
  }

  // 4. Expand `fr` tracks.
  const frIndices: number[] = []
  for (let i = 0; i < n; i++) {
    if (maxBounds[i].kind === 'fr')
      frIndices.push(i)
  }
  const frFactor = (i: number) => (maxBounds[i] as { kind: 'fr', value: number }).value

  if (frIndices.length > 0) {
    if (innerAvailable !== undefined) {
      const nonFrSum = base.reduce((s, b, i) => s + (maxBounds[i].kind === 'fr' ? 0 : b), 0)
      let leftover = Math.max(0, innerAvailable - nonFrSum)
      const unfrozen = new Set(frIndices)
      while (unfrozen.size > 0) {
        const factorSum = Math.max(1, [...unfrozen].reduce((s, i) => s + frFactor(i), 0))
        const unit = leftover / factorSum
        let frozeAny = false
        for (const i of [...unfrozen]) {
          if (base[i] > frFactor(i) * unit) {
            leftover = Math.max(0, leftover - base[i])
            unfrozen.delete(i)
            frozeAny = true
          }
        }
        if (!frozeAny) {
          for (const i of unfrozen)
            base[i] = frFactor(i) * unit
          break
        }
      }
    }
    else {
      // Indefinite grid container: size 1fr from the largest item/base demand.
      let unit = 0
      for (const i of frIndices)
        unit = Math.max(unit, base[i] / frFactor(i))
      for (const p of placements) {
        const spanned = []
        for (let i = p.start; i < p.start + p.span && i < n; i++)
          spanned.push(i)
        const frSpanned = spanned.filter(i => maxBounds[i].kind === 'fr')
        if (frSpanned.length === 0)
          continue
        const nonFr = spanned.filter(i => maxBounds[i].kind !== 'fr').reduce((s, i) => s + base[i], 0)
        const need = Math.max(0, p.maxSize - nonFr - gap * Math.max(0, spanned.length - 1))
        const sumFr = frSpanned.reduce((s, i) => s + frFactor(i), 0)
        if (sumFr > 0)
          unit = Math.max(unit, need / sumFr)
      }
      for (const i of frIndices)
        base[i] = Math.max(base[i], frFactor(i) * unit)
    }
  }
  else if (innerAvailable !== undefined && (distributeMode === undefined || distributeMode === 'normal' || distributeMode === 'stretch')) {
    // 5. Stretch `auto` tracks when no `fr` tracks exist and content distribution is normal/stretch.
    const autoIndices: number[] = []
    for (let i = 0; i < n; i++) {
      if (maxBounds[i].kind === 'auto')
        autoIndices.push(i)
    }
    const free = innerAvailable - base.reduce((s, b) => s + b, 0)
    if (free > 0 && autoIndices.length > 0) {
      const share = free / autoIndices.length
      for (const i of autoIndices)
        base[i] += share
    }
  }

  return base
}

function computeTrackOffsets(
  sizes: readonly number[],
  available: number | undefined,
  baseGap: number,
  mode: NativeQssAlignContentValue | NativeQssJustifyContentValue | undefined,
): number[] {
  if (sizes.length === 0)
    return []
  const used = sizes.reduce((s, v) => s + v, 0) + baseGap * Math.max(0, sizes.length - 1)
  const extent = available ?? used
  const { gap, startOffset } = distributeSpace(extent, used, sizes.length, baseGap, mode)
  const offsets: number[] = []
  let cursor = startOffset
  for (const size of sizes) {
    offsets.push(cursor)
    cursor += size + gap
  }
  return offsets
}

// ─── Flexbox ───────────────────────────────────────────────────────────────

function layoutFlex(container: FlowContainer, children: readonly Node[]): FlowResult {
  const { items, flow } = prepare(container, children)
  const content = contentBox(container)
  const sums = insetSums(container)
  const layout = container.layout
  const row = container.mode === 'row'
  const reverseMain = layout?.flexDirection === 'row-reverse' || layout?.flexDirection === 'column-reverse'
  const wrapMode = layout?.flexWrap ?? 'nowrap'
  const wrapReverse = wrapMode === 'wrap-reverse'
  const main = row ? 'width' : 'height'
  const cross = row ? 'height' : 'width'
  const mainGap = (row ? layout?.columnGap : layout?.rowGap) ?? 0
  const crossGap = (row ? layout?.rowGap : layout?.columnGap) ?? 0
  const contentMain = row ? content.width : content.height
  const contentCross = row ? content.height : content.width
  const wrap = wrapMode !== 'nowrap' && contentMain !== undefined

  const marginMain = (node: Node) => {
    const m = margins(node)
    return row ? m.left + m.right : m.top + m.bottom
  }
  const marginCross = (node: Node) => {
    const m = margins(node)
    return row ? m.top + m.bottom : m.left + m.right
  }
  const autoCross = (node: Node) => row ? item(node)?.autoHeight : item(node)?.autoWidth
  const alignOf = (node: Node) => {
    const self = node.compilerLayout?.alignSelf
    const value = self === undefined || self === 'auto' ? layout?.alignItems : self
    return normalizeAlignKeyword(value)
  }
  const crossAutoMargins = (node: Node) => {
    const auto = autoMargins(node)
    return row ? [auto.top, auto.bottom] : [auto.left, auto.right]
  }
  const stretches = (node: Node) => autoCross(node) && alignOf(node) === 'stretch' && !crossAutoMargins(node).some(Boolean)
  const limit = (node: Node, dimension: 'width' | 'height') => {
    const limits = limitsOf(node)
    return dimension === 'width' ? [limits.minWidth, limits.maxWidth] : [limits.minHeight, limits.maxHeight]
  }

  // A column's items take their width first; their heights depend on it.
  if (!row && contentCross !== undefined) {
    for (const entry of flow) {
      if (stretches(entry.child) && !wrap) {
        const [min, max] = limit(entry.child, 'width')
        entry.child = resize(entry.child, { width: clampSize(contentCross - marginCross(entry.child), min, max) })
      }
    }
  }
  else if (row && contentCross !== undefined && !wrap) {
    // In a single-line row, an auto-width aspect-ratio child stretched on height derives its flex base width from it.
    for (const entry of flow) {
      if (stretches(entry.child) && entry.child.compilerLayout?.aspectRatio !== undefined && item(entry.child)?.autoWidth) {
        const [min, max] = limit(entry.child, 'height')
        entry.child = resize(entry.child, { height: clampSize(contentCross - marginCross(entry.child), min, max) })
      }
    }
  }

  // Flex base size, then the hypothetical size within the item's limits.
  const basis = (node: Node) => {
    const fl = item(node)
    if (fl?.basisPercent !== undefined && contentMain !== undefined)
      return fl.basisPercent * contentMain
    if (fl?.basisCalc !== undefined && contentMain !== undefined)
      return Math.max(0, evaluateCalcLength(fl.basisCalc, contentMain))
    const authored = node.compilerLayout?.flexBasis
    return typeof authored === 'number' ? authored : boxOf(node)[main]
  }
  const floor = (node: Node) => {
    const [min] = limit(node, main)
    if (min !== undefined)
      return min
    const flowItem = item(node)
    if (!flowItem || flowItem.scrollContainer)
      return 0
    const autoMain = row ? flowItem.autoWidth : flowItem.autoHeight
    const contentMin = row ? flowItem.minContentWidth() : flowItem.contentHeight()
    return autoMain ? contentMin : Math.min(boxOf(node)[main], contentMin)
  }
  const cap = (node: Node) => limit(node, main)[1] ?? Number.POSITIVE_INFINITY

  // Break into lines when wrapping, by hypothetical outer size.
  const lines: Array<typeof flow> = []
  {
    let line: typeof flow = []
    let used = 0
    for (const entry of flow) {
      const size = marginMain(entry.child) + clampSize(basis(entry.child), floor(entry.child), cap(entry.child))
      if (wrap && line.length > 0 && used + mainGap + size > contentMain!) {
        lines.push(line)
        line = []
        used = 0
      }
      used += (line.length > 0 ? mainGap : 0) + size
      line.push(entry)
    }
    if (line.length > 0 || lines.length === 0)
      lines.push(line)
  }

  // Resolve main sizes line by line, then each line's cross size.
  const lineCross: number[] = []
  for (const line of lines) {
    const nodes = line.map(({ child }) => child)
    const bases = nodes.map(basis)
    const floors = nodes.map(floor)
    const caps = nodes.map(cap)
    const hypothetical = bases.map((b, i) => clampSize(b, floors[i], caps[i]))
    const gaps = mainGap * Math.max(0, line.length - 1)
    const extra = nodes.reduce((sum, node) => sum + marginMain(node), 0)
    const sizes = contentMain === undefined
      ? hypothetical
      : resolveFlexibleLengths(contentMain - gaps - extra, nodes, bases, hypothetical, floors, caps)
    line.forEach((entry, i) => {
      entry.child = resize(entry.child, { [main]: sizes[i] })
    })
    lineCross.push(Math.max(0, ...line.map(({ child }) => marginCross(child) + boxOf(child)[cross])))
  }

  // Cross-axis line sizing and distribution (`align-content` applies to multi-line flex containers).
  const crossGaps = crossGap * Math.max(0, lines.length - 1)
  const usedCross = lineCross.reduce((sum, size) => sum + size, 0) + crossGaps
  const alignContent = layout?.alignContent
  const stretchesLines = alignContent === undefined || alignContent === 'normal' || alignContent === 'stretch'

  if (contentCross !== undefined) {
    if (wrapMode === 'nowrap') {
      // Single-line flex container (`nowrap`): the sole line always matches the container cross size.
      lineCross[0] = contentCross
    }
    else if (stretchesLines && contentCross > usedCross && lines.length > 0) {
      const add = (contentCross - usedCross) / lines.length
      lineCross.forEach((_, i) => { lineCross[i] += add })
    }
  }
  const crossExtent = contentCross ?? (lineCross.reduce((sum, size) => sum + size, 0) + crossGaps)
  const stretchedCrossUsed = lineCross.reduce((sum, size) => sum + size, 0) + crossGaps
  const lineDistribution = wrapMode !== 'nowrap' && !stretchesLines
    ? distributeSpace(crossExtent, stretchedCrossUsed, lines.length, crossGap, alignContent, wrapReverse)
    : { gap: crossGap, startOffset: wrapReverse ? Math.max(0, crossExtent - stretchedCrossUsed) : 0 }

  let lineCursor = 0
  lines.forEach((line, lineIndex) => {
    const size = lineCross[lineIndex]
    const lineStart = wrapReverse
      ? crossExtent - lineDistribution.startOffset - lineCursor - size
      : lineDistribution.startOffset + lineCursor

    for (const entry of line) {
      if (stretches(entry.child)) {
        const [min, max] = limit(entry.child, cross)
        entry.child = resize(entry.child, { [main]: boxOf(entry.child)[main], [cross]: clampSize(size - marginCross(entry.child), min, max) })
      }
    }
    const outerMain = line.map(({ child }) => marginMain(child) + boxOf(child)[main])
    const gaps = mainGap * Math.max(0, line.length - 1)
    const usedMain = outerMain.reduce((sum, s) => sum + s, 0) + gaps
    const mainExtent = contentMain ?? usedMain
    const free = Math.max(0, mainExtent - usedMain)
    // Auto margins take positive free space before justify-content.
    const autoCount = line.reduce((count, { child }) => {
      const auto = autoMargins(child)
      return count + (row ? Number(!!auto.left) + Number(!!auto.right) : Number(!!auto.top) + Number(!!auto.bottom))
    }, 0)
    const share = autoCount > 0 ? free / autoCount : 0
    const { gap, startOffset } = autoCount > 0
      ? { gap: mainGap, startOffset: 0 }
      : distributeSpace(mainExtent, usedMain, line.length, mainGap, layout?.justifyContent)

    let cursor = startOffset
    for (const entry of line) {
      const child = entry.child
      const m = margins(child)
      const auto = autoMargins(child)
      const box = boxOf(child)
      const physStart = (row ? m.left : m.top) + ((row ? auto.left : auto.top) ? share : 0)
      const physEnd = (row ? m.right : m.bottom) + ((row ? auto.right : auto.bottom) ? share : 0)
      const mainPos = reverseMain
        ? mainExtent - cursor - physEnd - box[main]
        : cursor + physStart
      cursor += physStart + box[main] + physEnd + gap

      const crossFree = Math.max(0, size - marginCross(child) - box[cross])
      const [autoStart, autoEnd] = crossAutoMargins(child)
      const align = alignOf(child)
      const effectiveAlign = wrapReverse
        ? (align === 'flex-start' ? 'flex-end' : align === 'flex-end' ? 'flex-start' : align)
        : align
      const crossOffset = autoStart && autoEnd ? crossFree / 2
        : autoStart ? crossFree
          : autoEnd ? 0
            : effectiveAlign === 'center' ? crossFree / 2 : effectiveAlign === 'flex-end' ? crossFree : 0
      const crossBefore = (row ? m.top : m.left) + crossOffset
      const crossPos = lineStart + crossBefore
      items[entry.index] = placeNode(child, row
        ? { x: content.x + mainPos, y: content.y + crossPos, width: box.width, height: box.height }
        : { x: content.x + crossPos, y: content.y + mainPos, width: box.width, height: box.height })
    }
    lineCursor += size + lineDistribution.gap
  })

  const mainSizes = lines.map(line =>
    line.reduce((sum, { child }) => sum + marginMain(child) + boxOf(child)[main], 0) + mainGap * Math.max(0, line.length - 1))
  const usedMain = Math.max(0, ...mainSizes)
  const mainExtent = contentMain ?? usedMain
  const contributions = flow.map(({ child }) => contribution(child))
  const minContent = row && !wrap
    ? contributions.reduce((sum, size) => sum + size, 0) + mainGap * Math.max(0, flow.length - 1)
    : Math.max(0, ...contributions)
  const contentCrossUsed = lineCross.length > 0 && contentCross === undefined
    ? crossExtent
    : lines.map(line => Math.max(0, ...line.map(({ child }) => marginCross(child) + boxOf(child)[cross])))
      .reduce((sum, s) => sum + s, 0) + crossGaps
  return {
    children: items,
    width: (row ? mainExtent : crossExtent) + sums.x,
    height: (row ? crossExtent : mainExtent) + sums.y,
    minContentWidth: minContent + sums.x,
    contentHeight: (row ? contentCrossUsed : usedMain) + sums.y,
  }
}

function distributeSpace(
  extent: number,
  used: number,
  count: number,
  gap: number,
  value: NativeQssAlignContentValue | NativeQssJustifyContentValue | undefined,
  reverseFlow = false,
) {
  const free = Math.max(0, extent - used)
  // For `wrap-reverse`, `flex-start` / `flex-end` follow the wrapped cross-start,
  // which `lineStart` already mirrors from `crossExtent`. `start` / `end` physical/logical match.
  void reverseFlow
  switch (value) {
    case 'center':
      return { gap, startOffset: free / 2 }
    case 'flex-end':
    case 'end':
      return { gap, startOffset: free }
    case 'space-between':
      return { gap: count > 1 ? gap + free / (count - 1) : gap, startOffset: 0 }
    case 'space-around':
      return { gap: gap + free / Math.max(1, count), startOffset: count > 0 ? free / count / 2 : 0 }
    case 'space-evenly':
      return { gap: gap + free / (count + 1), startOffset: free / (count + 1) }
    default:
      return { gap, startOffset: 0 }
  }
}

/** CSS Flexbox §9.7: grow or shrink unfrozen items, freezing those clamped by their limits. */
function resolveFlexibleLengths(
  available: number,
  nodes: readonly Node[],
  bases: readonly number[],
  hypothetical: readonly number[],
  floors: readonly number[],
  caps: readonly number[],
): number[] {
  const count = nodes.length
  const growing = hypothetical.reduce((sum, size) => sum + size, 0) < available
  const factor = (i: number) => growing
    ? Math.max(0, nodes[i].compilerLayout?.flexGrow ?? 0)
    : Math.max(0, nodes[i].compilerLayout?.flexShrink ?? 1)
  const target = [...hypothetical]
  const frozen = hypothetical.map((size, i) => factor(i) === 0 || (growing ? bases[i] > size : bases[i] < size))
  const freeSpace = () => available - target.reduce((sum, size, i) => sum + (frozen[i] ? size : bases[i]), 0)
  const initialFree = freeSpace()
  for (let round = 0; round <= count && frozen.includes(false); round++) {
    let free = freeSpace()
    const unfrozen = target.map((_, i) => i).filter(i => !frozen[i])
    const factors = unfrozen.reduce((sum, i) => sum + factor(i), 0)
    if (factors < 1 && Math.abs(initialFree * factors) < Math.abs(free))
      free = initialFree * factors
    if (growing) {
      for (const i of unfrozen)
        target[i] = factors > 0 ? bases[i] + free * factor(i) / factors : bases[i]
    }
    else {
      const scaled = unfrozen.reduce((sum, i) => sum + factor(i) * bases[i], 0)
      for (const i of unfrozen)
        target[i] = scaled > 0 ? bases[i] + free * factor(i) * bases[i] / scaled : bases[i]
    }
    let violation = 0
    const deltas = new Map<number, number>()
    for (const i of unfrozen) {
      const size = clampSize(target[i], floors[i], caps[i])
      deltas.set(i, size - target[i])
      violation += size - target[i]
      target[i] = size
    }
    for (const i of unfrozen) {
      const delta = deltas.get(i)!
      if (violation === 0 || (violation > 0 && delta > 0) || (violation < 0 && delta < 0))
        frozen[i] = true
    }
  }
  return target
}
