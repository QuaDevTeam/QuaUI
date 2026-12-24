import type { NativeUiSurfaceNodeProjection, NativeUiSurfaceRect as Rect, NativeUiSurfaceStickyProjection } from '../model/surface.js'
import type { NativeUiCompilerSurfaceNodeProjection as Node } from './layout.js'
import { nativeUiNodeScrollMetrics } from '../shared/query.js'
import { contentBox } from '../shared/space.js'

/**
 * Give every `position: sticky` node inside a `Scroll` its `sticky` field once
 * the layout is final. A box that clips without scrolling takes the place of
 * the viewport, so nothing in it sticks. Without an authored `z-index` a
 * sticky node is painted above its siblings, inside a stacking context of
 * their parent. Mirrors `native/src/author/sticky.rs`.
 */
export function resolveSticky(node: Node, viewport?: Rect): void {
  const view = node.kind === 'Scroll' ? contentBox(node.bounds, node.style)
    : node.clipChildren || node.kind === 'SafeArea' ? undefined : viewport
  let area: Rect | undefined
  for (const [index, child] of ((node.children ?? []) as Node[]).entries()) {
    if (child.intrinsic?.resizes !== undefined) {
      follow(child, node.children![index - 1])
      continue
    }
    const insets = view && child.intrinsic?.sticky?.(view)
    if (insets && Object.values(insets).some(inset => inset !== undefined)) {
      area ??= containingArea(node)
      child.sticky = stickyIn(area, child, insets)
      if (child.zIndex === undefined) {
        child.zIndex = 1
        node.stackingContext = true
      }
    }
    resolveSticky(child, view)
  }
}

/** The handle of a sticky cell moves with it. */
function follow(handle: Node, cell: NativeUiSurfaceNodeProjection) {
  if (!cell.sticky) return
  const { bottom, left, right, top, within } = cell.sticky
  const x = handle.bounds.x - cell.bounds.x, y = handle.bounds.y - cell.bounds.y
  const endX = x + handle.bounds.width - cell.bounds.width, endY = y + handle.bounds.height - cell.bounds.height
  handle.sticky = {
    ...(top !== undefined ? { top: top + y } : {}),
    ...(right !== undefined ? { right: right - endX } : {}),
    ...(bottom !== undefined ? { bottom: bottom - endY } : {}),
    ...(left !== undefined ? { left: left + x } : {}),
    within: { x: within.x + x, y: within.y + y, width: within.width + endX - x, height: within.height + endY - y },
  }
  handle.zIndex ??= cell.zIndex
}

/** Where the children of a node may stick: its content box, or all the content of a viewport. */
function containingArea(node: Node): Rect {
  // Cells cover their row, whatever its padding.
  if (node.intrinsic?.tableRow) return node.bounds
  const box = contentBox(node.bounds, node.style)
  if (node.kind !== 'Scroll') return box
  const { contentHeight, contentWidth, viewport } = nativeUiNodeScrollMetrics(node)
  return {
    ...box,
    width: Math.max(box.width, viewport.x + contentWidth - box.x),
    height: Math.max(box.height, viewport.y + contentHeight - box.y),
  }
}

/** CSS places the untransformed margin box, so carry its rules over to `bounds`. */
function stickyIn(area: Rect, { bounds, compilerLayout, intrinsic }: Node, { bottom, left, right, top }: Omit<NativeUiSurfaceStickyProjection, 'within'>): NativeUiSurfaceStickyProjection {
  const box = intrinsic!.box, margin = compilerLayout?.margin
  const before = { x: bounds.x - box.x, y: bounds.y - box.y }
  const after = { x: before.x + bounds.width - box.width, y: before.y + bounds.height - box.height }
  const x = area.x + (margin?.left ?? 0) + before.x, y = area.y + (margin?.top ?? 0) + before.y
  return {
    ...(top !== undefined ? { top: top + before.y } : {}),
    ...(right !== undefined ? { right: right - after.x } : {}),
    ...(bottom !== undefined ? { bottom: bottom - after.y } : {}),
    ...(left !== undefined ? { left: left + before.x } : {}),
    within: {
      x,
      y,
      width: Math.max(0, area.x + area.width - (margin?.right ?? 0) + after.x - x),
      height: Math.max(0, area.y + area.height - (margin?.bottom ?? 0) + after.y - y),
    },
  }
}
