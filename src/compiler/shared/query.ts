// Read layout from a compiled surface: node boxes, scroll metrics, hit
// testing and the changes between two surfaces. `native/src/query.rs`
// implements the same functions for Rust surfaces; the shared fixture in
// `test/fixtures/query.json` keeps them equal.
import type { NativeUiSurfaceNodeProjection as Node, NativeUiSurfaceProjection as Surface, NativeUiSurfaceRect as Rect, NativeUiSurfaceTextRunProjection as Run } from '../model/surface.js'
import { nativeUiSurfaceEvents } from './surface-events.js'
import { type Affine, boxAround, childFrame, contentSpace, descend, type Frame, paddingBox, pointIn, ROOT_FRAME, scrolledSpace, stuckFrame, turnedSpace, UPRIGHT } from './space.js'

/** A scroll viewport's position and extent, in logical pixels. */
export interface NativeUiScrollMetrics {
  scrollX: number
  scrollY: number
  /**
   * The padding box that shows content, before any enclosing viewport scrolls
   * and before this node's `scale`. All lengths here are in the units its
   * content is laid out in, like the DOM's `clientWidth`.
   */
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

/** The first node with this id in document order. */
export function nativeUiSurfaceNode(surface: Surface, id: string): Node | undefined {
  return surface.root && find(surface.root, id, [])
}

/** The first run with this id and the text it is in, such as a focused link. */
export function nativeUiSurfaceRun(surface: Surface, id: string): { node: Node, run: Run } | undefined {
  const search = (node: Node): { node: Node, run: Run } | undefined => {
    const run = node.runs?.find(run => run.id === id)
    if (run)
      return { node, run }
    for (const child of node.children ?? []) {
      const found = search(child)
      if (found)
        return found
    }
    return undefined
  }
  return surface.root && search(surface.root)
}

/**
 * The upright box around the node on the stage, after enclosing viewports
 * scroll, sticky boxes stick and it and its ancestors are transformed, like
 * `getBoundingClientRect`.
 */
export function nativeUiClientRect(surface: Surface, id: string): Rect | undefined {
  const ancestors: Node[] = []
  const node = surface.root && find(surface.root, id, ancestors)
  if (!node)
    return undefined
  return boxAround(turnedSpace(stuckFrame(ancestors.reduce(childFrame, ROOT_FRAME), node).space, node), node.bounds)
}

// Sticking never makes the content larger, so this uses places in the layout.
function contentExtent(node: Node, space: Affine, extent: { right: number, bottom: number }) {
  for (const child of node.children ?? []) {
    if (!visible(child))
      continue
    const bounds = boxAround(turnedSpace(space, child), child.bounds)
    extent.right = Math.max(extent.right, bounds.x + bounds.width)
    extent.bottom = Math.max(extent.bottom, bounds.y + bounds.height)
    if (!clipsChildren(child) && child.kind !== 'Spacer')
      contentExtent(child, descend(space, child), extent)
  }
}

/** Scroll metrics of a `Scroll` node already in hand. */
export function nativeUiNodeScrollMetrics(node: Node): NativeUiScrollMetrics {
  const viewport = paddingBox(node.bounds, node.style)
  const extent = { right: viewport.x + viewport.width, bottom: viewport.y + viewport.height }
  contentExtent(node, UPRIGHT, extent)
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
 * `scroll`, into view, inside its `scroll-padding`. A sticky target counts at its place in the layout. Pass
 * it as `scrollX`/`scrollY` on the next surface.
 */
export function nativeUiScrollIntoView(surface: Surface, scroll: string, target: string, how: NativeUiScrollAlign = 'nearest'): { x: number, y: number } | undefined {
  const viewport = nativeUiSurfaceNode(surface, scroll)
  if (viewport?.kind !== 'Scroll')
    return undefined
  const ancestors: Node[] = []
  const node = find(viewport, target, ancestors)
  if (!node || node === viewport)
    return undefined
  const m = nativeUiNodeScrollMetrics(viewport)
  const at = boxAround(turnedSpace(ancestors.slice(1).reduce(descend, scrolledSpace(UPRIGHT, viewport)), node), node.bounds)
  const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max)
  const { bottom, left, right, top } = viewport.style?.scrollPadding ?? { top: 0, right: 0, bottom: 0, left: 0 }
  return {
    x: clamp(align(m.scrollX, at.x, at.width, m.viewport.x + left, Math.max(0, m.viewport.width - left - right), how), m.maxScrollX),
    y: clamp(align(m.scrollY, at.y, at.height, m.viewport.y + top, Math.max(0, m.viewport.height - top - bottom), how), m.maxScrollY),
  }
}

/** Whether a node starts a CSS stacking context in native and scene painting. */
export function establishesStackingContext(node: Node, style = node.style, opacity = (node.opacity ?? 1) * (style?.opacity ?? 1)) {
  return !!node.stackingContext || !!node.shaders?.length || (node.zIndex ?? 0) !== 0 || node.kind === 'Layer'
    || opacity < 1 || !!style?.filter?.length || style?.backdropFilter !== undefined
    || style?.rotateDeg !== undefined || style?.scale !== undefined
}

/**
 * CSS paint ranks for every node, as native hosts paint them. Stable ties
 * keep document order; a stacking context paints before its negative
 * descendants. The first node with an id owns it.
 */
export function nativeUiPaintOrder(root: Node): Map<Node, NativeUiPaintSpan> {
  return paintOrderFor(root, establishesStackingContext)
}

/** Paint ranks with the stacking contexts in effect for the current frame. */
export function paintOrderFor(root: Node, createsContext: (node: Node) => boolean): Map<Node, NativeUiPaintSpan> {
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
      if (!createsContext(child))
        collect(child, participants)
    }
  }
  const context = (node: Node) => {
    record(node)
    const participants: Node[] = []
    collect(node, participants)
    participants.sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
    for (const child of participants) {
      if (createsContext(child))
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
  return topmost(surface, x, y)
}

/**
 * The viewport that a wheel or a drag at the stage point moves: the topmost
 * `Scroll` there. Boxes painted over it do not hide it.
 */
export function nativeUiScrollAt(surface: Surface, x: number, y: number): Node | undefined {
  return topmost(surface, x, y, node => node.kind === 'Scroll' && !node.pointerEventsNone)
}

const pointerEvents = nativeUiSurfaceEvents.filter(name => !['keyDown', 'scroll', 'focus', 'blur'].includes(name))

/** Whether a node takes the pointer from what is painted below it, as `pointer-events: auto` does in the DOM backend. */
export function nativeUiTakesPointer(node: Node): boolean {
  if (node.pointerEventsNone) return false
  return ['Button', 'Panel', 'Scroll'].includes(node.kind) || !!node.intent || !!node.control || !!node.labelFor || !!node.sticky || !!node.drag
    || (node.kind === 'Backdrop' && !!node.accessibility?.disabled)
    || !!node.runs?.some(run => run.intent) || (!!node.events && pointerEvents.some(name => node.events![name]))
}

/** The topmost node at the stage point that takes the pointer, leaving out the ids that `skip` accepts. */
export function nativeUiPointerTarget(surface: Surface, x: number, y: number, skip?: (id: string) => boolean): Node | undefined {
  return topmost(surface, x, y, node => nativeUiTakesPointer(node) && !skip?.(node.id))
}

/**
 * Where a stage point falls in a node: logical pixels from its top left
 * corner, before its own and its ancestors' transforms.
 */
export function nativeUiLocalPoint(surface: Surface, id: string, x: number, y: number): { x: number, y: number } | undefined {
  const ancestors: Node[] = []
  const node = surface.root && find(surface.root, id, ancestors)
  if (!node)
    return undefined
  const space = turnedSpace(stuckFrame(ancestors.reduce(childFrame, ROOT_FRAME), node).space, node)
  const [left, top] = pointIn(contentSpace(space, node), x, y)
  return { x: left - node.bounds.x, y: top - node.bounds.y }
}

function topmost(surface: Surface, x: number, y: number, accepts?: (node: Node) => boolean): Node | undefined {
  const root = surface.root
  if (!root)
    return undefined
  const spans = nativeUiPaintOrder(root)
  const hit = (space: Affine, r: Rect) => {
    const [left, top] = pointIn(space, x, y)
    return left >= r.x && top >= r.y && left < r.x + r.width && top < r.y + r.height
  }
  let best: { rank: number, node: Node } | undefined
  const stack: [Node, Frame][] = [[root, ROOT_FRAME]]
  while (stack.length) {
    const [node, frame] = stack.pop()!
    if (!visible(node))
      continue
    const rank = spans.get(node)?.start ?? 0
    const turned = turnedSpace(stuckFrame(frame, node).space, node)
    if ((!best || rank > best.rank) && (!accepts || accepts(node)) && hit(turned, node.bounds))
      best = { rank, node }
    const content = contentSpace(turned, node)
    if (node.kind === 'Spacer' || (clipsChildren(node) && !hit(content, paddingBox(node.bounds, node.style))))
      continue
    const inner = childFrame(frame, node)
    for (const child of node.children ?? []) stack.push([child, inner])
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
