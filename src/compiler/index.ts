export { collectNativeUiDocumentRequirements } from './document-requirements.js'
export * from './language/document.js'
export * from './model/types.js'
export {
  compileNativeUiSurfaceProjection,
} from './projection/index.js'
export type {
  CompileNativeUiSurfaceProjectionOptions,
} from './projection/index.js'
export {
  collectNativeUiSurfaceProjectionRequirements,
} from './projection/requirements.js'
export type {
  NativeUiSurfaceProjectionRequirements,
} from './projection/requirements.js'
export {
  compileQuiTsxProjection,
} from './projection/tsx-compiler.js'
export type {
  CompileQuiTsxProjectionOptions,
} from './projection/tsx-compiler.js'
export {
  analyzeQssSource,
  formatQssSource,
  getQssCompletions,
  getQssHover,
} from './qss/index.js'
export {
  compileQssScss,
} from './qss/scss.js'
export type {
  CompileQssScssOptions,
  QssScssCompileResult,
} from './qss/scss.js'
export {
  resolveNativeQssDeclarations,
} from './qss/style/resolve.js'
export * from './registry/index.js'

export {
  createQuiActions,
} from './shared/actions.js'
export type {
  CreateQuiActionsOptions,
  QuiActionsBinder,
} from './shared/actions.js'
export {
  isSafeNativeAssetType,
  isSafePackageAssetName,
  isSvgAssetReference,
  literalStringValue,
} from './shared/assets.js'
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
