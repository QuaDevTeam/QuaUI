import type {
  NativeQssBackgroundPositionValue,
  NativeQssBorderImageValue,
  NativeQssCalcExpr,
  NativeQssDeclaration,
  NativeQssDisplayValue,
  NativeQssEdgeInsetsValue,
  NativeQssPercentLengths,
  NativeQssResolvedBounds,
  NativeQssResolvedNodeStyle,
  NativeQssTransitionEasing,
  NativeQssTransitionProperty,
  NativeQssTransitionValue,
} from '../../model/qss.js'
import { resolvedScale } from '../../projection/flow.js'
import {
  pruneUndefinedResolvedNodeStyle,
  resolveNativeQssEdgeInset,
  resolveNativeQssGap,
  resolveNativeQssLayoutGap,
} from './resolve-helpers.js'
import {
  parseNativeQssCoordinateNumber,
  parseNativeQssFlexWrap,
  parseNativeQssMargin,
  parseNativeQssPaddingShorthand,
} from './primitives.js'
import {
  parseAlignContent,
  parseAspectRatio,
  parseBackgroundRepeat,
  parseBackgroundShorthand,
  parseBorderImageShorthand,
  parseBorderShorthand,
  parseFlexShorthand,
  parseFourColors,
  parseFourInsets,
  parseFourLengths,
  parseGridAutoFlow,
  parseGridLine,
  parseGridSpanShorthand,
  parseGridTrackList,
  parseJustifyItems,
  parseJustifySelf,
  parsePlaceContent,
  parsePlaceItems,
  parsePlaceSelf,
  parseSingleGridTrack,
  parseTransitionEasingList,
  parseTransitionPropertyList,
  parseTransitionTimeList,
} from './shorthands.js'
import { combineAnimationLists, parseNativeQssAnimation, type NativeQssAnimationLists } from './timing.js'
import { combineTransform, type NativeQssTransformParts } from './transform.js'
import {
  DEFAULT_QSS_ROOT_FONT_SIZE,
  evaluateCalcLength,
  parseQssLengthOrPercent,
  type NativeQssUnitContext,
  type ResolvedQssLength,
} from './units.js'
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
  parseNativeQssCursor,
  parseNativeQssDisplay,
  parseNativeQssEdgeInsets,
  parseNativeQssFilter,
  parseNativeQssFlexBasis,
  parseNativeQssFlexDirection,
  parseNativeQssFlexGrow,
  parseNativeQssFlexShrink,
  parseNativeQssFontFamilyList,
  parseNativeQssFontStyle,
  parseNativeQssFontWeight,
  parseNativeQssGap,
  parseNativeQssInteger,
  parseNativeQssJustifyContent,
  parseNativeQssLetterSpacing,
  parseNativeQssLineHeight,
  parseNativeQssLogicalNumber,
  parseNativeQssObjectFit,
  parseNativeQssOpacity,
  parseNativeQssOverflow,
  parseNativeQssPointerEvents,
  parseNativeQssPosition,
  parseNativeQssRotate,
  parseNativeQssScale,
  parseNativeQssScrollPadding,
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
import { hasVariableReference, isCustomPropertyName, resolveCustomProperties } from './variables.js'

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
  parseNativeQssCursor,
  parseNativeQssCoordinateNumber,
  parseNativeQssDisplay,
  parseNativeQssEdgeInsets,
  parseNativeQssFilter,
  parseNativeQssFlexBasis,
  parseNativeQssFlexDirection,
  parseNativeQssFlexGrow,
  parseNativeQssFlexShrink,
  parseNativeQssFontFamilyList,
  parseNativeQssFontStyle,
  parseNativeQssFontWeight,
  parseNativeQssGap,
  parseNativeQssInteger,
  parseNativeQssJustifyContent,
  parseNativeQssLetterSpacing,
  parseNativeQssLineHeight,
  parseNativeQssLogicalNumber,
  parseNativeQssObjectFit,
  parseNativeQssOpacity,
  parseNativeQssOverflow,
  parseNativeQssPointerEvents,
  parseNativeQssPosition,
  parseNativeQssRotate,
  parseNativeQssScale,
  parseNativeQssScrollPadding,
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
}

export interface ResolveNativeQssOptions extends NativeQssUnitContext {
  isRoot?: boolean
  variables?: ReadonlyMap<string, string>
}

export function resolveNativeQssDeclarations(
  declarations: readonly NativeQssDeclaration[],
  options?: ResolveNativeQssOptions,
): NativeQssResolvedNodeStyle {
  const needsVarPass = Boolean(
    options?.variables?.size
    || declarations.some(d => isCustomPropertyName(d.name) || hasVariableReference(d.value)),
  )
  const effectiveDeclarations = needsVarPass
    ? resolveCustomProperties(declarations, options?.variables).declarations
    : declarations

  const initialRootFontSize = options?.rootFontSize ?? DEFAULT_QSS_ROOT_FONT_SIZE
  const parentFontSize = options?.parentFontSize ?? initialRootFontSize
  let effectiveFontSize = options?.fontSize ?? parentFontSize
  for (const decl of effectiveDeclarations) {
    if (decl.name === 'font-size') {
      const parsed = parseQssLengthOrPercent(decl.value, {
        allowNegative: false,
        allowPercent: true,
        context: { fontSize: parentFontSize, parentFontSize, rootFontSize: initialRootFontSize, viewport: options?.viewport },
        emBase: 'parent',
      })
      if (parsed?.kind === 'px')
        effectiveFontSize = parsed.value
      else if (parsed?.kind === 'percent')
        effectiveFontSize = parsed.value * parentFontSize
      else if (parsed?.kind === 'calc')
        effectiveFontSize = Math.max(0, evaluateCalcLength(parsed.expr, parentFontSize))
    }
  }

  // Per CSS Values & Units §6.1.1, `rem` on non-`font-size` properties of `:root`
  // resolves against `:root`'s own computed `font-size`.
  const rootFontSize = options?.isRoot ? effectiveFontSize : initialRootFontSize

  const unitCtx: NativeQssUnitContext = {
    fontSize: effectiveFontSize,
    parentFontSize,
    rootFontSize,
    viewport: options?.viewport,
  }

  const resolved: NativeQssResolvedNodeStyle = {
    style: {},
  }
  let boxSizing: ReturnType<typeof parseNativeQssBoxSizing> | undefined
  let displayMode: NativeQssDisplayValue | undefined
  let visibilityValue: boolean | undefined

  // Accumulate border-image sub-properties or shorthand across declarations.
  let borderImageShorthand: NativeQssBorderImageValue | undefined
  let borderImageSource: ReturnType<typeof parseNativeQssBorderImageSource> | undefined
  let borderImageSliceResult: ReturnType<typeof parseNativeQssBorderImageSlice> | undefined
  let borderImageWidth: ReturnType<typeof parseNativeQssBorderImageWidth> | undefined
  let borderImageRepeat: ReturnType<typeof parseNativeQssBorderImageRepeat> | undefined

  // `border-left: 1px solid` styles one side. The surface has one style for all
  // four, so the sides that were never styled get no width.
  let styledSides: Set<'Top' | 'Right' | 'Bottom' | 'Left'> | undefined

  // Accumulate transition longhands when authored separately from `transition`.
  let transitionProps: NativeQssTransitionProperty[] | 'none' | undefined
  let transitionDurations: number[] | undefined
  let transitionEasings: NativeQssTransitionEasing[] | undefined
  let transitionDelays: number[] | undefined
  const animation: Partial<NativeQssAnimationLists> = {}

  const setPercent = (key: keyof NativeQssPercentLengths, fraction: number) => {
    resolved.layout = { ...resolved.layout, percent: { ...resolved.layout?.percent, [key]: fraction } }
  }
  const clearPercent = (key: keyof NativeQssPercentLengths) => {
    if (resolved.layout?.percent?.[key] === undefined)
      return
    const { [key]: _cleared, ...rest } = resolved.layout.percent
    resolved.layout = { ...resolved.layout, percent: rest }
  }
  const setCalc = (key: keyof NativeQssPercentLengths, expr: NativeQssCalcExpr) => {
    resolved.layout = { ...resolved.layout, calc: { ...resolved.layout?.calc, [key]: expr } }
  }
  const clearCalc = (key: keyof NativeQssPercentLengths) => {
    if (resolved.layout?.calc?.[key] === undefined)
      return
    const { [key]: _cleared, ...rest } = resolved.layout.calc
    resolved.layout = { ...resolved.layout, calc: rest }
  }
  const clearBound = (bound: keyof NativeQssResolvedBounds) => {
    if (resolved.bounds?.[bound] === undefined)
      return
    const { [bound]: _cleared, ...rest } = resolved.bounds
    resolved.bounds = rest
  }

  const applyResolvedLength = (
    bound: keyof NativeQssResolvedBounds,
    key: keyof NativeQssPercentLengths,
    parsed: ResolvedQssLength,
  ) => {
    if (parsed.kind === 'px') {
      resolved.bounds = { ...resolved.bounds, [bound]: parsed.value }
      clearPercent(key)
      clearCalc(key)
      return
    }
    if (parsed.kind === 'percent') {
      setPercent(key, parsed.value)
      clearBound(bound)
      clearCalc(key)
      return
    }
    setCalc(key, parsed.expr)
    clearBound(bound)
    clearPercent(key)
  }

  const lengthOrKeyword = (
    bound: keyof NativeQssResolvedBounds,
    key: keyof NativeQssPercentLengths,
    value: string,
    options_: { allowNegative?: boolean, resetKeyword?: 'auto' | 'none' } = {},
  ) => {
    const lower = value.toLowerCase()
    if (options_.resetKeyword && lower === options_.resetKeyword) {
      clearBound(bound)
      clearPercent(key)
      clearCalc(key)
      return
    }
    const parsed = parseQssLengthOrPercent(value, {
      allowNegative: options_.allowNegative ?? false,
      allowPercent: true,
      context: unitCtx,
    })
    if (parsed)
      applyResolvedLength(bound, key, parsed)
  }

  const applyFlexBasis = (basis: { kind: 'auto' } | ResolvedQssLength) => {
    if (basis.kind === 'auto') {
      resolved.layout = { ...resolved.layout, flexBasis: 'auto' }
      clearPercent('flexBasis')
      clearCalc('flexBasis')
    }
    else if (basis.kind === 'px') {
      resolved.layout = { ...resolved.layout, flexBasis: basis.value }
      clearPercent('flexBasis')
      clearCalc('flexBasis')
    }
    else if (basis.kind === 'percent') {
      setPercent('flexBasis', basis.value)
      clearCalc('flexBasis')
      resolved.layout = { ...resolved.layout, flexBasis: 'auto' }
    }
    else {
      setCalc('flexBasis', basis.expr)
      clearPercent('flexBasis')
      resolved.layout = { ...resolved.layout, flexBasis: 'auto' }
    }
  }

  const marginEdge = (edge: keyof NativeQssEdgeInsetsValue, value: string) => {
    const lower = value.toLowerCase()
    const marginAuto = { ...resolved.layout?.marginAuto }
    const marginCalc = { ...resolved.layout?.marginCalc }
    if (lower === 'auto') {
      const margin = resolveNativeQssEdgeInset(resolved.layout?.margin, edge, '0', unitCtx, parseNativeQssCoordinateNumber)
      marginAuto[edge] = true
      delete marginCalc[edge]
      resolved.layout = { ...resolved.layout, margin, marginAuto, marginCalc }
      return
    }
    const parsed = parseQssLengthOrPercent(value, { allowNegative: true, allowPercent: true, context: unitCtx })
    if (!parsed)
      return
    delete marginAuto[edge]
    if (parsed.kind === 'px') {
      delete marginCalc[edge]
      const margin: NativeQssEdgeInsetsValue = {
        top: resolved.layout?.margin?.top ?? 0,
        right: resolved.layout?.margin?.right ?? 0,
        bottom: resolved.layout?.margin?.bottom ?? 0,
        left: resolved.layout?.margin?.left ?? 0,
        [edge]: parsed.value,
      }
      resolved.layout = { ...resolved.layout, margin, marginAuto, marginCalc }
    }
    else {
      marginCalc[edge] = parsed.kind === 'percent' ? { kind: 'percent', value: parsed.value } : parsed.expr
      const margin: NativeQssEdgeInsetsValue = {
        top: resolved.layout?.margin?.top ?? 0,
        right: resolved.layout?.margin?.right ?? 0,
        bottom: resolved.layout?.margin?.bottom ?? 0,
        left: resolved.layout?.margin?.left ?? 0,
        [edge]: 0,
      }
      resolved.layout = { ...resolved.layout, margin, marginAuto, marginCalc }
    }
  }

  const paddingEdge = (edge: keyof NativeQssEdgeInsetsValue, value: string) => {
    const parsed = parseQssLengthOrPercent(value, { allowNegative: false, allowPercent: true, context: unitCtx })
    if (!parsed)
      return
    const paddingCalc = { ...resolved.layout?.paddingCalc }
    if (parsed.kind === 'px') {
      delete paddingCalc[edge]
      resolved.style.padding = {
        top: resolved.style.padding?.top ?? 0,
        right: resolved.style.padding?.right ?? 0,
        bottom: resolved.style.padding?.bottom ?? 0,
        left: resolved.style.padding?.left ?? 0,
        [edge]: parsed.value,
      }
      resolved.layout = { ...resolved.layout, paddingCalc }
    }
    else {
      paddingCalc[edge] = parsed.kind === 'percent' ? { kind: 'percent', value: parsed.value } : parsed.expr
      resolved.style.padding = {
        top: resolved.style.padding?.top ?? 0,
        right: resolved.style.padding?.right ?? 0,
        bottom: resolved.style.padding?.bottom ?? 0,
        left: resolved.style.padding?.left ?? 0,
        [edge]: 0,
      }
      resolved.layout = { ...resolved.layout, paddingCalc }
    }
  }

  const transform: NativeQssTransformParts = {}
  let transformOrigin: NativeQssBackgroundPositionValue | undefined

  for (const declaration of effectiveDeclarations) {
    const value = declaration.value.trim()
    const none = value.toLowerCase() === 'none'
    switch (declaration.name) {
      case 'backdrop-filter':
        resolved.style.backdropFilter = parseNativeQssBackdropFilter(value, unitCtx)
        break
      case 'align-content': {
        const alignContent = parseAlignContent(value)
        if (alignContent)
          resolved.layout = { ...resolved.layout, alignContent }
        break
      }
      case 'align-items': {
        const alignItems = parseNativeQssAlignItems(value)
        if (alignItems)
          resolved.layout = { ...resolved.layout, alignItems }
        break
      }
      case 'align-self': {
        const alignSelf = parseNativeQssAlignSelf(value)
        if (alignSelf)
          resolved.layout = { ...resolved.layout, alignSelf }
        break
      }
      case 'justify-items': {
        const justifyItems = parseJustifyItems(value)
        if (justifyItems)
          resolved.layout = { ...resolved.layout, justifyItems }
        break
      }
      case 'justify-self': {
        const justifySelf = parseJustifySelf(value)
        if (justifySelf)
          resolved.layout = { ...resolved.layout, justifySelf }
        break
      }
      case 'place-items': {
        const pi = parsePlaceItems(value, parseNativeQssAlignItems)
        if (pi)
          resolved.layout = { ...resolved.layout, alignItems: pi.alignItems, justifyItems: pi.justifyItems }
        break
      }
      case 'place-content': {
        const pc = parsePlaceContent(value, parseNativeQssJustifyContent)
        if (pc) {
          resolved.layout = {
            ...resolved.layout,
            alignContent: pc.alignContent,
            ...(pc.justifyContent ? { justifyContent: pc.justifyContent } : {}),
          }
        }
        break
      }
      case 'place-self': {
        const ps = parsePlaceSelf(value, parseNativeQssAlignSelf)
        if (ps)
          resolved.layout = { ...resolved.layout, alignSelf: ps.alignSelf, justifySelf: ps.justifySelf }
        break
      }
      case 'aspect-ratio': {
        const ar = parseAspectRatio(value)
        if (ar !== undefined)
          resolved.layout = { ...resolved.layout, aspectRatio: ar === 'auto' ? undefined : ar }
        break
      }
      case 'flex': {
        const flex = parseFlexShorthand(value, unitCtx)
        if (flex) {
          resolved.layout = { ...resolved.layout, flexGrow: flex.grow, flexShrink: flex.shrink }
          applyFlexBasis(flex.basis)
        }
        break
      }
      case 'flex-direction': {
        const dir = parseNativeQssFlexDirection(value)
        if (dir)
          resolved.layout = { ...resolved.layout, flexDirection: dir }
        break
      }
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
        if (value.toLowerCase() === 'auto') {
          applyFlexBasis({ kind: 'auto' })
          break
        }
        const parsed = parseQssLengthOrPercent(value, { allowNegative: false, allowPercent: true, context: unitCtx })
        if (parsed)
          applyFlexBasis(parsed)
        break
      }
      case 'flex-wrap': {
        const wrap = parseNativeQssFlexWrap(value)
        if (wrap)
          resolved.layout = { ...resolved.layout, flexWrap: wrap }
        break
      }
      case 'grid-template-columns': {
        const tracks = parseGridTrackList(value, unitCtx)
        if (tracks) {
          resolved.layout = {
            ...resolved.layout,
            gridColumns: tracks.equalFrCount,
            gridTemplateColumns: tracks.equalFrCount !== undefined ? undefined : tracks.tracks,
          }
        }
        break
      }
      case 'grid-template-rows': {
        const tracks = parseGridTrackList(value, unitCtx)
        if (tracks) {
          resolved.layout = {
            ...resolved.layout,
            gridRows: tracks.equalFrCount,
            gridTemplateRows: tracks.equalFrCount !== undefined ? undefined : tracks.tracks,
          }
        }
        break
      }
      case 'grid-auto-columns': {
        const track = parseSingleGridTrack(value, unitCtx)
        if (track)
          resolved.layout = { ...resolved.layout, gridAutoColumns: track }
        break
      }
      case 'grid-auto-rows': {
        const track = parseSingleGridTrack(value, unitCtx)
        if (track)
          resolved.layout = { ...resolved.layout, gridAutoRows: track }
        break
      }
      case 'grid-auto-flow': {
        const flow = parseGridAutoFlow(value)
        if (flow)
          resolved.layout = { ...resolved.layout, gridAutoFlow: flow }
        break
      }
      case 'grid-column': {
        const span = parseGridSpanShorthand(value)
        if (span)
          resolved.layout = { ...resolved.layout, gridColumn: span }
        break
      }
      case 'grid-column-start': {
        const start = parseGridLine(value)
        if (start) {
          const prev = resolved.layout?.gridColumn ?? { start: { kind: 'auto' as const }, end: { kind: 'auto' as const } }
          resolved.layout = { ...resolved.layout, gridColumn: { ...prev, start } }
        }
        break
      }
      case 'grid-column-end': {
        const end = parseGridLine(value)
        if (end) {
          const prev = resolved.layout?.gridColumn ?? { start: { kind: 'auto' as const }, end: { kind: 'auto' as const } }
          resolved.layout = { ...resolved.layout, gridColumn: { ...prev, end } }
        }
        break
      }
      case 'grid-row': {
        const span = parseGridSpanShorthand(value)
        if (span)
          resolved.layout = { ...resolved.layout, gridRow: span }
        break
      }
      case 'grid-row-start': {
        const start = parseGridLine(value)
        if (start) {
          const prev = resolved.layout?.gridRow ?? { start: { kind: 'auto' as const }, end: { kind: 'auto' as const } }
          resolved.layout = { ...resolved.layout, gridRow: { ...prev, start } }
        }
        break
      }
      case 'grid-row-end': {
        const end = parseGridLine(value)
        if (end) {
          const prev = resolved.layout?.gridRow ?? { start: { kind: 'auto' as const }, end: { kind: 'auto' as const } }
          resolved.layout = { ...resolved.layout, gridRow: { ...prev, end } }
        }
        break
      }
      case 'background': {
        const bg = parseBackgroundShorthand(value)
        if (bg) {
          resolved.style.backgroundColor = bg.color
          resolved.style.backgroundGradient = bg.gradient
          resolved.style.backgroundImage = bg.gradient ? undefined : bg.image
          resolved.style.backgroundPosition = bg.position
          resolved.style.backgroundSize = bg.size
          resolved.style.backgroundRepeat = bg.repeat
        }
        break
      }
      case 'background-color':
        resolved.style.backgroundColor = parseNativeQssColor(value)
        break
      case 'background-image':
        if (value.toLowerCase() === 'none') {
          resolved.style.backgroundGradient = undefined
          resolved.style.backgroundImage = undefined
          break
        }
        resolved.style.backgroundGradient = parseNativeQssBackgroundGradient(value)
        resolved.style.backgroundImage = resolved.style.backgroundGradient
          ? undefined
          : parseNativeQssBackgroundImage(value)
        break
      case 'background-position':
        resolved.style.backgroundPosition = parseNativeQssBackgroundPosition(value)
        break
      case 'background-repeat':
        resolved.style.backgroundRepeat = parseBackgroundRepeat(value)
        break
      case 'background-size':
        resolved.style.backgroundSize = parseNativeQssObjectFit(value)
        break
      case 'border': {
        const b = parseBorderShorthand(value, unitCtx)
        if (b) {
          styledSides = undefined
          resolved.style.borderWidth = b.width
          resolved.style.borderTopWidth = undefined
          resolved.style.borderRightWidth = undefined
          resolved.style.borderBottomWidth = undefined
          resolved.style.borderLeftWidth = undefined
          resolved.style.borderStyle = b.style ?? (b.width !== undefined || b.color !== undefined ? 'solid' : 'none')
          resolved.style.borderColor = b.color
          resolved.style.borderTopColor = undefined
          resolved.style.borderRightColor = undefined
          resolved.style.borderBottomColor = undefined
          resolved.style.borderLeftColor = undefined
        }
        break
      }
      case 'border-top':
      case 'border-right':
      case 'border-bottom':
      case 'border-left': {
        const b = parseBorderShorthand(value, unitCtx)
        if (b) {
          const isNone = b.style === 'none'
          const sideWidth = isNone ? 0 : (b.width ?? 3)
          if (declaration.name === 'border-top') {
            resolved.style.borderTopWidth = sideWidth
            if (b.color) resolved.style.borderTopColor = b.color
          }
          else if (declaration.name === 'border-right') {
            resolved.style.borderRightWidth = sideWidth
            if (b.color) resolved.style.borderRightColor = b.color
          }
          else if (declaration.name === 'border-bottom') {
            resolved.style.borderBottomWidth = sideWidth
            if (b.color) resolved.style.borderBottomColor = b.color
          }
          else {
            resolved.style.borderLeftWidth = sideWidth
            if (b.color) resolved.style.borderLeftColor = b.color
          }
          const side = ({ 'border-top': 'Top', 'border-right': 'Right', 'border-bottom': 'Bottom', 'border-left': 'Left' } as const)[declaration.name]
          if (!isNone && (!resolved.style.borderStyle || resolved.style.borderStyle === 'none'))
            styledSides ??= new Set()
          if (isNone)
            styledSides?.delete(side)
          else
            styledSides?.add(side)
          if (!isNone)
            resolved.style.borderStyle = b.style ?? resolved.style.borderStyle ?? 'solid'
          else if (resolved.style.borderStyle === undefined)
            resolved.style.borderStyle = 'none'
        }
        break
      }
      case 'border-color': {
        const colors = parseFourColors(value)
        if (colors) {
          const [t, r, b, l] = colors
          if (t === r && t === b && t === l) {
            resolved.style.borderColor = t
            resolved.style.borderTopColor = undefined
            resolved.style.borderRightColor = undefined
            resolved.style.borderBottomColor = undefined
            resolved.style.borderLeftColor = undefined
          }
          else {
            resolved.style.borderColor = undefined
            resolved.style.borderTopColor = t
            resolved.style.borderRightColor = r
            resolved.style.borderBottomColor = b
            resolved.style.borderLeftColor = l
          }
        }
        break
      }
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
      case 'border-image':
        borderImageShorthand = parseBorderImageShorthand(value)
        borderImageSource = undefined
        borderImageSliceResult = undefined
        borderImageWidth = undefined
        borderImageRepeat = undefined
        break
      case 'border-image-source':
        borderImageShorthand = undefined
        borderImageSource = parseNativeQssBorderImageSource(value)
        break
      case 'border-image-slice':
        borderImageShorthand = undefined
        borderImageSliceResult = parseNativeQssBorderImageSlice(value)
        break
      case 'border-image-width':
        borderImageShorthand = undefined
        borderImageWidth = parseNativeQssBorderImageWidth(value)
        break
      case 'border-image-repeat':
        borderImageShorthand = undefined
        borderImageRepeat = parseNativeQssBorderImageRepeat(value)
        break
      case 'border-radius': {
        const radii = parseFourLengths(value, unitCtx, false)
        if (radii) {
          const [tl, tr, br, bl] = radii
          if (tl === tr && tl === br && tl === bl) {
            resolved.style.borderRadius = tl
            resolved.style.borderTopLeftRadius = undefined
            resolved.style.borderTopRightRadius = undefined
            resolved.style.borderBottomRightRadius = undefined
            resolved.style.borderBottomLeftRadius = undefined
          }
          else {
            resolved.style.borderRadius = undefined
            resolved.style.borderTopLeftRadius = tl
            resolved.style.borderTopRightRadius = tr
            resolved.style.borderBottomRightRadius = br
            resolved.style.borderBottomLeftRadius = bl
          }
        }
        break
      }
      case 'border-top-left-radius':
        resolved.style.borderTopLeftRadius = parseNativeQssLogicalNumber(value, unitCtx)
        break
      case 'border-top-right-radius':
        resolved.style.borderTopRightRadius = parseNativeQssLogicalNumber(value, unitCtx)
        break
      case 'border-bottom-right-radius':
        resolved.style.borderBottomRightRadius = parseNativeQssLogicalNumber(value, unitCtx)
        break
      case 'border-bottom-left-radius':
        resolved.style.borderBottomLeftRadius = parseNativeQssLogicalNumber(value, unitCtx)
        break
      case 'border-style':
        styledSides = undefined
        resolved.style.borderStyle = parseNativeQssBorderStyle(value)
        break
      case 'border-width': {
        const widths = parseFourLengths(value, unitCtx, false)
        if (widths) {
          const [t, r, b, l] = widths
          if (t === r && t === b && t === l) {
            resolved.style.borderWidth = t
            resolved.style.borderTopWidth = undefined
            resolved.style.borderRightWidth = undefined
            resolved.style.borderBottomWidth = undefined
            resolved.style.borderLeftWidth = undefined
          }
          else {
            resolved.style.borderWidth = undefined
            resolved.style.borderTopWidth = t
            resolved.style.borderRightWidth = r
            resolved.style.borderBottomWidth = b
            resolved.style.borderLeftWidth = l
          }
        }
        break
      }
      case 'border-top-width':
        resolved.style.borderTopWidth = parseNativeQssLogicalNumber(value, unitCtx)
        break
      case 'border-right-width':
        resolved.style.borderRightWidth = parseNativeQssLogicalNumber(value, unitCtx)
        break
      case 'border-bottom-width':
        resolved.style.borderBottomWidth = parseNativeQssLogicalNumber(value, unitCtx)
        break
      case 'border-left-width':
        resolved.style.borderLeftWidth = parseNativeQssLogicalNumber(value, unitCtx)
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
      case 'display': {
        const parsedDisplay = parseNativeQssDisplay(value)
        if (parsedDisplay !== undefined)
          displayMode = parsedDisplay
        break
      }
      case 'filter':
        resolved.style.filter = parseNativeQssFilter(value)
        break
      case 'font-family':
        resolved.style.fontFamily = parseNativeQssFontFamilyList(value)
        break
      case 'font-size': {
        const fs = parseQssLengthOrPercent(value, {
          allowNegative: false,
          allowPercent: true,
          context: { fontSize: parentFontSize, parentFontSize, rootFontSize, viewport: options?.viewport },
          emBase: 'parent',
        })
        if (fs?.kind === 'px')
          resolved.style.fontSize = fs.value
        else if (fs?.kind === 'percent')
          resolved.style.fontSize = fs.value * parentFontSize
        else if (fs?.kind === 'calc')
          resolved.style.fontSize = Math.max(0, evaluateCalcLength(fs.expr, parentFontSize))
        break
      }
      case 'font-style':
        resolved.style.fontStyle = parseNativeQssFontStyle(value)
        break
      case 'font-weight':
        resolved.style.fontWeight = parseNativeQssFontWeight(value)
        break
      case 'gap':
        resolved.layout = resolveNativeQssGap(resolved.layout, value, unitCtx)
        break
      case 'letter-spacing':
        resolved.style.letterSpacing = parseNativeQssLetterSpacing(value, unitCtx)
        break
      case 'line-height': {
        const lh = parseNativeQssLineHeight(value, unitCtx)
        if (lh === 'normal')
          resolved.style.lineHeight = undefined
        else if (lh !== undefined)
          resolved.style.lineHeight = lh
        break
      }
      case 'margin': {
        const margin = parseNativeQssMargin(value, unitCtx)
        if (margin) {
          resolved.layout = {
            ...resolved.layout,
            margin: margin.insets,
            marginAuto: margin.auto,
            marginCalc: margin.calc,
          }
        }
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
        lengthOrKeyword('height', 'height', value, { resetKeyword: 'auto' })
        break
      case 'justify-content': {
        const jc = parseNativeQssJustifyContent(value)
        if (jc)
          resolved.layout = { ...resolved.layout, justifyContent: jc }
        break
      }
      case 'inset': {
        const tokens = parseFourInsets(value, unitCtx)
        if (tokens) {
          const [top, right, bottom, left] = tokens
          const applyInsetSide = (bound: 'x' | 'y' | 'right' | 'bottom', key: 'left' | 'top' | 'right' | 'bottom', tok: (typeof tokens)[number]) => {
            if (tok.kind === 'auto') {
              clearBound(bound)
              clearPercent(key)
              clearCalc(key)
            }
            else {
              applyResolvedLength(bound, key, tok)
            }
          }
          applyInsetSide('y', 'top', top)
          applyInsetSide('right', 'right', right)
          applyInsetSide('bottom', 'bottom', bottom)
          applyInsetSide('x', 'left', left)
        }
        break
      }
      case 'left':
        lengthOrKeyword('x', 'left', value, { allowNegative: true, resetKeyword: 'auto' })
        break
      case 'max-height':
        lengthOrKeyword('maxHeight', 'maxHeight', value, { resetKeyword: 'none' })
        break
      case 'max-width':
        lengthOrKeyword('maxWidth', 'maxWidth', value, { resetKeyword: 'none' })
        break
      case 'min-height':
        lengthOrKeyword('minHeight', 'minHeight', value, { resetKeyword: 'auto' })
        break
      case 'min-width':
        lengthOrKeyword('minWidth', 'minWidth', value, { resetKeyword: 'auto' })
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
      case 'cursor':
        resolved.style.cursor = parseNativeQssCursor(value)
        break
      case 'scroll-padding':
        resolved.style.scrollPadding = parseNativeQssScrollPadding(value, unitCtx)
        break
      case 'scroll-padding-bottom':
      case 'scroll-padding-left':
      case 'scroll-padding-right':
      case 'scroll-padding-top': {
        const length = parseNativeQssLogicalNumber(value, unitCtx)
        if (length !== undefined) {
          resolved.style.scrollPadding = {
            ...resolved.style.scrollPadding ?? { top: 0, right: 0, bottom: 0, left: 0 },
            [declaration.name.slice('scroll-padding-'.length)]: length,
          }
        }
        break
      }
      case 'pointer-events':
        resolved.interactive = parseNativeQssPointerEvents(value)
        break
      case 'padding': {
        const padded = parseNativeQssPaddingShorthand(value, unitCtx)
        if (padded) {
          resolved.style.padding = padded.insets
          resolved.layout = { ...resolved.layout, paddingCalc: padded.calc }
        }
        break
      }
      case 'padding-bottom':
        paddingEdge('bottom', value)
        break
      case 'padding-left':
        paddingEdge('left', value)
        break
      case 'padding-right':
        paddingEdge('right', value)
        break
      case 'padding-top':
        paddingEdge('top', value)
        break
      case 'position':
        resolved.layout = {
          ...resolved.layout,
          position: parseNativeQssPosition(value),
        }
        break
      case 'column-gap':
        resolved.layout = resolveNativeQssLayoutGap(resolved.layout, 'columnGap', value, unitCtx)
        break
      case 'right':
        lengthOrKeyword('right', 'right', value, { allowNegative: true, resetKeyword: 'auto' })
        break
      case 'row-gap':
        resolved.layout = resolveNativeQssLayoutGap(resolved.layout, 'rowGap', value, unitCtx)
        break
      case 'bottom':
        lengthOrKeyword('bottom', 'bottom', value, { allowNegative: true, resetKeyword: 'auto' })
        break
      case 'top':
        lengthOrKeyword('y', 'top', value, { allowNegative: true, resetKeyword: 'auto' })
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
      case 'transform':
        transform.transform = none ? undefined : parseNativeQssTransform(value, unitCtx) ?? transform.transform
        break
      case 'transform-origin':
        transformOrigin = parseNativeQssTransformOrigin(value) ?? transformOrigin
        break
      case 'translate':
        transform.translate = none ? undefined : parseNativeQssTranslate(value, unitCtx) ?? transform.translate
        break
      case 'scale':
        transform.scale = none ? undefined : parseNativeQssScale(value) ?? transform.scale
        break
      case 'rotate': {
        const degrees = parseNativeQssRotate(value, true)
        if (degrees !== undefined)
          transform.rotate = none ? undefined : { kind: 'rotate', degrees }
        break
      }
      case 'transition':
        resolved.transitions = parseNativeQssTransition(value)
        transitionProps = undefined
        transitionDurations = undefined
        transitionEasings = undefined
        transitionDelays = undefined
        break
      case 'transition-property':
        transitionProps = parseTransitionPropertyList(value)
        break
      case 'transition-duration':
        transitionDurations = parseTransitionTimeList(value)
        break
      case 'transition-timing-function':
        transitionEasings = parseTransitionEasingList(value)
        break
      case 'transition-delay':
        transitionDelays = parseTransitionTimeList(value, true)
        break
      case 'animation':
      case 'animation-name':
      case 'animation-duration':
      case 'animation-timing-function':
      case 'animation-delay':
      case 'animation-iteration-count':
      case 'animation-direction':
      case 'animation-fill-mode':
      case 'animation-play-state':
        Object.assign(animation, parseNativeQssAnimation(declaration.name, value))
        break
      case 'visibility':
        visibilityValue = parseNativeQssVisibility(value)
        break
      case 'white-space':
        resolved.style.whiteSpace = parseNativeQssWhiteSpace(value)
        break
      case 'width':
        lengthOrKeyword('width', 'width', value, { resetKeyword: 'auto' })
        break
      case 'z-index':
        resolved.zIndex = value.toLowerCase() === 'auto' ? undefined : parseNativeQssInteger(value)
        break
    }
  }

  if (transitionProps !== undefined || transitionDurations !== undefined || transitionEasings !== undefined || transitionDelays !== undefined) {
    if (transitionProps === 'none') {
      resolved.transitions = []
    }
    else {
      const props = transitionProps ?? (resolved.transitions?.length ? resolved.transitions.map(t => t.property) : ['all' as const])
      const durations = transitionDurations ?? (resolved.transitions?.length ? resolved.transitions.map(t => t.durationMs) : [0])
      const easings = transitionEasings ?? (resolved.transitions?.length ? resolved.transitions.map(t => t.easing) : ['ease' as const])
      const delays = transitionDelays ?? (resolved.transitions?.length ? resolved.transitions.map(t => t.delayMs ?? 0) : [0])
      resolved.transitions = props.map((property, i): NativeQssTransitionValue => {
        const delayMs = delays[i % delays.length]
        return { ...(delayMs !== 0 ? { delayMs } : {}), durationMs: durations[i % durations.length], easing: easings[i % easings.length], property }
      })
    }
  }

  const animations = combineAnimationLists(animation)
  if (animations.length)
    resolved.animationTimings = animations

  if (displayMode === 'none') {
    resolved.visible = false
    resolved.layout = { ...resolved.layout, displayNone: true, display: undefined }
  }
  else {
    if (displayMode !== undefined)
      resolved.layout = { ...resolved.layout, displayNone: undefined, display: displayMode }
    if (visibilityValue !== undefined)
      resolved.visible = visibilityValue
  }

  if (borderImageShorthand) {
    resolved.style.borderImage = borderImageShorthand
  }
  else if (borderImageSource && borderImageSliceResult) {
    resolved.style.borderImage = {
      source: borderImageSource,
      slice: borderImageSliceResult.slice,
      ...(borderImageSliceResult.fill ? { fill: true } : {}),
      ...(borderImageWidth ? { width: borderImageWidth } : {}),
      ...(borderImageRepeat ? { repeat: borderImageRepeat } : {}),
    }
  }

  if (styledSides) {
    resolved.style.borderWidth = 0
    for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const) {
      if (!styledSides.has(side))
        delete resolved.style[`border${side}Width`]
    }
  }

  if (transformOrigin || Object.values(transform).some(part => part !== undefined)) {
    const { x: originX, y: originY } = transformOrigin ?? { x: 0.5, y: 0.5 }
    const combined = { originX, originY, ...combineTransform(transform) }
    resolved.layout = { ...resolved.layout, transform: combined }
    resolved.style.rotateDeg = combined.rotateDeg
    resolved.style.scale = resolvedScale(combined)
    if (originX !== 0.5 || originY !== 0.5)
      resolved.style.transformOrigin = { x: originX, y: originY }
  }

  return pruneUndefinedResolvedNodeStyle(resolved, boxSizing)
}
