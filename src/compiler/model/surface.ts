import type {
  NativeQssBackgroundImageValue,
  NativeQssInteractivePseudoState,
  NativeQssResolvedStyle,
  NativeQssTransitionValue,
} from './qss.js'
import type {
  NativeQuiActionArgumentValue,
  NativeQuiActionEvent,
} from './types.js'

export interface NativeUiSurfaceProjection {
  root?: NativeUiSurfaceNodeProjection
}

export interface NativePackageProvenance {
  contentPackageId?: string
  requiredRuntimePackages?: readonly string[]
}

export type NativeUiSurfaceNodeKind
  = | 'Audio'
    | 'Backdrop'
    | 'Box'
    | 'Button'
    | 'Column'
    | 'Divider'
    | 'Fragment'
    | 'Grid'
    | 'Image'
    | 'Layer'
    | 'Panel'
    | 'RichText'
    | 'Row'
    | 'SafeArea'
    | 'Scroll'
    | 'Select'
    | 'Slider'
    | 'Spacer'
    | 'Stack'
    | 'Switch'
    | 'Text'
    | 'Video'

export interface NativeUiSurfaceRect {
  height: number
  width: number
  x: number
  y: number
}

export interface NativeUiSurfaceIntentProjection {
  action?: string
  choiceId?: string
  event: NativeQuiActionEvent
  metadata?: Record<string, NativeQuiActionArgumentValue>
}

export interface NativeUiSurfaceControlOptionProjection {
  intent: NativeUiSurfaceIntentProjection
  label: string
}

export interface NativeUiSurfaceRangeControlProjection {
  kind: 'range'
  options: readonly NativeUiSurfaceControlOptionProjection[]
  parts: {
    progress: string
    thumb: string
    thumbHalo?: string
    value: string
  }
  selectedIndex: number
}

export interface NativeUiSurfaceSelectControlProjection {
  kind: 'select'
  options: readonly NativeUiSurfaceControlOptionProjection[]
  parts: {
    chevron: string
    value: string
  }
  selectedIndex: number
}

export interface NativeUiSurfaceSwitchControlProjection {
  kind: 'switch'
  options: readonly NativeUiSurfaceControlOptionProjection[]
  parts: {
    thumb: string
    track: string
    value: string
  }
  selectedIndex: number
}

export type NativeUiSurfaceControlProjection
  = | NativeUiSurfaceRangeControlProjection
    | NativeUiSurfaceSelectControlProjection
    | NativeUiSurfaceSwitchControlProjection

/** Host-resolved media asset and declarative playback properties. */
export interface NativeUiSurfaceMediaProjection {
  autoplay?: boolean
  volume?: number
  assetName: string
  assetType: string
  looped?: boolean
  muted?: boolean
  /** Playback rate multiplier (1 = normal speed). Omitted when 1. */
  playbackRate?: number
}

export interface NativeUiSurfaceVideoProjection extends NativeUiSurfaceMediaProjection {
  objectFit?: import('./qss.js').NativeQssObjectFitValue
}

export interface NativeUiSurfaceNodeProjection {
  shaders?: readonly import('../../jsx/types.js').LayerShader[]
  audio?: NativeUiSurfaceMediaProjection
  /** An explicit zero z-index or a resolved transform establishes a stacking context. */
  stackingContext?: boolean
  accessibility?: { label?: string, pressed?: boolean, disabled?: boolean }
  bounds: NativeUiSurfaceRect
  children?: NativeUiSurfaceNodeProjection[]
  clipChildren?: boolean
  control?: NativeUiSurfaceControlProjection
  id: string
  image?: NativeQssBackgroundImageValue
  intent?: NativeUiSurfaceIntentProjection
  kind: NativeUiSurfaceNodeKind
  opacity?: number
  provenance?: NativePackageProvenance
  role?: string
  scrollOffsetX?: number
  scrollOffsetY?: number
  style?: NativeQssResolvedStyle
  stateStyles?: Partial<Record<NativeQssInteractivePseudoState, NativeUiSurfaceNodeStateProjection>>
  text?: string
  transitions?: NativeQssTransitionValue[]
  video?: NativeUiSurfaceVideoProjection
  visible: boolean
  zIndex?: number
}

export interface NativeUiSurfaceNodeStateProjection {
  bounds: NativeUiSurfaceRect
  style: NativeQssResolvedStyle
}
