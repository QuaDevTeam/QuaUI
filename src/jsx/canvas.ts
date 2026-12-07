import type {
  NativeQssFontStyleValue,
  NativeQssFontWeightValue,
  NativeQssGradientStop,
} from '../compiler/model/qss.js'
import type {
  NativeUiSurfaceCanvasPaint,
  NativeUiSurfaceCanvasProjection,
  NativeUiSurfaceCanvasStroke,
  NativeUiSurfaceCanvasTextAlign,
  NativeUiSurfaceCanvasTextBaseline,
  NativeUiSurfaceDrawCommand,
  NativeUiSurfaceFillRule,
  NativeUiSurfaceLineCap,
  NativeUiSurfaceLineJoin,
  NativeUiSurfacePathCommand,
} from '../compiler/model/canvas.js'
import type { NativeUiSurfaceRect } from '../compiler/model/surface.js'

/** Maximum number of floats in `LayerShader.data`. Mirrors Rust `MAX_LAYER_SHADER_DATA_LEN`. */
export const MAX_LAYER_SHADER_DATA_LEN = 65536

export type CanvasPaintInput = string | NativeUiSurfaceCanvasPaint

export interface CanvasStrokeInput {
  paint: CanvasPaintInput
  width?: number
  cap?: NativeUiSurfaceLineCap
  join?: NativeUiSurfaceLineJoin
  miterLimit?: number
  dash?: readonly number[]
  dashOffset?: number
}

export interface CanvasTextOptions {
  color?: string
  fontSize?: number
  fontFamily?: string | readonly string[]
  fontWeight?: NativeQssFontWeightValue
  fontStyle?: NativeQssFontStyleValue
  align?: NativeUiSurfaceCanvasTextAlign
  baseline?: NativeUiSurfaceCanvasTextBaseline
  maxWidth?: number
}

export interface CanvasArcOptions {
  innerRadius?: number
  counterclockwise?: boolean
  fill?: CanvasPaintInput
  stroke?: CanvasStrokeInput | NativeUiSurfaceCanvasStroke
}

export function canvasSolid(color: string): NativeUiSurfaceCanvasPaint {
  return { kind: 'solid', color }
}

export function canvasLinearGradient(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: readonly NativeQssGradientStop[],
): NativeUiSurfaceCanvasPaint {
  return {
    kind: 'linearGradient',
    x0,
    y0,
    x1,
    y1,
    stops: stops.map(stop => ({ color: stop.color, position: stop.position })),
  }
}

export function canvasRadialGradient(
  x0: number,
  y0: number,
  r0: number,
  x1: number,
  y1: number,
  r1: number,
  stops: readonly NativeQssGradientStop[],
): NativeUiSurfaceCanvasPaint {
  return {
    kind: 'radialGradient',
    x0,
    y0,
    r0,
    x1,
    y1,
    r1,
    stops: stops.map(stop => ({ color: stop.color, position: stop.position })),
  }
}

export function canvasConicGradient(
  x: number,
  y: number,
  startAngleDeg: number,
  stops: readonly NativeQssGradientStop[],
): NativeUiSurfaceCanvasPaint {
  return {
    kind: 'conicGradient',
    x,
    y,
    ...(startAngleDeg !== 0 ? { startAngleDeg } : {}),
    stops: stops.map(stop => ({ color: stop.color, position: stop.position })),
  }
}

export function canvasPaint(input: CanvasPaintInput): NativeUiSurfaceCanvasPaint {
  return typeof input === 'string' ? canvasSolid(input) : input
}

export function canvasStroke(
  input: CanvasStrokeInput | NativeUiSurfaceCanvasStroke,
): NativeUiSurfaceCanvasStroke {
  const width = input.width ?? 1
  const dash = input.dash?.length ? [...input.dash] : undefined
  return {
    paint: canvasPaint(input.paint),
    width,
    ...(input.cap && input.cap !== 'butt' ? { cap: input.cap } : {}),
    ...(input.join && input.join !== 'miter' ? { join: input.join } : {}),
    ...(input.miterLimit !== undefined ? { miterLimit: input.miterLimit } : {}),
    ...(dash ? { dash } : {}),
    ...(input.dashOffset ? { dashOffset: input.dashOffset } : {}),
  }
}

/** Fluent path builder matching Rust `PathBuilder`. */
export class PathBuilder {
  private readonly cmds: NativeUiSurfacePathCommand[] = []

  moveTo(x: number, y: number): this {
    this.cmds.push({ op: 'moveTo', x, y })
    return this
  }

  lineTo(x: number, y: number): this {
    this.cmds.push({ op: 'lineTo', x, y })
    return this
  }

  quadTo(cx: number, cy: number, x: number, y: number): this {
    this.cmds.push({ op: 'quadTo', cx, cy, x, y })
    return this
  }

  cubicTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): this {
    this.cmds.push({ op: 'cubicTo', c1x, c1y, c2x, c2y, x, y })
    return this
  }

  arc(cx: number, cy: number, radius: number, startAngleDeg: number, endAngleDeg: number, counterclockwise = false): this {
    this.cmds.push({
      op: 'arc',
      cx,
      cy,
      radius,
      startAngleDeg,
      endAngleDeg,
      ...(counterclockwise ? { counterclockwise: true } : {}),
    })
    return this
  }

  close(): this {
    this.cmds.push({ op: 'close' })
    return this
  }

  build(): NativeUiSurfacePathCommand[] {
    return [...this.cmds]
  }
}

export function createPath(build?: (path: PathBuilder) => void): NativeUiSurfacePathCommand[] {
  const path = new PathBuilder()
  build?.(path)
  return path.build()
}

/** Fluent 2D vector draw-list builder matching Rust `CanvasBuilder`. */
export class CanvasBuilder {
  private readonly cmds: NativeUiSurfaceDrawCommand[] = []
  private vb?: NativeUiSurfaceRect
  private rev = 0

  viewBox(x: number, y: number, width: number, height: number): this {
    this.vb = { x, y, width, height }
    return this
  }

  revision(revision: number): this {
    this.rev = revision
    return this
  }

  command(cmd: NativeUiSurfaceDrawCommand): this {
    this.cmds.push(cmd)
    return this
  }

  fillRect(x: number, y: number, width: number, height: number, fill: CanvasPaintInput): this {
    return this.rect(x, y, width, height, { fill })
  }

  strokeRect(x: number, y: number, width: number, height: number, stroke: CanvasStrokeInput): this {
    return this.rect(x, y, width, height, { stroke })
  }

  rect(
    x: number,
    y: number,
    width: number,
    height: number,
    options?: { radius?: number, fill?: CanvasPaintInput, stroke?: CanvasStrokeInput },
  ): this {
    const radius = options?.radius ?? 0
    return this.command({
      kind: 'rect',
      x,
      y,
      width,
      height,
      ...(radius !== 0 ? { radius } : {}),
      ...(options?.fill !== undefined ? { fill: canvasPaint(options.fill) } : {}),
      ...(options?.stroke !== undefined ? { stroke: canvasStroke(options.stroke) } : {}),
    })
  }

  fillCircle(cx: number, cy: number, radius: number, fill: CanvasPaintInput): this {
    return this.circle(cx, cy, radius, { fill })
  }

  strokeCircle(cx: number, cy: number, radius: number, stroke: CanvasStrokeInput): this {
    return this.circle(cx, cy, radius, { stroke })
  }

  circle(
    cx: number,
    cy: number,
    radius: number,
    options?: { fill?: CanvasPaintInput, stroke?: CanvasStrokeInput },
  ): this {
    return this.command({
      kind: 'circle',
      cx,
      cy,
      radius,
      ...(options?.fill !== undefined ? { fill: canvasPaint(options.fill) } : {}),
      ...(options?.stroke !== undefined ? { stroke: canvasStroke(options.stroke) } : {}),
    })
  }

  ellipse(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    options?: { rotationDeg?: number, fill?: CanvasPaintInput, stroke?: CanvasStrokeInput },
  ): this {
    const rotationDeg = options?.rotationDeg ?? 0
    return this.command({
      kind: 'ellipse',
      cx,
      cy,
      rx,
      ry,
      ...(rotationDeg !== 0 ? { rotationDeg } : {}),
      ...(options?.fill !== undefined ? { fill: canvasPaint(options.fill) } : {}),
      ...(options?.stroke !== undefined ? { stroke: canvasStroke(options.stroke) } : {}),
    })
  }

  line(x1: number, y1: number, x2: number, y2: number, stroke: CanvasStrokeInput): this {
    return this.command({
      kind: 'line',
      x1,
      y1,
      x2,
      y2,
      stroke: canvasStroke(stroke),
    })
  }

  polyline(points: readonly (readonly [number, number])[], stroke: CanvasStrokeInput): this {
    return this.command({
      kind: 'polyline',
      points: points.map(([x, y]) => [x, y] as const),
      stroke: canvasStroke(stroke),
    })
  }

  polygon(
    points: readonly (readonly [number, number])[],
    options?: { fill?: CanvasPaintInput, stroke?: CanvasStrokeInput, fillRule?: NativeUiSurfaceFillRule },
  ): this {
    return this.command({
      kind: 'polyline',
      points: points.map(([x, y]) => [x, y] as const),
      closed: true,
      ...(options?.fill !== undefined ? { fill: canvasPaint(options.fill) } : {}),
      ...(options?.stroke !== undefined ? { stroke: canvasStroke(options.stroke) } : {}),
      ...(options?.fillRule && options.fillRule !== 'nonzero' ? { fillRule: options.fillRule } : {}),
    })
  }

  arc(
    cx: number,
    cy: number,
    radius: number,
    startAngleDeg: number,
    endAngleDeg: number,
    options?: CanvasArcOptions,
  ): this {
    const innerRadius = options?.innerRadius ?? 0
    return this.command({
      kind: 'arc',
      cx,
      cy,
      radius,
      ...(innerRadius !== 0 ? { innerRadius } : {}),
      startAngleDeg,
      endAngleDeg,
      ...(options?.counterclockwise ? { counterclockwise: true } : {}),
      ...(options?.fill !== undefined ? { fill: canvasPaint(options.fill) } : {}),
      ...(options?.stroke !== undefined ? { stroke: canvasStroke(options.stroke) } : {}),
    })
  }

  path(
    build: ((path: PathBuilder) => void) | readonly NativeUiSurfacePathCommand[],
    options?: { fill?: CanvasPaintInput, stroke?: CanvasStrokeInput, fillRule?: NativeUiSurfaceFillRule },
  ): this {
    const commands = typeof build === 'function' ? createPath(build) : [...build]
    return this.command({
      kind: 'path',
      commands,
      ...(options?.fill !== undefined ? { fill: canvasPaint(options.fill) } : {}),
      ...(options?.stroke !== undefined ? { stroke: canvasStroke(options.stroke) } : {}),
      ...(options?.fillRule && options.fillRule !== 'nonzero' ? { fillRule: options.fillRule } : {}),
    })
  }

  text(x: number, y: number, text: string, options?: CanvasTextOptions): this {
    const fontFamily = options?.fontFamily === undefined
      ? undefined
      : typeof options.fontFamily === 'string'
        ? [options.fontFamily]
        : [...options.fontFamily]
    return this.command({
      kind: 'text',
      x,
      y,
      text,
      color: options?.color ?? '#ffffff',
      fontSize: options?.fontSize ?? 14,
      ...(fontFamily?.length ? { fontFamily } : {}),
      ...(options?.fontWeight !== undefined ? { fontWeight: options.fontWeight } : {}),
      ...(options?.fontStyle !== undefined ? { fontStyle: options.fontStyle } : {}),
      ...(options?.align && options.align !== 'left' ? { align: options.align } : {}),
      ...(options?.baseline && options.baseline !== 'alphabetic' ? { baseline: options.baseline } : {}),
      ...(options?.maxWidth !== undefined ? { maxWidth: options.maxWidth } : {}),
    })
  }

  save(): this {
    return this.command({ kind: 'save' })
  }

  restore(): this {
    return this.command({ kind: 'restore' })
  }

  opacity(value: number): this {
    return this.command({ kind: 'opacity', value: Math.max(0, Math.min(1, value)) })
  }

  transform(matrix: readonly [number, number, number, number, number, number]): this {
    return this.command({ kind: 'transform', matrix: [...matrix] as [number, number, number, number, number, number] })
  }

  translate(tx: number, ty: number): this {
    return this.transform([1, 0, 0, 1, tx, ty])
  }

  scale(sx: number, sy: number): this {
    return this.transform([sx, 0, 0, sy, 0, 0])
  }

  rotate(degrees: number): this {
    const rad = degrees * Math.PI / 180
    const sin = Math.sin(rad)
    const cos = Math.cos(rad)
    return this.transform([cos, sin, -sin, cos, 0, 0])
  }

  clipRect(x: number, y: number, width: number, height: number, radius = 0): this {
    return this.command({
      kind: 'clipRect',
      x,
      y,
      width,
      height,
      ...(radius !== 0 ? { radius } : {}),
    })
  }

  clipPath(
    build: ((path: PathBuilder) => void) | readonly NativeUiSurfacePathCommand[],
    fillRule: NativeUiSurfaceFillRule = 'nonzero',
  ): this {
    const commands = typeof build === 'function' ? createPath(build) : [...build]
    return this.command({
      kind: 'clipPath',
      commands,
      ...(fillRule !== 'nonzero' ? { fillRule } : {}),
    })
  }

  /** Attach a `hitId` to the most recently emitted shape command. */
  hit(id: string): this {
    const last = this.cmds.at(-1)
    if (last && (last.kind === 'rect' || last.kind === 'circle' || last.kind === 'ellipse'
      || last.kind === 'line' || last.kind === 'polyline' || last.kind === 'arc' || last.kind === 'path')) {
      last.hitId = id
    }
    return this
  }

  build(): NativeUiSurfaceCanvasProjection {
    return {
      ...(this.vb ? { viewBox: { ...this.vb } } : {}),
      ...(this.rev !== 0 ? { revision: this.rev } : {}),
      commands: [...this.cmds],
    }
  }
}

export function createCanvas(draw?: (canvas: CanvasBuilder) => void): NativeUiSurfaceCanvasProjection {
  const builder = new CanvasBuilder()
  draw?.(builder)
  return builder.build()
}
