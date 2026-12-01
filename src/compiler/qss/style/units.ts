// CSS Values & Units 4: relative/viewport length resolution and math functions
// (`calc`, `min`, `max`, `clamp`) for QSS compile-time projection.
import type { NativeQssCalcExpr } from '../../model/qss.js'

export const DEFAULT_QSS_ROOT_FONT_SIZE = 24

export interface NativeQssUnitContext {
  fontSize?: number
  parentFontSize?: number
  rootFontSize?: number
  viewport?: { width: number, height: number }
}

export type ResolvedQssLength
  = | { kind: 'px', value: number }
    | { kind: 'percent', value: number }
    | { kind: 'calc', expr: NativeQssCalcExpr }

const MATH_FN_START = /^(?:calc|min|max|clamp)\(/i

export function isMathFunction(value: string): boolean {
  return MATH_FN_START.test(value.trim())
}

/** Evaluate a `NativeQssCalcExpr` once the percentage basis (in logical px) is known. */
export function evaluateCalcLength(expr: NativeQssCalcExpr, basisPx = 0): number {
  switch (expr.kind) {
    case 'px':
      return expr.value
    case 'percent':
      return expr.value * basisPx
    case 'add':
      return evaluateCalcLength(expr.left, basisPx) + evaluateCalcLength(expr.right, basisPx)
    case 'sub':
      return evaluateCalcLength(expr.left, basisPx) - evaluateCalcLength(expr.right, basisPx)
    case 'mul':
      return evaluateCalcLength(expr.expr, basisPx) * expr.factor
    case 'min':
      return Math.min(...expr.args.map(arg => evaluateCalcLength(arg, basisPx)))
    case 'max':
      return Math.max(...expr.args.map(arg => evaluateCalcLength(arg, basisPx)))
    case 'clamp': {
      const min = evaluateCalcLength(expr.min, basisPx)
      const val = evaluateCalcLength(expr.val, basisPx)
      const max = evaluateCalcLength(expr.max, basisPx)
      return Math.max(min, Math.min(val, max))
    }
  }
}

/** True when `expr` contains no percentage terms and can collapse to a plain `px` number. */
export function isPurePxExpr(expr: NativeQssCalcExpr): boolean {
  switch (expr.kind) {
    case 'px':
      return true
    case 'percent':
      return false
    case 'add':
    case 'sub':
      return isPurePxExpr(expr.left) && isPurePxExpr(expr.right)
    case 'mul':
      return isPurePxExpr(expr.expr)
    case 'min':
    case 'max':
      return expr.args.every(isPurePxExpr)
    case 'clamp':
      return isPurePxExpr(expr.min) && isPurePxExpr(expr.val) && isPurePxExpr(expr.max)
  }
}

/**
 * Parse a CSS length or length-percentage value:
 * - plain number (treated as logical px when `allowUnitless` is true)
 * - `<number>(px|rem|em|vw|vh|vmin|vmax|svw|svh|lvw|lvh|dvw|dvh)`
 * - `<number>%` (when `allowPercent` is true)
 * - `calc(...)`, `min(...)`, `max(...)`, `clamp(...)`
 */
export function parseQssLengthOrPercent(
  raw: string,
  options: {
    allowNegative?: boolean
    allowPercent?: boolean
    allowUnitless?: boolean
    context?: NativeQssUnitContext
    emBase?: 'self' | 'parent'
  } = {},
): ResolvedQssLength | undefined {
  const trimmed = raw.trim()
  if (!trimmed)
    return undefined
  const {
    allowNegative = false,
    allowPercent = false,
    allowUnitless = true,
    context,
    emBase = 'self',
  } = options

  if (isMathFunction(trimmed)) {
    const parsed = parseMathExpression(trimmed, { allowPercent, context, emBase })
    if (!parsed || parsed.kind !== 'length')
      return undefined
    if (isPurePxExpr(parsed.expr)) {
      const px = evaluateCalcLength(parsed.expr, 0)
      if (!Number.isFinite(px) || (!allowNegative && px < 0))
        return undefined
      return { kind: 'px', value: px }
    }
    if (parsed.expr.kind === 'percent') {
      if (!allowNegative && parsed.expr.value < 0)
        return undefined
      return { kind: 'percent', value: parsed.expr.value }
    }
    return { kind: 'calc', expr: parsed.expr }
  }

  if (trimmed.endsWith('%')) {
    if (!allowPercent)
      return undefined
    const match = /^(-?(?:\d+(?:\.\d+)?|\.\d+))%$/.exec(trimmed)
    if (!match)
      return undefined
    const pct = Number(match[1])
    if (!Number.isFinite(pct) || (!allowNegative && pct < 0))
      return undefined
    return { kind: 'percent', value: pct / 100 }
  }

  const px = parseScalarLengthPx(trimmed, { allowNegative, allowUnitless, context, emBase })
  return px === undefined ? undefined : { kind: 'px', value: px }
}

/** Parse a CSS length that must resolve immediately to logical pixels (no `%`). */
export function parseQssLengthPx(
  raw: string,
  options: {
    allowNegative?: boolean
    allowUnitless?: boolean
    context?: NativeQssUnitContext
    emBase?: 'self' | 'parent'
  } = {},
): number | undefined {
  const result = parseQssLengthOrPercent(raw, { ...options, allowPercent: false })
  return result?.kind === 'px' ? result.value : undefined
}

/** Parse a CSS `<number>` (including `calc(1 + 1)` / `clamp(0, 0.5, 1)`). */
export function parseQssNumber(raw: string, allowNegative = true): number | undefined {
  const trimmed = raw.trim()
  if (isMathFunction(trimmed)) {
    const parsed = parseMathExpression(trimmed, { allowPercent: false })
    if (!parsed || parsed.kind !== 'number')
      return undefined
    return !Number.isFinite(parsed.value) || (!allowNegative && parsed.value < 0) ? undefined : parsed.value
  }
  if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed))
    return undefined
  const n = Number(trimmed)
  return Number.isFinite(n) && (allowNegative || n >= 0) ? n : undefined
}

/** Parse a CSS `<angle>` (`deg`, `rad`, `turn`, `grad`, or `calc(...)`) in degrees. */
export function parseQssAngleDegrees(raw: string): number | undefined {
  const trimmed = raw.trim()
  if (isMathFunction(trimmed)) {
    const parsed = parseMathExpression(trimmed, { allowPercent: false })
    return parsed?.kind === 'angle' && Number.isFinite(parsed.deg) ? parsed.deg : undefined
  }
  return parseAtomicAngleDeg(trimmed)
}

function parseAtomicAngleDeg(raw: string): number | undefined {
  const match = /^(-?(?:\d+(?:\.\d+)?|\.\d+))(deg|rad|turn|grad)$/i.exec(raw.trim())
  if (!match)
    return undefined
  const amount = Number(match[1])
  if (!Number.isFinite(amount))
    return undefined
  switch (match[2].toLowerCase()) {
    case 'deg':
      return amount
    case 'rad':
      return amount * (180 / Math.PI)
    case 'turn':
      return amount * 360
    case 'grad':
      return amount * 0.9
    default:
      return undefined
  }
}

function parseScalarLengthPx(
  raw: string,
  options: {
    allowNegative: boolean
    allowUnitless: boolean
    context?: NativeQssUnitContext
    emBase: 'self' | 'parent'
  },
): number | undefined {
  const match = /^(-?(?:\d+(?:\.\d+)?|\.\d+))([a-z]+)?$/i.exec(raw)
  if (!match)
    return undefined
  const amount = Number(match[1])
  if (!Number.isFinite(amount) || (!options.allowNegative && amount < 0))
    return undefined
  const unit = match[2]?.toLowerCase()
  if (!unit) {
    // CSS allows unitless `0` anywhere a `<length>` is expected; other unitless
    // numbers are allowed in QSS logical-pixel properties when `allowUnitless` is true.
    return amount === 0 || options.allowUnitless ? amount : undefined
  }
  const factor = unitFactorPx(unit, options.context, options.emBase)
  if (factor === undefined)
    return undefined
  return amount * factor
}

function unitFactorPx(
  unit: string,
  context: NativeQssUnitContext | undefined,
  emBase: 'self' | 'parent',
): number | undefined {
  const rootFont = context?.rootFontSize ?? DEFAULT_QSS_ROOT_FONT_SIZE
  const selfFont = (emBase === 'parent' ? context?.parentFontSize : context?.fontSize)
    ?? context?.parentFontSize
    ?? rootFont
  const vw = (context?.viewport?.width ?? 0) / 100
  const vh = (context?.viewport?.height ?? 0) / 100
  switch (unit) {
    case 'px':
      return 1
    case 'rem':
      return rootFont
    case 'em':
      return selfFont
    case 'vw':
    case 'svw':
    case 'lvw':
    case 'dvw':
      return vw
    case 'vh':
    case 'svh':
    case 'lvh':
    case 'dvh':
      return vh
    case 'vmin':
      return Math.min(vw, vh)
    case 'vmax':
      return Math.max(vw, vh)
    default:
      return undefined
  }
}

// ─── CSS Math Expression Parser (`calc`, `min`, `max`, `clamp`) ───────────────

type MathValue
  = | { kind: 'number', value: number }
    | { kind: 'angle', deg: number }
    | { kind: 'length', expr: NativeQssCalcExpr }

interface MathOptions {
  allowPercent: boolean
  context?: NativeQssUnitContext
  emBase?: 'self' | 'parent'
}

type MathToken
  = | { type: 'op', value: '+' | '-' | '*' | '/' | ',' | '(' | ')' }
    | { type: 'fn', name: 'calc' | 'min' | 'max' | 'clamp' }
    | { type: 'atom', raw: string }

function tokenizeMath(source: string): MathToken[] | undefined {
  const tokens: MathToken[] = []
  let i = 0
  while (i < source.length) {
    if (/\s/.test(source[i])) {
      i += 1
      continue
    }
    const ch = source[i]
    if (ch === '*' || ch === '/' || ch === ',' || ch === '(' || ch === ')') {
      tokens.push({ type: 'op', value: ch })
      i += 1
      continue
    }
    // In CSS math, `+` and `-` are binary operators when surrounded by spaces
    // (or after `)`), and part of a signed number when immediately followed by
    // a digit/dot at expression start or after an operator / `(` / `,`.
    if (ch === '+' || ch === '-') {
      const prev = tokens.at(-1)
      const isUnaryStart = !prev || (prev.type === 'op' && prev.value !== ')')
      const nextHasDigit = /^[+-]?(?:\d|\.\d)/.test(source.slice(i))
      if (!isUnaryStart) {
        // Binary `+` / `-` in CSS calc() requires whitespace on both sides.
        const hadSpaceBefore = i > 0 && /\s/.test(source[i - 1])
        const hasSpaceAfter = i + 1 < source.length && /\s/.test(source[i + 1])
        if (!hadSpaceBefore || !hasSpaceAfter)
          return undefined
        tokens.push({ type: 'op', value: ch })
        i += 1
        continue
      }
      if (!nextHasDigit) {
        // Unary `+(...)` or `-(...)`
        tokens.push({ type: 'op', value: ch })
        i += 1
        continue
      }
    }
    const fnMatch = /^(calc|min|max|clamp)\(/i.exec(source.slice(i))
    if (fnMatch) {
      tokens.push({ type: 'fn', name: fnMatch[1].toLowerCase() as 'calc' | 'min' | 'max' | 'clamp' })
      tokens.push({ type: 'op', value: '(' })
      i += fnMatch[0].length
      continue
    }
    const atomMatch = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:%|[a-z]+)?/i.exec(source.slice(i))
    if (!atomMatch)
      return undefined
    tokens.push({ type: 'atom', raw: atomMatch[0] })
    i += atomMatch[0].length
  }
  return tokens
}

function parseMathExpression(source: string, options: MathOptions): MathValue | undefined {
  const tokens = tokenizeMath(source)
  if (!tokens || tokens.length === 0)
    return undefined
  let pos = 0

  const peek = () => tokens[pos]
  const consume = () => tokens[pos++]
  const isOp = (v: string): boolean => {
    const t = tokens[pos]
    return t !== undefined && t.type === 'op' && t.value === v
  }

  function parseSum(): MathValue | undefined {
    let left = parseProduct()
    if (!left)
      return undefined
    while (isOp('+') || isOp('-')) {
      const op = (consume() as { type: 'op', value: '+' | '-' }).value
      const right = parseProduct()
      if (!right)
        return undefined
      left = combineAddSub(op, left, right)
      if (!left)
        return undefined
    }
    return left
  }

  function parseProduct(): MathValue | undefined {
    let left = parsePrimary()
    if (!left)
      return undefined
    while (isOp('*') || isOp('/')) {
      const op = (consume() as { type: 'op', value: '*' | '/' }).value
      const right = parsePrimary()
      if (!right)
        return undefined
      left = combineMulDiv(op, left, right)
      if (!left)
        return undefined
    }
    return left
  }

  function parsePrimary(): MathValue | undefined {
    const tok = peek()
    if (!tok)
      return undefined
    if (tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
      consume()
      const inner = parsePrimary()
      if (!inner)
        return undefined
      return tok.value === '-' ? negateValue(inner) : inner
    }
    if (tok.type === 'fn') {
      const fnName = tok.name
      consume()
      if (!isOp('('))
        return undefined
      consume()
      const args: MathValue[] = []
      const first = parseSum()
      if (!first)
        return undefined
      args.push(first)
      while (isOp(',')) {
        consume()
        const next = parseSum()
        if (!next)
          return undefined
        args.push(next)
      }
      if (!isOp(')'))
        return undefined
      consume()
      return evaluateMathFunction(fnName, args)
    }
    if (tok.type === 'op' && tok.value === '(') {
      consume()
      const inner = parseSum()
      if (!inner || !isOp(')'))
        return undefined
      consume()
      return inner
    }
    if (tok.type === 'atom') {
      consume()
      return parseMathAtom(tok.raw, options)
    }
    return undefined
  }

  const result = parseSum()
  return pos === tokens.length ? result : undefined
}

function parseMathAtom(raw: string, options: MathOptions): MathValue | undefined {
  if (raw.endsWith('%')) {
    if (!options.allowPercent)
      return undefined
    const n = Number(raw.slice(0, -1))
    return Number.isFinite(n) ? { kind: 'length', expr: { kind: 'percent', value: n / 100 } } : undefined
  }
  const angle = parseAtomicAngleDeg(raw)
  if (angle !== undefined)
    return { kind: 'angle', deg: angle }
  if (/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw)) {
    const n = Number(raw)
    return Number.isFinite(n) ? { kind: 'number', value: n } : undefined
  }
  const px = parseScalarLengthPx(raw, {
    allowNegative: true,
    allowUnitless: false,
    context: options.context,
    emBase: options.emBase ?? 'self',
  })
  return px === undefined ? undefined : { kind: 'length', expr: { kind: 'px', value: px } }
}

function negateValue(v: MathValue): MathValue {
  switch (v.kind) {
    case 'number':
      return { kind: 'number', value: -v.value }
    case 'angle':
      return { kind: 'angle', deg: -v.deg }
    case 'length':
      return { kind: 'length', expr: scaleExpr(v.expr, -1) }
  }
}

function scaleExpr(expr: NativeQssCalcExpr, factor: number): NativeQssCalcExpr {
  if (expr.kind === 'px')
    return { kind: 'px', value: expr.value * factor }
  if (expr.kind === 'percent')
    return { kind: 'percent', value: expr.value * factor }
  return { kind: 'mul', expr, factor }
}

/** Note: in CSS `calc(0 + 10px)`, a literal zero number `0` is NOT a `<length>` in `+`/`-`, except `0` px. Strict CSS type checking! */
function combineAddSub(op: '+' | '-', left: MathValue, right: MathValue): MathValue | undefined {
  if (left.kind !== right.kind)
    return undefined
  const sign = op === '+' ? 1 : -1
  switch (left.kind) {
    case 'number':
      return { kind: 'number', value: left.value + sign * (right as { kind: 'number', value: number }).value }
    case 'angle':
      return { kind: 'angle', deg: left.deg + sign * (right as { kind: 'angle', deg: number }).deg }
    case 'length': {
      const r = (right as { kind: 'length', expr: NativeQssCalcExpr }).expr
      if (left.expr.kind === 'px' && r.kind === 'px')
        return { kind: 'length', expr: { kind: 'px', value: left.expr.value + sign * r.value } }
      if (left.expr.kind === 'percent' && r.kind === 'percent')
        return { kind: 'length', expr: { kind: 'percent', value: left.expr.value + sign * r.value } }
      return { kind: 'length', expr: { kind: op === '+' ? 'add' : 'sub', left: left.expr, right: r } }
    }
  }
}

function combineMulDiv(op: '*' | '/', left: MathValue, right: MathValue): MathValue | undefined {
  if (op === '/') {
    if (right.kind !== 'number' || right.value === 0)
      return undefined
    const factor = 1 / right.value
    if (left.kind === 'number')
      return { kind: 'number', value: left.value * factor }
    if (left.kind === 'angle')
      return { kind: 'angle', deg: left.deg * factor }
    return { kind: 'length', expr: scaleExpr(left.expr, factor) }
  }
  if (left.kind === 'number' && right.kind === 'number')
    return { kind: 'number', value: left.value * right.value }
  if (left.kind === 'number' && right.kind !== 'number')
    return scaleNonNumber(right, left.value)
  if (right.kind === 'number' && left.kind !== 'number')
    return scaleNonNumber(left, right.value)
  return undefined
}

function scaleNonNumber(v: Exclude<MathValue, { kind: 'number' }>, factor: number): MathValue {
  if (v.kind === 'angle')
    return { kind: 'angle', deg: v.deg * factor }
  return { kind: 'length', expr: scaleExpr(v.expr, factor) }
}

function asLengthArg(v: MathValue): NativeQssCalcExpr | undefined {
  if (v.kind === 'length')
    return v.expr
  // CSS allows unitless `0` inside min(0, 20px) / clamp(0, 50%, 100px).
  if (v.kind === 'number' && v.value === 0)
    return { kind: 'px', value: 0 }
  return undefined
}

function evaluateMathFunction(name: 'calc' | 'min' | 'max' | 'clamp', args: MathValue[]): MathValue | undefined {
  if (name === 'calc')
    return args.length === 1 ? args[0] : undefined

  if (name === 'clamp' && args.length !== 3)
    return undefined
  if ((name === 'min' || name === 'max') && args.length < 1)
    return undefined

  if (args.every(a => a.kind === 'number')) {
    const nums = args.map(a => (a as { kind: 'number', value: number }).value)
    if (name === 'min') return { kind: 'number', value: Math.min(...nums) }
    if (name === 'max') return { kind: 'number', value: Math.max(...nums) }
    return { kind: 'number', value: Math.max(nums[0], Math.min(nums[1], nums[2])) }
  }

  if (args.every(a => a.kind === 'angle')) {
    const degs = args.map(a => (a as { kind: 'angle', deg: number }).deg)
    if (name === 'min') return { kind: 'angle', deg: Math.min(...degs) }
    if (name === 'max') return { kind: 'angle', deg: Math.max(...degs) }
    return { kind: 'angle', deg: Math.max(degs[0], Math.min(degs[1], degs[2])) }
  }

  const lengths = args.map(asLengthArg)
  if (lengths.includes(undefined))
    return undefined
  const exprs = lengths as NativeQssCalcExpr[]
  if (exprs.every(isPurePxExpr)) {
    const pxs = exprs.map(e => evaluateCalcLength(e, 0))
    const v = name === 'min' ? Math.min(...pxs) : name === 'max' ? Math.max(...pxs) : Math.max(pxs[0], Math.min(pxs[1], pxs[2]))
    return { kind: 'length', expr: { kind: 'px', value: v } }
  }
  if (name === 'clamp')
    return { kind: 'length', expr: { kind: 'clamp', min: exprs[0], val: exprs[1], max: exprs[2] } }
  return { kind: 'length', expr: { kind: name, args: exprs } }
}
