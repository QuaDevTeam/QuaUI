export * from './model/types.js'
export { compileNativeUiSurfaceProjection } from './projection/index.js'
export type { CompileNativeUiSurfaceProjectionOptions } from './projection/index.js'
export { compileQuiTsxProjection } from './projection/tsx-compiler.js'
export type { CompileQuiTsxProjectionOptions } from './projection/tsx-compiler.js'
export { DEFAULT_FONT_SIZE, estimateTextSize, NORMAL_LINE_HEIGHT, snapTextLength } from './projection/text-measure.js'
export type { NativeUiTextMeasure, NativeUiTextSize } from './projection/text-measure.js'
export { analyzeQssSource, formatQssSource, getQssCompletions, getQssHover } from './qss/index.js'
export { resolveNativeQssDeclarations } from './qss/style/resolve.js'
/** Platform-neutral UI projection. No Sass, host bridge or target bootstrap imports. */
export { createQuiActions } from './shared/actions.js'
export type { CreateQuiActionsOptions, QuiActionsBinder } from './shared/actions.js'
export { isSafeNativeAssetType, isSafePackageAssetName, isSvgAssetReference, literalStringValue } from './shared/assets.js'
/** The check, dash, dot or fill a base control paints in its `color`. */
export { CHECK_MARK_POINTS, MARK_STROKE, nativeUiSurfaceIndicator } from './shared/indicator.js'
export type { NativeUiSurfaceIndicator } from './shared/indicator.js'
/** Read layout, scroll metrics, hit tests and layout changes from a compiled surface. */
export { nativeUiClientRect, nativeUiLayoutChanges, nativeUiLocalPoint, nativeUiNodeAt, nativeUiPaintOrder, nativeUiPointerTarget, nativeUiScrollAt, nativeUiScrollIntoView, nativeUiScrollMetrics, nativeUiSurfaceNode, nativeUiSurfaceRun, nativeUiTakesPointer } from './shared/query.js'
export type { NativeUiLayoutChange, NativeUiPaintSpan, NativeUiScrollAlign, NativeUiScrollMetrics } from './shared/query.js'
/** How far a `position: sticky` node is from its `bounds` for the part of its viewport in view. */
export { nativeUiScrolledView, nativeUiStickyShift } from './shared/space.js'
/** Lines and fragments of texts with several styles, for hosts that draw text themselves. */
export { nativeUiNodeTextLayout, nativeUiRunAt, nativeUiRunStyle, nativeUiTextLayout } from './shared/text-layout.js'
export type { NativeUiTextFragment, NativeUiTextLayout } from './shared/text-layout.js'
/** Transitions and animations for hosts that paint surfaces themselves. The host supplies the clock. */
export { easeTransition } from './shared/easing.js'
export { nativeUiInteractionState, SurfaceMotion } from './shared/motion.js'
export { PageTransition } from './shared/page.js'
export type { PageTransitionSpec } from './shared/page.js'
export type { NativeUiInteraction, NativeUiMotionFrame } from './shared/motion.js'
/** The ordered color matrices and blurs of a CSS `filter`, for hosts that paint surfaces themselves. */
export { nativeUiFilterSteps } from './shared/filter.js'
export type { NativeUiColorMatrix, NativeUiFilterStep } from './shared/filter.js'
/** What input does to a form control, for hosts that draw controls themselves. */
export {
  nativeUiAcceptedText,
  nativeUiDeleteText,
  nativeUiFieldNumber,
  nativeUiFieldText,
  nativeUiFileIntent,
  nativeUiInsertText,
  nativeUiPaintedText,
  nativeUiRangeAt,
  nativeUiRangeFraction,
  nativeUiRangeIntent,
  nativeUiRangeKey,
  nativeUiRangeKeyIntents,
  nativeUiRangePosition,
  nativeUiStepNumber,
  nativeUiTextIntent,
  nativeUiToggleIntent,
  RangeDrag,
  SelectPopup,
} from './shared/controls.js'
export type { SelectPopupLayout } from './shared/controls.js'
/** Keyboard focus, modals and `autoFocus` for hosts that own focus themselves. */
export { SurfaceFocus } from './shared/focus.js'
export type { SurfaceFocusRoot, SurfaceNodeIntent } from './shared/focus.js'
/** Double-clicks, context menus, the wheel and drags for hosts that receive pointer input themselves. */
export { nativeUiPointerHost, SurfacePointer } from './shared/pointer.js'
export type { SurfaceKeyModifiers, SurfacePointerHost, SurfacePointerInput, SurfaceWheelInput } from './shared/pointer.js'
export { nativeUiLifecycleIntents, SurfaceLifecycle } from './shared/lifecycle.js'
export type { LifecycleBindings, LifecyclePhase } from './shared/lifecycle.js'
export { floatingWindow, resolveWindowOptions, WindowRegistry } from './shared/windows.js'
export type { WindowMessage, WindowOptions, WindowSize } from './shared/windows.js'
/** 2D vector Canvas geometry, bounds, hit testing and retained PreparedSurface updates. */
export {
  CANVAS_IDENTITY,
  nativeUiCanvasBounds,
  nativeUiCanvasFlattenPath,
  nativeUiCanvasHitTest,
  nativeUiCanvasHitTestLocal,
  nativeUiCanvasViewBoxTransform,
  nativeUiSurfaceCanvasHitTest,
  sanitizeCanvasProjection,
} from './shared/canvas.js'
export type { CanvasMatrix, FlattenedSubpath } from './shared/canvas.js'
export { PreparedSurface } from './shared/prepared.js'
