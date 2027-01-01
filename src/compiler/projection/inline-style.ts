import type { NativeQssDeclaration, NativeQssInteractivePseudoState, NativeUiDiagnostic } from '../model/types.js'
import { inlineStateProperties } from '../registry/qss.js'
import { keyframeDeclarationError, parseKeyframeOffsets, type KeyframeBlock } from '../qss/style/keyframes.js'
import { parseNativeQssKeyframesName } from '../qss/style/timing.js'
import { validateDeclaration } from '../qss/validation/declaration.js'

const range = { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }
const stateProperties = new Set<string>(inlineStateProperties)

export const interactiveStates = ['hover', 'active', 'focus', 'focus-visible'] as const

function properties(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new TypeError('QuaUI style expects an object of QSS properties')
  return Object.entries(value)
}

const PX_NUMERIC_INLINE_PROPERTIES = new Set([
  'grid-auto-columns',
  'grid-auto-rows',
  'line-height',
])

function declaration(key: string, value: unknown, state?: string): NativeQssDeclaration {
  const isCustom = key.startsWith('--')
  const name = isCustom ? key : key.replace(/[A-Z]/g, ch => '-' + ch.toLowerCase())
  if (state && !isCustom && !stateProperties.has(name))
    throw new TypeError(`QuaUI style :${state} cannot change "${key}"; use a paint property or transform`)
  if (typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value)))
    throw new TypeError(`QuaUI style "${key}" expects a string or finite number`)
  // In JSX inline styles, plain numbers denote logical pixels for length-like properties
  // such as `lineHeight: 18`, whereas string `'1.25'` denotes a CSS unitless multiplier.
  const formatted = typeof value === 'number' && PX_NUMERIC_INLINE_PROPERTIES.has(name)
    ? `${value}px`
    : String(value)
  const entry = { name, value: formatted, range, nameRange: range, valueRange: range }
  const error = validationError(entry)
  if (error !== undefined)
    throw new TypeError(`QuaUI style "${key}": ${error}`)
  return entry
}

// Inline declarations validate with a fixed range and no options, so the
// outcome depends only on the name and value. Lists repeat the same styles on
// every row; remember recent outcomes instead of re-parsing them.
const validated = new Map<string, string | undefined>()
const VALIDATED_LIMIT = 4096

function validationError(entry: NativeQssDeclaration): string | undefined {
  const key = `${entry.name}\u0000${entry.value}`
  if (validated.has(key))
    return validated.get(key)
  const diagnostics: NativeUiDiagnostic[] = []
  validateDeclaration(entry, diagnostics, {})
  const error = diagnostics.find(diagnostic => diagnostic.severity === 'error')?.message
  if (validated.size >= VALIDATED_LIMIT)
    validated.clear()
  validated.set(key, error)
  return error
}

/** `'@keyframes name': { from: { … }, '50%': { … } }` */
function keyframeBlocks(key: string, value: unknown): [string, KeyframeBlock[]] {
  const name = parseNativeQssKeyframesName(key.slice('@keyframes'.length))
  if (name === undefined)
    throw new TypeError(`QuaUI style "${key}" needs a name that is an identifier, such as "@keyframes spin"`)
  return [name, properties(value).filter(([, block]) => block !== undefined).map(([selector, block]) => {
    const offsets = parseKeyframeOffsets(selector)
    if (!offsets)
      throw new TypeError(`QuaUI style "${key}": "${selector}" is not a keyframe; use from, to, or percentages from 0% to 100%`)
    return {
      offsets,
      declarations: properties(block).filter(([, v]) => v !== undefined).map(([property, v]) => {
        const entry = declaration(property, v)
        const error = keyframeDeclarationError(entry)
        if (error)
          throw new TypeError(`QuaUI style "${key}": ${error}`)
        return entry
      }),
    }
  })]
}

export function readInlineStyle(style: unknown) {
  const base: NativeQssDeclaration[] = []
  const keyframes = new Map<string, readonly KeyframeBlock[]>()
  const states: Partial<Record<NativeQssInteractivePseudoState | 'disabled' | 'checked', NativeQssDeclaration[]>> = {}
  for (const [key, value] of properties(style)) {
    if (value === undefined) continue
    if (key.startsWith('@keyframes')) {
      keyframes.set(...keyframeBlocks(key, value))
      continue
    }
    if (!key.startsWith(':')) {
      base.push(declaration(key, value))
      continue
    }
    const state = key === ':disabled' ? 'disabled' : key === ':checked' ? 'checked' : interactiveStates.find(name => key === ':' + name)
    if (!state)
      throw new TypeError(`Unsupported QuaUI style state "${key}"`)
    states[state] = properties(value).filter(([, v]) => v !== undefined)
      .map(([name, v]) => declaration(name, v, state))
  }
  return { base, states, keyframes }
}
