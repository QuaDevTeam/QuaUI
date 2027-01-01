import type {
  NativeQssDeclaration,
  NativeUiDiagnostic,
  NativeUiLanguageOptions,
} from '../../model/types.js'
import { findNativeQssProperty } from '../../registry/index.js'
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
  parseNativeQssFilter,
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
} from '../style/resolve.js'
import {
  parseNativeQssFlexWrap,
  parseNativeQssMargin,
  parseNativeQssPaddingShorthand,
} from '../style/primitives.js'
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
} from '../style/shorthands.js'
import { parseQssLengthOrPercent } from '../style/units.js'
import {
  hasVariableReference,
  isCustomPropertyName,
  validateVariableReferences,
} from '../style/variables.js'
import { parseNativeQssAnimation } from '../style/timing.js'
import { transformSkews } from '../style/transform.js'

const EASINGS = 'ease, ease-in, ease-out, ease-in-out, linear, step-start, step-end, steps(n, <position>), or cubic-bezier(x1, y1, x2, y2) with x in 0..1'

// Physical print units remain unsupported; relative and viewport CSS units are supported.
const UNSUPPORTED_UNIT_PATTERN = /(?:^|[^\w-])-?(?:\d+(?:\.\d+)?|\.\d+)(cm|mm|in|pt|pc)\b/g

export function validateDeclaration(
  declaration: NativeQssDeclaration,
  diagnostics: NativeUiDiagnostic[],
  options: NativeUiLanguageOptions,
): void {
  const unsupportedUnits = Array.from(declaration.value.matchAll(UNSUPPORTED_UNIT_PATTERN))
  for (const unit of unsupportedUnits) {
    diagnostics.push({
      code: 'QSS_UNSUPPORTED_UNIT',
      message: `Unit "${unit[1]}" is not supported by native QSS; use logical px, %, fr, rem, em, vw/vh, or unitless values.`,
      range: declaration.valueRange,
      severity: 'error',
      source: 'qss',
    })
  }

  const hasUnsupportedBrowserValue = /\b(?:url|env)\s*\(/i.test(declaration.value) || /https?:\/\//i.test(declaration.value)
  if (hasUnsupportedBrowserValue) {
    diagnostics.push({
      code: 'QSS_UNSUPPORTED_VALUE',
      message: 'Native QSS values must use asset("...") and var(--...) / token(...) instead of browser url(...), env(...), or network references.',
      range: declaration.valueRange,
      severity: 'error',
      source: 'qss',
    })
  }

  const varError = hasVariableReference(declaration.value) ? validateVariableReferences(declaration.value) : undefined
  if (varError) {
    diagnostics.push({
      code: 'QSS_INVALID_VALUE',
      message: varError,
      range: declaration.valueRange,
      severity: 'error',
      source: 'qss',
    })
  }

  if (isCustomPropertyName(declaration.name)) {
    if (!declaration.value.trim()) {
      diagnostics.push({
        code: 'QSS_INVALID_VALUE',
        message: `Custom property "${declaration.name}" requires a non-empty value.`,
        range: declaration.valueRange,
        severity: 'error',
        source: 'qss',
      })
    }
    return
  }

  const property = findNativeQssProperty(declaration.name)
  if (!property) {
    diagnostics.push({
      code: 'QSS_UNSUPPORTED_PROPERTY',
      message: `Property "${declaration.name}" is not part of the native QSS subset.`,
      range: declaration.nameRange,
      severity: 'error',
      source: 'qss',
    })
    return
  }

  if (!property.nativeWgpu && !options.lint?.allowPreviewFeatures) {
    diagnostics.push({
      code: 'QSS_TARGET_UNSUPPORTED_FEATURE',
      message: `Property "${declaration.name}" is planned for ${property.phase.toUpperCase()} but is not supported by current native-wgpu UI surface capabilities.`,
      range: declaration.nameRange,
      severity: 'error',
      source: 'qss',
    })
  }

  const hasUnsupportedUnits = unsupportedUnits.length > 0
  if (property.nativeWgpu && !hasUnsupportedBrowserValue && !hasUnsupportedUnits && !hasVariableReference(declaration.value)) {
    const message = validateNativeWgpuDeclarationValue(declaration)
    if (message) {
      diagnostics.push({
        code: 'QSS_INVALID_VALUE',
        message,
        range: declaration.valueRange,
        severity: 'error',
        source: 'qss',
      })
    }
    else if (declaration.name === 'transform' && transformSkews(parseNativeQssTransform(declaration.value) ?? [])) {
      diagnostics.push({
        code: 'QSS_APPROXIMATE_VALUE',
        message: 'Rotating after an unequal scale skews the box in CSS. QuaUI paints the closest shape without the skew; rotate first to avoid it.',
        range: declaration.valueRange,
        severity: 'warning',
        source: 'qss',
      })
    }
  }
}

function validateNativeWgpuDeclarationValue(declaration: NativeQssDeclaration): string | undefined {
  const value = declaration.value.trim()
  switch (declaration.name) {
    case 'align-content':
      return parseAlignContent(value)
        ? undefined
        : 'align-content supports normal, stretch, flex-start, center, flex-end, start, end, space-between, space-around, or space-evenly.'
    case 'align-items':
      return parseNativeQssAlignItems(value)
        ? undefined
        : 'align-items supports flex-start, center, flex-end, start, end, or stretch.'
    case 'align-self':
      return parseNativeQssAlignSelf(value)
        ? undefined
        : 'align-self supports auto, flex-start, center, flex-end, start, end, or stretch.'
    case 'justify-items':
      return parseJustifyItems(value)
        ? undefined
        : 'justify-items supports stretch, center, start, end, flex-start, or flex-end.'
    case 'justify-self':
      return parseJustifySelf(value)
        ? undefined
        : 'justify-self supports auto, stretch, center, start, end, flex-start, or flex-end.'
    case 'place-items':
      return parsePlaceItems(value, parseNativeQssAlignItems)
        ? undefined
        : 'place-items supports one or two alignment keywords: <align-items> [<justify-items>].'
    case 'place-content':
      return parsePlaceContent(value, parseNativeQssJustifyContent)
        ? undefined
        : 'place-content supports <align-content> [<justify-content>].'
    case 'place-self':
      return parsePlaceSelf(value, parseNativeQssAlignSelf)
        ? undefined
        : 'place-self supports one or two alignment keywords: <align-self> [<justify-self>].'
    case 'aspect-ratio':
      return parseAspectRatio(value) !== undefined
        ? undefined
        : 'aspect-ratio supports auto, a positive number, or <width> / <height>.'
    case 'flex':
      return parseFlexShorthand(value) !== undefined
        ? undefined
        : 'flex supports none, auto, initial, or <flex-grow> [<flex-shrink>] [<flex-basis>].'
    case 'flex-direction':
      return parseNativeQssFlexDirection(value)
        ? undefined
        : 'flex-direction supports row, column, row-reverse, or column-reverse.'
    case 'flex-grow':
      return parseNativeQssFlexGrow(value) !== undefined
        ? undefined
        : 'flex-grow must be a non-negative number.'
    case 'flex-shrink':
      return parseNativeQssFlexShrink(value) !== undefined
        ? undefined
        : 'flex-shrink must be a non-negative number.'
    case 'flex-basis':
      return value.toLowerCase() === 'auto' || parseQssLengthOrPercent(value, { allowNegative: false, allowPercent: true }) !== undefined
        ? undefined
        : 'flex-basis supports auto, a percentage, or a non-negative length.'
    case 'flex-wrap':
      return parseNativeQssFlexWrap(value)
        ? undefined
        : 'flex-wrap supports nowrap, wrap, or wrap-reverse.'
    case 'grid-template-columns':
    case 'grid-template-rows':
      return parseGridTrackList(value) !== undefined
        ? undefined
        : `${declaration.name} supports none or a track list of lengths, %, fr, auto, min-content, max-content, minmax(...), and repeat(N, ...).`
    case 'grid-auto-columns':
    case 'grid-auto-rows':
      return parseSingleGridTrack(value) !== undefined
        ? undefined
        : `${declaration.name} supports a single track size (length, %, fr, auto, min-content, max-content, or minmax(...)).`
    case 'grid-auto-flow':
      return parseGridAutoFlow(value) !== undefined
        ? undefined
        : 'grid-auto-flow supports row, column, dense, row dense, or column dense.'
    case 'grid-column':
    case 'grid-row':
      return parseGridSpanShorthand(value) !== undefined
        ? undefined
        : `${declaration.name} supports auto, <line>, span <count>, or <start> / <end>.`
    case 'grid-column-start':
    case 'grid-column-end':
    case 'grid-row-start':
    case 'grid-row-end':
      return parseGridLine(value) !== undefined
        ? undefined
        : `${declaration.name} supports auto, a non-zero integer line, or span <count>.`
    case 'background':
      return parseBackgroundShorthand(value) !== undefined
        ? undefined
        : 'background supports none, color, asset(...), gradient, position [/ size], and repeat.'
    case 'background-color':
    case 'border-top-color':
    case 'border-right-color':
    case 'border-bottom-color':
    case 'border-left-color':
    case 'color':
      return parseNativeQssColor(value)
        ? undefined
        : `${declaration.name} must be a valid native QSS color literal (hex, rgb/rgba, hsl/hsla, hwb, oklab/oklch, color-mix, transparent, currentColor, or named CSS color).`
    case 'border-color':
      return parseFourColors(value) !== undefined
        ? undefined
        : 'border-color must be one to four valid native QSS color literals.'
    case 'background-image':
      return value.toLowerCase() === 'none' || parseNativeQssBackgroundImage(value) || parseNativeQssBackgroundGradient(value)
        ? undefined
        : 'background-image must use none, package-relative asset(...), or a linear-gradient(...) / radial-gradient(...) with 2 to 8 strictly ordered color stops.'
    case 'background-position':
    case 'object-position':
      return parseNativeQssBackgroundPosition(value)
        ? undefined
        : `${declaration.name} supports left/center/right, top/center/bottom, and 0%..100% one- or two-axis origins.`
    case 'background-repeat':
      return parseBackgroundRepeat(value)
        ? undefined
        : 'background-repeat supports no-repeat, repeat, repeat-x, or repeat-y.'
    case 'background-size':
    case 'object-fit':
      return parseNativeQssObjectFit(value)
        ? undefined
        : `${declaration.name} supports cover, contain, fill, none, or scale-down.`
    case 'border':
    case 'border-top':
    case 'border-right':
    case 'border-bottom':
    case 'border-left':
      return parseBorderShorthand(value) !== undefined
        ? undefined
        : `${declaration.name} supports [width] [solid|dashed|none] [color].`
    case 'border-style':
      return parseNativeQssBorderStyle(value)
        ? undefined
        : 'border-style supports solid, dashed or none.'
    case 'border-image':
      return value.toLowerCase() === 'none' || parseBorderImageShorthand(value) !== undefined
        ? undefined
        : 'border-image supports none or asset("path") <slice> [/ <width>] [stretch|repeat].'
    case 'box-sizing':
      return parseNativeQssBoxSizing(value)
        ? undefined
        : 'box-sizing supports border-box or content-box.'
    case 'box-shadow':
      return value.toLowerCase() === 'none' || parseNativeQssBoxShadow(value)
        ? undefined
        : 'box-shadow supports one shadow: [inset] offset-x offset-y [blur-radius] [spread-radius] color.'
    case 'text-shadow':
      return value.toLowerCase() === 'none' || parseNativeQssTextShadow(value)
        ? undefined
        : 'text-shadow supports one shadow: offset-x offset-y [blur-radius] color.'
    case 'gap':
      return parseNativeQssGap(value) !== undefined
        ? undefined
        : 'gap supports one or two non-negative lengths.'
    case 'border-radius':
    case 'border-width':
      return parseFourLengths(value) !== undefined
        ? undefined
        : `${declaration.name} supports one to four non-negative lengths.`
    case 'border-top-left-radius':
    case 'border-top-right-radius':
    case 'border-bottom-right-radius':
    case 'border-bottom-left-radius':
    case 'border-top-width':
    case 'border-right-width':
    case 'border-bottom-width':
    case 'border-left-width':
      return parseNativeQssLogicalNumber(value) !== undefined
        ? undefined
        : `${declaration.name} must be a non-negative logical length.`
    case 'font-size':
      return parseQssLengthOrPercent(value, { allowNegative: false, allowPercent: true }) !== undefined
        ? undefined
        : 'font-size must be a non-negative length or percentage.'
    case 'line-height':
      return parseNativeQssLineHeight(value) !== undefined
        ? undefined
        : 'line-height must be normal, a non-negative unitless multiplier, percentage, or length.'
    case 'height':
    case 'min-height':
    case 'min-width':
    case 'width':
      return value.toLowerCase() === 'auto' || parseQssLengthOrPercent(value, { allowNegative: false, allowPercent: true }) !== undefined
        ? undefined
        : `${declaration.name} must be auto, a non-negative length, or a percentage.`
    case 'max-height':
    case 'max-width':
      return value.toLowerCase() === 'none' || parseQssLengthOrPercent(value, { allowNegative: false, allowPercent: true }) !== undefined
        ? undefined
        : `${declaration.name} must be none, a non-negative length, or a percentage.`
    case 'bottom':
    case 'left':
    case 'right':
    case 'top':
      return value.toLowerCase() === 'auto' || parseQssLengthOrPercent(value, { allowNegative: true, allowPercent: true }) !== undefined
        ? undefined
        : `${declaration.name} must be auto, a finite length, or a percentage.`
    case 'inset':
      return parseFourInsets(value) !== undefined
        ? undefined
        : 'inset supports one to four finite lengths, percentages, or auto.'
    case 'justify-content':
      return parseNativeQssJustifyContent(value)
        ? undefined
        : 'justify-content supports flex-start, center, flex-end, start, end, space-between, space-around, or space-evenly.'
    case 'margin':
      return parseNativeQssMargin(value) !== undefined
        ? undefined
        : 'margin supports one to four finite lengths, percentages, or auto.'
    case 'margin-bottom':
    case 'margin-left':
    case 'margin-right':
    case 'margin-top':
      return value.toLowerCase() === 'auto' || parseQssLengthOrPercent(value, { allowNegative: true, allowPercent: true }) !== undefined
        ? undefined
        : `${declaration.name} must be a finite length, percentage, or auto.`
    case 'display':
      return parseNativeQssDisplay(value) !== undefined
        ? undefined
        : 'display supports none, block, flex, or grid.'
    case 'filter':
      return parseNativeQssFilter(value)
        ? undefined
        : 'filter supports none and up to eight bounded brightness(...) / saturate(...) / blur(...) / contrast(...) / grayscale(...) / sepia(...) / hue-rotate(...) / invert(...) functions.'
    case 'font-family':
      return parseNativeQssFontFamilyList(value)
        ? undefined
        : 'font-family must include at least one font family name.'
    case 'font-style':
      return parseNativeQssFontStyle(value) !== undefined
        ? undefined
        : 'font-style supports normal or italic.'
    case 'font-weight':
      return parseNativeQssFontWeight(value) !== undefined
        ? undefined
        : 'font-weight must be normal, bold, or an integer weight.'
    case 'letter-spacing':
      return parseNativeQssLetterSpacing(value) !== undefined
        ? undefined
        : 'letter-spacing must be normal or a finite length.'
    case 'opacity':
      return parseNativeQssOpacity(value) !== undefined
        ? undefined
        : 'opacity must be a finite number or percentage; native projection clamps it to 0..1.'
    case 'overflow':
      return parseNativeQssOverflow(value) !== undefined
        ? undefined
        : 'overflow supports visible, hidden, or clip.'
    case 'cursor':
      return parseNativeQssCursor(value) !== undefined
        ? undefined
        : 'cursor supports default, pointer, text, grab, grabbing, move, col-resize, row-resize, or not-allowed.'
    case 'scroll-padding':
      return parseNativeQssScrollPadding(value) !== undefined
        ? undefined
        : 'scroll-padding supports one to four non-negative lengths.'
    case 'scroll-padding-bottom':
    case 'scroll-padding-left':
    case 'scroll-padding-right':
    case 'scroll-padding-top':
      return parseNativeQssLogicalNumber(value) !== undefined
        ? undefined
        : `${declaration.name} must be a non-negative length.`
    case 'pointer-events':
      return parseNativeQssPointerEvents(value) !== undefined
        ? undefined
        : 'pointer-events supports auto or none.'
    case 'padding':
      return parseNativeQssPaddingShorthand(value) !== undefined
        ? undefined
        : 'padding supports one to four non-negative lengths or percentages.'
    case 'position':
      return parseNativeQssPosition(value) !== undefined
        ? undefined
        : 'position supports relative, absolute, fixed (stage coordinates), or sticky.'
    case 'padding-bottom':
    case 'padding-left':
    case 'padding-right':
    case 'padding-top':
      return parseQssLengthOrPercent(value, { allowNegative: false, allowPercent: true }) !== undefined
        ? undefined
        : `${declaration.name} must be a non-negative length or percentage.`
    case 'row-gap':
    case 'column-gap':
      return parseNativeQssLogicalNumber(value) !== undefined
        ? undefined
        : `${declaration.name} must be a non-negative logical length.`
    case 'text-align':
      return parseNativeQssTextAlign(value)
        ? undefined
        : 'text-align supports left, center, right, or justify.'
    case 'text-decoration':
      return parseNativeQssTextDecoration(value)
        ? undefined
        : 'text-decoration supports none, underline, or line-through.'
    case 'text-overflow':
      return parseNativeQssTextOverflow(value)
        ? undefined
        : 'text-overflow supports clip or ellipsis.'
    case 'text-transform':
      return parseNativeQssTextTransform(value)
        ? undefined
        : 'text-transform supports none, uppercase, lowercase, or capitalize.'
    case 'transform':
      return parseNativeQssTransform(value)
        ? undefined
        : 'transform supports none or bounded translate/translateX/translateY, scale/scaleX/scaleY, and rotate functions.'
    case 'transform-origin':
      return parseNativeQssTransformOrigin(value)
        ? undefined
        : 'transform-origin supports left/center/right, top/center/bottom, and 0%..100% origins.'
    case 'translate':
      return parseNativeQssTranslate(value)
        ? undefined
        : 'translate supports none or one to two finite lengths or percentages.'
    case 'scale':
      return parseNativeQssScale(value)
        ? undefined
        : 'scale supports none or one to two bounded non-negative numbers or percentages.'
    case 'rotate':
      return parseNativeQssRotate(value, true) !== undefined
        ? undefined
        : 'rotate supports none, 0, or an angle in deg, rad, turn, or grad.'
    case 'transition':
      return parseNativeQssTransition(value)
        ? undefined
        : `transition supports all or native paint/transform properties with a duration, an optional delay, and a timing function: ${EASINGS}.`
    case 'transition-property':
      return parseTransitionPropertyList(value) !== undefined
        ? undefined
        : 'transition-property supports none, all, or supported native paint/transform property names.'
    case 'transition-duration':
      return parseTransitionTimeList(value) !== undefined
        ? undefined
        : 'transition-duration supports comma-separated non-negative times in ms or s.'
    case 'transition-delay':
      return parseTransitionTimeList(value, true) !== undefined
        ? undefined
        : 'transition-delay supports comma-separated times in ms or s.'
    case 'transition-timing-function':
      return parseTransitionEasingList(value) !== undefined
        ? undefined
        : `transition-timing-function supports ${EASINGS}.`
    case 'animation':
      return parseNativeQssAnimation(declaration.name, value)
        ? undefined
        : `animation supports none, or a @keyframes name with a duration, an optional delay, iteration count, direction, fill mode and play state, and a timing function: ${EASINGS}.`
    case 'animation-name':
      return parseNativeQssAnimation(declaration.name, value)
        ? undefined
        : 'animation-name supports none or comma-separated @keyframes names.'
    case 'animation-duration':
      return parseNativeQssAnimation(declaration.name, value)
        ? undefined
        : 'animation-duration supports comma-separated non-negative times in ms or s.'
    case 'animation-delay':
      return parseNativeQssAnimation(declaration.name, value)
        ? undefined
        : 'animation-delay supports comma-separated times in ms or s.'
    case 'animation-timing-function':
      return parseNativeQssAnimation(declaration.name, value)
        ? undefined
        : `animation-timing-function supports ${EASINGS}.`
    case 'animation-iteration-count':
      return parseNativeQssAnimation(declaration.name, value)
        ? undefined
        : 'animation-iteration-count supports infinite or a non-negative number.'
    case 'animation-direction':
      return parseNativeQssAnimation(declaration.name, value)
        ? undefined
        : 'animation-direction supports normal, reverse, alternate, or alternate-reverse.'
    case 'animation-fill-mode':
      return parseNativeQssAnimation(declaration.name, value)
        ? undefined
        : 'animation-fill-mode supports none, forwards, backwards, or both.'
    case 'animation-play-state':
      return parseNativeQssAnimation(declaration.name, value)
        ? undefined
        : 'animation-play-state supports running or paused.'
    case 'visibility':
      return parseNativeQssVisibility(value) !== undefined
        ? undefined
        : 'visibility supports visible or hidden.'
    case 'white-space':
      return parseNativeQssWhiteSpace(value)
        ? undefined
        : 'white-space supports normal, nowrap, pre, pre-line, or pre-wrap.'
    case 'z-index':
      return value.toLowerCase() === 'auto' || parseNativeQssInteger(value) !== undefined
        ? undefined
        : 'z-index must be auto or a safe integer.'
    case 'backdrop-filter':
      return parseNativeQssBackdropFilter(value)
        ? undefined
        : 'backdrop-filter supports none or blur(<length>) with a non-negative radius.'
    case 'border-image-source':
      return value.toLowerCase() === 'none' || parseNativeQssBorderImageSource(value)
        ? undefined
        : 'border-image-source must use package-relative asset("path").'
    case 'border-image-slice':
      return parseNativeQssBorderImageSlice(value)
        ? undefined
        : 'border-image-slice supports one to four non-negative source-texel numbers (optional px suffix), optionally followed by fill.'
    case 'border-image-width':
      return parseNativeQssBorderImageWidth(value)
        ? undefined
        : 'border-image-width supports one to four non-negative logical px or unitless numbers.'
    case 'border-image-repeat':
      return parseNativeQssBorderImageRepeat(value)
        ? undefined
        : 'border-image-repeat supports stretch or repeat.'
    default:
      return undefined
  }
}
