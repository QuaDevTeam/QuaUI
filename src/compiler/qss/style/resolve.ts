import type {
  NativeQssDeclaration,
  NativeQssResolvedNodeStyle,
} from '../../model/types.js'
import {
  pruneUndefinedResolvedNodeStyle,
  resolveNativeQssBound,
  resolveNativeQssEdgeInset,
  resolveNativeQssGap,
  resolveNativeQssInset,
  resolveNativeQssLayoutGap,
  resolveNativeQssLayoutMarginEdge,
} from './resolve-helpers.js'
import {
  parseNativeQssAlignItems,
  parseNativeQssAlignSelf,
  parseNativeQssBackdropFilter,
  parseNativeQssBackgroundGradient,
  parseNativeQssBackgroundImage,
  parseNativeQssBackgroundPosition,
  parseNativeQssBorderImageRepeat,
  parseNativeQssBorderImageSlice,
  parseNativeQssBorderImageSource,
  parseNativeQssBorderImageWidth,
  parseNativeQssBorderStyle,
  parseNativeQssBoxShadow,
  parseNativeQssBoxSizing,
  parseNativeQssColor,
  parseNativeQssCoordinateNumber,
  parseNativeQssDisplay,
  parseNativeQssEdgeInsets,
  parseNativeQssFilter,
  parseNativeQssFlexBasis,
  parseNativeQssFlexGrow,
  parseNativeQssFlexShrink,
  parseNativeQssFontFamilyList,
  parseNativeQssFontStyle,
  parseNativeQssFontWeight,
  parseNativeQssInteger,
  parseNativeQssJustifyContent,
  parseNativeQssLetterSpacing,
  parseNativeQssLogicalNumber,
  parseNativeQssObjectFit,
  parseNativeQssOpacity,
  parseNativeQssOverflow,
  parseNativeQssPointerEvents,
  parseNativeQssPosition,
  parseNativeQssScale,
  parseNativeQssTextAlign,
  parseNativeQssTextDecoration,
  parseNativeQssTextOverflow,
  parseNativeQssTextShadow,
  parseNativeQssTextTransform,
  parseNativeQssTransform,
  parseNativeQssTransformOrigin,
  parseNativeQssTransition,
  parseNativeQssTranslate,
  parseNativeQssVisibility,
  parseNativeQssWhiteSpace,
} from './values.js'

export {
  parseNativeQssAlignItems,
  parseNativeQssAlignSelf,
  parseNativeQssBackdropFilter,
  parseNativeQssBackgroundGradient,
  parseNativeQssBackgroundImage,
  parseNativeQssBackgroundPosition,
  parseNativeQssBorderImageRepeat,
  parseNativeQssBorderImageSlice,
  parseNativeQssBorderImageSource,
  parseNativeQssBorderImageWidth,
  parseNativeQssBorderStyle,
  parseNativeQssBoxShadow,
  parseNativeQssBoxSizing,
  parseNativeQssColor,
  parseNativeQssCoordinateNumber,
  parseNativeQssDisplay,
  parseNativeQssEdgeInsets,
  parseNativeQssFilter,
  parseNativeQssFlexBasis,
  parseNativeQssFlexGrow,
  parseNativeQssFlexShrink,
  parseNativeQssFontFamilyList,
  parseNativeQssFontStyle,
  parseNativeQssFontWeight,
  parseNativeQssGap,
  parseNativeQssInteger,
  parseNativeQssJustifyContent,
  parseNativeQssLetterSpacing,
  parseNativeQssLogicalNumber,
  parseNativeQssObjectFit,
  parseNativeQssOpacity,
  parseNativeQssOverflow,
  parseNativeQssPointerEvents,
  parseNativeQssPosition,
  parseNativeQssScale,
  parseNativeQssTextAlign,
  parseNativeQssTextDecoration,
  parseNativeQssTextOverflow,
  parseNativeQssTextShadow,
  parseNativeQssTextTransform,
  parseNativeQssTransform,
  parseNativeQssTransformOrigin,
  parseNativeQssTransition,
  parseNativeQssTranslate,
  parseNativeQssVisibility,
  parseNativeQssWhiteSpace,
} from './values.js'
import { parseNativeQssFlexWrap, parseNativeQssGridTemplate, parseNativeQssMargin, parseNativeQssPercent } from './primitives.js'
import type { NativeQssPercentLengths, NativeQssResolvedBounds } from '../../model/qss.js'

export function resolveNativeQssDeclarations(
  declarations: readonly NativeQssDeclaration[],
): NativeQssResolvedNodeStyle {
  const resolved: NativeQssResolvedNodeStyle = {
    style: {},
  }
  let boxSizing: ReturnType<typeof parseNativeQssBoxSizing> | undefined
  let displayNone = false

  // Accumulate border-image sub-properties across multiple declarations.
  let borderImageSource: ReturnType<typeof parseNativeQssBorderImageSource> | undefined
  let borderImageSliceResult: ReturnType<typeof parseNativeQssBorderImageSlice> | undefined
  let borderImageWidth: ReturnType<typeof parseNativeQssBorderImageWidth> | undefined
  let borderImageRepeat: ReturnType<typeof parseNativeQssBorderImageRepeat> | undefined

  // A percentage and a px length for the same property replace each other.
  const setPercent = (key: keyof NativeQssPercentLengths, fraction: number) => {
    resolved.layout = { ...resolved.layout, percent: { ...resolved.layout?.percent, [key]: fraction } }
  }
  const clearPercent = (key: keyof NativeQssPercentLengths) => {
    if (resolved.layout?.percent?.[key] === undefined)
      return
    const { [key]: _cleared, ...rest } = resolved.layout.percent
    resolved.layout = { ...resolved.layout, percent: rest }
  }
  const length = (
    bound: keyof NativeQssResolvedBounds,
    key: keyof NativeQssPercentLengths,
    value: string,
    parser: (value: string) => number | undefined,
    negative = false,
  ) => {
    const fraction = parseNativeQssPercent(value, negative)
    if (fraction === undefined) {
      resolved.bounds = resolveNativeQssBound(resolved.bounds, bound, value, parser)
      if (resolved.bounds?.[bound] !== undefined)
        clearPercent(key)
      return
    }
    setPercent(key, fraction)
    if (resolved.bounds?.[bound] !== undefined) {
      const { [bound]: _replaced, ...rest } = resolved.bounds
      resolved.bounds = rest
    }
  }
  const marginEdge = (edge: 'top' | 'right' | 'bottom' | 'left', value: string) => {
    const auto = value.toLowerCase() === 'auto'
    resolved.layout = resolveNativeQssLayoutMarginEdge(resolved.layout, edge, auto ? '0' : value)
    const marginAuto = { ...resolved.layout?.marginAuto }
    if (auto)
      marginAuto[edge] = true
    else
      delete marginAuto[edge]
    resolved.layout = { ...resolved.layout, marginAuto }
  }

  for (const declaration of declarations) {
    const value = declaration.value.trim()
    switch (declaration.name) {
      case 'backdrop-filter':
        resolved.style.backdropFilter = parseNativeQssBackdropFilter(value)
        break
      case 'align-items':
        resolved.layout = {
          ...resolved.layout,
          alignItems: parseNativeQssAlignItems(value),
        }
        break
      case 'align-self':
        resolved.layout = {
          ...resolved.layout,
          alignSelf: parseNativeQssAlignSelf(value),
        }
        break
      case 'flex-grow': {
        const grow = parseNativeQssFlexGrow(value)
        if (grow !== undefined)
          resolved.layout = { ...resolved.layout, flexGrow: grow }
        break
      }
      case 'flex-shrink': {
        const shrink = parseNativeQssFlexShrink(value)
        if (shrink !== undefined)
          resolved.layout = { ...resolved.layout, flexShrink: shrink }
        break
      }
      case 'flex-basis': {
        const fraction = parseNativeQssPercent(value)
        if (fraction !== undefined) {
          setPercent('flexBasis', fraction)
          resolved.layout = { ...resolved.layout, flexBasis: 'auto' }
          break
        }
        const basis = parseNativeQssFlexBasis(value)
        if (basis !== undefined) {
          resolved.layout = { ...resolved.layout, flexBasis: basis }
          clearPercent('flexBasis')
        }
        break
      }
      case 'flex-wrap':
        resolved.layout = { ...resolved.layout, flexWrap: parseNativeQssFlexWrap(value) }
        break
      case 'grid-template-columns':
        resolved.layout = { ...resolved.layout, gridColumns: parseNativeQssGridTemplate(value) }
        break
      case 'grid-template-rows':
        resolved.layout = { ...resolved.layout, gridRows: parseNativeQssGridTemplate(value) }
        break
      case 'background-color':
        resolved.style.backgroundColor = parseNativeQssColor(value)
        break
      case 'background-image':
        resolved.style.backgroundGradient = parseNativeQssBackgroundGradient(value)
        resolved.style.backgroundImage = resolved.style.backgroundGradient
          ? undefined
          : parseNativeQssBackgroundImage(value)
        break
      case 'background-position':
        resolved.style.backgroundPosition = parseNativeQssBackgroundPosition(value)
        break
      case 'background-size':
        resolved.style.backgroundSize = parseNativeQssObjectFit(value)
        break
      case 'border-color':
        resolved.style.borderColor = parseNativeQssColor(value)
        break
      case 'border-top-color':
        resolved.style.borderTopColor = parseNativeQssColor(value)
        break
      case 'border-right-color':
        resolved.style.borderRightColor = parseNativeQssColor(value)
        break
      case 'border-bottom-color':
        resolved.style.borderBottomColor = parseNativeQssColor(value)
        break
      case 'border-left-color':
        resolved.style.borderLeftColor = parseNativeQssColor(value)
        break
      case 'border-image-source':
        borderImageSource = parseNativeQssBorderImageSource(value)
        break
      case 'border-image-slice':
        borderImageSliceResult = parseNativeQssBorderImageSlice(value)
        break
      case 'border-image-width':
        borderImageWidth = parseNativeQssBorderImageWidth(value)
        break
      case 'border-image-repeat':
        borderImageRepeat = parseNativeQssBorderImageRepeat(value)
        break
      case 'border-radius':
        resolved.style.borderRadius = parseNativeQssLogicalNumber(value)
        break
      case 'border-top-left-radius':
        resolved.style.borderTopLeftRadius = parseNativeQssLogicalNumber(value)
        break
      case 'border-top-right-radius':
        resolved.style.borderTopRightRadius = parseNativeQssLogicalNumber(value)
        break
      case 'border-bottom-right-radius':
        resolved.style.borderBottomRightRadius = parseNativeQssLogicalNumber(value)
        break
      case 'border-bottom-left-radius':
        resolved.style.borderBottomLeftRadius = parseNativeQssLogicalNumber(value)
        break
      case 'border-style':
        resolved.style.borderStyle = parseNativeQssBorderStyle(value)
        break
      case 'border-width':
        resolved.style.borderWidth = parseNativeQssLogicalNumber(value)
        break
      case 'border-top-width':
        resolved.style.borderTopWidth = parseNativeQssLogicalNumber(value)
        break
      case 'border-right-width':
        resolved.style.borderRightWidth = parseNativeQssLogicalNumber(value)
        break
      case 'border-bottom-width':
        resolved.style.borderBottomWidth = parseNativeQssLogicalNumber(value)
        break
      case 'border-left-width':
        resolved.style.borderLeftWidth = parseNativeQssLogicalNumber(value)
        break
      case 'box-sizing':
        boxSizing = parseNativeQssBoxSizing(value)
        break
      case 'box-shadow':
        resolved.style.boxShadow = value.toLowerCase() === 'none' ? undefined : parseNativeQssBoxShadow(value)
        break
      case 'color':
        resolved.style.color = parseNativeQssColor(value)
        break
      case 'display':
        if (parseNativeQssDisplay(value) === false)
          displayNone = true
        break
      case 'filter':
        resolved.style.filter = parseNativeQssFilter(value)
        break
      case 'font-family':
        resolved.style.fontFamily = parseNativeQssFontFamilyList(value)
        break
      case 'font-size':
        resolved.style.fontSize = parseNativeQssLogicalNumber(value)
        break
      case 'font-style':
        resolved.style.fontStyle = parseNativeQssFontStyle(value)
        break
      case 'font-weight':
        resolved.style.fontWeight = parseNativeQssFontWeight(value)
        break
      case 'gap':
        resolved.layout = resolveNativeQssGap(resolved.layout, value)
        break
      case 'letter-spacing':
        resolved.style.letterSpacing = parseNativeQssLetterSpacing(value)
        break
      case 'line-height':
        resolved.style.lineHeight = parseNativeQssLogicalNumber(value)
        break
      case 'margin': {
        const margin = parseNativeQssMargin(value)
        if (margin)
          resolved.layout = { ...resolved.layout, margin: margin.insets, marginAuto: margin.auto }
        break
      }
      case 'margin-bottom':
        marginEdge('bottom', value)
        break
      case 'margin-left':
        marginEdge('left', value)
        break
      case 'margin-right':
        marginEdge('right', value)
        break
      case 'margin-top':
        marginEdge('top', value)
        break
      case 'height':
        length('height', 'height', value, parseNativeQssLogicalNumber)
        break
      case 'justify-content':
        resolved.layout = {
          ...resolved.layout,
          justifyContent: parseNativeQssJustifyContent(value),
        }
        break
      case 'inset': {
        const fraction = parseNativeQssPercent(value, true)
        if (fraction === undefined) {
          resolved.bounds = resolveNativeQssInset(resolved.bounds, value)
          for (const key of ['left', 'top', 'right', 'bottom'] as const)
            clearPercent(key)
        }
        else {
          for (const key of ['left', 'top', 'right', 'bottom'] as const)
            setPercent(key, fraction)
        }
        break
      }
      case 'left':
        length('x', 'left', value, parseNativeQssCoordinateNumber, true)
        break
      case 'max-height':
        length('maxHeight', 'maxHeight', value, parseNativeQssLogicalNumber)
        break
      case 'max-width':
        length('maxWidth', 'maxWidth', value, parseNativeQssLogicalNumber)
        break
      case 'min-height':
        length('minHeight', 'minHeight', value, parseNativeQssLogicalNumber)
        break
      case 'min-width':
        length('minWidth', 'minWidth', value, parseNativeQssLogicalNumber)
        break
      case 'object-fit':
        resolved.style.objectFit = parseNativeQssObjectFit(value)
        break
      case 'object-position':
        resolved.style.objectPosition = parseNativeQssBackgroundPosition(value)
        break
      case 'opacity':
        resolved.style.opacity = parseNativeQssOpacity(value)
        break
      case 'overflow':
        resolved.clipChildren = parseNativeQssOverflow(value)
        break
      case 'pointer-events':
        resolved.interactive = parseNativeQssPointerEvents(value)
        break
      case 'padding':
        resolved.style.padding = parseNativeQssEdgeInsets(value)
        break
      case 'padding-bottom':
        resolved.style.padding = resolveNativeQssEdgeInset(resolved.style.padding, 'bottom', value)
        break
      case 'padding-left':
        resolved.style.padding = resolveNativeQssEdgeInset(resolved.style.padding, 'left', value)
        break
      case 'padding-right':
        resolved.style.padding = resolveNativeQssEdgeInset(resolved.style.padding, 'right', value)
        break
      case 'padding-top':
        resolved.style.padding = resolveNativeQssEdgeInset(resolved.style.padding, 'top', value)
        break
      case 'position':
        resolved.layout = {
          ...resolved.layout,
          position: parseNativeQssPosition(value),
        }
        break
      case 'column-gap':
        resolved.layout = resolveNativeQssLayoutGap(resolved.layout, 'columnGap', value)
        break
      case 'right':
        length('right', 'right', value, parseNativeQssLogicalNumber, true)
        break
      case 'row-gap':
        resolved.layout = resolveNativeQssLayoutGap(resolved.layout, 'rowGap', value)
        break
      case 'bottom':
        length('bottom', 'bottom', value, parseNativeQssLogicalNumber, true)
        break
      case 'top':
        length('y', 'top', value, parseNativeQssCoordinateNumber, true)
        break
      case 'text-align':
        resolved.style.textAlign = parseNativeQssTextAlign(value)
        break
      case 'text-decoration':
        resolved.style.textDecoration = parseNativeQssTextDecoration(value)
        break
      case 'text-overflow':
        resolved.style.textOverflow = parseNativeQssTextOverflow(value)
        break
      case 'text-transform':
        resolved.style.textTransform = parseNativeQssTextTransform(value)
        break
      case 'text-shadow':
        resolved.style.textShadow = value.toLowerCase() === 'none' ? undefined : parseNativeQssTextShadow(value)
        break
      case 'transform': {
        const transform = parseNativeQssTransform(value)
        if (transform) {
          resolved.layout = {
            ...resolved.layout,
            transform: {
              ...transform,
              originX: resolved.layout?.transform?.originX ?? transform.originX,
              originY: resolved.layout?.transform?.originY ?? transform.originY,
            },
          }
          if (transform.rotateDeg !== undefined) {
            resolved.style.rotateDeg = transform.rotateDeg
          }
        }
        break
      }
      case 'transform-origin': {
        const origin = parseNativeQssTransformOrigin(value)
        if (origin) {
          resolved.layout = {
            ...resolved.layout,
            transform: {
              originX: origin.x,
              originY: origin.y,
              scaleX: resolved.layout?.transform?.scaleX ?? 1,
              scaleY: resolved.layout?.transform?.scaleY ?? 1,
              translateX: resolved.layout?.transform?.translateX ?? 0,
              translateY: resolved.layout?.transform?.translateY ?? 0,
            },
          }
        }
        break
      }
      case 'translate': {
        const translate = parseNativeQssTranslate(value)
        if (translate) {
          resolved.layout = {
            ...resolved.layout,
            transform: {
              originX: resolved.layout?.transform?.originX ?? 0.5,
              originY: resolved.layout?.transform?.originY ?? 0.5,
              scaleX: resolved.layout?.transform?.scaleX ?? 1,
              scaleY: resolved.layout?.transform?.scaleY ?? 1,
              translateX: translate.x,
              translateY: translate.y,
            },
          }
        }
        break
      }
      case 'transition':
        resolved.transitions = parseNativeQssTransition(value)
        break
      case 'scale': {
        const scale = parseNativeQssScale(value)
        if (scale) {
          resolved.layout = {
            ...resolved.layout,
            transform: {
              originX: resolved.layout?.transform?.originX ?? 0.5,
              originY: resolved.layout?.transform?.originY ?? 0.5,
              scaleX: scale.x,
              scaleY: scale.y,
              translateX: resolved.layout?.transform?.translateX ?? 0,
              translateY: resolved.layout?.transform?.translateY ?? 0,
            },
          }
        }
        break
      }
      case 'visibility':
        resolved.visible = parseNativeQssVisibility(value)
        break
      case 'white-space':
        resolved.style.whiteSpace = parseNativeQssWhiteSpace(value)
        break
      case 'width':
        length('width', 'width', value, parseNativeQssLogicalNumber)
        break
      case 'z-index':
        resolved.zIndex = parseNativeQssInteger(value)
        break
    }
  }

  if (displayNone) {
    resolved.visible = false
    resolved.layout = { ...resolved.layout, displayNone: true }
  }

  // Merge border-image sub-properties into a single resolved value.
  if (borderImageSource && borderImageSliceResult) {
    resolved.style.borderImage = {
      source: borderImageSource,
      slice: borderImageSliceResult.slice,
      ...(borderImageSliceResult.fill ? { fill: true } : {}),
      ...(borderImageWidth ? { width: borderImageWidth } : {}),
      ...(borderImageRepeat ? { repeat: borderImageRepeat } : {}),
    }
  }

  return pruneUndefinedResolvedNodeStyle(resolved, boxSizing)
}
