// CSS layout for TSX surfaces. Each mode follows the CSS specification as
// Chromium and Taffy implement it, so a TSX tree resolves the same boxes as
// the same tree built with the Rust builder (see test/fixtures/layout.tsx).
import type { NativeQssEdgeInsetsValue, NativeQssResolvedLayout, NativeQssTransformValue } from '../model/qss.js'
import type { NativeUiSurfaceRect as Rect } from '../model/surface.js'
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
  /** The untransformed layout box; `bounds` adds the transform. */
  box: Rect
  transform?: NativeQssTransformValue
  stateTransforms?: Readonly<Record<string, NativeQssTransformValue | undefined>>
  /** A block child's collapsed margins that escape through its own edges. */
  escaped?: { top: number, bottom: number }
  scrollContainer?: boolean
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

/** A transformed rect: scale about the origin, then translate. */
export function transformRect(rect: Rect, transform: NativeQssTransformValue | undefined): Rect {
  if (!transform)
    return rect
  const width = rect.width * transform.scaleX
  const height = rect.height * transform.scaleY
  return {
    x: rect.x + transform.translateX + (rect.width - width) * transform.originX,
    y: rect.y + transform.translateY + (rect.height - height) * transform.originY,
    width,
    height,
  }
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
    children: node.children?.map(child => shift(child, dx, dy)),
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

function shift(node: Node, dx: number, dy: number): Node {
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

// ─── Block ─────────────────────────────────────────────────────────────────

function layoutBlock(container: FlowContainer, children: readonly Node[]): FlowResult {
  const { items, flow } = prepare(container, children)
  const content = contentBox(container)
  const sums = insetSums(container)
  // An auto width here means the block shrinks to fit (it is a flex or grid
  // item, or the root); its children then fill that width.
  const width = content.width ?? Math.max(0, ...flow.map(({ child }) => {
    const m = margins(child)
    return m.left + m.right + boxOf(child).width
  }))
  for (const entry of flow) {
    const flowItem = item(entry.child)
    const m = margins(entry.child)
    if (flowItem?.autoWidth) {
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

// ─── Grid (equal tracks) ───────────────────────────────────────────────────

function layoutGrid(container: FlowContainer, children: readonly Node[]): FlowResult {
  const { items, flow } = prepare(container, children)
  const content = contentBox(container)
  const sums = insetSums(container)
  const layout = container.layout
  const columns = Math.max(1, layout?.gridColumns ?? 1)
  const columnGap = layout?.columnGap ?? 0
  const rowGap = layout?.rowGap ?? 0
  const outerWidth = (node: Node) => {
    const m = margins(node)
    return m.left + m.right + boxOf(node).width
  }
  const outerHeight = (node: Node) => {
    const m = margins(node)
    return m.top + m.bottom + boxOf(node).height
  }
  // Equal 1fr columns share the width; without one, each is as wide as the widest item.
  const columnWidth = content.width !== undefined
    ? Math.max(0, (content.width - columnGap * (columns - 1)) / columns)
    : Math.max(0, ...flow.map(({ child }) => outerWidth(child)))
  const width = content.width ?? columnWidth * columns + columnGap * (columns - 1)

  for (const entry of flow) {
    const flowItem = item(entry.child)
    const m = margins(entry.child)
    if (flowItem?.autoWidth)
      entry.child = resize(entry.child, { width: clampSize(columnWidth - m.left - m.right, flowItem.limits.minWidth, flowItem.limits.maxWidth) })
  }
  const rowCount = Math.max(layout?.gridRows ?? 0, Math.ceil(flow.length / columns))
  const explicitRows = layout?.gridRows ?? 0
  const rowHeights = Array.from({ length: rowCount }, (_, row) =>
    Math.max(0, ...flow.slice(row * columns, row * columns + columns).map(({ child }) => outerHeight(child))))
  if (explicitRows > 0 && content.height !== undefined) {
    // Equal 1fr rows share the height left after any implicit auto rows.
    const implicit = rowHeights.slice(explicitRows).reduce((sum, h) => sum + h, 0)
    const share = Math.max(0, (content.height - rowGap * (rowCount - 1) - implicit) / explicitRows)
    for (let row = 0; row < explicitRows; row++)
      rowHeights[row] = share
  }
  else if (explicitRows > 0) {
    const tallest = Math.max(0, ...rowHeights.slice(0, explicitRows))
    for (let row = 0; row < explicitRows; row++)
      rowHeights[row] = tallest
  }
  else if (content.height !== undefined && rowCount > 0) {
    // Auto rows share a definite height's free space (align-content: normal).
    const free = content.height - rowGap * (rowCount - 1) - rowHeights.reduce((sum, h) => sum + h, 0)
    if (free > 0)
      rowHeights.forEach((_, row) => { rowHeights[row] += free / rowCount })
  }
  const rowTops: number[] = []
  let cursor = 0
  for (const height of rowHeights) {
    rowTops.push(cursor)
    cursor += height + rowGap
  }
  const used = rowCount > 0 ? cursor - rowGap : 0

  flow.forEach((entry, slot) => {
    const row = Math.floor(slot / columns)
    const column = slot % columns
    const flowItem = item(entry.child)
    const m = margins(entry.child)
    const cellHeight = rowHeights[row]
    const align = entry.child.compilerLayout?.alignSelf
    const stretch = align === undefined || align === 'auto' || align === 'stretch'
    if (flowItem?.autoHeight && stretch)
      entry.child = resize(entry.child, { height: clampSize(cellHeight - m.top - m.bottom, flowItem.limits.minHeight, flowItem.limits.maxHeight) })
    const box = boxOf(entry.child)
    const free = Math.max(0, cellHeight - m.top - m.bottom - box.height)
    const y = align === 'center' ? free / 2 : align === 'flex-end' ? free : 0
    items[entry.index] = placeNode(entry.child, {
      x: content.x + column * (columnWidth + columnGap) + m.left,
      y: content.y + rowTops[row] + m.top + y,
      width: box.width,
      height: box.height,
    })
  })
  const minColumn = Math.max(0, ...flow.map(({ child }) => contribution(child)))
  return {
    children: items,
    width: width + sums.x,
    height: (content.height ?? used) + sums.y,
    minContentWidth: minColumn * columns + columnGap * (columns - 1) + sums.x,
    contentHeight: used + sums.y,
  }
}

// ─── Flexbox ───────────────────────────────────────────────────────────────

function layoutFlex(container: FlowContainer, children: readonly Node[]): FlowResult {
  const { items, flow } = prepare(container, children)
  const content = contentBox(container)
  const sums = insetSums(container)
  const layout = container.layout
  const row = container.mode === 'row'
  const main = row ? 'width' : 'height'
  const cross = row ? 'height' : 'width'
  const mainGap = (row ? layout?.columnGap : layout?.rowGap) ?? 0
  const crossGap = (row ? layout?.rowGap : layout?.columnGap) ?? 0
  const contentMain = row ? content.width : content.height
  const contentCross = row ? content.height : content.width
  const wrap = layout?.flexWrap === 'wrap' && contentMain !== undefined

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
    return value ?? 'stretch'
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

  // Flex base size, then the hypothetical size within the item's limits.
  const basis = (node: Node) => {
    const percent = item(node)?.basisPercent
    if (percent !== undefined && contentMain !== undefined)
      return percent * contentMain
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

  // Lines share any extra cross space (align-content: normal stretches).
  const crossGaps = crossGap * Math.max(0, lines.length - 1)
  const usedCross = lineCross.reduce((sum, size) => sum + size, 0) + crossGaps
  if (contentCross !== undefined && (wrap || lines.length === 1)) {
    if (lines.length === 1)
      lineCross[0] = contentCross
    else if (contentCross > usedCross)
      lineCross.forEach((_, i) => { lineCross[i] += (contentCross - usedCross) / lines.length })
  }
  const crossExtent = contentCross ?? lineCross.reduce((sum, size) => sum + size, 0) + crossGaps

  let lineStart = 0
  lines.forEach((line, lineIndex) => {
    const size = lineCross[lineIndex]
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
      : justify(mainExtent, usedMain, line.length, mainGap, layout?.justifyContent)
    let cursor = startOffset
    for (const entry of line) {
      const child = entry.child
      const m = margins(child)
      const auto = autoMargins(child)
      const box = boxOf(child)
      const before = (row ? m.left : m.top) + ((row ? auto.left : auto.top) ? share : 0)
      const after = (row ? m.right : m.bottom) + ((row ? auto.right : auto.bottom) ? share : 0)
      const crossFree = Math.max(0, size - marginCross(child) - box[cross])
      const [autoStart, autoEnd] = crossAutoMargins(child)
      const align = alignOf(child)
      const crossOffset = autoStart && autoEnd ? crossFree / 2
        : autoStart ? crossFree
          : autoEnd ? 0
            : align === 'center' ? crossFree / 2 : align === 'flex-end' ? crossFree : 0
      const crossBefore = (row ? m.top : m.left) + crossOffset
      const mainPos = cursor + before
      const crossPos = lineStart + crossBefore
      items[entry.index] = placeNode(child, row
        ? { x: content.x + mainPos, y: content.y + crossPos, width: box.width, height: box.height }
        : { x: content.x + crossPos, y: content.y + mainPos, width: box.width, height: box.height })
      cursor = mainPos + box[main] + after + gap
    }
    lineStart += size + crossGap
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

function justify(extent: number, used: number, count: number, gap: number, value: NativeQssResolvedLayout['justifyContent']) {
  const free = Math.max(0, extent - used)
  switch (value) {
    case 'center':
      return { gap, startOffset: free / 2 }
    case 'flex-end':
      return { gap, startOffset: free }
    case 'space-between':
      return { gap: count > 1 ? gap + free / (count - 1) : gap, startOffset: 0 }
    case 'space-around':
      return { gap: gap + free / count, startOffset: free / count / 2 }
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
