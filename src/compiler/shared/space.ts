// Coordinates across scaled nodes. A node's `bounds` is in its parent's layout
// space. Its own content is laid out before `scale`, from the box's top-left
// corner. `native/src/space.rs` implements the same mapping.
import type { NativeQssResolvedStyle as Style, NativeQssScaleValue as Scale } from '../model/qss.js'
import type { NativeUiSurfaceNodeProjection as Node, NativeUiSurfaceRect as Rect } from '../model/surface.js'
import { nativeQssContentBounds, nativeQssPaddingBounds } from '../projection/layout.js'

/** Where a layout space sits on the stage: scale about its origin, then move. */
export interface Space { x: number, y: number, scale: Scale }

const ONE: Scale = { x: 1, y: 1 }
/** The smallest painted scale. It keeps the layout box recoverable from a node scaled to nothing. */
export const MIN_SCALE = 2 ** -20
export const STAGE: Space = { x: 0, y: 0, scale: ONE }

/** The scale to paint with, 1 on both axes when the node is not scaled. */
export function paintedScale(style: Style | undefined): Scale {
  const scale = style?.scale
  if (!scale) return ONE
  const axis = (value: number) => Number.isFinite(value) ? Math.max(MIN_SCALE, value) : 1
  return { x: axis(scale.x), y: axis(scale.y) }
}

/** The border box before `scale`, with the same top-left corner as `bounds`. */
export function layoutBox(bounds: Rect, style: Style | undefined): Rect {
  const scale = paintedScale(style)
  return { ...bounds, width: bounds.width / scale.x, height: bounds.height / scale.y }
}

/** The padding box in the coordinates of the children's `bounds`. */
export const paddingBox = (bounds: Rect, style: Style | undefined) => nativeQssPaddingBounds(layoutBox(bounds, style), style)
/** Where text and media go, in the coordinates of the children's `bounds`. */
export const contentBox = (bounds: Rect, style: Style | undefined) => nativeQssContentBounds(layoutBox(bounds, style), style)

/** A rectangle of a space on the stage. */
export function onStage({ x, y, scale }: Space, rect: Rect): Rect {
  return { x: rect.x * scale.x + x, y: rect.y * scale.y + y, width: rect.width * scale.x, height: rect.height * scale.y }
}

/** The space a node lays its padding, text and descendants out in, before its own scrolling. */
export function insideNode(space: Space, node: Node, bounds: Rect = node.bounds, style: Style | undefined = node.style): Space {
  const scale = paintedScale(style)
  return {
    x: space.x + space.scale.x * (bounds.x - node.bounds.x * scale.x),
    y: space.y + space.scale.y * (bounds.y - node.bounds.y * scale.y),
    scale: { x: scale.x * space.scale.x, y: scale.y * space.scale.y },
  }
}

export function scrolledBy(space: Space, x = 0, y = 0): Space {
  return { x: space.x - x * space.scale.x, y: space.y - y * space.scale.y, scale: space.scale }
}

/** A layout space that may also be turned: `[a, b, c, d, e, f]` as in CSS `matrix()`. */
export type Affine = readonly [number, number, number, number, number, number]

export const UPRIGHT: Affine = [1, 0, 0, 1, 0, 0]

const shift = ([a, b, c, d, e, f]: Affine, x: number, y: number): Affine => [a, b, c, d, e + a * x + c * y, f + b * x + d * y]

/** The space `bounds` of a node is painted in: its parent's, turned about the center of the box. */
export function turnedSpace(space: Affine, node: Node): Affine {
  const radians = paintedRotation(node.style)
  if (!radians) return space
  const x = node.bounds.x + node.bounds.width / 2, y = node.bounds.y + node.bounds.height / 2
  const { cos, sin } = direction(radians)
  const [a, b, c, d, e, f] = shift(space, x, y)
  return shift([a * cos + c * sin, b * cos + d * sin, c * cos - a * sin, d * cos - b * sin, e, f], -x, -y)
}

/** The space of a node's padding, text and descendants in its {@link turnedSpace}, before its own scrolling. */
export function contentSpace(turned: Affine, node: Node): Affine {
  const { x, y } = node.bounds, scale = paintedScale(node.style)
  const [a, b, c, d, e, f] = shift(turned, x - x * scale.x, y - y * scale.y)
  return [a * scale.x, b * scale.x, c * scale.y, d * scale.y, e, f]
}

/** A node's content space after it scrolls. */
export function scrolledSpace(content: Affine, node: Node): Affine {
  return node.kind === 'Scroll' ? shift(content, -(node.scrollOffsetX ?? 0), -(node.scrollOffsetY ?? 0)) : content
}

/** The space the children of a node in `space` are laid out in. */
export const descend = (space: Affine, node: Node) => scrolledSpace(contentSpace(turnedSpace(space, node), node), node)

/**
 * The part of its content that a `Scroll` shows inside its padding, in the
 * coordinates of its children's `bounds`. Pass it to {@link nativeUiStickyShift}.
 */
export function nativeUiScrolledView(node: Node, x = node.scrollOffsetX ?? 0, y = node.scrollOffsetY ?? 0): Rect {
  const box = contentBox(node.bounds, node.style)
  return { ...box, x: box.x + x, y: box.y + y }
}

/**
 * How far `position: sticky` moves a node from its `bounds` on each axis.
 * `view` is the {@link nativeUiScrolledView} of its viewport. As in CSS, the left and
 * top edges win over the right and bottom ones.
 */
export function nativeUiStickyShift({ bounds, sticky }: Node, view: Rect | undefined): [number, number] {
  if (!sticky || !view) return [0, 0]
  const { bottom, left, right, top, within } = sticky
  const axis = (start: number, size: number, viewStart: number, viewSize: number, first: number, room: number, before?: number, after?: number) => {
    let moved = 0
    if (after !== undefined)
      moved = Math.max(Math.min(0, viewStart + viewSize - after - start - size), Math.min(0, first - start))
    if (before !== undefined)
      moved += Math.min(Math.max(0, viewStart + before - start - moved), Math.max(0, first + room - start - size - moved))
    return moved
  }
  return [
    axis(bounds.x, bounds.width, view.x, view.width, within.x, within.width, left, right),
    axis(bounds.y, bounds.height, view.y, view.height, within.y, within.height, top, bottom),
  ]
}

/** A layout space and what its viewport shows of it, as far as sticky boxes need. */
export interface Frame { space: Affine, view?: Rect }

export const ROOT_FRAME: Frame = { space: UPRIGHT }

/** The frame `bounds` of a node is painted in, after it sticks to its viewport. */
export function stuckFrame(frame: Frame, node: Node): Frame {
  const [x, y] = nativeUiStickyShift(node, frame.view)
  if (!frame.view || (!x && !y)) return frame
  return { space: shift(frame.space, x, y), view: { ...frame.view, x: frame.view.x - x, y: frame.view.y - y } }
}

/** The frame of a node's children. */
export function childFrame(frame: Frame, node: Node): Frame {
  const { space, view } = stuckFrame(frame, node)
  return { space: descend(space, node), view: node.kind === 'Scroll' ? nativeUiScrolledView(node) : view }
}

/** The upright box around a rectangle of a space. */
export function boxAround([a, b, c, d, e, f]: Affine, { x, y, width, height }: Rect): Rect {
  return {
    x: a * x + c * y + e + Math.min(0, a * width) + Math.min(0, c * height),
    y: b * x + d * y + f + Math.min(0, b * width) + Math.min(0, d * height),
    width: Math.abs(a * width) + Math.abs(c * height),
    height: Math.abs(b * width) + Math.abs(d * height),
  }
}

/** The point of a space shown at a stage point. */
export function pointIn([a, b, c, d, e, f]: Affine, x: number, y: number): [number, number] {
  const determinant = a * d - b * c
  return [(d * (x - e) - c * (y - f)) / determinant, (a * (y - f) - b * (x - e)) / determinant]
}

const round = (value: number) => Math.floor(value * 1e6 + 0.5) / 1e6

const CENTER = { x: 0.5, y: 0.5 }

/** The clockwise angle to paint with, in radians. */
export function paintedRotation(style: Style | undefined): number {
  const degrees = (style?.rotateDeg ?? 0) % 360
  return Number.isFinite(degrees) ? degrees * Math.PI / 180 : 0
}

/** Rounded so that right angles are exact and every backend agrees. */
export function direction(radians: number) {
  const round = (value: number) => Math.floor(value * 1e12 + 0.5) / 1e12
  return { cos: round(Math.cos(radians)), sin: round(Math.sin(radians)) }
}

export function rotatePoint(x: number, y: number, radians: number): [number, number] {
  const { cos, sin } = direction(radians)
  return [x * cos - y * sin, x * sin + y * cos]
}

/**
 * Hosts rotate a node about the center of `bounds`. This is how far rotating a
 * box of that size about `transform-origin` moves its center.
 */
function swing(width: number, height: number, style: Style | undefined): [number, number] {
  const radians = paintedRotation(style), origin = style?.transformOrigin
  if (!radians || !origin || (origin.x === 0.5 && origin.y === 0.5)) return [0, 0]
  const x = (0.5 - origin.x) * width, y = (0.5 - origin.y) * height
  const [turnedX, turnedY] = rotatePoint(x, y, radians)
  return [turnedX - x, turnedY - y]
}

/** `transform-origin` for an element at its {@link placementBox}, when it is not the center. */
export function cssTransformOrigin(style: Style): string | undefined {
  const { x, y } = style.transformOrigin ?? CENTER
  return x === 0.5 && y === 0.5 ? undefined : `${x * 100}% ${y * 100}%`
}

/**
 * The box CSS scales and rotates about the origin to give `bounds`, to a
 * millionth of a pixel. It does not change with `scale` or `rotate`, so
 * transitions animate them apart.
 */
export function placementBox(bounds: Rect, style: Style | undefined): Rect {
  const scale = paintedScale(style)
  const [dx, dy] = swing(bounds.width, bounds.height, style)
  if (scale.x === 1 && scale.y === 1 && !dx && !dy) return bounds
  const origin = style?.transformOrigin ?? CENTER
  const width = round(bounds.width / scale.x), height = round(bounds.height / scale.y)
  return { x: round(bounds.x - dx - (width - bounds.width) * origin.x), y: round(bounds.y - dy - (height - bounds.height) * origin.y), width, height }
}

/** The painted box for a {@link placementBox}. */
export function placedBox(layout: Rect, style: Style | undefined): Rect {
  const scale = paintedScale(style)
  const width = layout.width * scale.x, height = layout.height * scale.y
  const [dx, dy] = swing(width, height, style)
  if (scale.x === 1 && scale.y === 1 && !dx && !dy) return layout
  const origin = style?.transformOrigin ?? CENTER
  return { x: layout.x + dx + (layout.width - width) * origin.x, y: layout.y + dy + (layout.height - height) * origin.y, width, height }
}
