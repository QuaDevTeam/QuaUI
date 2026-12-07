import type {
  NativeQssFontStyleValue,
  NativeQssFontWeightValue,
  NativeQssGradientStop,
} from './qss.js'
import type { NativeUiSurfaceRect } from './surface.js'

export type NativeUiSurfaceLineCap = 'butt' | 'round' | 'square'
export type NativeUiSurfaceLineJoin = 'miter' | 'round' | 'bevel'
export type NativeUiSurfaceFillRule = 'nonzero' | 'evenodd'
export type NativeUiSurfaceCanvasTextAlign = 'left' | 'center' | 'right'
export type NativeUiSurfaceCanvasTextBaseline = 'top' | 'middle' | 'alphabetic' | 'bottom'

export type NativeUiSurfaceCanvasPaint
  = | { kind: 'solid', color: string }
    | { kind: 'linearGradient', x0: number, y0: number, x1: number, y1: number, stops: readonly NativeQssGradientStop[] }
    | { kind: 'radialGradient', x0: number, y0: number, r0: number, x1: number, y1: number, r1: number, stops: readonly NativeQssGradientStop[] }
    | { kind: 'conicGradient', x: number, y: number, startAngleDeg?: number, stops: readonly NativeQssGradientStop[] }

export interface NativeUiSurfaceCanvasStroke {
  paint: NativeUiSurfaceCanvasPaint
  width: number
  cap?: NativeUiSurfaceLineCap
  join?: NativeUiSurfaceLineJoin
  miterLimit?: number
  dash?: readonly number[]
  dashOffset?: number
}

export type NativeUiSurfacePathCommand
  = | { op: 'moveTo', x: number, y: number }
    | { op: 'lineTo', x: number, y: number }
    | { op: 'quadTo', cx: number, cy: number, x: number, y: number }
    | { op: 'cubicTo', c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number }
    | { op: 'arc', cx: number, cy: number, radius: number, startAngleDeg: number, endAngleDeg: number, counterclockwise?: boolean }
    | { op: 'close' }

export type NativeUiSurfaceDrawCommand
  = | {
    kind: 'rect'
    x: number
    y: number
    width: number
    height: number
    radius?: number
    fill?: NativeUiSurfaceCanvasPaint
    stroke?: NativeUiSurfaceCanvasStroke
    hitId?: string
  }
  | {
    kind: 'circle'
    cx: number
    cy: number
    radius: number
    fill?: NativeUiSurfaceCanvasPaint
    stroke?: NativeUiSurfaceCanvasStroke
    hitId?: string
  }
  | {
    kind: 'ellipse'
    cx: number
    cy: number
    rx: number
    ry: number
    rotationDeg?: number
    fill?: NativeUiSurfaceCanvasPaint
    stroke?: NativeUiSurfaceCanvasStroke
    hitId?: string
  }
  | {
    kind: 'line'
    x1: number
    y1: number
    x2: number
    y2: number
    stroke: NativeUiSurfaceCanvasStroke
    hitId?: string
  }
  | {
    kind: 'polyline'
    points: readonly (readonly [number, number])[]
    closed?: boolean
    fill?: NativeUiSurfaceCanvasPaint
    stroke?: NativeUiSurfaceCanvasStroke
    fillRule?: NativeUiSurfaceFillRule
    hitId?: string
  }
  | {
    kind: 'arc'
    cx: number
    cy: number
    radius: number
    innerRadius?: number
    startAngleDeg: number
    endAngleDeg: number
    counterclockwise?: boolean
    fill?: NativeUiSurfaceCanvasPaint
    stroke?: NativeUiSurfaceCanvasStroke
    hitId?: string
  }
  | {
    kind: 'path'
    commands: readonly NativeUiSurfacePathCommand[]
    fill?: NativeUiSurfaceCanvasPaint
    stroke?: NativeUiSurfaceCanvasStroke
    fillRule?: NativeUiSurfaceFillRule
    hitId?: string
  }
  | {
    kind: 'text'
    x: number
    y: number
    text: string
    color: string
    fontSize: number
    fontFamily?: readonly string[]
    fontWeight?: NativeQssFontWeightValue
    fontStyle?: NativeQssFontStyleValue
    align?: NativeUiSurfaceCanvasTextAlign
    baseline?: NativeUiSurfaceCanvasTextBaseline
    maxWidth?: number
  }
  | { kind: 'save' }
  | { kind: 'restore' }
  | { kind: 'opacity', value: number }
  | { kind: 'transform', matrix: readonly [number, number, number, number, number, number] }
  | { kind: 'clipRect', x: number, y: number, width: number, height: number, radius?: number }
  | { kind: 'clipPath', commands: readonly NativeUiSurfacePathCommand[], fillRule?: NativeUiSurfaceFillRule }

export interface NativeUiSurfaceCanvasProjection {
  viewBox?: NativeUiSurfaceRect
  /** Monotonic cache token for host GPU/texture reuse. */
  revision?: number
  commands: readonly NativeUiSurfaceDrawCommand[]
}
