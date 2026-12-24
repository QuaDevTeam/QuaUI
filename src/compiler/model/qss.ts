import type { NativeUiDiagnostic, NativeUiRange } from './types.js'

export interface NativeQssDeclaration {
  name: string
  nameRange: NativeUiRange
  range: NativeUiRange
  value: string
  valueRange: NativeUiRange
}

export interface NativeQssRule {
  declarations: NativeQssDeclaration[]
  media?: string
  range: NativeUiRange
  selector: string
  selectorRange: NativeUiRange
  supports?: string
}

export interface NativeQssAtRule {
  body?: string
  declarations?: NativeQssDeclaration[]
  kind: string
  prelude: string
  range: NativeUiRange
  rules?: NativeQssRule[]
}

export interface NativeQssDocument {
  atRules: NativeQssAtRule[]
  diagnostics: NativeUiDiagnostic[]
  kind: 'qss'
  rules: NativeQssRule[]
  source: string
}

export interface NativeQssPropertyDefinition {
  description: string
  name: string
  nativeWgpu: boolean
  phase: 'p0' | 'p1' | 'p2' | 'future'
  values?: readonly NativeQssPropertyValueDefinition[]
}

export interface NativeQssPropertyValueDefinition {
  description: string
  insertText?: string
  label: string
}

export type NativeQssFontWeightValue
  = | 'bold'
    | 'normal'
    | number

export type NativeQssFontStyleValue
  = | 'italic'
    | 'normal'

export type NativeQssTextAlignValue
  = | 'center'
    | 'justify'
    | 'left'
    | 'right'

export type NativeQssTextDecorationValue
  = | 'line-through'
    | 'none'
    | 'underline'

export type NativeQssTextOverflowValue
  = | 'clip'
    | 'ellipsis'

export type NativeQssTextTransformValue
  = | 'capitalize'
    | 'lowercase'
    | 'none'
    | 'uppercase'

export type NativeQssWhiteSpaceValue
  = | 'normal'
    | 'nowrap'
    | 'pre'
    | 'pre-line'
    | 'pre-wrap'

export type NativeQssObjectFitValue
  = | 'contain'
    | 'cover'
    | 'fill'
    | 'none'
    | 'scale-down'

export type NativeQssBorderStyleValue
  = | 'none'
    | 'solid'
    | 'dashed'

export type NativeQssBoxSizingValue
  = | 'border-box'
    | 'content-box'

export type NativeQssPositionValue
  = | 'absolute'
    | 'fixed'
    | 'relative'
    | 'sticky'

export type NativeQssPointerEventsValue
  = | 'auto'
    | 'none'

export type NativeQssDisplayValue
  = | 'block'
    | 'flex'
    | 'grid'
    | 'none'

export type NativeQssFlexDirectionValue
  = | 'column'
    | 'column-reverse'
    | 'row'
    | 'row-reverse'

export type NativeQssFlexWrapValue
  = | 'nowrap'
    | 'wrap'
    | 'wrap-reverse'

export type NativeQssBackgroundRepeatValue
  = | 'no-repeat'
    | 'repeat'
    | 'repeat-x'
    | 'repeat-y'

export type NativeQssAlignItemsValue
  = | 'center'
    | 'end'
    | 'flex-end'
    | 'flex-start'
    | 'start'
    | 'stretch'

export type NativeQssJustifyContentValue
  = | 'center'
    | 'end'
    | 'flex-end'
    | 'flex-start'
    | 'space-around'
    | 'space-between'
    | 'space-evenly'
    | 'start'

export type NativeQssAlignContentValue
  = | 'center'
    | 'end'
    | 'flex-end'
    | 'flex-start'
    | 'normal'
    | 'space-around'
    | 'space-between'
    | 'space-evenly'
    | 'start'
    | 'stretch'

export type NativeQssJustifyItemsValue
  = | 'center'
    | 'end'
    | 'flex-end'
    | 'flex-start'
    | 'start'
    | 'stretch'

export type NativeQssGridAutoFlowValue
  = | 'column'
    | 'column dense'
    | 'row'
    | 'row dense'

export type NativeQssCalcExpr
  = | { kind: 'px', value: number }
    | { kind: 'percent', value: number }
    | { kind: 'add' | 'sub', left: NativeQssCalcExpr, right: NativeQssCalcExpr }
    | { kind: 'mul', expr: NativeQssCalcExpr, factor: number }
    | { kind: 'min' | 'max', args: NativeQssCalcExpr[] }
    | { kind: 'clamp', min: NativeQssCalcExpr, val: NativeQssCalcExpr, max: NativeQssCalcExpr }

export type NativeQssGridTrackBound
  = | { kind: 'px', value: number }
    | { kind: 'percent', value: number }
    | { kind: 'calc', expr: NativeQssCalcExpr }
    | { kind: 'fr', value: number }
    | { kind: 'auto' }
    | { kind: 'min-content' }
    | { kind: 'max-content' }

export type NativeQssGridTrack
  = | NativeQssGridTrackBound
    | { kind: 'minmax', min: Exclude<NativeQssGridTrackBound, { kind: 'fr' }>, max: NativeQssGridTrackBound }

export type NativeQssGridLine
  = | { kind: 'auto' }
    | { kind: 'line', value: number }
    | { kind: 'span', value: number }

export interface NativeQssGridSpan {
  start: NativeQssGridLine
  end: NativeQssGridLine
}

export interface NativeQssBackgroundImageValue {
  assetType: string
  assetName: string
}

/** A single color stop in a multi-stop gradient. */
export interface NativeQssGradientStop {
  /** CSS color string. */
  color: string
  /** Normalized position 0–1 along the gradient line/radius. */
  position: number
}

export type NativeQssRadialGradientShape = 'circle' | 'ellipse'

export interface NativeQssGradientValue {
  angleDegrees?: number
  centerX?: number
  centerY?: number
  kind: 'linear' | 'radial'
  radius?: number
  shape?: NativeQssRadialGradientShape
  /** Ordered CSS color stops. Native QSS supports two to eight stops. */
  stops: NativeQssGradientStop[]
}

export interface NativeQssFilterFunction {
  name: 'blur' | 'brightness' | 'contrast' | 'grayscale' | 'hue-rotate' | 'invert' | 'saturate' | 'sepia'
  /** Logical pixels for `blur`, degrees for `hue-rotate`, a factor for the rest. */
  value: number
}

/** The functions of a CSS `filter` in the order they apply. Empty is `none`. */
export type NativeQssFilterValue = readonly NativeQssFilterFunction[]

/**
 * CSS `scale` on each axis. `bounds` is the box after scaling. The node's
 * border, padding, radii, shadows, text and descendants are in unscaled units
 * and are magnified about the box's top-left corner.
 */
export interface NativeQssScaleValue {
  x: number
  y: number
}

export interface NativeQssTransformValue {
  originX: number
  originY: number
  rotateDeg?: number
  scaleX: number
  scaleY: number
  /** Fraction of the box's width that moves it along x. */
  translatePercentX?: number
  /** Fraction of the box's height that moves it along y. */
  translatePercentY?: number
  translateX: number
  /** Fraction of the box's height that moves it along x, from a `%` translation after a rotation. */
  translateXByHeight?: number
  translateY: number
  /** Fraction of the box's width that moves it along y, from a `%` translation after a rotation. */
  translateYByWidth?: number
}

export type NativeQssInteractivePseudoState
  = | 'active'
    | 'focus'
    | 'focus-visible'
    | 'hover'

export type NativeQssTransitionProperty
  = | 'all'
    | 'background-color'
    | 'border-color'
    | 'box-shadow'
    | 'color'
    | 'filter'
    | 'opacity'
    | 'rotate'
    | 'scale'
    | 'transform'
    | 'translate'

/**
 * Transition timing function. Besides the CSS keywords, a
 * `cubic-bezier(x1, y1, x2, y2)` string is accepted and forwarded verbatim to
 * the native renderer, which solves it as a true CSS curve.
 */
export type NativeQssTransitionEasing
  = | 'ease'
    | 'ease-in'
    | 'ease-in-out'
    | 'ease-out'
    | 'linear'
    | `cubic-bezier(${string})`

export interface NativeQssTransitionValue {
  /**
   * CSS `transition-delay` in milliseconds. Omitted when zero so existing
   * projections serialize unchanged; Rust defaults the field to 0.
   */
  delayMs?: number
  durationMs: number
  easing: NativeQssTransitionEasing
  property: NativeQssTransitionProperty
}

export interface NativeQssBackgroundPositionValue {
  x: number
  y: number
}

export interface NativeQssEdgeInsetsValue {
  bottom: number
  left: number
  right: number
  top: number
}

export interface NativeQssResolvedLayout {
  displayNone?: boolean
  display?: Exclude<NativeQssDisplayValue, 'none'>
  flexDirection?: NativeQssFlexDirectionValue
  alignItems?: NativeQssAlignItemsValue
  alignContent?: NativeQssAlignContentValue
  /** Per-child cross-axis alignment override (child property). */
  alignSelf?: NativeQssAlignItemsValue | 'auto'
  justifyItems?: NativeQssJustifyItemsValue
  justifySelf?: NativeQssJustifyItemsValue | 'auto'
  aspectRatio?: number | 'auto'
  boxSizing?: NativeQssBoxSizingValue
  columnGap?: number
  /** Proportion of remaining main-axis space this child claims (child property). */
  flexGrow?: number
  /** Proportion of overflow this child absorbs on the main axis (child property). */
  flexShrink?: number
  /** Initial main-axis size before grow/shrink distribution (child property). */
  flexBasis?: number | 'auto'
  justifyContent?: NativeQssJustifyContentValue
  margin?: NativeQssEdgeInsetsValue
  position?: NativeQssPositionValue
  rowGap?: number
  transform?: NativeQssTransformValue
  flexWrap?: NativeQssFlexWrapValue
  /** Equal `1fr` tracks from grid-template-columns / grid-template-rows. */
  gridColumns?: number
  gridRows?: number
  /** Arbitrary CSS Grid track definitions when non-uniform tracks are authored. */
  gridTemplateColumns?: NativeQssGridTrack[]
  gridTemplateRows?: NativeQssGridTrack[]
  gridAutoColumns?: NativeQssGridTrack
  gridAutoRows?: NativeQssGridTrack
  gridAutoFlow?: NativeQssGridAutoFlowValue
  gridColumn?: NativeQssGridSpan
  gridRow?: NativeQssGridSpan
  /** Border-box limits in logical px. */
  minWidth?: number
  maxWidth?: number
  minHeight?: number
  maxHeight?: number
  /** Percentage lengths as fractions of the containing block. */
  percent?: NativeQssPercentLengths
  /** Deferred mixed `%` + `px` math expressions (`calc`, `min`, `max`, `clamp`). */
  calc?: Partial<Record<keyof NativeQssPercentLengths, NativeQssCalcExpr>>
  /** Percentage or mixed `calc` padding/margin resolved against containing block width. */
  paddingCalc?: Partial<Record<keyof NativeQssEdgeInsetsValue, NativeQssCalcExpr>>
  marginCalc?: Partial<Record<keyof NativeQssEdgeInsetsValue, NativeQssCalcExpr>>
  /** Padding and border added to a percentage size of a content-box element. */
  percentInset?: { x: number, y: number }
  /** Margins set to `auto`. */
  marginAuto?: Partial<Record<keyof NativeQssEdgeInsetsValue, true>>
}

export interface NativeQssPercentLengths {
  width?: number
  height?: number
  minWidth?: number
  maxWidth?: number
  minHeight?: number
  maxHeight?: number
  left?: number
  top?: number
  right?: number
  bottom?: number
  flexBasis?: number
}

export interface NativeQssResolvedBounds {
  bottom?: number
  height?: number
  maxHeight?: number
  maxWidth?: number
  minHeight?: number
  minWidth?: number
  right?: number
  width?: number
  x?: number
  y?: number
}

export interface NativeQssShadowValue {
  blurRadius: number
  color: string
  inset: boolean
  offsetX: number
  offsetY: number
  spreadRadius: number
}

/** Resolved value for CSS `backdrop-filter: blur(Npx)`. */
export interface NativeQssBackdropFilterValue {
  /** Gaussian blur radius in logical pixels. */
  blurRadius: number
}

export type NativeQssBorderImageRepeatValue = 'repeat' | 'stretch'

/** Resolved value for CSS `border-image-*` (nine-slice / skin). */
export interface NativeQssBorderImageValue {
  /**
   * Asset reference: `asset("path")` → `{ assetType, assetName }`.
   * Gradient sources are not supported for nine-slice.
   */
  source: NativeQssBackgroundImageValue
  /** Per-edge slice widths in source image texels (top right bottom left), independent of DPR. */
  slice: NativeQssEdgeInsetsValue
  /** Per-edge draw widths in logical pixels; defaults to slice when absent. */
  width?: NativeQssEdgeInsetsValue
  /** Whether the middle regions tile or stretch. Defaults to 'stretch'. */
  repeat?: NativeQssBorderImageRepeatValue
  /** When true the centre of the image fills the content box. */
  fill?: boolean
}

export type NativeQssCursorValue
  = | 'default'
    | 'pointer'
    | 'text'
    | 'grab'
    | 'grabbing'
    | 'move'
    | 'col-resize'
    | 'row-resize'
    | 'not-allowed'

export interface NativeQssResolvedStyle {
  backdropFilter?: NativeQssBackdropFilterValue
  backgroundColor?: string
  backgroundGradient?: NativeQssGradientValue
  backgroundImage?: NativeQssBackgroundImageValue
  backgroundPosition?: NativeQssBackgroundPositionValue
  backgroundRepeat?: NativeQssBackgroundRepeatValue
  backgroundSize?: NativeQssObjectFitValue
  borderColor?: string
  borderBottomColor?: string
  borderLeftColor?: string
  borderRightColor?: string
  borderTopColor?: string
  borderImage?: NativeQssBorderImageValue
  borderRadius?: number
  borderTopLeftRadius?: number
  borderTopRightRadius?: number
  borderBottomRightRadius?: number
  borderBottomLeftRadius?: number
  borderStyle?: NativeQssBorderStyleValue
  borderWidth?: number
  borderBottomWidth?: number
  borderLeftWidth?: number
  borderRightWidth?: number
  borderTopWidth?: number
  boxShadow?: NativeQssShadowValue
  color?: string
  cursor?: NativeQssCursorValue
  filter?: NativeQssFilterValue
  fontFamily?: string[]
  fontSize?: number
  fontStyle?: NativeQssFontStyleValue
  fontWeight?: NativeQssFontWeightValue
  letterSpacing?: number
  lineHeight?: number
  objectFit?: NativeQssObjectFitValue
  objectPosition?: NativeQssBackgroundPositionValue
  opacity?: number
  padding?: NativeQssEdgeInsetsValue
  rotateDeg?: number
  /** Absent when the node is not scaled. */
  scale?: NativeQssScaleValue
  /** What a `Scroll` keeps free at its edges when it brings a node into view. */
  scrollPadding?: NativeQssEdgeInsetsValue
  /**
   * The point `scale` and `rotateDeg` apply about, as fractions of the box,
   * when it is not the center. `bounds` already accounts for it, so a host
   * turns the painted box about its own center.
   */
  transformOrigin?: NativeQssBackgroundPositionValue
  textAlign?: NativeQssTextAlignValue
  textDecoration?: NativeQssTextDecorationValue
  textOverflow?: NativeQssTextOverflowValue
  textTransform?: NativeQssTextTransformValue
  textShadow?: NativeQssShadowValue
  whiteSpace?: NativeQssWhiteSpaceValue
}

export interface NativeQssResolvedNodeStyle {
  bounds?: NativeQssResolvedBounds
  clipChildren?: boolean
  interactive?: boolean
  layout?: NativeQssResolvedLayout
  stateStyles?: Partial<Record<NativeQssInteractivePseudoState, NativeQssResolvedStateStyle>>
  style: NativeQssResolvedStyle
  transitions?: NativeQssTransitionValue[]
  visible?: boolean
  zIndex?: number
}

export interface NativeQssResolvedStateStyle {
  layout?: Pick<NativeQssResolvedLayout, 'transform'>
  style: NativeQssResolvedStyle
}
