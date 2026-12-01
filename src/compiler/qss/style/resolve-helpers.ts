import type {
  NativeQssBoxSizingValue,
  NativeQssEdgeInsetsValue,
  NativeQssResolvedBounds,
  NativeQssResolvedLayout,
  NativeQssResolvedNodeStyle,
  NativeQssResolvedStyle,
} from '../../model/types.js'
import type { NativeQssUnitContext } from './units.js'
import {
  parseNativeQssEdgeInsets,
  parseNativeQssGap,
  parseNativeQssLogicalNumber,
} from './primitives.js'

export function resolveNativeQssEdgeInset(
  current: NativeQssEdgeInsetsValue | undefined,
  edge: keyof NativeQssEdgeInsetsValue,
  value: string,
  context?: NativeQssUnitContext,
  parser: (v: string, ctx?: NativeQssUnitContext) => number | undefined = parseNativeQssLogicalNumber,
): NativeQssEdgeInsetsValue | undefined {
  const number = parser(value, context)
  if (number === undefined)
    return current

  return {
    bottom: current?.bottom ?? 0,
    left: current?.left ?? 0,
    right: current?.right ?? 0,
    top: current?.top ?? 0,
    [edge]: number,
  }
}

export function resolveNativeQssInset(
  current: NativeQssResolvedBounds | undefined,
  value: string,
  context?: NativeQssUnitContext,
): NativeQssResolvedBounds | undefined {
  const insets = parseNativeQssEdgeInsets(value, context)
  if (!insets)
    return current

  return {
    ...current,
    bottom: insets.bottom,
    right: insets.right,
    x: insets.left,
    y: insets.top,
  }
}

export function resolveNativeQssGap(
  current: NativeQssResolvedLayout | undefined,
  value: string,
  context?: NativeQssUnitContext,
): NativeQssResolvedLayout | undefined {
  const gap = parseNativeQssGap(value, context)
  if (!gap)
    return current

  return {
    ...current,
    ...gap,
  }
}

export function resolveNativeQssLayoutMargin(
  current: NativeQssResolvedLayout | undefined,
  value: string,
  context?: NativeQssUnitContext,
): NativeQssResolvedLayout | undefined {
  const margin = parseNativeQssEdgeInsets(value, context)
  if (!margin)
    return current

  return {
    ...current,
    margin,
  }
}

export function resolveNativeQssLayoutMarginEdge(
  current: NativeQssResolvedLayout | undefined,
  edge: keyof NativeQssEdgeInsetsValue,
  value: string,
  context?: NativeQssUnitContext,
  parser?: (v: string, ctx?: NativeQssUnitContext) => number | undefined,
): NativeQssResolvedLayout | undefined {
  const margin = resolveNativeQssEdgeInset(current?.margin, edge, value, context, parser)
  if (!margin)
    return current

  return {
    ...current,
    margin,
  }
}

export function resolveNativeQssLayoutGap(
  current: NativeQssResolvedLayout | undefined,
  edge: 'columnGap' | 'rowGap',
  value: string,
  context?: NativeQssUnitContext,
): NativeQssResolvedLayout | undefined {
  const number = parseNativeQssLogicalNumber(value, context)
  if (number === undefined)
    return current

  return {
    ...current,
    [edge]: number,
  }
}

export function resolveNativeQssBound(
  current: NativeQssResolvedBounds | undefined,
  edge: keyof NativeQssResolvedBounds,
  value: string,
  parser: (value: string) => number | undefined,
): NativeQssResolvedBounds | undefined {
  const number = parser(value)
  if (number === undefined)
    return current

  return {
    ...current,
    [edge]: number,
  }
}

export function pruneUndefinedResolvedNodeStyle(
  style: NativeQssResolvedNodeStyle,
  boxSizing?: NativeQssBoxSizingValue,
): NativeQssResolvedNodeStyle {
  const paint = style.style
  if (paint.borderStyle && paint.borderStyle !== 'none')
    paint.borderWidth ??= 3 // Chromium's initial medium border width in CSS pixels.
  else if (paint.borderWidth !== undefined || paint.borderTopWidth !== undefined || paint.borderRightWidth !== undefined
    || paint.borderBottomWidth !== undefined || paint.borderLeftWidth !== undefined)
    paint.borderStyle = 'none'
  style.bounds = clampNativeQssBounds(style.bounds)
  style.bounds = applyNativeQssBoxSizing(style.bounds, style.style, boxSizing)
  // Layout clamps content-sized boxes, so keep the limits as border-box px.
  const limits = style.bounds
  if (limits && (limits.minWidth !== undefined || limits.maxWidth !== undefined
    || limits.minHeight !== undefined || limits.maxHeight !== undefined)) {
    style.layout = {
      ...style.layout,
      minWidth: limits.minWidth,
      maxWidth: limits.maxWidth,
      minHeight: limits.minHeight,
      maxHeight: limits.maxHeight,
    }
  }
  if (boxSizing === 'border-box' && (style.layout?.aspectRatio !== undefined || style.layout?.paddingCalc !== undefined)) {
    style.layout = { ...style.layout, boxSizing: 'border-box' }
  }
  const hasPercent = Boolean(style.layout?.percent && Object.keys(style.layout.percent).length > 0)
  const hasCalc = Boolean(style.layout?.calc && Object.keys(style.layout.calc).length > 0)
  if ((hasPercent || hasCalc) && boxSizing !== 'border-box') {
    const insets = nativeQssBoxInsets(style.style)
    style.layout = { ...style.layout, percentInset: { x: insets.x, y: insets.y } }
  }
  if (style.layout?.percent && Object.keys(style.layout.percent).length === 0)
    delete style.layout.percent
  if (style.layout?.calc && Object.keys(style.layout.calc).length === 0)
    delete style.layout.calc
  if (style.layout?.paddingCalc && Object.keys(style.layout.paddingCalc).length === 0)
    delete style.layout.paddingCalc
  if (style.layout?.marginCalc && Object.keys(style.layout.marginCalc).length === 0)
    delete style.layout.marginCalc
  if (style.layout?.marginAuto && Object.keys(style.layout.marginAuto).length === 0)
    delete style.layout.marginAuto

  for (const key of Object.keys(style.style) as Array<keyof typeof style.style>) {
    if (style.style[key] === undefined)
      delete style.style[key]
  }

  if (style.bounds) {
    for (const key of Object.keys(style.bounds) as Array<keyof typeof style.bounds>) {
      if (style.bounds[key] === undefined)
        delete style.bounds[key]
    }
    delete style.bounds.minHeight
    delete style.bounds.maxHeight
    delete style.bounds.minWidth
    delete style.bounds.maxWidth
    if (Object.keys(style.bounds).length === 0)
      delete style.bounds
  }
  else {
    delete style.bounds
  }

  if (style.layout) {
    for (const key of Object.keys(style.layout) as Array<keyof typeof style.layout>) {
      if (style.layout[key] === undefined)
        delete style.layout[key]
    }
    if (Object.keys(style.layout).length === 0)
      delete style.layout
  }
  else {
    delete style.layout
  }

  if (style.zIndex === undefined)
    delete style.zIndex
  if (style.visible === undefined)
    delete style.visible
  if (style.clipChildren === undefined)
    delete style.clipChildren
  if (style.interactive === undefined)
    delete style.interactive
  if (style.transitions === undefined)
    delete style.transitions
  if (style.stateStyles === undefined)
    delete style.stateStyles

  return style
}

function applyNativeQssBoxSizing(
  bounds: NativeQssResolvedBounds | undefined,
  style: NativeQssResolvedStyle,
  boxSizing: NativeQssBoxSizingValue | undefined,
): NativeQssResolvedBounds | undefined {
  if (!bounds)
    return bounds

  const padding = style.padding
  const baseBorderWidth = style.borderStyle === 'none' ? 0 : style.borderWidth ?? 0
  const sideBorderWidth = (side: number | undefined) =>
    style.borderStyle === 'none' ? 0 : side ?? baseBorderWidth
  const horizontalInset
    = (padding?.left ?? 0) + (padding?.right ?? 0)
      + sideBorderWidth(style.borderLeftWidth) + sideBorderWidth(style.borderRightWidth)
  const verticalInset
    = (padding?.top ?? 0) + (padding?.bottom ?? 0)
      + sideBorderWidth(style.borderTopWidth) + sideBorderWidth(style.borderBottomWidth)

  const outer = (value: number | undefined, inset: number) => value === undefined ? undefined
    : boxSizing === 'border-box' ? Math.max(inset, value) : value + inset
  return {
    ...bounds,
    width: outer(bounds.width, horizontalInset),
    height: outer(bounds.height, verticalInset),
    minWidth: outer(bounds.minWidth, horizontalInset),
    maxWidth: outer(bounds.maxWidth, horizontalInset),
    minHeight: outer(bounds.minHeight, verticalInset),
    maxHeight: outer(bounds.maxHeight, verticalInset),
  }
}

/** Padding plus border on each axis, as box-sizing adds them. */
function nativeQssBoxInsets(style: NativeQssResolvedStyle): { x: number, y: number } {
  const padding = style.padding
  const base = style.borderStyle === 'none' ? 0 : style.borderWidth ?? 0
  const side = (value: number | undefined) => style.borderStyle === 'none' ? 0 : value ?? base
  return {
    x: (padding?.left ?? 0) + (padding?.right ?? 0) + side(style.borderLeftWidth) + side(style.borderRightWidth),
    y: (padding?.top ?? 0) + (padding?.bottom ?? 0) + side(style.borderTopWidth) + side(style.borderBottomWidth),
  }
}

function clampNativeQssBounds(bounds: NativeQssResolvedBounds | undefined): NativeQssResolvedBounds | undefined {
  if (!bounds)
    return undefined

  const clamped: NativeQssResolvedBounds = { ...bounds }
  if (clamped.width !== undefined)
    clamped.width = clampNativeQssBoundDimension(clamped.width, clamped.minWidth, clamped.maxWidth)
  if (clamped.height !== undefined)
    clamped.height = clampNativeQssBoundDimension(clamped.height, clamped.minHeight, clamped.maxHeight)
  return clamped
}

function clampNativeQssBoundDimension(
  value: number,
  min: number | undefined,
  max: number | undefined,
): number {
  const lower = min ?? 0
  const upper = max !== undefined ? Math.max(lower, max) : undefined
  return upper !== undefined
    ? Math.min(Math.max(value, lower), upper)
    : Math.max(value, lower)
}
