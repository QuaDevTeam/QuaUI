import type { NativeQssTransformValue } from '../../model/types.js'
import { direction } from '../../shared/space.js'

/** One function of a CSS `transform`. A length is pixels plus a fraction of the box's own size on that axis. */
export type NativeQssTransformFunction
  = | { kind: 'translate', x: NativeQssTranslateAxis, y: NativeQssTranslateAxis }
    | { kind: 'scale', x: number, y: number }
    | { kind: 'rotate', degrees: number }

export interface NativeQssTranslateAxis {
  px: number
  percent?: number
}

/** Pixels, then fractions of the box's width and height. */
type Offset = readonly [number, number, number]

/** Any list of functions as one move, then one rotation, then one scale. */
interface Combined {
  x: Offset
  y: Offset
  degrees?: number
  scaleX: number
  scaleY: number
}

const IDENTITY: Combined = { x: [0, 0, 0], y: [0, 0, 0], scaleX: 1, scaleY: 1 }

function move(t: Combined, x: Offset, y: Offset): Combined {
  const { sin, cos } = direction((t.degrees ?? 0) % 360 * Math.PI / 180)
  const add = (to: Offset, byX: number, byY: number) => to.map((v, i) => v + byX * x[i] + byY * y[i]) as unknown as Offset
  return { ...t, x: add(t.x, cos * t.scaleX, -sin * t.scaleY), y: add(t.y, sin * t.scaleX, cos * t.scaleY) }
}

/**
 * Unequal scales turned by other than a right angle also skew the box, which
 * a surface cannot express. This keeps the closest scale without the skew.
 */
function rotate(t: Combined, degrees: number): Combined {
  const { sin, cos } = direction(degrees % 360 * Math.PI / 180)
  const mix = (a: number, b: number) => a === b ? a : Math.floor((a * cos * cos + b * sin * sin) * 1e9 + 0.5) / 1e9
  return { ...t, degrees: (t.degrees ?? 0) + degrees, scaleX: mix(t.scaleX, t.scaleY), scaleY: mix(t.scaleY, t.scaleX) }
}

function scale(t: Combined, x: number, y: number): Combined {
  return { ...t, scaleX: t.scaleX * x, scaleY: t.scaleY * y }
}

function apply(t: Combined, fn: NativeQssTransformFunction): Combined {
  if (fn.kind === 'rotate') return rotate(t, fn.degrees)
  if (fn.kind === 'scale') return scale(t, fn.x, fn.y)
  return move(t, [fn.x.px, fn.x.percent ?? 0, 0], [fn.y.px, 0, fn.y.percent ?? 0])
}

/** The CSS transform properties, each absent when it is `none`. */
export interface NativeQssTransformParts {
  translate?: Extract<NativeQssTransformFunction, { kind: 'translate' }>
  rotate?: Extract<NativeQssTransformFunction, { kind: 'rotate' }>
  scale?: Extract<NativeQssTransformFunction, { kind: 'scale' }>
  transform?: readonly NativeQssTransformFunction[]
}

/** CSS applies `translate`, `rotate` and `scale`, then the functions of `transform` in the order written. */
export function combineTransform(parts: NativeQssTransformParts): Omit<NativeQssTransformValue, 'originX' | 'originY'> {
  const own = [parts.translate, parts.rotate, parts.scale].filter(fn => fn !== undefined).reduce(apply, IDENTITY)
  const list = (parts.transform ?? []).reduce(apply, IDENTITY)
  const moved = move(own, list.x, list.y)
  const turned = list.degrees === undefined ? moved : rotate(moved, list.degrees)
  const { x, y, degrees, scaleX, scaleY } = scale(turned, list.scaleX, list.scaleY)
  return {
    ...(degrees !== undefined && { rotateDeg: degrees }),
    scaleX,
    scaleY,
    translateX: x[0],
    translateY: y[0],
    ...(x[1] && { translatePercentX: x[1] }),
    ...(y[2] && { translatePercentY: y[2] }),
    ...(x[2] && { translateXByHeight: x[2] }),
    ...(y[1] && { translateYByWidth: y[1] }),
  }
}

/** Whether a `transform` list would skew the box, which is painted without the skew. */
export function transformSkews(functions: readonly NativeQssTransformFunction[]): boolean {
  let t = IDENTITY
  return functions.some((fn) => {
    const skews = fn.kind === 'rotate' && Math.abs(t.scaleX - t.scaleY) > 1e-9 && fn.degrees % 90 !== 0
    t = apply(t, fn)
    return skews
  })
}
