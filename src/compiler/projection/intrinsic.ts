import type { NativeQssResolvedBounds, NativeQssResolvedLayout, NativeQssResolvedStyle, NativeQssTransformValue } from '../model/qss.js'
import type { NativeUiSurfaceNodeKind, NativeUiSurfaceRect } from '../model/surface.js'
import { clampSize, layoutFlowContainer, placeNode, type FlowItem, type FlowMode, type SizeLimits } from './flow.js'
import {
  nativeQssBoxInsets,
  nativeQssPaddingBounds,
  type NativeUiCompilerSurfaceNodeProjection as Node,
  type NativeUiLayoutConstraint,
} from './layout.js'
import { authoredBounds } from './node-helpers.js'
import { isMeasuredTextKind, measureNodeText, type NativeUiTextMeasure } from './text-measure.js'

/** What a parent passes down while compiling a TSX child. */
export interface TsxLayoutConstraint extends NativeUiLayoutConstraint {
  /** Width that content may wrap to: the nearest definite content width. */
  availableWidth?: number
  /** The containing block's content box, for percentages of flow children. */
  percentBase?: { width?: number, height?: number }
  /** A block container's content width; an auto-width child fills it. */
  fillWidth?: number
  /** A block-level child of a block container, whose margins may collapse. */
  inBlock?: boolean
}

export interface TsxNodeLayoutInput {
  /** The authored component kind, such as `Label`. */
  kind: string
  projectedKind: NativeUiSurfaceNodeKind
  props: Readonly<Record<string, unknown>>
  resolved: NativeQssResolvedBounds | undefined
  layout: NativeQssResolvedLayout | undefined
  style: NativeQssResolvedStyle | undefined
  /** The parent's padding box, the containing block of absolute children. */
  parentBounds: NativeUiSurfaceRect | undefined
  constraint: TsxLayoutConstraint
  measure: NativeUiTextMeasure
  text: string | undefined
  transform?: NativeQssTransformValue
  stateTransforms?: Readonly<Record<string, NativeQssTransformValue | undefined>>
  /** Compile the children inside the given padding box. */
  children: (paddingBox: NativeUiSurfaceRect, constraint: TsxLayoutConstraint) => Node[]
}

export interface TsxNodeLayout {
  /** Final untransformed border box (the layout box). */
  bounds: NativeUiSurfaceRect
  children: Node[]
  intrinsic: Omit<FlowItem, 'relayout'>
}

function lazy(compute: () => number): () => number {
  let value: number | undefined
  return () => (value ??= compute())
}

function flowMode(kind: NativeUiSurfaceNodeKind): FlowMode {
  switch (kind) {
    case 'Row':
      return 'row'
    case 'Column':
      return 'column'
    case 'Grid':
      return 'grid'
    case 'Stack':
      return 'overlay'
    default:
      return 'block'
  }
}

/**
 * Size a TSX node as CSS does, then lay out its children. Text, Button and
 * Label leaves are measured; containers size from their flow children; empty
 * boxes take their padding and border. The result is the untransformed
 * layout box; the parent positions it and applies offsets and transforms.
 */
export function layoutTsxNode(input: TsxNodeLayoutInput): TsxNodeLayout {
  const { constraint, style, props } = input
  const layout = gridLayout(input)
  const percent = layout?.percent
  const insetFix = layout?.percentInset ?? { x: 0, y: 0 }
  const absolute = layout?.position === 'absolute'
  const base = absolute
    ? { width: input.parentBounds?.width, height: input.parentBounds?.height }
    : constraint.percentBase ?? {}
  const fraction = (value: number | undefined, of: number | undefined, inset = 0) =>
    value === undefined || of === undefined ? undefined : value * of + inset
  const num = (key: string) => typeof props[key] === 'number' ? props[key] as number : undefined

  // Explicit sizes: a prop, a px length, then a percentage of the containing block.
  const width = num('width') ?? input.resolved?.width ?? fraction(percent?.width, base.width, insetFix.x)
  const height = num('height') ?? input.resolved?.height ?? fraction(percent?.height, base.height, insetFix.y)
  const limits: SizeLimits = {
    minWidth: layout?.minWidth ?? fraction(percent?.minWidth, base.width, insetFix.x),
    maxWidth: layout?.maxWidth ?? fraction(percent?.maxWidth, base.width, insetFix.x),
    minHeight: layout?.minHeight ?? fraction(percent?.minHeight, base.height, insetFix.y),
    maxHeight: layout?.maxHeight ?? fraction(percent?.maxHeight, base.height, insetFix.y),
  }
  // `position: fixed` places a box at stage coordinates, out of flow, and the
  // `x` / `y` props are shorthand for it (Rust `.fixed()` and `.at(x, y)`).
  // With `position: absolute` the props are its left / top insets instead.
  const stageX = num('x')
  const stageY = num('y')
  const stage = layout?.position === 'fixed' || (!absolute && (stageX !== undefined || stageY !== undefined))
  const left = (absolute || stage ? stageX : undefined) ?? input.resolved?.x ?? fraction(percent?.left, base.width)
  const top = (absolute || stage ? stageY : undefined) ?? input.resolved?.y ?? fraction(percent?.top, base.height)
  const right = input.resolved?.right ?? fraction(percent?.right, base.width)
  const bottom = input.resolved?.bottom ?? fraction(percent?.bottom, base.height)
  const margin = layout?.margin
  const insets = nativeQssBoxInsets(style)
  const insetX = insets.left + insets.right
  const insetY = insets.top + insets.bottom

  let box: NativeUiSurfaceRect
  let offset = { x: 0, y: 0 }
  if (absolute) {
    box = authoredBounds(() => undefined, { x: left, y: top, right, bottom, width, height }, input.parentBounds, layout)
  }
  else if (stage) {
    box = { x: left ?? 0, y: top ?? 0, width: width ?? 0, height: height ?? 0 }
  }
  else {
    // Relative offsets move the box after layout without moving its siblings.
    offset = { x: left ?? (right !== undefined ? -right : 0), y: top ?? (bottom !== undefined ? -bottom : 0) }
    box = { x: 0, y: 0, width: width ?? 0, height: height ?? 0 }
  }
  const authoredWidth = width !== undefined || (absolute && left !== undefined && right !== undefined)
  const authoredHeight = height !== undefined || (absolute && top !== undefined && bottom !== undefined)
  let autoWidth = !authoredWidth && constraint.width === undefined
  const autoHeight = !authoredHeight && constraint.height === undefined
  if (constraint.width !== undefined)
    box.width = constraint.width
  else if (autoWidth && !absolute && !stage && constraint.fillWidth !== undefined) {
    // A block-level box fills its container's width.
    box.width = clampSize(constraint.fillWidth - (margin?.left ?? 0) - (margin?.right ?? 0), limits.minWidth, limits.maxWidth)
    autoWidth = false
  }
  else if (!autoWidth)
    box.width = clampSize(box.width, limits.minWidth, limits.maxWidth)
  if (constraint.height !== undefined)
    box.height = constraint.height
  else if (!autoHeight)
    box.height = clampSize(box.height, limits.minHeight, limits.maxHeight)

  const wrapWidth = autoWidth
    ? constraint.availableWidth === undefined
      ? undefined
      : Math.max(0, constraint.availableWidth - (margin?.left ?? 0) - (margin?.right ?? 0) - insetX)
    : Math.max(0, box.width - insetX)
  const mode = flowMode(input.projectedKind)
  const contentWidth = autoWidth ? undefined : Math.max(0, box.width - insetX)
  const contentHeight = autoHeight ? undefined : Math.max(0, box.height - insetY)
  const childConstraint = (mode: FlowMode, width: number | undefined): TsxLayoutConstraint => ({
    availableWidth: mode === 'row' ? undefined : width ?? wrapWidth,
    percentBase: { width, height: contentHeight },
    fillWidth: mode === 'block' ? width : undefined,
    inBlock: mode === 'block' && input.projectedKind !== 'Scroll',
  })
  let children = input.children(nativeQssPaddingBounds(box, style), childConstraint(mode, contentWidth))
  const item = {
    autoWidth: !authoredWidth,
    autoHeight: !authoredHeight,
    limits,
    offset,
    basisPercent: percent?.flexBasis,
    stage,
    transform: input.transform,
    stateTransforms: input.stateTransforms,
  }

  if (isMeasuredTextKind(input.kind) && input.text && children.length === 0) {
    const text = input.text
    const measure = (maxWidth?: number) => measureNodeText(input.measure, input.kind, text, style ?? {}, maxWidth)
    if (autoWidth || autoHeight) {
      const size = measure(wrapWidth)
      if (autoWidth)
        box.width = clampSize(size.width + insetX, limits.minWidth, limits.maxWidth)
      if (autoHeight)
        box.height = clampSize((autoWidth ? size : measure(Math.max(0, box.width - insetX))).height + insetY, limits.minHeight, limits.maxHeight)
    }
    return {
      bounds: box,
      children,
      intrinsic: {
        ...item,
        box,
        minContentWidth: lazy(() => measure(0).width + insetX),
        contentHeight: lazy(() => measure(Math.max(0, box.width - insetX)).height + insetY),
      },
    }
  }

  // An empty box is as large as its padding and border, like an empty <div>.
  if (children.length === 0) {
    if (autoWidth)
      box.width = clampSize(insetX, limits.minWidth, limits.maxWidth)
    if (autoHeight)
      box.height = clampSize(insetY, limits.minHeight, limits.maxHeight)
    return { bounds: box, children, intrinsic: { ...item, box, minContentWidth: () => insetX, contentHeight: () => insetY } }
  }

  const scroll = input.projectedKind === 'Scroll'
  const result = layoutFlowContainer({
    mode,
    box,
    autoWidth,
    autoHeight,
    insets,
    layout,
    collapseTop: mode === 'block' && !scroll && constraint.inBlock === true && insets.top === 0,
    collapseBottom: mode === 'block' && !scroll && constraint.inBlock === true && insets.bottom === 0,
  }, children)
  const finalBox = {
    ...box,
    width: autoWidth ? clampSize(result.width, limits.minWidth, limits.maxWidth) : box.width,
    height: autoHeight ? clampSize(result.height, limits.minHeight, limits.maxHeight) : box.height,
  }
  children = result.children
  // A shrink-to-fit container re-runs its children at the width it settled on,
  // and absolute children resolve against the final padding box.
  if (finalBox.width !== box.width || finalBox.height !== box.height) {
    const paddingBox = nativeQssPaddingBounds(finalBox, style)
    children = children.map(child => child.compilerLayout?.position === 'absolute' && child.intrinsic?.relayout
      ? child.intrinsic.relayout({ parentBounds: paddingBox })
      : child)
  }
  // Absolute children are not placed by the flow; apply their transforms now.
  children = children.map(child => (child.compilerLayout?.position === 'absolute' || child.intrinsic?.stage) && child.intrinsic
    ? placeNode(child, child.intrinsic.box)
    : child)
  return {
    bounds: finalBox,
    children,
    intrinsic: {
      ...item,
      box: finalBox,
      scrollContainer: scroll,
      escaped: result.escaped,
      minContentWidth: () => result.minContentWidth,
      contentHeight: () => result.contentHeight,
    },
  }
}

/** Grid track and gap props on a TSX `Grid` override its QSS. */
function gridLayout(input: TsxNodeLayoutInput): NativeQssResolvedLayout | undefined {
  const { props, layout } = input
  if (input.kind !== 'Grid')
    return layout
  const count = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : undefined
  const length = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
  const gap = length(props.gap)
  return {
    ...layout,
    gridColumns: count(props.columns) ?? layout?.gridColumns,
    gridRows: count(props.rows) ?? layout?.gridRows,
    columnGap: length(props.columnGap) ?? gap ?? layout?.columnGap,
    rowGap: length(props.rowGap) ?? gap ?? layout?.rowGap,
  }
}

/** Re-run a node's layout at imposed sizes, at most once per distinct constraint. */
export function memoizeRelayout(run: (constraint: NativeUiLayoutConstraint) => Node): (constraint: NativeUiLayoutConstraint) => Node {
  const cache = new Map<string, Node>()
  return (constraint) => {
    const key = JSON.stringify([constraint.width, constraint.height, constraint.parentBounds])
    let node = cache.get(key)
    if (!node) {
      node = run(constraint)
      cache.set(key, node)
    }
    return node
  }
}
