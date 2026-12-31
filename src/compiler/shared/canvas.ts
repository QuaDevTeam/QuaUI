import type {
  NativeUiSurfaceCanvasPaint,
  NativeUiSurfaceCanvasProjection,
  NativeUiSurfaceCanvasStroke,
  NativeUiSurfaceDrawCommand,
  NativeUiSurfaceFillRule,
  NativeUiSurfacePathCommand,
} from '../model/canvas.js'
import type {
  NativeUiSurfaceNodeProjection as Node,
  NativeUiSurfaceRect as Rect,
} from '../model/surface.js'
import { childFrame, contentBox, contentSpace, pointIn, ROOT_FRAME, stuckFrame, turnedSpace } from './space.js'

export type CanvasMatrix = readonly [number, number, number, number, number, number]

export const CANVAS_IDENTITY: CanvasMatrix = [1, 0, 0, 1, 0, 0]

export interface FlattenedSubpath {
  points: [number, number][]
  closed: boolean
}

function assertFinite(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value))
    throw new TypeError(`${label} must be a finite number`)
  return value
}

function sanitizeStops(raw: unknown, label: string) {
  if (!Array.isArray(raw) || raw.length < 2)
    throw new TypeError(`${label} requires at least two gradient stops`)
  return raw.map((stop, index) => {
    if (!stop || typeof stop !== 'object' || typeof (stop as { color?: unknown }).color !== 'string')
      throw new TypeError(`${label}[${index}] must provide a color string`)
    const position = assertFinite((stop as { position?: unknown }).position, `${label}[${index}].position`)
    return { color: (stop as { color: string }).color, position }
  })
}

function sanitizePaint(raw: unknown, label: string): NativeUiSurfaceCanvasPaint {
  if (typeof raw === 'string')
    return { kind: 'solid', color: raw }
  if (!raw || typeof raw !== 'object')
    throw new TypeError(`${label} must be a color string or CanvasPaint object`)
  const p = raw as Record<string, unknown>
  switch (p.kind) {
    case 'solid':
      if (typeof p.color !== 'string')
        throw new TypeError(`${label}.color must be a string`)
      return { kind: 'solid', color: p.color }
    case 'linearGradient':
      return {
        kind: 'linearGradient',
        x0: assertFinite(p.x0, `${label}.x0`),
        y0: assertFinite(p.y0, `${label}.y0`),
        x1: assertFinite(p.x1, `${label}.x1`),
        y1: assertFinite(p.y1, `${label}.y1`),
        stops: sanitizeStops(p.stops, `${label}.stops`),
      }
    case 'radialGradient':
      return {
        kind: 'radialGradient',
        x0: assertFinite(p.x0, `${label}.x0`),
        y0: assertFinite(p.y0, `${label}.y0`),
        r0: assertFinite(p.r0, `${label}.r0`),
        x1: assertFinite(p.x1, `${label}.x1`),
        y1: assertFinite(p.y1, `${label}.y1`),
        r1: assertFinite(p.r1, `${label}.r1`),
        stops: sanitizeStops(p.stops, `${label}.stops`),
      }
    case 'conicGradient': {
      const startAngleDeg = p.startAngleDeg === undefined ? 0 : assertFinite(p.startAngleDeg, `${label}.startAngleDeg`)
      return {
        kind: 'conicGradient',
        x: assertFinite(p.x, `${label}.x`),
        y: assertFinite(p.y, `${label}.y`),
        ...(startAngleDeg !== 0 ? { startAngleDeg } : {}),
        stops: sanitizeStops(p.stops, `${label}.stops`),
      }
    }
    default:
      throw new TypeError(`Unsupported ${label}.kind: ${String(p.kind)}`)
  }
}

function sanitizeStroke(raw: unknown, label: string): NativeUiSurfaceCanvasStroke {
  if (!raw || typeof raw !== 'object')
    throw new TypeError(`${label} must be a stroke object`)
  const s = raw as Record<string, unknown>
  const width = s.width === undefined ? 1 : assertFinite(s.width, `${label}.width`)
  if (width < 0)
    throw new TypeError(`${label}.width must be non-negative`)
  const cap = s.cap === undefined ? 'butt' : s.cap
  if (cap !== 'butt' && cap !== 'round' && cap !== 'square')
    throw new TypeError(`Unsupported ${label}.cap: ${String(cap)}`)
  const join = s.join === undefined ? 'miter' : s.join
  if (join !== 'miter' && join !== 'round' && join !== 'bevel')
    throw new TypeError(`Unsupported ${label}.join: ${String(join)}`)
  const miterLimit = s.miterLimit === undefined ? undefined : assertFinite(s.miterLimit, `${label}.miterLimit`)
  let dash: number[] | undefined
  if (s.dash !== undefined) {
    if (!Array.isArray(s.dash))
      throw new TypeError(`${label}.dash must be an array`)
    const list = s.dash.map((v, i) => {
      const n = assertFinite(v, `${label}.dash[${i}]`)
      if (n < 0) throw new TypeError(`${label}.dash[${i}] must be non-negative`)
      return n
    })
    if (list.length > 0) dash = list
  }
  const dashOffset = s.dashOffset === undefined ? 0 : assertFinite(s.dashOffset, `${label}.dashOffset`)
  return {
    paint: sanitizePaint(s.paint, `${label}.paint`),
    width,
    ...(cap !== 'butt' ? { cap } : {}),
    ...(join !== 'miter' ? { join } : {}),
    ...(miterLimit !== undefined ? { miterLimit } : {}),
    ...(dash ? { dash } : {}),
    ...(dashOffset !== 0 ? { dashOffset } : {}),
  }
}

function sanitizePathCommands(raw: unknown, label: string): NativeUiSurfacePathCommand[] {
  if (!Array.isArray(raw))
    throw new TypeError(`${label} must be an array of path commands`)
  return raw.map((item, i) => {
    if (!item || typeof item !== 'object')
      throw new TypeError(`${label}[${i}] must be a path command object`)
    const c = item as Record<string, unknown>
    switch (c.op) {
      case 'moveTo':
        return { op: 'moveTo', x: assertFinite(c.x, `${label}[${i}].x`), y: assertFinite(c.y, `${label}[${i}].y`) }
      case 'lineTo':
        return { op: 'lineTo', x: assertFinite(c.x, `${label}[${i}].x`), y: assertFinite(c.y, `${label}[${i}].y`) }
      case 'quadTo':
        return {
          op: 'quadTo',
          cx: assertFinite(c.cx, `${label}[${i}].cx`),
          cy: assertFinite(c.cy, `${label}[${i}].cy`),
          x: assertFinite(c.x, `${label}[${i}].x`),
          y: assertFinite(c.y, `${label}[${i}].y`),
        }
      case 'cubicTo':
        return {
          op: 'cubicTo',
          c1x: assertFinite(c.c1x, `${label}[${i}].c1x`),
          c1y: assertFinite(c.c1y, `${label}[${i}].c1y`),
          c2x: assertFinite(c.c2x, `${label}[${i}].c2x`),
          c2y: assertFinite(c.c2y, `${label}[${i}].c2y`),
          x: assertFinite(c.x, `${label}[${i}].x`),
          y: assertFinite(c.y, `${label}[${i}].y`),
        }
      case 'arc': {
        const ccw = c.counterclockwise === true
        return {
          op: 'arc',
          cx: assertFinite(c.cx, `${label}[${i}].cx`),
          cy: assertFinite(c.cy, `${label}[${i}].cy`),
          radius: assertFinite(c.radius, `${label}[${i}].radius`),
          startAngleDeg: assertFinite(c.startAngleDeg, `${label}[${i}].startAngleDeg`),
          endAngleDeg: assertFinite(c.endAngleDeg, `${label}[${i}].endAngleDeg`),
          ...(ccw ? { counterclockwise: true } : {}),
        }
      }
      case 'close':
        return { op: 'close' }
      default:
        throw new TypeError(`Unsupported ${label}[${i}].op: ${String(c.op)}`)
    }
  })
}

function sanitizeFillRule(raw: unknown, label: string): NativeUiSurfaceFillRule {
  if (raw === undefined || raw === 'nonzero') return 'nonzero'
  if (raw === 'evenodd') return 'evenodd'
  throw new TypeError(`Unsupported ${label}: ${String(raw)}`)
}

function sanitizeHitId(raw: unknown, label: string): string | undefined {
  if (raw === undefined) return undefined
  if (typeof raw !== 'string')
    throw new TypeError(`${label}.hitId must be a string`)
  return raw
}

export function sanitizeCanvasProjection(raw: unknown): NativeUiSurfaceCanvasProjection {
  if (!raw || typeof raw !== 'object')
    throw new TypeError('Canvas projection must be an object')
  const input = raw as Record<string, unknown>
  let viewBox: Rect | undefined
  if (input.viewBox !== undefined) {
    if (!input.viewBox || typeof input.viewBox !== 'object')
      throw new TypeError('Canvas viewBox must be a rect object')
    const vb = input.viewBox as Record<string, unknown>
    const width = assertFinite(vb.width, 'viewBox.width')
    const height = assertFinite(vb.height, 'viewBox.height')
    if (width <= 0 || height <= 0)
      throw new TypeError('Canvas viewBox width and height must be positive')
    viewBox = {
      x: assertFinite(vb.x, 'viewBox.x'),
      y: assertFinite(vb.y, 'viewBox.y'),
      width,
      height,
    }
  }
  let revision = 0
  if (input.revision !== undefined) {
    const rev = assertFinite(input.revision, 'Canvas revision')
    if (!Number.isInteger(rev) || rev < 0)
      throw new TypeError('Canvas revision must be a non-negative integer')
    revision = rev
  }
  const rawCommands = input.commands ?? []
  if (!Array.isArray(rawCommands))
    throw new TypeError('Canvas commands must be an array')
  const commands: NativeUiSurfaceDrawCommand[] = rawCommands.map((item, i) => {
    if (!item || typeof item !== 'object')
      throw new TypeError(`Canvas commands[${i}] must be an object`)
    const c = item as Record<string, unknown>
    const label = `commands[${i}]`
    switch (c.kind) {
      case 'rect': {
        const radius = c.radius === undefined ? 0 : assertFinite(c.radius, `${label}.radius`)
        const hitId = sanitizeHitId(c.hitId, label)
        return {
          kind: 'rect',
          x: assertFinite(c.x, `${label}.x`),
          y: assertFinite(c.y, `${label}.y`),
          width: assertFinite(c.width, `${label}.width`),
          height: assertFinite(c.height, `${label}.height`),
          ...(radius !== 0 ? { radius } : {}),
          ...(c.fill !== undefined ? { fill: sanitizePaint(c.fill, `${label}.fill`) } : {}),
          ...(c.stroke !== undefined ? { stroke: sanitizeStroke(c.stroke, `${label}.stroke`) } : {}),
          ...(hitId !== undefined ? { hitId } : {}),
        }
      }
      case 'circle': {
        const hitId = sanitizeHitId(c.hitId, label)
        return {
          kind: 'circle',
          cx: assertFinite(c.cx, `${label}.cx`),
          cy: assertFinite(c.cy, `${label}.cy`),
          radius: assertFinite(c.radius, `${label}.radius`),
          ...(c.fill !== undefined ? { fill: sanitizePaint(c.fill, `${label}.fill`) } : {}),
          ...(c.stroke !== undefined ? { stroke: sanitizeStroke(c.stroke, `${label}.stroke`) } : {}),
          ...(hitId !== undefined ? { hitId } : {}),
        }
      }
      case 'ellipse': {
        const rotationDeg = c.rotationDeg === undefined ? 0 : assertFinite(c.rotationDeg, `${label}.rotationDeg`)
        const hitId = sanitizeHitId(c.hitId, label)
        return {
          kind: 'ellipse',
          cx: assertFinite(c.cx, `${label}.cx`),
          cy: assertFinite(c.cy, `${label}.cy`),
          rx: assertFinite(c.rx, `${label}.rx`),
          ry: assertFinite(c.ry, `${label}.ry`),
          ...(rotationDeg !== 0 ? { rotationDeg } : {}),
          ...(c.fill !== undefined ? { fill: sanitizePaint(c.fill, `${label}.fill`) } : {}),
          ...(c.stroke !== undefined ? { stroke: sanitizeStroke(c.stroke, `${label}.stroke`) } : {}),
          ...(hitId !== undefined ? { hitId } : {}),
        }
      }
      case 'line': {
        const hitId = sanitizeHitId(c.hitId, label)
        return {
          kind: 'line',
          x1: assertFinite(c.x1, `${label}.x1`),
          y1: assertFinite(c.y1, `${label}.y1`),
          x2: assertFinite(c.x2, `${label}.x2`),
          y2: assertFinite(c.y2, `${label}.y2`),
          stroke: sanitizeStroke(c.stroke, `${label}.stroke`),
          ...(hitId !== undefined ? { hitId } : {}),
        }
      }
      case 'polyline': {
        if (!Array.isArray(c.points))
          throw new TypeError(`${label}.points must be an array of [x, y] pairs`)
        const points = c.points.map((pt, j) => {
          if (!Array.isArray(pt) || pt.length !== 2)
            throw new TypeError(`${label}.points[${j}] must be a [x, y] pair`)
          return [assertFinite(pt[0], `${label}.points[${j}][0]`), assertFinite(pt[1], `${label}.points[${j}][1]`)] as const
        })
        const closed = c.closed === true
        const fillRule = sanitizeFillRule(c.fillRule, `${label}.fillRule`)
        const hitId = sanitizeHitId(c.hitId, label)
        return {
          kind: 'polyline',
          points,
          ...(closed ? { closed: true } : {}),
          ...(c.fill !== undefined ? { fill: sanitizePaint(c.fill, `${label}.fill`) } : {}),
          ...(c.stroke !== undefined ? { stroke: sanitizeStroke(c.stroke, `${label}.stroke`) } : {}),
          ...(fillRule !== 'nonzero' ? { fillRule } : {}),
          ...(hitId !== undefined ? { hitId } : {}),
        }
      }
      case 'arc': {
        const innerRadius = c.innerRadius === undefined ? 0 : assertFinite(c.innerRadius, `${label}.innerRadius`)
        const counterclockwise = c.counterclockwise === true
        const hitId = sanitizeHitId(c.hitId, label)
        return {
          kind: 'arc',
          cx: assertFinite(c.cx, `${label}.cx`),
          cy: assertFinite(c.cy, `${label}.cy`),
          radius: assertFinite(c.radius, `${label}.radius`),
          ...(innerRadius !== 0 ? { innerRadius } : {}),
          startAngleDeg: assertFinite(c.startAngleDeg, `${label}.startAngleDeg`),
          endAngleDeg: assertFinite(c.endAngleDeg, `${label}.endAngleDeg`),
          ...(counterclockwise ? { counterclockwise: true } : {}),
          ...(c.fill !== undefined ? { fill: sanitizePaint(c.fill, `${label}.fill`) } : {}),
          ...(c.stroke !== undefined ? { stroke: sanitizeStroke(c.stroke, `${label}.stroke`) } : {}),
          ...(hitId !== undefined ? { hitId } : {}),
        }
      }
      case 'path': {
        const fillRule = sanitizeFillRule(c.fillRule, `${label}.fillRule`)
        const hitId = sanitizeHitId(c.hitId, label)
        return {
          kind: 'path',
          commands: sanitizePathCommands(c.commands, `${label}.commands`),
          ...(c.fill !== undefined ? { fill: sanitizePaint(c.fill, `${label}.fill`) } : {}),
          ...(c.stroke !== undefined ? { stroke: sanitizeStroke(c.stroke, `${label}.stroke`) } : {}),
          ...(fillRule !== 'nonzero' ? { fillRule } : {}),
          ...(hitId !== undefined ? { hitId } : {}),
        }
      }
      case 'text': {
        if (typeof c.text !== 'string' || typeof c.color !== 'string')
          throw new TypeError(`${label} requires text and color strings`)
        const fontSize = c.fontSize === undefined ? 14 : assertFinite(c.fontSize, `${label}.fontSize`)
        const fontFamily = Array.isArray(c.fontFamily) && c.fontFamily.length > 0
          ? c.fontFamily.map((f, j) => {
              if (typeof f !== 'string') throw new TypeError(`${label}.fontFamily[${j}] must be a string`)
              return f
            })
          : undefined
        const align = c.align === undefined ? 'left' : c.align
        if (align !== 'left' && align !== 'center' && align !== 'right')
          throw new TypeError(`Unsupported ${label}.align: ${String(align)}`)
        const baseline = c.baseline === undefined ? 'alphabetic' : c.baseline
        if (baseline !== 'top' && baseline !== 'middle' && baseline !== 'alphabetic' && baseline !== 'bottom')
          throw new TypeError(`Unsupported ${label}.baseline: ${String(baseline)}`)
        const maxWidth = c.maxWidth === undefined ? undefined : assertFinite(c.maxWidth, `${label}.maxWidth`)
        return {
          kind: 'text',
          x: assertFinite(c.x, `${label}.x`),
          y: assertFinite(c.y, `${label}.y`),
          text: c.text,
          color: c.color,
          fontSize,
          ...(fontFamily ? { fontFamily } : {}),
          ...(c.fontWeight !== undefined ? { fontWeight: c.fontWeight as NativeUiSurfaceDrawCommand & { kind: 'text' } extends { fontWeight?: infer W } ? W : never } : {}),
          ...(c.fontStyle === 'normal' || c.fontStyle === 'italic' ? { fontStyle: c.fontStyle } : {}),
          ...(align !== 'left' ? { align } : {}),
          ...(baseline !== 'alphabetic' ? { baseline } : {}),
          ...(maxWidth !== undefined ? { maxWidth } : {}),
        }
      }
      case 'save':
        return { kind: 'save' }
      case 'restore':
        return { kind: 'restore' }
      case 'opacity': {
        const value = assertFinite(c.value, `${label}.value`)
        return { kind: 'opacity', value: Math.max(0, Math.min(1, value)) }
      }
      case 'transform': {
        if (!Array.isArray(c.matrix) || c.matrix.length !== 6)
          throw new TypeError(`${label}.matrix must be a 6-number affine matrix`)
        const matrix = c.matrix.map((v, j) => assertFinite(v, `${label}.matrix[${j}]`)) as [number, number, number, number, number, number]
        return { kind: 'transform', matrix }
      }
      case 'clipRect': {
        const radius = c.radius === undefined ? 0 : assertFinite(c.radius, `${label}.radius`)
        return {
          kind: 'clipRect',
          x: assertFinite(c.x, `${label}.x`),
          y: assertFinite(c.y, `${label}.y`),
          width: assertFinite(c.width, `${label}.width`),
          height: assertFinite(c.height, `${label}.height`),
          ...(radius !== 0 ? { radius } : {}),
        }
      }
      case 'clipPath': {
        const fillRule = sanitizeFillRule(c.fillRule, `${label}.fillRule`)
        return {
          kind: 'clipPath',
          commands: sanitizePathCommands(c.commands, `${label}.commands`),
          ...(fillRule !== 'nonzero' ? { fillRule } : {}),
        }
      }
      default:
        throw new TypeError(`Unsupported Canvas draw command kind: ${String(c.kind)}`)
    }
  })
  return {
    ...(viewBox ? { viewBox } : {}),
    ...(revision !== 0 ? { revision } : {}),
    commands,
  }
}

export function nativeUiCanvasViewBoxTransform(viewBox: Rect | undefined, content: Rect): CanvasMatrix {
  if (!viewBox || viewBox.width <= 0 || viewBox.height <= 0 || content.width <= 0 || content.height <= 0)
    return CANVAS_IDENTITY
  const sx = content.width / viewBox.width
  const sy = content.height / viewBox.height
  return [sx, 0, 0, sy, -viewBox.x * sx, -viewBox.y * sy]
}

export function multiplyCanvasMatrix(m1: CanvasMatrix, m2: CanvasMatrix): CanvasMatrix {
  const [a1, b1, c1, d1, e1, f1] = m1
  const [a2, b2, c2, d2, e2, f2] = m2
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ]
}

export function applyCanvasMatrix(m: CanvasMatrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
}

export function invertCanvasMatrix(m: CanvasMatrix): CanvasMatrix | undefined {
  const [a, b, c, d, e, f] = m
  // Normalize each column first. A large viewBox can make even a uniform
  // scale's determinant tiny enough to underflow.
  const sx = Math.max(Math.abs(a), Math.abs(b)), sy = Math.max(Math.abs(c), Math.abs(d))
  if (!sx || !sy) return undefined
  const ax = a / sx, bx = b / sx, cy = c / sy, dy = d / sy
  const det = ax * dy - bx * cy
  if (!Number.isFinite(det) || det === 0)
    return undefined
  const ia = dy / det / sx, ib = -bx / det / sy
  const ic = -cy / det / sx, id = ax / det / sy
  const inverse: CanvasMatrix = [ia, ib, ic, id, -(ia * e + ic * f), -(ib * e + id * f)]
  return inverse.every(Number.isFinite) ? inverse : undefined
}

function remEuclid(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus
}

export function normalizedArcSweepDeg(startDeg: number, endDeg: number, counterclockwise = false): number {
  const raw = endDeg - startDeg
  if (raw === 0) return 0
  if (!counterclockwise) {
    if (raw >= 360) return 360
    if (raw > 0) return raw
    const rem = remEuclid(raw, 360)
    return rem === 0 ? 360 : rem
  }
  if (raw <= -360) return -360
  if (raw < 0) return raw
  const rem = remEuclid(-raw, 360)
  return rem === 0 ? -360 : -rem
}

export function nativeUiCanvasFlattenPath(commands: readonly NativeUiSurfacePathCommand[]): FlattenedSubpath[] {
  const subpaths: FlattenedSubpath[] = []
  let current: FlattenedSubpath | undefined
  let pen: [number, number] = [0, 0]

  for (const cmd of commands) {
    switch (cmd.op) {
      case 'moveTo':
        if (current && current.points.length) subpaths.push(current)
        pen = [cmd.x, cmd.y]
        current = { points: [pen], closed: false }
        break
      case 'lineTo':
        current ??= { points: [pen], closed: false }
        pen = [cmd.x, cmd.y]
        current.points.push(pen)
        break
      case 'quadTo': {
        current ??= { points: [pen], closed: false }
        const [x0, y0] = pen
        const steps = 16
        for (let i = 1; i <= steps; i++) {
          const t = i / steps
          const mt = 1 - t
          current.points.push([
            mt * mt * x0 + 2 * mt * t * cmd.cx + t * t * cmd.x,
            mt * mt * y0 + 2 * mt * t * cmd.cy + t * t * cmd.y,
          ])
        }
        pen = [cmd.x, cmd.y]
        break
      }
      case 'cubicTo': {
        current ??= { points: [pen], closed: false }
        const [x0, y0] = pen
        const steps = 24
        for (let i = 1; i <= steps; i++) {
          const t = i / steps
          const mt = 1 - t
          current.points.push([
            mt * mt * mt * x0 + 3 * mt * mt * t * cmd.c1x + 3 * mt * t * t * cmd.c2x + t * t * t * cmd.x,
            mt * mt * mt * y0 + 3 * mt * mt * t * cmd.c1y + 3 * mt * t * t * cmd.c2y + t * t * t * cmd.y,
          ])
        }
        pen = [cmd.x, cmd.y]
        break
      }
      case 'arc': {
        if (cmd.radius <= 0) break
        const sweep = normalizedArcSweepDeg(cmd.startAngleDeg, cmd.endAngleDeg, cmd.counterclockwise)
        const steps = Math.max(4, Math.min(144, Math.ceil(Math.abs(sweep) / 10)))
        current ??= { points: [], closed: false }
        for (let i = 0; i <= steps; i++) {
          const rad = (cmd.startAngleDeg + sweep * (i / steps)) * Math.PI / 180
          const pt: [number, number] = [cmd.cx + cmd.radius * Math.cos(rad), cmd.cy + cmd.radius * Math.sin(rad)]
          const last = current.points.at(-1)
          if (i === 0 && last && last[0] === pt[0] && last[1] === pt[1]) continue
          current.points.push(pt)
          pen = pt
        }
        break
      }
      case 'close':
        if (current) {
          if (current.points.length) pen = current.points[0]!
          current.closed = true
          if (current.points.length) subpaths.push(current)
          current = undefined
        }
        break
    }
  }
  if (current && current.points.length) subpaths.push(current)
  return subpaths
}

export function nativeUiCanvasBounds(canvas: NativeUiSurfaceCanvasProjection, content: Rect): Rect | undefined {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const include = (x: number, y: number, pad = 0) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    minX = Math.min(minX, x - pad)
    minY = Math.min(minY, y - pad)
    maxX = Math.max(maxX, x + pad)
    maxY = Math.max(maxY, y + pad)
  }
  let transform = nativeUiCanvasViewBoxTransform(canvas.viewBox, content)
  // Project all four corners of the stroke padding. A single diagonal can
  // become horizontal or vertical after rotation and lose the other extent.
  const includeStroke = (px: number, py: number, pad: number) => {
    const [x, y] = applyCanvasMatrix(transform, px, py)
    const [a, b, c, d] = transform
    const dx = Math.abs(a * pad) + Math.abs(c * pad)
    const dy = Math.abs(b * pad) + Math.abs(d * pad)
    include(x - dx, y - dy)
    include(x + dx, y + dy)
  }
  const stack: CanvasMatrix[] = []
  for (const cmd of canvas.commands) {
    switch (cmd.kind) {
      case 'save':
        stack.push(transform)
        break
      case 'restore':
        transform = stack.pop() ?? transform
        break
      case 'transform':
        transform = multiplyCanvasMatrix(transform, cmd.matrix)
        break
      case 'rect': {
        const pad = Math.max(0, cmd.stroke?.width ?? 0) * 0.5
        for (const [px, py] of [
          [cmd.x - pad, cmd.y - pad],
          [cmd.x + cmd.width + pad, cmd.y - pad],
          [cmd.x + cmd.width + pad, cmd.y + cmd.height + pad],
          [cmd.x - pad, cmd.y + cmd.height + pad],
        ] as const) {
          const [tx, ty] = applyCanvasMatrix(transform, px, py)
          include(tx, ty)
        }
        break
      }
      case 'circle': {
        const r = Math.max(0, cmd.radius) + Math.max(0, cmd.stroke?.width ?? 0) * 0.5
        for (const [px, py] of [[cmd.cx - r, cmd.cy - r], [cmd.cx + r, cmd.cy - r], [cmd.cx + r, cmd.cy + r], [cmd.cx - r, cmd.cy + r]] as const) {
          const [tx, ty] = applyCanvasMatrix(transform, px, py)
          include(tx, ty)
        }
        break
      }
      case 'ellipse': {
        const r = Math.max(Math.abs(cmd.rx), Math.abs(cmd.ry)) + Math.max(0, cmd.stroke?.width ?? 0) * 0.5
        for (const [px, py] of [[cmd.cx - r, cmd.cy - r], [cmd.cx + r, cmd.cy - r], [cmd.cx + r, cmd.cy + r], [cmd.cx - r, cmd.cy + r]] as const) {
          const [tx, ty] = applyCanvasMatrix(transform, px, py)
          include(tx, ty)
        }
        break
      }
      case 'line': {
        const pad = Math.max(0, cmd.stroke.width) * 0.5
        includeStroke(cmd.x1, cmd.y1, pad)
        includeStroke(cmd.x2, cmd.y2, pad)
        break
      }
      case 'polyline': {
        const pad = Math.max(0, cmd.stroke?.width ?? 0) * 0.5
        for (const [px, py] of cmd.points)
          includeStroke(px, py, pad)
        break
      }
      case 'arc': {
        const r = Math.max(0, cmd.radius) + Math.max(0, cmd.stroke?.width ?? 0) * 0.5
        for (const [px, py] of [[cmd.cx - r, cmd.cy - r], [cmd.cx + r, cmd.cy - r], [cmd.cx + r, cmd.cy + r], [cmd.cx - r, cmd.cy + r]] as const) {
          const [tx, ty] = applyCanvasMatrix(transform, px, py)
          include(tx, ty)
        }
        break
      }
      case 'path': {
        const pad = Math.max(0, cmd.stroke?.width ?? 0) * 0.5
        for (const sub of nativeUiCanvasFlattenPath(cmd.commands))
          for (const [px, py] of sub.points)
            includeStroke(px, py, pad)
        break
      }
      case 'text': {
        const [tx, ty] = applyCanvasMatrix(transform, cmd.x, cmd.y)
        include(tx, ty, Math.max(0, cmd.fontSize))
        break
      }
    }
  }
  return minX <= maxX && minY <= maxY
    ? { x: minX, y: minY, width: Math.max(0, maxX - minX), height: Math.max(0, maxY - minY) }
    : undefined
}

type ActiveClip
  = | { kind: 'rect', transform: CanvasMatrix, x: number, y: number, width: number, height: number, radius: number }
    | { kind: 'path', transform: CanvasMatrix, commands: readonly NativeUiSurfacePathCommand[], fillRule: NativeUiSurfaceFillRule }

function roundedRectSdf(px: number, py: number, x: number, y: number, w: number, h: number, radius: number): number {
  const halfW = w * 0.5
  const halfH = h * 0.5
  const r = Math.max(0, Math.min(radius, Math.min(halfW, halfH)))
  const qx = Math.abs(px - (x + halfW)) - (halfW - r)
  const qy = Math.abs(py - (y + halfH)) - (halfH - r)
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r
}

function pointSegmentDistance(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1
  const dy = y2 - y1
  const length = Math.hypot(dx, dy)
  if (length === 0) return Math.hypot(px - x1, py - y1)
  const along = (px - x1) * (dx / length) + (py - y1) * (dy / length)
  const t = Math.max(0, Math.min(1, along / length))
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
}

function minPolylineDistance(points: readonly (readonly [number, number])[], closed: boolean, px: number, py: number): number {
  if (points.length === 0) return Infinity
  if (points.length === 1) return Math.hypot(px - points[0]![0], py - points[0]![1])
  let best = Infinity
  for (let i = 0; i < points.length - 1; i++)
    best = Math.min(best, pointSegmentDistance(px, py, points[i]![0], points[i]![1], points[i + 1]![0], points[i + 1]![1]))
  if (closed && points.length >= 2) {
    const first = points[0]!
    const last = points.at(-1)!
    best = Math.min(best, pointSegmentDistance(px, py, last[0], last[1], first[0], first[1]))
  }
  return best
}

function angleInSweep(angleDeg: number, startDeg: number, sweepDeg: number): boolean {
  if (sweepDeg >= 0)
    return remEuclid(angleDeg - startDeg, 360) <= sweepDeg + 1e-9
  return remEuclid(startDeg - angleDeg, 360) <= -sweepDeg + 1e-9
}

function cross(x1: number, y1: number, x2: number, y2: number, px: number, py: number): number {
  return (x2 - x1) * (py - y1) - (px - x1) * (y2 - y1)
}

function subpathsContainPoint(subpaths: readonly FlattenedSubpath[], px: number, py: number, rule: NativeUiSurfaceFillRule): boolean {
  if (rule === 'evenodd') {
    let inside = false
    for (const sub of subpaths) {
      const pts = sub.points
      if (pts.length < 3) continue
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i]!
        const [xj, yj] = pts[j]!
        if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi))
          inside = !inside
      }
    }
    return inside
  }
  let winding = 0
  for (const sub of subpaths) {
    const pts = sub.points
    if (pts.length < 3) continue
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [x1, y1] = pts[j]!
      const [x2, y2] = pts[i]!
      if (y1 <= py) {
        if (y2 > py && cross(x1, y1, x2, y2, px, py) > 0) winding++
      }
      else if (y2 <= py && cross(x1, y1, x2, y2, px, py) < 0) {
        winding--
      }
    }
  }
  return winding !== 0
}

function passesClips(clips: readonly ActiveClip[], localX: number, localY: number): boolean {
  for (const clip of clips) {
    const inv = invertCanvasMatrix(clip.transform)
    if (!inv) return false
    const [px, py] = applyCanvasMatrix(inv, localX, localY)
    if (clip.kind === 'rect') {
      if (clip.width <= 0 || clip.height <= 0) return false
      if (roundedRectSdf(px, py, clip.x, clip.y, clip.width, clip.height, clip.radius) > 0)
        return false
    }
    else {
      if (!subpathsContainPoint(nativeUiCanvasFlattenPath(clip.commands), px, py, clip.fillRule))
        return false
    }
  }
  return true
}

/** Cap the extra hit tolerance in logical pixels, even with shear or unequal
 * scales. The largest singular value is the maximum stretch in any direction. */
function strokeHalfWidth(width: number, minimum: number, [a, b, c, d]: CanvasMatrix): number {
  if (width >= 2 * minimum) return width / 2
  const stretch = Math.hypot(a + d, b - c) / 2 + Math.hypot(a - d, b + c) / 2
  return Math.max(width / 2, minimum / Math.max(1, stretch))
}

function commandContainsPoint(cmd: NativeUiSurfaceDrawCommand, px: number, py: number, transform: CanvasMatrix): boolean {
  switch (cmd.kind) {
    case 'rect': {
      if (cmd.width <= 0 || cmd.height <= 0) return false
      const d = roundedRectSdf(px, py, cmd.x, cmd.y, cmd.width, cmd.height, cmd.radius ?? 0)
      if (cmd.fill && d <= 0) return true
      if (cmd.stroke && cmd.stroke.width > 0 && Math.abs(d) <= strokeHalfWidth(cmd.stroke.width, 0.5, transform)) return true
      return false
    }
    case 'circle': {
      if (cmd.radius <= 0) return false
      const dist = Math.hypot(px - cmd.cx, py - cmd.cy)
      if (cmd.fill && dist <= cmd.radius) return true
      if (cmd.stroke && cmd.stroke.width > 0 && Math.abs(dist - cmd.radius) <= strokeHalfWidth(cmd.stroke.width, 0.5, transform)) return true
      return false
    }
    case 'ellipse': {
      if (cmd.rx <= 0 || cmd.ry <= 0) return false
      const rad = -(cmd.rotationDeg ?? 0) * Math.PI / 180
      const sin = Math.sin(rad)
      const cos = Math.cos(rad)
      const dx = px - cmd.cx
      const dy = py - cmd.cy
      const lx = dx * cos - dy * sin
      const ly = dx * sin + dy * cos
      if (cmd.fill && Math.hypot(lx / cmd.rx, ly / cmd.ry) <= 1) return true
      if (cmd.stroke && cmd.stroke.width > 0) {
        const half = strokeHalfWidth(cmd.stroke.width, 0.5, transform)
        const outer = Math.hypot(lx / (cmd.rx + half), ly / (cmd.ry + half))
        const irx = Math.max(0, cmd.rx - half)
        const iry = Math.max(0, cmd.ry - half)
        const insideInner = irx > 0 && iry > 0 && Math.hypot(lx / irx, ly / iry) < 1
        if (outer <= 1 && !insideInner) return true
      }
      return false
    }
    case 'line': {
      if (cmd.stroke.width <= 0) return false
      const half = strokeHalfWidth(cmd.stroke.width, 1, transform)
      return pointSegmentDistance(px, py, cmd.x1, cmd.y1, cmd.x2, cmd.y2) <= half
    }
    case 'polyline': {
      if (cmd.points.length === 0) return false
      const sub: FlattenedSubpath = {
        points: cmd.points.map(([x, y]) => [x, y]),
        closed: Boolean(cmd.closed || cmd.fill),
      }
      if (cmd.fill && subpathsContainPoint([sub], px, py, cmd.fillRule ?? 'nonzero')) return true
      if (cmd.stroke && cmd.stroke.width > 0) {
        const half = strokeHalfWidth(cmd.stroke.width, 1, transform)
        if (minPolylineDistance(cmd.points, Boolean(cmd.closed), px, py) <= half) return true
      }
      return false
    }
    case 'arc': {
      if (cmd.radius <= 0) return false
      const inner = Math.max(0, Math.min(cmd.innerRadius ?? 0, cmd.radius))
      const sweep = normalizedArcSweepDeg(cmd.startAngleDeg, cmd.endAngleDeg, cmd.counterclockwise)
      const fullCircle = Math.abs(sweep) >= 360 - 1e-9
      const dx = px - cmd.cx
      const dy = py - cmd.cy
      const dist = Math.hypot(dx, dy)
      const angleDeg = Math.atan2(dy, dx) * 180 / Math.PI
      const inAngle = fullCircle || angleInSweep(angleDeg, cmd.startAngleDeg, sweep)
      if (cmd.fill && inAngle && dist >= inner && dist <= cmd.radius) return true
      if (cmd.stroke && cmd.stroke.width > 0) {
        const half = strokeHalfWidth(cmd.stroke.width, 1, transform)
        if (inAngle && Math.abs(dist - cmd.radius) <= half) return true
        if (inner > 0 && inAngle && Math.abs(dist - inner) <= half) return true
        if (!fullCircle && (cmd.fill || inner > 0)) {
          for (const edgeDeg of [cmd.startAngleDeg, cmd.startAngleDeg + sweep]) {
            const rad = edgeDeg * Math.PI / 180
            const c = Math.cos(rad)
            const s = Math.sin(rad)
            if (pointSegmentDistance(px, py, cmd.cx + inner * c, cmd.cy + inner * s, cmd.cx + cmd.radius * c, cmd.cy + cmd.radius * s) <= half)
              return true
          }
        }
        else if (!fullCircle) {
          for (const edgeDeg of [cmd.startAngleDeg, cmd.startAngleDeg + sweep]) {
            const rad = edgeDeg * Math.PI / 180
            if (Math.hypot(px - (cmd.cx + cmd.radius * Math.cos(rad)), py - (cmd.cy + cmd.radius * Math.sin(rad))) <= half)
              return true
          }
        }
      }
      return false
    }
    case 'path': {
      const subpaths = nativeUiCanvasFlattenPath(cmd.commands)
      if (cmd.fill && subpathsContainPoint(subpaths, px, py, cmd.fillRule ?? 'nonzero')) return true
      if (cmd.stroke && cmd.stroke.width > 0) {
        const half = strokeHalfWidth(cmd.stroke.width, 1, transform)
        for (const sub of subpaths) {
          if (minPolylineDistance(sub.points, sub.closed, px, py) <= half) return true
        }
      }
      return false
    }
    default:
      return false
  }
}

export function nativeUiCanvasHitTestLocal(
  canvas: NativeUiSurfaceCanvasProjection,
  contentBox: Rect,
  localX: number,
  localY: number,
): string | undefined {
  interface Candidate {
    hitId: string
    cmd: NativeUiSurfaceDrawCommand
    transform: CanvasMatrix
    clips: ActiveClip[]
  }
  let transform = nativeUiCanvasViewBoxTransform(canvas.viewBox, contentBox)
  const clips: ActiveClip[] = []
  const stack: Array<[CanvasMatrix, number]> = []
  const candidates: Candidate[] = []

  for (const cmd of canvas.commands) {
    switch (cmd.kind) {
      case 'save':
        stack.push([transform, clips.length])
        break
      case 'restore': {
        const prev = stack.pop()
        if (prev) {
          transform = prev[0]
          clips.length = prev[1]
        }
        break
      }
      case 'transform':
        transform = multiplyCanvasMatrix(transform, cmd.matrix)
        break
      case 'clipRect':
        clips.push({ kind: 'rect', transform, x: cmd.x, y: cmd.y, width: cmd.width, height: cmd.height, radius: cmd.radius ?? 0 })
        break
      case 'clipPath':
        clips.push({ kind: 'path', transform, commands: cmd.commands, fillRule: cmd.fillRule ?? 'nonzero' })
        break
      default:
        if ('hitId' in cmd && typeof cmd.hitId === 'string') {
          candidates.push({ hitId: cmd.hitId, cmd, transform, clips: [...clips] })
        }
        break
    }
  }

  for (let i = candidates.length - 1; i >= 0; i--) {
    const candidate = candidates[i]!
    if (!passesClips(candidate.clips, localX, localY)) continue
    const inv = invertCanvasMatrix(candidate.transform)
    if (!inv) continue
    const [px, py] = applyCanvasMatrix(inv, localX, localY)
    if (commandContainsPoint(candidate.cmd, px, py, candidate.transform))
      return candidate.hitId
  }
  return undefined
}

export function nativeUiCanvasHitTest(
  canvas: NativeUiSurfaceCanvasProjection,
  contentBox: Rect,
  stageX: number,
  stageY: number,
): string | undefined {
  const localX = stageX - contentBox.x
  const localY = stageY - contentBox.y
  if (localX < 0 || localY < 0 || localX > contentBox.width || localY > contentBox.height)
    return undefined
  return nativeUiCanvasHitTestLocal(canvas, contentBox, localX, localY)
}

function findWithAncestors(node: Node, id: string, ancestors: Node[]): Node | undefined {
  if (node.id === id) return node
  ancestors.push(node)
  for (const child of node.children ?? []) {
    const found = findWithAncestors(child, id, ancestors)
    if (found) return found
  }
  ancestors.pop()
  return undefined
}

/** Hit-test a stage point against a `Canvas` node by id, accounting for enclosing scroll offsets and content box. */
export function nativeUiSurfaceCanvasHitTest(
  surface: Node | { root?: Node } | undefined,
  id: string,
  stageX: number,
  stageY: number,
): string | undefined {
  const root = !surface ? undefined : 'kind' in surface ? surface : surface.root
  if (!root) return undefined
  const ancestors: Node[] = []
  const node = findWithAncestors(root, id, ancestors)
  if (!node || node.kind !== 'Canvas' || !node.canvas) return undefined
  const [x, y] = pointIn(contentSpace(turnedSpace(stuckFrame(ancestors.reduce(childFrame, ROOT_FRAME), node).space, node), node), stageX, stageY)
  return nativeUiCanvasHitTest(node.canvas, contentBox(node.bounds, node.style), x, y)
}
