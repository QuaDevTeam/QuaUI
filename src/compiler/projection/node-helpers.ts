import type {
  NativeQssResolvedBounds,
  NativeQssResolvedLayout,
  NativeQuiProp,
  NativeUiSurfaceNodeProjection,
  NativeUiSurfaceRect,
} from '../model/types.js'
import { numberProp } from './props.js'

export const ZERO_RECT: NativeUiSurfaceRect = {
  x: 0,
  y: 0,
  width: 0,
  height: 0,
}

export type NativeQuiNumberPropResolver = (
  props: readonly NativeQuiProp[],
  name: string,
) => number | undefined

export function rectFromProps(
  props: readonly NativeQuiProp[],
  bounds: NativeQssResolvedBounds | undefined,
  parentBounds: NativeUiSurfaceRect | undefined,
  resolveNumberProp: NativeQuiNumberPropResolver = numberProp,
  layout?: NativeQssResolvedLayout,
): NativeUiSurfaceRect {
  return authoredBounds(name => resolveNumberProp(props, name), bounds, parentBounds, layout)
}

export function authoredBounds(
  number: (name: string) => number | undefined,
  bounds?: NativeQssResolvedBounds,
  parent?: NativeUiSurfaceRect,
  layout?: NativeQssResolvedLayout,
): NativeUiSurfaceRect {
  const axis = (origin: number | undefined, extent: number, start: number | undefined, end: number | undefined,
    size: number | undefined, before = 0, after = 0) => {
    if (origin !== undefined && layout?.position === 'absolute') {
      const length = size ?? (start !== undefined && end !== undefined ? Math.max(0, extent - start - end - before - after) : 0)
      const offset = start !== undefined ? start + before : end !== undefined ? extent - end - length - after : before
      return [origin + offset, length] as const
    }
    return [start ?? (end !== undefined && origin !== undefined ? origin + extent - (size ?? 0) - end : 0), size ?? 0] as const
  }
  const [x, width] = axis(parent?.x, parent?.width ?? 0, number('x') ?? bounds?.x, bounds?.right,
    number('width') ?? bounds?.width, layout?.margin?.left, layout?.margin?.right)
  const [y, height] = axis(parent?.y, parent?.height ?? 0, number('y') ?? bounds?.y, bounds?.bottom,
    number('height') ?? bounds?.height, layout?.margin?.top, layout?.margin?.bottom)
  return { x, y, width, height }
}

export function pruneSurfaceNode(node: NativeUiSurfaceNodeProjection): NativeUiSurfaceNodeProjection {
  if (node.clipChildren === undefined)
    delete node.clipChildren
  if (node.zIndex === undefined)
    delete node.zIndex
  if (node.opacity === undefined)
    delete node.opacity
  if (node.scrollOffsetX === undefined)
    delete node.scrollOffsetX
  if (node.scrollOffsetY === undefined)
    delete node.scrollOffsetY
  if (!node.text)
    delete node.text
  if (!node.image)
    delete node.image
  if (!node.intent)
    delete node.intent
  if (!node.control)
    delete node.control
  if (node.kind === 'Canvas')
    node.canvas ??= { commands: [] }
  else
    delete node.canvas
  if (node.kind === 'Embed')
    node.embed ??= {}
  else
    delete node.embed
  if (!node.style || Object.keys(node.style).length === 0)
    delete node.style
  if (!node.stateStyles || Object.keys(node.stateStyles).length === 0)
    delete node.stateStyles
  if (!node.transitions || node.transitions.length === 0)
    delete node.transitions
  if (!node.provenance || Object.keys(node.provenance).length === 0)
    delete node.provenance
  if (!node.children || node.children.length === 0)
    delete node.children
  return node
}
