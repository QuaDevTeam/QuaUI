import type {
  NativeUiSurfaceCanvasPaint,
  NativeUiSurfaceCanvasProjection,
  NativeUiSurfaceCanvasStroke,
  NativeUiSurfacePathCommand,
} from '../compiler/model/canvas.js'
import type { NativeUiSurfaceRect as Rect } from '../compiler/model/surface.js'
import { nativeUiCanvasViewBoxTransform, normalizedArcSweepDeg } from '../compiler/shared/canvas.js'

function resolvePaint(
  ctx: CanvasRenderingContext2D,
  paint: NativeUiSurfaceCanvasPaint,
  unit: number,
): string | CanvasGradient {
  switch (paint.kind) {
    case 'solid':
      return paint.color
    case 'linearGradient': {
      const grad = ctx.createLinearGradient(paint.x0 * unit, paint.y0 * unit, paint.x1 * unit, paint.y1 * unit)
      for (const stop of paint.stops)
        grad.addColorStop(Math.max(0, Math.min(1, stop.position)), stop.color)
      return grad
    }
    case 'radialGradient': {
      const grad = ctx.createRadialGradient(paint.x0 * unit, paint.y0 * unit, paint.r0 * unit, paint.x1 * unit, paint.y1 * unit, paint.r1 * unit)
      for (const stop of paint.stops)
        grad.addColorStop(Math.max(0, Math.min(1, stop.position)), stop.color)
      return grad
    }
    case 'conicGradient': {
      if (typeof ctx.createConicGradient === 'function') {
        const grad = ctx.createConicGradient((paint.startAngleDeg ?? 0) * Math.PI / 180, paint.x * unit, paint.y * unit)
        for (const stop of paint.stops)
          grad.addColorStop(Math.max(0, Math.min(1, stop.position)), stop.color)
        return grad
      }
      return paint.stops[0]?.color ?? 'transparent'
    }
  }
}

function strokePath(ctx: CanvasRenderingContext2D, stroke: NativeUiSurfaceCanvasStroke | undefined, unit: number): void {
  // Canvas2D ignores lineWidth = 0 and would reuse the previous width.
  if (!stroke || stroke.width <= 0) return
  ctx.strokeStyle = resolvePaint(ctx, stroke.paint, unit)
  ctx.lineWidth = stroke.width * unit
  ctx.lineCap = stroke.cap ?? 'butt'
  ctx.lineJoin = stroke.join ?? 'miter'
  ctx.miterLimit = stroke.miterLimit ?? 10
  if (typeof ctx.setLineDash === 'function')
    ctx.setLineDash(stroke.dash ? stroke.dash.map(length => length * unit) : [])
  ctx.lineDashOffset = (stroke.dashOffset ?? 0) * unit
  ctx.stroke()
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, Math.min(width, height) * 0.5))
  if (r <= 0) {
    ctx.rect(x, y, width, height)
    return
  }
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, r)
    return
  }
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

function tracePathCommands(
  ctx: CanvasRenderingContext2D,
  commands: readonly NativeUiSurfacePathCommand[],
  unit: number,
): void {
  for (const cmd of commands) {
    switch (cmd.op) {
      case 'moveTo':
        ctx.moveTo(cmd.x * unit, cmd.y * unit)
        break
      case 'lineTo':
        ctx.lineTo(cmd.x * unit, cmd.y * unit)
        break
      case 'quadTo':
        ctx.quadraticCurveTo(cmd.cx * unit, cmd.cy * unit, cmd.x * unit, cmd.y * unit)
        break
      case 'cubicTo':
        ctx.bezierCurveTo(cmd.c1x * unit, cmd.c1y * unit, cmd.c2x * unit, cmd.c2y * unit, cmd.x * unit, cmd.y * unit)
        break
      case 'arc':
        if (cmd.radius > 0) {
          ctx.arc(
            cmd.cx * unit,
            cmd.cy * unit,
            cmd.radius * unit,
            cmd.startAngleDeg * Math.PI / 180,
            cmd.endAngleDeg * Math.PI / 180,
            Boolean(cmd.counterclockwise),
          )
        }
        break
      case 'close':
        ctx.closePath()
        break
    }
  }
}

/**
 * Paint a `Canvas` surface node's draw commands onto an HTML `<canvas>` element
 * scaled by `dpr`. Returns `false` when the host environment lacks a 2D context.
 */
export function paintDomCanvas(
  canvasEl: HTMLCanvasElement,
  drawing: NativeUiSurfaceCanvasProjection,
  contentBounds: Rect,
  dpr = 1,
): boolean {
  const scale = Number.isFinite(dpr) && dpr > 0 ? dpr : 1
  return paintCanvasPixels(canvasEl, drawing, contentBounds,
    canvasPixels(contentBounds.width, scale), canvasPixels(contentBounds.height, scale))
}

export function canvasPixels(length: number, scale: number) {
  return length > 0 ? Math.max(1, Math.round(length * scale)) : 0
}

/** A mounted canvas can have different physical sampling rates on its axes. */
export function paintCanvasPixels(
  canvasEl: HTMLCanvasElement,
  drawing: NativeUiSurfaceCanvasProjection,
  contentBounds: Rect,
  physicalWidth: number,
  physicalHeight: number,
): boolean {
  const { width, height } = contentBounds
  if (canvasEl.width !== physicalWidth)
    canvasEl.width = physicalWidth
  if (canvasEl.height !== physicalHeight)
    canvasEl.height = physicalHeight
  if (physicalWidth === 0 || physicalHeight === 0)
    return true

  const ctx = canvasEl.getContext?.('2d')
  if (!ctx)
    return false

  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, physicalWidth, physicalHeight)
  ctx.save()
  ctx.setTransform(physicalWidth / width, 0, 0, physicalHeight / height, 0, 0)

  let unit = 1
  if (drawing.viewBox) {
    const [a, b, c, d, e, f] = nativeUiCanvasViewBoxTransform(drawing.viewBox, contentBounds)
    // Canvas2D can discard tiny paths before the viewBox transform or
    // overflow large coordinates. Apply the common scale to lengths first
    // and leave translation and any unequal scaling on the context.
    if (a > 1 && d > 1) unit = Math.min(a, d)
    if (a < 1 && d < 1) unit = Math.max(a, d)
    ctx.transform(a / unit, b, c, d / unit, e, f)
  }

  let saveDepth = 0
  for (const cmd of drawing.commands) {
    switch (cmd.kind) {
      case 'rect': {
        if (cmd.width <= 0 || cmd.height <= 0) break
        ctx.beginPath()
        traceRoundedRect(ctx, cmd.x * unit, cmd.y * unit, cmd.width * unit, cmd.height * unit, (cmd.radius ?? 0) * unit)
        if (cmd.fill) {
          ctx.fillStyle = resolvePaint(ctx, cmd.fill, unit)
          ctx.fill()
        }
        strokePath(ctx, cmd.stroke, unit)
        break
      }
      case 'circle': {
        if (cmd.radius <= 0) break
        ctx.beginPath()
        ctx.arc(cmd.cx * unit, cmd.cy * unit, cmd.radius * unit, 0, Math.PI * 2)
        if (cmd.fill) {
          ctx.fillStyle = resolvePaint(ctx, cmd.fill, unit)
          ctx.fill()
        }
        strokePath(ctx, cmd.stroke, unit)
        break
      }
      case 'ellipse': {
        if (cmd.rx <= 0 || cmd.ry <= 0) break
        ctx.beginPath()
        ctx.ellipse(cmd.cx * unit, cmd.cy * unit, cmd.rx * unit, cmd.ry * unit, (cmd.rotationDeg ?? 0) * Math.PI / 180, 0, Math.PI * 2)
        if (cmd.fill) {
          ctx.fillStyle = resolvePaint(ctx, cmd.fill, unit)
          ctx.fill()
        }
        strokePath(ctx, cmd.stroke, unit)
        break
      }
      case 'line': {
        ctx.beginPath()
        ctx.moveTo(cmd.x1 * unit, cmd.y1 * unit)
        ctx.lineTo(cmd.x2 * unit, cmd.y2 * unit)
        strokePath(ctx, cmd.stroke, unit)
        break
      }
      case 'polyline': {
        if (cmd.points.length === 0) break
        ctx.beginPath()
        ctx.moveTo(cmd.points[0]![0] * unit, cmd.points[0]![1] * unit)
        for (let i = 1; i < cmd.points.length; i++)
          ctx.lineTo(cmd.points[i]![0] * unit, cmd.points[i]![1] * unit)
        if (cmd.closed)
          ctx.closePath()
        if (cmd.fill) {
          ctx.fillStyle = resolvePaint(ctx, cmd.fill, unit)
          ctx.fill(cmd.fillRule ?? 'nonzero')
        }
        strokePath(ctx, cmd.stroke, unit)
        break
      }
      case 'arc': {
        if (cmd.radius <= 0) break
        const inner = Math.max(0, Math.min(cmd.innerRadius ?? 0, cmd.radius))
        const startRad = cmd.startAngleDeg * Math.PI / 180
        const endRad = cmd.endAngleDeg * Math.PI / 180
        const ccw = Boolean(cmd.counterclockwise)
        const sweep = normalizedArcSweepDeg(cmd.startAngleDeg, cmd.endAngleDeg, ccw)
        const fullCircle = Math.abs(sweep) >= 360 - 1e-9
        ctx.beginPath()
        if (inner > 0) {
          if (fullCircle) {
            ctx.arc(cmd.cx * unit, cmd.cy * unit, cmd.radius * unit, 0, Math.PI * 2, false)
            ctx.moveTo((cmd.cx + inner) * unit, cmd.cy * unit)
            ctx.arc(cmd.cx * unit, cmd.cy * unit, inner * unit, 0, Math.PI * 2, true)
          }
          else {
            ctx.arc(cmd.cx * unit, cmd.cy * unit, cmd.radius * unit, startRad, endRad, ccw)
            ctx.arc(cmd.cx * unit, cmd.cy * unit, inner * unit, endRad, startRad, !ccw)
            ctx.closePath()
          }
        }
        else if (cmd.fill && !fullCircle) {
          ctx.moveTo(cmd.cx * unit, cmd.cy * unit)
          ctx.arc(cmd.cx * unit, cmd.cy * unit, cmd.radius * unit, startRad, endRad, ccw)
          ctx.closePath()
        }
        else {
          ctx.arc(cmd.cx * unit, cmd.cy * unit, cmd.radius * unit, startRad, endRad, ccw)
        }
        if (cmd.fill) {
          ctx.fillStyle = resolvePaint(ctx, cmd.fill, unit)
          ctx.fill()
        }
        strokePath(ctx, cmd.stroke, unit)
        break
      }
      case 'path': {
        if (cmd.commands.length === 0) break
        ctx.beginPath()
        tracePathCommands(ctx, cmd.commands, unit)
        if (cmd.fill) {
          ctx.fillStyle = resolvePaint(ctx, cmd.fill, unit)
          ctx.fill(cmd.fillRule ?? 'nonzero')
        }
        strokePath(ctx, cmd.stroke, unit)
        break
      }
      case 'text': {
        const fontStyle = cmd.fontStyle === 'italic' ? 'italic ' : ''
        const fontWeight = cmd.fontWeight !== undefined ? `${cmd.fontWeight} ` : ''
        const families = cmd.fontFamily?.length ? cmd.fontFamily.join(', ') : 'sans-serif'
        ctx.font = `${fontStyle}${fontWeight}${cmd.fontSize * unit}px ${families}`
        ctx.fillStyle = cmd.color
        ctx.textAlign = cmd.align ?? 'left'
        ctx.textBaseline = cmd.baseline ?? 'alphabetic'
        if (cmd.maxWidth !== undefined)
          ctx.fillText(cmd.text, cmd.x * unit, cmd.y * unit, cmd.maxWidth * unit)
        else
          ctx.fillText(cmd.text, cmd.x * unit, cmd.y * unit)
        break
      }
      case 'save':
        ctx.save()
        saveDepth++
        break
      case 'restore':
        if (saveDepth > 0) {
          ctx.restore()
          saveDepth--
        }
        break
      case 'opacity':
        ctx.globalAlpha *= Math.max(0, Math.min(1, cmd.value))
        break
      case 'transform':
        ctx.transform(
          cmd.matrix[0],
          cmd.matrix[1],
          cmd.matrix[2],
          cmd.matrix[3],
          cmd.matrix[4] * unit,
          cmd.matrix[5] * unit,
        )
        break
      case 'clipRect':
        ctx.beginPath()
        // Nonpositive dimensions clip everything. Canvas2D would otherwise
        // draw a negative rectangle in the opposite direction.
        if (cmd.width > 0 && cmd.height > 0)
          traceRoundedRect(ctx, cmd.x * unit, cmd.y * unit, cmd.width * unit, cmd.height * unit, (cmd.radius ?? 0) * unit)
        ctx.clip()
        break
      case 'clipPath':
        ctx.beginPath()
        tracePathCommands(ctx, cmd.commands, unit)
        ctx.clip(cmd.fillRule ?? 'nonzero')
        break
    }
  }

  while (saveDepth > 0) {
    ctx.restore()
    saveDepth--
  }
  ctx.restore()
  return true
}
