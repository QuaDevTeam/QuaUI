// Read layout from a compiled surface: node boxes, scroll metrics, hit
// testing and the changes between two surfaces. `native/src/query.rs`
// implements the same functions for Rust surfaces; the shared fixture in
// `test/fixtures/query.json` keeps them equal.
import type { NativeUiSurfaceNodeProjection as Node, NativeUiSurfaceProjection as Surface, NativeUiSurfaceRect as Rect } from '../model/surface.js'

/** A scroll viewport's position and extent, in logical pixels. */
export interface NativeUiScrollMetrics {
  scrollX: number
  scrollY: number
  /** The padding box that shows content, in stage coordinates before any enclosing viewport scrolls. */
  viewport: Rect
  /** The scrollable area measured from the viewport's top-left corner. */
  contentWidth: number
  contentHeight: number
  maxScrollX: number
  maxScrollY: number
}

/** Where `nativeUiScrollIntoView` places the target, as in the DOM's `scrollIntoView`. */
export type NativeUiScrollAlign = 'nearest' | 'start' | 'center' | 'end'

export interface NativeUiLayoutChange {
  id: string
  /** `resized` when the width or height changed, `moved` when only the position did. */
  kind: 'added' | 'removed' | 'resized' | 'moved'
  before?: Rect
  after?: Rect
}

/** A CSS paint position. `last` covers descendants. */
export interface NativeUiPaintSpan { start: number, last: number }

const visible = (node: Node) => node.visible !== false
const clipsChildren = (node: Node) => !!node.clipChildren || node.kind === 'SafeArea' || node.kind === 'Scroll'
const shifted = (rect: Rect, dx: number, dy: number): Rect => ({ ...rect, x: rect.x - dx, y: rect.y - dy })

function paddingBox(node: Node): Rect {
  const style = node.style
  const edge = (side?: number) => style?.borderStyle === 'none' ? 0 : side ?? style?.borderWidth ?? 0
  const left = edge(style?.borderLeftWidth), top = edge(style?.borderTopWidth)
  const { x, y, width, height } = node.bounds
  return {
    x: x + left,
    y: y + top,
    width: Math.max(0, width - left - edge(style?.borderRightWidth)),
    height: Math.max(0, height - top - edge(style?.borderBottomWidth)),
  }
}

function find(node: Node, id: string, ancestors: Node[]): Node | undefined {
  if (node.id === id)
    return node
  ancestors.push(node)
  for (const child of node.children ?? []) {
    const found = find(child, id, ancestors)
    if (found)
      return found
  }
  ancestors.pop()
  return undefined
}

const scrolled = (ancestors: readonly Node[]) => ancestors
  .filter(a => a.kind === 'Scroll')
  .reduce(([x, y], a) => [x + (a.scrollOffsetX ?? 0), y + (a.scrollOffsetY ?? 0)], [0, 0])

/** The first node with this id in document order. */
export function nativeUiSurfaceNode(surface: Surface, id: string): Node | undefined {
  return surface.root && find(surface.root, id, [])
}

/** Where the node's border box appears on the stage after enclosing viewports scroll, like `getBoundingClientRect`. */
export function nativeUiClientRect(surface: Surface, id: string): Rect | undefined {
  const ancestors: Node[] = []
  const node = surface.root && find(surface.root, id, ancestors)
  if (!node)
    return undefined
  const [dx, dy] = scrolled(ancestors)
  return shifted(node.bounds, dx, dy)
}

function contentExtent(node: Node, extent: { right: number, bottom: number }) {
  for (const child of node.children ?? []) {
    if (!visible(child))
      continue
    extent.right = Math.max(extent.right, child.bounds.x + child.bounds.width)
    extent.bottom = Math.max(extent.bottom, child.bounds.y + child.bounds.height)
    if (!clipsChildren(child) && child.kind !== 'Spacer')
      contentExtent(child, extent)
  }
}

/** Scroll metrics of a `Scroll` node already in hand. */
export function nativeUiNodeScrollMetrics(node: Node): NativeUiScrollMetrics {
  const viewport = paddingBox(node)
  const extent = { right: viewport.x + viewport.width, bottom: viewport.y + viewport.height }
  contentExtent(node, extent)
  const contentWidth = extent.right - viewport.x
  const contentHeight = extent.bottom - viewport.y
  return {
    scrollX: node.scrollOffsetX ?? 0,
    scrollY: node.scrollOffsetY ?? 0,
    viewport,
    contentWidth,
    contentHeight,
    maxScrollX: Math.max(0, contentWidth - viewport.width),
    maxScrollY: Math.max(0, contentHeight - viewport.height),
  }
}

/** The position and extent of the scroll viewport with this id. */
export function nativeUiScrollMetrics(surface: Surface, id: string): NativeUiScrollMetrics | undefined {
  const node = nativeUiSurfaceNode(surface, id)
  return node?.kind === 'Scroll' ? nativeUiNodeScrollMetrics(node) : undefined
}

function align(current: number, start: number, size: number, viewStart: number, viewSize: number, how: NativeUiScrollAlign) {
  const toStart = current + start - viewStart
  const toEnd = current + (start + size) - (viewStart + viewSize)
  switch (how) {
    case 'start': return toStart
    case 'end': return toEnd
    case 'center': return current + (start + size / 2) - (viewStart + viewSize / 2)
    default:
      if (start < viewStart || size > viewSize)
        return toStart
      return start + size > viewStart + viewSize ? toEnd : current
  }
}

/**
 * The `{ x, y }` offset that brings `target`, a descendant of the viewport
 * `scroll`, into view. Pass it as `scrollX`/`scrollY` on the next surface.
 */
export function nativeUiScrollIntoView(surface: Surface, scroll: string, target: string, how: NativeUiScrollAlign = 'nearest'): { x: number, y: number } | undefined {
  const viewport = nativeUiSurfaceNode(surface, scroll)
  if (viewport?.kind !== 'Scroll')
    return undefined
  const ancestors: Node[] = []
  const node = find(viewport, target, ancestors)
  if (!node || node === viewport)
    return undefined
  const [dx, dy] = scrolled(ancestors.slice(1))
  const m = nativeUiNodeScrollMetrics(viewport)
  const at = shifted(node.bounds, dx + m.scrollX, dy + m.scrollY)
  const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max)
  return {
    x: clamp(align(m.scrollX, at.x, at.width, m.viewport.x, m.viewport.width, how), m.maxScrollX),
    y: clamp(align(m.scrollY, at.y, at.height, m.viewport.y, m.viewport.height, how), m.maxScrollY),
  }
}

/** Whether a node starts a CSS stacking context in native and scene painting. */
export function establishesStackingContext(node: Node) {
  return !!node.stackingContext || !!node.shaders?.length || (node.zIndex ?? 0) !== 0 || node.kind === 'Layer'
    || (node.opacity ?? 1) * (node.style?.opacity ?? 1) < 1 || node.style?.filter !== undefined
    || node.style?.backdropFilter !== undefined || node.style?.rotateDeg !== undefined
}

/**
 * CSS paint ranks for every node, as native hosts paint them. Stable ties
 * keep document order; a stacking context paints before its negative
 * descendants. The first node with an id owns it.
 */
export function nativeUiPaintOrder(root: Node): Map<Node, NativeUiPaintSpan> {
  const spans = new Map<Node, NativeUiPaintSpan>()
  let next = 0
  const record = (node: Node) => {
    let span = spans.get(node)
    if (!span) {
      span = { start: next, last: next }
      spans.set(node, span)
    }
    next++
    return span
  }
  // With no nonzero stack levels, even an isolated context stays in
  // document order. Compute both ends of each visible span in one walk.
  const hasStackLevel = (node: Node): boolean => !!node.zIndex || !!node.children?.some(child => visible(child) && hasStackLevel(child))
  if (!hasStackLevel(root)) {
    const visit = (node: Node): number => {
      const span = record(node)
      let last = span.start
      for (const child of node.children ?? []) {
        if (visible(child)) last = Math.max(last, visit(child))
      }
      span.last = last
      return last
    }
    visit(root)
    return spans
  }
  const collect = (node: Node, participants: Node[]) => {
    for (const child of node.children ?? []) {
      if (!visible(child))
        continue
      participants.push(child)
      if (!establishesStackingContext(child))
        collect(child, participants)
    }
  }
  const context = (node: Node) => {
    record(node)
    const participants: Node[] = []
    collect(node, participants)
    participants.sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
    for (const child of participants) {
      if (establishesStackingContext(child))
        context(child)
      else
        record(child)
    }
  }
  const finish = (node: Node): number => {
    const span = spans.get(node) ?? { start: 0, last: 0 }
    let last = span.start
    for (const child of node.children ?? []) {
      if (visible(child))
        last = Math.max(last, finish(child))
    }
    if (spans.has(node))
      span.last = last
    return last
  }
  context(root)
  finish(root)
  return spans
}

/**
 * The topmost visible node whose box contains the stage point, after
 * scrolling and inside every clipping ancestor, like `elementFromPoint`.
 */
export function nativeUiNodeAt(surface: Surface, x: number, y: number): Node | undefined {
  const root = surface.root
  if (!root)
    return undefined
  const spans = nativeUiPaintOrder(root)
  const inside = (r: Rect) => x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height
  let best: { rank: number, node: Node } | undefined
  const stack: [Node, number, number][] = [[root, 0, 0]]
  while (stack.length) {
    const [node, dx, dy] = stack.pop()!
    if (!visible(node))
      continue
    const rank = spans.get(node)?.start ?? 0
    if (inside(shifted(node.bounds, dx, dy)) && (!best || rank > best.rank))
      best = { rank, node }
    if (node.kind === 'Spacer' || (clipsChildren(node) && !inside(shifted(paddingBox(node), dx, dy))))
      continue
    const [cx, cy] = node.kind === 'Scroll' ? [dx + (node.scrollOffsetX ?? 0), dy + (node.scrollOffsetY ?? 0)] : [dx, dy]
    for (const child of node.children ?? []) stack.push([child, cx, cy])
  }
  return best?.node
}

/**
 * What moved, resized, appeared or disappeared since `previous`, by id, in
 * layout coordinates: this surface's document order, then removals.
 */
export function nativeUiLayoutChanges(next: Surface, previous: Surface): NativeUiLayoutChange[] {
  const boxes = (surface: Surface) => {
    const out: [string, Rect][] = []
    const walk = (node: Node) => {
      out.push([node.id, node.bounds])
      node.children?.forEach(walk)
    }
    if (surface.root)
      walk(surface.root)
    return out
  }
  const index = (list: [string, Rect][]) => {
    const map = new Map<string, Rect>()
    for (const [id, rect] of list) {
      if (!map.has(id))
        map.set(id, rect)
    }
    return map
  }
  const before = boxes(previous), after = boxes(next)
  const old = index(before), fresh = index(after)
  const changes: NativeUiLayoutChange[] = []
  const seen = new Set<string>()
  for (const [id, rect] of after) {
    if (seen.has(id))
      continue
    seen.add(id)
    const was = old.get(id)
    const kind = !was ? 'added'
      : was.width !== rect.width || was.height !== rect.height ? 'resized'
        : was.x !== rect.x || was.y !== rect.y ? 'moved' : undefined
    if (kind)
      changes.push(was ? { id, kind, before: was, after: rect } : { id, kind, after: rect })
  }
  const gone = new Set<string>()
  for (const [id, rect] of before) {
    if (!fresh.has(id) && !gone.has(id)) {
      gone.add(id)
      changes.push({ id, kind: 'removed', before: rect })
    }
  }
  return changes
}
