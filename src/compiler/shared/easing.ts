import type { NativeQssTransitionEasing as Easing } from '../model/qss.js'

/** `cubic-bezier` control points, steps, or undefined for `linear`. */
export type Curve = readonly [number, number, number, number] | { steps: number, position: string } | undefined

const CURVES: Record<string, Curve> = {
  'linear': undefined,
  'ease': [0.25, 0.1, 0.25, 1],
  'ease-in': [0.42, 0, 1, 1],
  'ease-out': [0, 0, 0.58, 1],
  'ease-in-out': [0.42, 0, 0.58, 1],
}

export function curveOf(easing: Easing): Curve {
  if (Object.hasOwn(CURVES, easing)) return CURVES[easing]
  const parts = easing.slice(easing.indexOf('(') + 1, -1).split(',')
  if (easing.startsWith('steps')) return { steps: Number(parts[0]), position: parts[1]?.trim() ?? 'end' }
  const points = parts.map(Number)
  return [points[0], points[1], points[2], points[3]]
}

/** The output of a CSS timing function for an input progress in `0..=1`. */
export function easeTransition(easing: Easing, progress: number): number {
  return solve(curveOf(easing), progress)
}

export function solve(curve: Curve, x: number): number {
  if (curve && 'steps' in curve) {
    const { steps, position } = curve
    const first = position === 'start' || position === 'jump-both' ? 1 : 0
    const jumps = position === 'jump-none' ? steps - 1 : position === 'jump-both' ? steps + 1 : steps
    return Math.min(jumps, Math.max(0, Math.floor(x * steps) + first)) / jumps
  }
  if (x <= 0) return 0
  if (x >= 1) return 1
  if (!curve) return x
  const [x1, y1, x2, y2] = curve
  const at = (a: number, b: number, t: number) => ((1 - 3 * b + 3 * a) * t + 3 * b - 6 * a) * t * t + 3 * a * t
  // x is monotonic because its control points lie in the unit interval.
  let low = 0, high = 1
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2
    if (at(x1, x2, middle) < x) low = middle
    else high = middle
  }
  return at(y1, y2, (low + high) / 2)
}
