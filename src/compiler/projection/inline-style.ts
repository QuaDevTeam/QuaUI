import type { NativeQssDeclaration, NativeQssInteractivePseudoState, NativeUiDiagnostic } from '../model/types.js'
import { inlineStateProperties } from '../registry/qss.js'
import { validateDeclaration } from '../qss/validation/declaration.js'

const range = { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }
const stateProperties = new Set<string>(inlineStateProperties)

export const interactiveStates = ['hover', 'active', 'focus', 'focus-visible'] as const

function properties(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new TypeError('QuaUI style expects an object of QSS properties')
  return Object.entries(value)
}

function declaration(key: string, value: unknown, state?: string): NativeQssDeclaration {
  const name = key.replace(/[A-Z]/g, ch => '-' + ch.toLowerCase())
  if (state && !stateProperties.has(name))
    throw new TypeError(`QuaUI style :${state} cannot change "${key}"; use a paint property or transform`)
  if (typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value)))
    throw new TypeError(`QuaUI style "${key}" expects a string or finite number`)
  const entry = { name, value: String(value), range, nameRange: range, valueRange: range }
  const diagnostics: NativeUiDiagnostic[] = []
  validateDeclaration(entry, diagnostics, {})
  const error = diagnostics.find(diagnostic => diagnostic.severity === 'error')
  if (error)
    throw new TypeError(`QuaUI style "${key}": ${error.message}`)
  return entry
}

export function readInlineStyle(style: unknown) {
  const base: NativeQssDeclaration[] = []
  const states: Partial<Record<NativeQssInteractivePseudoState | 'disabled', NativeQssDeclaration[]>> = {}
  for (const [key, value] of properties(style)) {
    if (value === undefined) continue
    if (!key.startsWith(':')) {
      base.push(declaration(key, value))
      continue
    }
    const state = key === ':disabled' ? 'disabled' : interactiveStates.find(name => key === ':' + name)
    if (!state)
      throw new TypeError(`Unsupported QuaUI style state "${key}"`)
    states[state] = properties(value).filter(([, v]) => v !== undefined)
      .map(([name, v]) => declaration(name, v, state))
  }
  return { base, states }
}
