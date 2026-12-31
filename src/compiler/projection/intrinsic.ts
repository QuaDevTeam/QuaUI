import type {
  NativeQssCalcExpr,
  NativeQssEdgeInsetsValue,
  NativeQssResolvedBounds,
  NativeQssResolvedLayout,
  NativeQssResolvedStyle,
  NativeQssTransformValue,
} from '../model/qss.js'
import type { NativeUiSurfaceNodeKind, NativeUiSurfaceRect, NativeUiSurfaceTextRunProjection } from '../model/surface.js'
import { parseGridTrackList } from '../qss/style/shorthands.js'
import { evaluateCalcLength } from '../qss/style/units.js'
import type { TableRowPlace } from './table.js'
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
  /** The place a `Table` gives a row or cell in its grid. */
  gridArea?: Pick<NativeQssResolvedLayout, 'gridColumn' | 'gridRow'>
  /** Set on a `TableRow`. */
  tableRow?: TableRowPlace
  /** Set for the handle that resizes a table column, with that column from 0. */
  resizes?: number
  /** Set on a `TableCell`: whether its row is a header. */
  header?: boolean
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
  runs?: readonly NativeUiSurfaceTextRunProjection[]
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
  style?: NativeQssResolvedStyle
  layout?: NativeQssResolvedLayout
}

function lazy(compute: () => number): () => number {
  let value: number | undefined
  return () => (value ??= compute())
}

function flowMode(kind: NativeUiSurfaceNodeKind, layout?: NativeQssResolvedLayout): FlowMode {
  if (layout?.display === 'block')
    return 'block'
  if (layout?.display === 'grid')
    return 'grid'
  if (layout?.display === 'flex') {
    const dir = layout.flexDirection
    return dir === 'column' || dir === 'column-reverse' ? 'column' : 'row'
  }
  switch (kind) {
    case 'Row':
    case 'Column': {
      const dir = layout?.flexDirection
      if (dir)
        return dir === 'column' || dir === 'column-reverse' ? 'column' : 'row'
      return kind === 'Row' ? 'row' : 'column'
    }
    case 'Grid':
      return 'grid'
    case 'Stack':
      return 'overlay'
    default:
      return 'block'
  }
}

function resolveInsetCalcMap(
  baseInsets: NativeQssEdgeInsetsValue | undefined,
  calcMap: Partial<Record<keyof NativeQssEdgeInsetsValue, NativeQssCalcExpr>> | undefined,
  inlineBase: number | undefined,
  clampNonNegative: boolean,
): NativeQssEdgeInsetsValue | undefined {
  if (!calcMap || Object.keys(calcMap).length === 0)
    return baseInsets
  const basis = inlineBase ?? 0
  const evalSide = (side: keyof NativeQssEdgeInsetsValue) => {
    const expr = calcMap[side]
    if (!expr)
      return baseInsets?.[side] ?? 0
    const v = evaluateCalcLength(expr, basis)
    return clampNonNegative ? Math.max(0, v) : v
  }
  return {
    top: evalSide('top'),
    right: evalSide('right'),
    bottom: evalSide('bottom'),
    left: evalSide('left'),
  }
}

/**
 * Size a TSX node as CSS does, then lay out its children. Text, Button and
 * Label leaves are measured; containers size from their flow children; empty
 * boxes take their padding and border. The result is the untransformed
 * layout box; the parent positions it and applies offsets and transforms.
 */
export function layoutTsxNode(input: TsxNodeLayoutInput): TsxNodeLayout {
  const { constraint, props } = input
  let layout = input.kind === 'Grid' ? gridLayout(props, input.layout) : input.layout
  if (constraint.gridArea)
    layout = { ...layout, ...constraint.gridArea }
  const absolute = layout?.position === 'absolute'
  const base = absolute
    ? { width: input.parentBounds?.width, height: input.parentBounds?.height }
    : constraint.percentBase ?? {}

  // CSS resolves percentage padding and margin on all four edges against the containing block's inline size (`width`).
  let style = input.style
  let dynPadX = 0
  let dynPadY = 0
  if (layout?.paddingCalc) {
    const prevPad = style?.padding
    const resolvedPadding = resolveInsetCalcMap(prevPad, layout.paddingCalc, base.width, true)
    style = { ...style, padding: resolvedPadding }
    if (layout.boxSizing !== 'border-box' && resolvedPadding) {
      dynPadX = (resolvedPadding.left + resolvedPadding.right) - ((prevPad?.left ?? 0) + (prevPad?.right ?? 0))
      dynPadY = (resolvedPadding.top + resolvedPadding.bottom) - ((prevPad?.top ?? 0) + (prevPad?.bottom ?? 0))
    }
  }
  if (layout?.marginCalc) {
    const resolvedMargin = resolveInsetCalcMap(layout.margin, layout.marginCalc, base.width, false)
    layout = { ...layout, margin: resolvedMargin }
  }

  const percent = layout?.percent
  const calc = layout?.calc
  const insetFix = {
    x: (layout?.percentInset?.x ?? 0) + dynPadX,
    y: (layout?.percentInset?.y ?? 0) + dynPadY,
  }
  const resolveRelative = (
    pctVal: number | undefined,
    calcExpr: NativeQssCalcExpr | undefined,
    of: number | undefined,
    inset = 0,
    clampMinZero = false,
  ) => {
    if (pctVal !== undefined)
      return of === undefined ? undefined : (clampMinZero ? Math.max(0, pctVal * of + inset) : pctVal * of + inset)
    if (calcExpr !== undefined)
      return of === undefined ? undefined : (clampMinZero ? Math.max(0, evaluateCalcLength(calcExpr, of) + inset) : evaluateCalcLength(calcExpr, of) + inset)
    return undefined
  }
  const num = (key: string) => typeof props[key] === 'number' ? props[key] as number : undefined
  const addPad = (val: number | undefined, delta: number) => val === undefined ? undefined : Math.max(0, val + delta)

  // Explicit sizes: a prop, a px length, then a percentage or calc() of the containing block.
  const resolvedWidth = addPad(input.resolved?.width, dynPadX)
  const resolvedHeight = addPad(input.resolved?.height, dynPadY)
  const width = num('width') ?? resolvedWidth ?? resolveRelative(percent?.width, calc?.width, base.width, insetFix.x, true)
  const height = num('height') ?? resolvedHeight ?? resolveRelative(percent?.height, calc?.height, base.height, insetFix.y, true)
  const limits: SizeLimits = {
    minWidth: addPad(layout?.minWidth, dynPadX) ?? resolveRelative(percent?.minWidth, calc?.minWidth, base.width, insetFix.x, true),
    maxWidth: addPad(layout?.maxWidth, dynPadX) ?? resolveRelative(percent?.maxWidth, calc?.maxWidth, base.width, insetFix.x, true),
    minHeight: addPad(layout?.minHeight, dynPadY) ?? resolveRelative(percent?.minHeight, calc?.minHeight, base.height, insetFix.y, true),
    maxHeight: addPad(layout?.maxHeight, dynPadY) ?? resolveRelative(percent?.maxHeight, calc?.maxHeight, base.height, insetFix.y, true),
  }
  // `position: fixed` places a box at stage coordinates, out of flow, and the
  // `x` / `y` props are shorthand for it (Rust `.fixed()` and `.at(x, y)`).
  // With `position: absolute` the props are its left / top insets instead.
  const stageX = num('x')
  const stageY = num('y')
  const stage = layout?.position === 'fixed' || (!absolute && (stageX !== undefined || stageY !== undefined))
  const left = (absolute || stage ? stageX : undefined) ?? input.resolved?.x ?? resolveRelative(percent?.left, calc?.left, base.width)
  const top = (absolute || stage ? stageY : undefined) ?? input.resolved?.y ?? resolveRelative(percent?.top, calc?.top, base.height)
  const right = input.resolved?.right ?? resolveRelative(percent?.right, calc?.right, base.width)
  const bottom = input.resolved?.bottom ?? resolveRelative(percent?.bottom, calc?.bottom, base.height)
  const sticky = layout?.position === 'sticky' && !stage
  const margin = layout?.margin
  const insets = nativeQssBoxInsets(style)
  const insetX = insets.left + insets.right
  const insetY = insets.top + insets.bottom
  const ratio = typeof layout?.aspectRatio === 'number' && layout.aspectRatio > 0 ? layout.aspectRatio : undefined
  const arInsetX = layout?.boxSizing === 'border-box' ? 0 : insetX
  const arInsetY = layout?.boxSizing === 'border-box' ? 0 : insetY

  let box: NativeUiSurfaceRect
  let offset = { x: 0, y: 0 }
  if (absolute) {
    box = authoredBounds(() => undefined, { x: left, y: top, right, bottom, width, height }, input.parentBounds, layout)
  }
  else if (stage) {
    box = { x: left ?? 0, y: top ?? 0, width: width ?? 0, height: height ?? 0 }
  }
  else if (sticky) {
    // Its insets apply while its viewport scrolls, not to the layout.
    box = { x: 0, y: 0, width: width ?? 0, height: height ?? 0 }
  }
  else {
    // Relative offsets move the box after layout without moving its siblings.
    offset = { x: left ?? (right !== undefined ? -right : 0), y: top ?? (bottom !== undefined ? -bottom : 0) }
    box = { x: 0, y: 0, width: width ?? 0, height: height ?? 0 }
  }
  const authoredWidth = width !== undefined || (absolute && left !== undefined && right !== undefined)
  const authoredHeight = height !== undefined || (absolute && top !== undefined && bottom !== undefined)
  let autoWidth = !authoredWidth && constraint.width === undefined
  let autoHeight = !authoredHeight && constraint.height === undefined
  if (constraint.width !== undefined)
    box.width = constraint.width
  else if (autoWidth && !absolute && !stage && constraint.fillWidth !== undefined && !(authoredHeight && ratio !== undefined)) {
    // A block-level box fills its container's width unless aspect-ratio derives width from an authored height.
    box.width = clampSize(constraint.fillWidth - (margin?.left ?? 0) - (margin?.right ?? 0), limits.minWidth, limits.maxWidth)
    autoWidth = false
  }
  else if (!autoWidth)
    box.width = clampSize(box.width, limits.minWidth, limits.maxWidth)
  if (constraint.height !== undefined)
    box.height = constraint.height
  else if (!autoHeight)
    box.height = clampSize(box.height, limits.minHeight, limits.maxHeight)

  // CSS `aspect-ratio`: derive the single auto axis from the definite axis.
  if (ratio !== undefined) {
    if (!autoWidth && autoHeight) {
      box.height = clampSize(Math.max(0, box.width - arInsetX) / ratio + arInsetY, limits.minHeight, limits.maxHeight)
      autoHeight = false
    }
    else if (autoWidth && !autoHeight) {
      box.width = clampSize(Math.max(0, box.height - arInsetY) * ratio + arInsetX, limits.minWidth, limits.maxWidth)
      autoWidth = false
    }
  }

  const wrapWidth = autoWidth
    ? constraint.availableWidth === undefined
      ? undefined
      : Math.max(0, constraint.availableWidth - (margin?.left ?? 0) - (margin?.right ?? 0) - insetX)
    : Math.max(0, box.width - insetX)
  const mode = flowMode(input.projectedKind, layout)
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
    basisCalc: calc?.flexBasis,
    stage,
    ...(sticky
      ? {
          sticky: (viewport: { width: number, height: number }) => ({
            top: input.resolved?.y ?? resolveRelative(percent?.top, calc?.top, viewport.height),
            right: input.resolved?.right ?? resolveRelative(percent?.right, calc?.right, viewport.width),
            bottom: input.resolved?.bottom ?? resolveRelative(percent?.bottom, calc?.bottom, viewport.height),
            left: input.resolved?.x ?? resolveRelative(percent?.left, calc?.left, viewport.width),
          }),
        }
      : {}),
    transform: input.transform,
    stateTransforms: input.stateTransforms,
  }

  // Composite controls such as FilePicker share their projected button's
  // intrinsic size and no-wrap behavior. A text table cell projects to Text.
  if (isMeasuredTextKind(input.projectedKind) && input.text && children.length === 0) {
    const text = input.text
    const measure = (maxWidth?: number) => measureNodeText(input.measure, input.projectedKind, text, style ?? {}, maxWidth, input.runs)
    if (autoWidth || autoHeight) {
      const size = measure(wrapWidth)
      if (autoWidth)
        box.width = clampSize(size.width + insetX, limits.minWidth, limits.maxWidth)
      if (autoHeight) {
        if (ratio !== undefined)
          box.height = clampSize(Math.max(0, box.width - arInsetX) / ratio + arInsetY, limits.minHeight, limits.maxHeight)
        else
          box.height = clampSize((autoWidth ? size : measure(Math.max(0, box.width - insetX))).height + insetY, limits.minHeight, limits.maxHeight)
      }
    }
    return {
      bounds: box,
      children,
      style,
      layout,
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
    if (autoHeight) {
      if (ratio !== undefined && box.width > arInsetX)
        box.height = clampSize(Math.max(0, box.width - arInsetX) / ratio + arInsetY, limits.minHeight, limits.maxHeight)
      else
        box.height = clampSize(insetY, limits.minHeight, limits.maxHeight)
    }
    return {
      bounds: box,
      children,
      style,
      layout,
      intrinsic: { ...item, box, minContentWidth: () => insetX, contentHeight: () => insetY },
    }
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
  let finalWidth = autoWidth ? clampSize(result.width, limits.minWidth, limits.maxWidth) : box.width
  let finalHeight = autoHeight ? clampSize(result.height, limits.minHeight, limits.maxHeight) : box.height
  if (ratio !== undefined) {
    if (autoWidth && autoHeight)
      finalHeight = clampSize(Math.max(0, finalWidth - arInsetX) / ratio + arInsetY, limits.minHeight, limits.maxHeight)
  }
  const finalBox = {
    ...box,
    width: finalWidth,
    height: finalHeight,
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
    style,
    layout,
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

// Taffy uses signed 16-bit grid lines, with one more line than tracks.
export const MAX_GRID_TRACKS = 32766

/** Grid track and gap props on a TSX `Grid` or `Table` override its QSS. */
export function gridLayout(props: Readonly<Record<string, unknown>>, layout: NativeQssResolvedLayout | undefined): NativeQssResolvedLayout {
  const count = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 1 ? Math.min(value, MAX_GRID_TRACKS) : undefined
  const length = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
  const gap = length(props.gap)
  const propCols = count(props.columns)
  const tracks = typeof props.columns === 'string' ? parseGridTrackList(props.columns)?.tracks : undefined
  const propRows = count(props.rows)
  return {
    ...layout,
    gridColumns: propCols ?? layout?.gridColumns,
    gridTemplateColumns: propCols !== undefined ? undefined : tracks ?? layout?.gridTemplateColumns,
    gridRows: propRows ?? layout?.gridRows,
    gridTemplateRows: propRows !== undefined ? undefined : layout?.gridTemplateRows,
    columnGap: length(props.columnGap) ?? gap ?? layout?.columnGap,
    rowGap: length(props.rowGap) ?? gap ?? layout?.rowGap,
  }
}

/** Re-run a node's layout at imposed sizes, at most once per distinct constraint. */
export function memoizeRelayout(run: (constraint: NativeUiLayoutConstraint) => Node): (constraint: NativeUiLayoutConstraint) => Node {
  let cache: Map<string, Node> | undefined
  return (constraint) => {
    const key = JSON.stringify([constraint.width, constraint.height, constraint.parentBounds])
    let node = cache?.get(key)
    if (!node) {
      node = run(constraint)
      cache ??= new Map()
      cache.set(key, node)
    }
    return node
  }
}
