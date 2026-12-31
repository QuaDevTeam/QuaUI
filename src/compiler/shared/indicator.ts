import type { NativeQssResolvedStyle } from '../model/qss.js'
import type { NativeUiSurfaceNodeProjection as Node, NativeUiSurfaceRect as Rect } from '../model/surface.js'
import { contentBox } from './space.js'

/**
 * The mark a base control paints over its box, in the coordinates of its
 * children's `bounds`. Every
 * backend draws the same geometry in the node's `color`, so a checkbox or
 * radio is styled like any other box: size, padding, border and radius come
 * from its style and padding sizes the mark.
 *
 * Mirrors `quaui::paint::indicator` in Rust.
 */
export type NativeUiSurfaceIndicator
  = | { kind: 'check', points: readonly [number, number][], strokeWidth: number }
    | { kind: 'dash', rect: Rect }
    | { kind: 'dot', rect: Rect }
    | { kind: 'fill', rect: Rect, radius: number }

/** Check-mark vertices in a unit square centered in the content box. */
export const CHECK_MARK_POINTS = [[0.18, 0.52], [0.42, 0.74], [0.82, 0.28]] as const
/** Stroke width of the check and height of the dash, as a fraction of the square. */
export const MARK_STROKE = 0.14

export function nativeUiSurfaceIndicator(node: Node, bounds: Rect = node.bounds, style: NativeQssResolvedStyle = node.style ?? {}): NativeUiSurfaceIndicator | undefined {
  const control = node.control
  if (control?.kind !== 'checkbox' && control?.kind !== 'radio' && control?.kind !== 'progress')
    return undefined
  // Marks are laid out before `scale`, so a scaled box gets a scaled mark.
  const content = contentBox(bounds, style)
  const side = Math.min(content.width, content.height)
  const square = {
    x: content.x + (content.width - side) / 2,
    y: content.y + (content.height - side) / 2,
    width: side,
    height: side,
  }
  if (control.kind === 'progress') {
    if (control.value === undefined || !Number.isFinite(control.value) || !Number.isFinite(control.max) || control.max <= 0)
      return undefined
    const fraction = Math.min(1, Math.max(0, control.value / control.max))
    const border = style.borderStyle === 'none' ? 0 : style.borderWidth ?? 0
    return {
      kind: 'fill',
      rect: { ...content, width: content.width * fraction },
      radius: Math.min(content.height / 2, Math.max(0, (style.borderRadius ?? 0) - border)),
    }
  }
  if (side <= 0)
    return undefined
  if (control.kind === 'radio')
    return control.checked ? { kind: 'dot', rect: square } : undefined
  const stroke = Math.max(1.5, side * MARK_STROKE)
  if (control.indeterminate) {
    const width = side * 0.64
    return { kind: 'dash', rect: { x: square.x + (side - width) / 2, y: square.y + (side - stroke) / 2, width, height: stroke } }
  }
  if (!control.checked)
    return undefined
  return {
    kind: 'check',
    points: CHECK_MARK_POINTS.map(([x, y]) => [square.x + x * side, square.y + y * side] as [number, number]),
    strokeWidth: stroke,
  }
}
