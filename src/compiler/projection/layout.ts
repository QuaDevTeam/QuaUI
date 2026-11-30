import type {
  NativeQssAlignItemsValue,
  NativeQssEdgeInsetsValue,
  NativeQssJustifyContentValue,
  NativeQssResolvedLayout,
  NativeQssResolvedStyle,
  NativeUiSurfaceNodeKind,
  NativeUiSurfaceNodeProjection,
  NativeUiSurfaceRect,
} from '../model/types.js'

export interface NativeUiCompilerSurfaceNodeProjection extends NativeUiSurfaceNodeProjection {
  children?: NativeUiCompilerSurfaceNodeProjection[]
  compilerLayout?: NativeQssResolvedLayout
  /** Content sizing for TSX nodes. Absent on fixed-size nodes from other compilers. */
  intrinsic?: NativeUiIntrinsicLayout
}

/** Sizes a parent may impose when it stretches, grows or shrinks a child. */
export interface NativeUiLayoutConstraint {
  width?: number
  height?: number
  parentBounds?: NativeUiSurfaceRect
}

/** How a TSX node sizes and is placed; see flow.ts. */
export type NativeUiIntrinsicLayout = import('./flow.js').FlowItem

/** Border plus padding on each side. */
export interface NativeUiInsets { left: number, top: number, right: number, bottom: number }

export function nativeQssBoxInsets(style?: NativeQssResolvedStyle): NativeUiInsets {
  const border = (side?: number) => style?.borderStyle === 'none' ? 0 : side ?? style?.borderWidth ?? 0
  const padding = style?.padding ?? ZERO_INSETS
  return {
    left: border(style?.borderLeftWidth) + padding.left,
    top: border(style?.borderTopWidth) + padding.top,
    right: border(style?.borderRightWidth) + padding.right,
    bottom: border(style?.borderBottomWidth) + padding.bottom,
  }
}

const ZERO_INSETS: NativeQssEdgeInsetsValue = {
  bottom: 0,
  left: 0,
  right: 0,
  top: 0,
}

interface MainAxisDistribution {
  gap: number
  startOffset: number
}

export function applyNativeQssStructuralLayout(
  kind: NativeUiSurfaceNodeKind,
  bounds: NativeUiSurfaceRect,
  children: readonly NativeUiCompilerSurfaceNodeProjection[],
  layout: NativeQssResolvedLayout | undefined,
  style?: NativeQssResolvedStyle,
): NativeUiCompilerSurfaceNodeProjection[] {
  if (children.length === 0)
    return []

  if (kind === 'Row' || kind === 'Column' || kind === 'Scroll')
    return layoutFlow(kind, bounds, children, layout, style, { width: false, height: false }).children
  bounds = nativeQssContentBounds(bounds, style)
  switch (kind) {
    case 'Grid':
      return layoutGridChildren(children, bounds, layout)
    default:
      return [...children]
  }
}

/** CSS absolute positioning uses the padding box as its containing block. */
export function nativeQssPaddingBounds(bounds: NativeUiSurfaceRect, style?: NativeQssResolvedStyle): NativeUiSurfaceRect {
  const border = (side?: number) => style?.borderStyle === 'none' ? 0 : side ?? style?.borderWidth ?? 0
  const left = border(style?.borderLeftWidth)
  const top = border(style?.borderTopWidth)
  return {
    x: bounds.x + left, y: bounds.y + top,
    width: Math.max(0, bounds.width - left - border(style?.borderRightWidth)),
    height: Math.max(0, bounds.height - top - border(style?.borderBottomWidth)),
  }
}

export function nativeQssContentBounds(bounds: NativeUiSurfaceRect, style?: NativeQssResolvedStyle): NativeUiSurfaceRect {
  const box = nativeQssPaddingBounds(bounds, style)
  const padding = style?.padding ?? ZERO_INSETS
  return { x: box.x + padding.left, y: box.y + padding.top,
    width: Math.max(0, box.width - padding.left - padding.right),
    height: Math.max(0, box.height - padding.top - padding.bottom) }
}

export function stripNativeQssCompilerLayout(
  node: NativeUiCompilerSurfaceNodeProjection,
): NativeUiSurfaceNodeProjection {
  const {
    children,
    compilerLayout: _compilerLayout,
    intrinsic: _intrinsic,
    ...surfaceNode
  } = node

  return children?.length
    ? {
        ...surfaceNode,
        children: children.map(stripNativeQssCompilerLayout),
      }
    : surfaceNode
}

function layoutGridChildren(
  children: readonly NativeUiCompilerSurfaceNodeProjection[],
  bounds: NativeUiSurfaceRect,
  layout: NativeQssResolvedLayout | undefined,
): NativeUiCompilerSurfaceNodeProjection[] {
  const columnGap = layout?.columnGap ?? 0
  const rowGap = layout?.rowGap ?? 0
  const maxWidth = bounds.width > 0 ? bounds.width : undefined
  let cursorX = 0
  let cursorY = 0
  let rowHeight = 0

  return children.map((child) => {
    if (outsideFlow(child))
      return child

    const margin = marginFor(child)
    const outerWidth = margin.left + child.bounds.x + child.bounds.width + margin.right
    if (
      maxWidth !== undefined
      && cursorX > 0
      && cursorX + outerWidth > maxWidth
    ) {
      cursorX = 0
      cursorY += rowHeight + rowGap
      rowHeight = 0
    }

    const localX = cursorX + margin.left + child.bounds.x
    const localY = cursorY + margin.top + child.bounds.y
    const x = bounds.x + localX
    const y = bounds.y + localY
    cursorX += outerWidth + columnGap
    rowHeight = Math.max(
      rowHeight,
      margin.top + child.bounds.y + child.bounds.height + margin.bottom,
    )
    return withBounds(child, { ...child.bounds, x, y })
  })
}

function distributeMainAxis(
  containerSize: number,
  itemOuterSizes: readonly number[],
  baseGap: number,
  justifyContent: NativeQssJustifyContentValue | undefined,
): MainAxisDistribution {
  const itemCount = itemOuterSizes.length
  if (itemCount === 0) {
    return {
      gap: baseGap,
      startOffset: 0,
    }
  }

  const usedSize = itemOuterSizes.reduce((sum, size) => sum + size, 0)
    + baseGap * Math.max(0, itemCount - 1)
  const freeSpace = Math.max(0, containerSize - usedSize)

  switch (justifyContent) {
    case 'center':
      return {
        gap: baseGap,
        startOffset: freeSpace / 2,
      }
    case 'flex-end':
      return {
        gap: baseGap,
        startOffset: freeSpace,
      }
    case 'space-around': {
      const distributed = freeSpace / itemCount
      return {
        gap: baseGap + distributed,
        startOffset: distributed / 2,
      }
    }
    case 'space-between':
      return {
        gap: itemCount > 1 ? baseGap + freeSpace / (itemCount - 1) : baseGap,
        startOffset: 0,
      }
    case 'space-evenly': {
      const distributed = freeSpace / (itemCount + 1)
      return {
        gap: baseGap + distributed,
        startOffset: distributed,
      }
    }
    case 'flex-start':
    default:
      return {
        gap: baseGap,
        startOffset: 0,
      }
  }
}

function alignCrossAxis(
  containerSize: number,
  itemOuterSize: number,
  alignItems: NativeQssAlignItemsValue | undefined,
): number {
  const freeSpace = Math.max(0, containerSize - itemOuterSize)
  switch (alignItems) {
    case 'center':
      return freeSpace / 2
    case 'flex-end':
      return freeSpace
    case 'flex-start':
    default:
      return 0
  }
}

function marginFor(child: NativeUiCompilerSurfaceNodeProjection): NativeQssEdgeInsetsValue {
  return child.compilerLayout?.margin ?? ZERO_INSETS
}

function outsideFlow(child: NativeUiCompilerSurfaceNodeProjection): boolean {
  return child.compilerLayout?.position === 'absolute' || (!child.visible && child.compilerLayout?.displayNone === true)
}

/** Return the flex-basis as a main-axis size; falls back to the resolved QSS dimension. */
function flexBasisMainSize(
  child: NativeUiCompilerSurfaceNodeProjection,
  naturalSize: number,
): number {
  const basis = child.compilerLayout?.flexBasis
  if (basis === undefined || basis === 'auto')
    return naturalSize
  return Math.max(0, basis)
}

/** Resolve the effective cross-axis alignment for a single child. */
function resolveEffectiveAlign(
  alignSelf: NativeQssResolvedLayout['alignSelf'],
  parentAlignItems: NativeQssAlignItemsValue | undefined,
): NativeQssAlignItemsValue | undefined {
  if (!alignSelf || alignSelf === 'auto')
    return parentAlignItems
  return alignSelf
}

function withBounds(
  child: NativeUiCompilerSurfaceNodeProjection,
  bounds: NativeUiSurfaceRect,
): NativeUiCompilerSurfaceNodeProjection {
  const deltaX = bounds.x - child.bounds.x
  const deltaY = bounds.y - child.bounds.y
  return {
    ...child,
    bounds,
    // Descendants already have resolved stage coordinates. Moving a flow item
    // must move its entire subtree and interaction variants by the same delta.
    children: child.children?.map(descendant => withBounds(descendant, {
      ...descendant.bounds,
      x: descendant.bounds.x + deltaX,
      y: descendant.bounds.y + deltaY,
    })),
    stateStyles: child.stateStyles
      ? Object.fromEntries(Object.entries(child.stateStyles).map(([state, style]) => [
          state,
          style
            ? {
                ...style,
                bounds: {
                  ...style.bounds,
                  x: style.bounds.x + deltaX,
                  y: style.bounds.y + deltaY,
                  width: style.bounds.width + bounds.width - child.bounds.width,
                  height: style.bounds.height + bounds.height - child.bounds.height,
                },
              }
            : style,
        ]))
      : undefined,
  }
}

export interface NativeUiFlowLayout {
  children: NativeUiCompilerSurfaceNodeProjection[]
  /** Border-box size. Auto axes are resolved from the content. */
  width: number
  height: number
  /** Content-based minimum border-box width (the CSS min-content size). */
  minContentWidth: number
  /** Content-based border-box height. */
  contentHeight: number
}

/**
 * Lay out the flow children of a Row or Column as a single-line CSS flexbox,
 * or of a Scroll viewport as a vertical block stack. `bounds` is the border
 * box; an axis marked auto is sized from the content.
 *
 * Main sizes follow the CSS "resolve flexible lengths" loop, including the
 * automatic minimum size of a flex item (its min-content size). Auto cross
 * sizes stretch unless an alignment is set. A child whose size changes is
 * laid out again at that size, so text wraps and nested flex items
 * redistribute as they do in a browser and in Taffy.
 */
export function layoutFlow(
  kind: 'Row' | 'Column' | 'Scroll',
  bounds: NativeUiSurfaceRect,
  children: readonly NativeUiCompilerSurfaceNodeProjection[],
  layout: NativeQssResolvedLayout | undefined,
  style: NativeQssResolvedStyle | undefined,
  auto: { width: boolean, height: boolean },
): NativeUiFlowLayout {
  const insets = nativeQssBoxInsets(style)
  const row = kind === 'Row'
  const stack = kind === 'Scroll'
  const gap = stack ? 0 : (row ? layout?.columnGap : layout?.rowGap) ?? 0
  const main = row ? 'width' : 'height'
  const cross = row ? 'height' : 'width'
  const mainOffset = (child: NativeUiCompilerSurfaceNodeProjection) => row ? child.bounds.x : child.bounds.y
  const crossOffset = (child: NativeUiCompilerSurfaceNodeProjection) => row ? child.bounds.y : child.bounds.x
  const mainMargins = (child: NativeUiCompilerSurfaceNodeProjection) => {
    const m = marginFor(child)
    return row ? m.left + m.right : m.top + m.bottom
  }
  const crossMargins = (child: NativeUiCompilerSurfaceNodeProjection) => {
    const m = marginFor(child)
    return row ? m.top + m.bottom : m.left + m.right
  }
  const insetX = insets.left + insets.right
  const insetY = insets.top + insets.bottom
  const definiteWidth = auto.width ? undefined : Math.max(0, bounds.width - insetX)
  const definiteHeight = auto.height ? undefined : Math.max(0, bounds.height - insetY)
  const contentMain = row ? definiteWidth : definiteHeight
  const contentCross = row ? definiteHeight : definiteWidth

  // A display: none child occupies nothing; CSS and Taffy give its subtree a
  // zero box at the container's origin.
  const items = children.map(child => child.compilerLayout?.displayNone && !child.visible
    ? collapseAt(child, bounds.x, bounds.y)
    : child)
  const flow = items.map((child, index) => ({ child, index })).filter(({ child }) => !outsideFlow(child))
  const constraints = flow.map(() => ({}) as NativeUiLayoutConstraint)
  const resize = (slot: number, dimension: 'width' | 'height', size: number) => {
    const entry = flow[slot]
    if (entry.child.bounds[dimension] === size)
      return
    constraints[slot] = { ...constraints[slot], [dimension]: size }
    const relayout = entry.child.intrinsic?.relayout
    entry.child = relayout
      ? relayout(constraints[slot])
      : withBounds(entry.child, { ...entry.child.bounds, [dimension]: size })
  }
  const stretches = (child: NativeUiCompilerSurfaceNodeProjection) => {
    const autoCross = row ? child.intrinsic?.autoHeight : child.intrinsic?.autoWidth
    if (!autoCross)
      return false
    return stack || resolveEffectiveAlign(child.compilerLayout?.alignSelf, layout?.alignItems) === undefined
  }
  const outerCross = (child: NativeUiCompilerSurfaceNodeProjection) =>
    crossMargins(child) + crossOffset(child) + child.bounds[cross]
  const crossExtent = () => contentCross ?? Math.max(0, ...flow.map(({ child }) => outerCross(child)))
  const stretchCross = () => {
    const extent = crossExtent()
    flow.forEach(({ child }, slot) => {
      if (stretches(child))
        resize(slot, cross, Math.max(0, extent - crossMargins(child) - crossOffset(child)))
    })
  }

  // A column's items take their width first; their heights depend on it.
  if (!row)
    stretchCross()

  // Main sizes: flex base size, hypothetical size, then flexible lengths.
  const outerExtra = flow.map(({ child }) => mainMargins(child) + mainOffset(child))
  const bases = flow.map(({ child }) => flexBasisMainSize(child, child.bounds[main]))
  const floors = flow.map(({ child }) => automaticMinimum(child, row))
  const hypothetical = bases.map((basis, i) => Math.max(basis, floors[i]))
  const gaps = gap * Math.max(0, flow.length - 1)
  const sizes = contentMain === undefined || stack
    ? hypothetical
    : resolveFlexibleLengths(contentMain - gaps, flow.map(({ child }) => child), bases, hypothetical, floors, outerExtra)
  sizes.forEach((size, slot) => resize(slot, main, size))

  if (row)
    stretchCross()

  const outerMain = flow.map(({ child }, i) => outerExtra[i] + child.bounds[main])
  const usedMain = outerMain.reduce((sum, size) => sum + size, 0) + gaps
  const mainExtent = contentMain ?? usedMain
  const crossSize = crossExtent()
  const { gap: effectiveGap, startOffset } = distributeMainAxis(mainExtent, outerMain, gap, stack ? undefined : layout?.justifyContent)

  const width = (row ? mainExtent : crossSize) + insetX
  const height = (row ? crossSize : mainExtent) + insetY
  const origin = { x: bounds.x + insets.left, y: bounds.y + insets.top }
  let cursor = startOffset
  flow.forEach(({ child, index }, slot) => {
    const margin = marginFor(child)
    const align = stack ? undefined : resolveEffectiveAlign(child.compilerLayout?.alignSelf, layout?.alignItems)
    const crossStart = alignCrossAxis(crossSize, outerCross(child), align)
    const position = row
      ? { x: origin.x + cursor + margin.left + child.bounds.x, y: origin.y + crossStart + margin.top + child.bounds.y }
      : { x: origin.x + crossStart + margin.left + child.bounds.x, y: origin.y + cursor + margin.top + child.bounds.y }
    cursor += outerMain[slot] + effectiveGap
    items[index] = withBounds(child, { ...child.bounds, ...position })
  })

  const contribution = (child: NativeUiCompilerSurfaceNodeProjection) => {
    const m = marginFor(child)
    const own = child.intrinsic?.autoWidth ? child.intrinsic.minContentWidth() : child.bounds.width
    return m.left + m.right + child.bounds.x + own
  }
  const contributions = flow.map(({ child }) => contribution(child))
  const minContent = row
    ? contributions.reduce((sum, size) => sum + size, 0) + gaps
    : Math.max(0, ...contributions)
  const contentHeight = row ? Math.max(0, ...flow.map(({ child }) => outerCross(child))) : usedMain
  return { children: items, width, height, minContentWidth: minContent + insetX, contentHeight: contentHeight + insetY }
}

/** The CSS automatic minimum size of a flex item on the main axis. */
function automaticMinimum(child: NativeUiCompilerSurfaceNodeProjection, row: boolean): number {
  const intrinsic = child.intrinsic
  if (!intrinsic || intrinsic.scrollContainer)
    return 0
  if (row)
    return intrinsic.autoWidth ? intrinsic.minContentWidth() : Math.min(child.bounds.width, intrinsic.minContentWidth())
  return intrinsic.autoHeight ? child.bounds.height : Math.min(child.bounds.height, intrinsic.contentHeight())
}

/** CSS Flexbox §9.7: grow or shrink unfrozen items, freezing those clamped by their minimum. */
function resolveFlexibleLengths(
  available: number,
  children: readonly NativeUiCompilerSurfaceNodeProjection[],
  bases: readonly number[],
  hypothetical: readonly number[],
  floors: readonly number[],
  outerExtra: readonly number[],
): number[] {
  const count = children.length
  const extra = outerExtra.reduce((sum, value) => sum + value, 0)
  const growing = hypothetical.reduce((sum, size) => sum + size, 0) + extra < available
  const factor = (i: number) => growing
    ? Math.max(0, children[i].compilerLayout?.flexGrow ?? 0)
    : Math.max(0, children[i].compilerLayout?.flexShrink ?? 1)
  const target = [...hypothetical]
  const frozen = hypothetical.map((size, i) =>
    factor(i) === 0 || (growing ? bases[i] > size : bases[i] < size))
  const freeSpace = () => available - extra - target.reduce((sum, size, i) => sum + (frozen[i] ? size : bases[i]), 0)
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
    const clamped = new Map<number, number>()
    for (const i of unfrozen) {
      const size = Math.max(target[i], floors[i], 0)
      clamped.set(i, size - target[i])
      violation += size - target[i]
      target[i] = size
    }
    for (const i of unfrozen) {
      const delta = clamped.get(i)!
      if (violation === 0 || (violation > 0 && delta > 0) || (violation < 0 && delta < 0))
        frozen[i] = true
    }
  }
  return target
}

function collapseAt(node: NativeUiCompilerSurfaceNodeProjection, x: number, y: number): NativeUiCompilerSurfaceNodeProjection {
  return {
    ...node,
    bounds: { x, y, width: 0, height: 0 },
    children: node.children?.map(child => collapseAt(child, x, y)),
  }
}
