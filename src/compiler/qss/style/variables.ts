// CSS Custom Properties (`--*`), `var(--name, fallback)`, and `@tokens` / `@theme`
// `token(name, fallback)` resolution with CSS-compliant cycle detection.
import type { NativeQssAtRule, NativeQssDeclaration, NativeQssDocument } from '../../model/qss.js'
import { findMatchingDelimiter } from '../../shared/source.js'

export function isCustomPropertyName(name: string): boolean {
  return /^--[A-Za-z0-9_-]+$/.test(name)
}

export function hasVariableReference(value: string): boolean {
  return /\b(?:var|token)\s*\(/i.test(value)
}

/** Validate `var(...)` and `token(...)` call syntax in a declaration value. */
export function validateVariableReferences(value: string): string | undefined {
  let index = 0
  while (index < value.length) {
    const rest = value.slice(index)
    const match = /\b(var|token)\s*\(/i.exec(rest)
    if (!match)
      return undefined
    const fnName = match[1].toLowerCase()
    const open = index + match.index + match[0].length - 1
    const close = findMatchingDelimiter(value, open, '(', ')')
    if (close === -1)
      return `Unclosed ${fnName}(...) reference.`
    const inner = value.slice(open + 1, close)
    const parsed = splitVarCall(inner)
    if (!parsed)
      return `${fnName}(...) requires a variable name.`
    if (fnName === 'var' && !isCustomPropertyName(parsed.name))
      return `var(...) custom property name "${parsed.name}" must start with "--".`
    if (fnName === 'token' && !/^(?:--)?[A-Za-z_][\w.-]*$/.test(parsed.name))
      return `token(...) requires a valid token identifier, got "${parsed.name}".`
    if (parsed.fallback !== undefined) {
      const nestedError = validateVariableReferences(parsed.fallback)
      if (nestedError)
        return nestedError
    }
    index = close + 1
  }
  return undefined
}

/** Collect document-level tokens declared in `@tokens { ... }` or `@theme { ... }`. */
export function extractDocumentTokens(documents: readonly NativeQssDocument[]): ReadonlyMap<string, string> {
  const map = new Map<string, string>()
  for (const doc of documents) {
    for (const atRule of doc.atRules) {
      collectAtRuleTokens(atRule, map)
    }
  }
  return map
}

function collectAtRuleTokens(atRule: NativeQssAtRule, target: Map<string, string>): void {
  if (atRule.kind !== 'tokens' && atRule.kind !== 'theme')
    return
  if (atRule.declarations) {
    for (const decl of atRule.declarations) {
      const key = decl.name.startsWith('--') ? decl.name : `--${decl.name}`
      target.set(key, decl.value.trim())
    }
    return
  }
  if (!atRule.body)
    return
  for (const entry of atRule.body.split(';')) {
    const colon = entry.indexOf(':')
    if (colon === -1)
      continue
    const rawName = entry.slice(0, colon).trim()
    const rawValue = entry.slice(colon + 1).trim()
    if (!rawName || !rawValue)
      continue
    const key = rawName.startsWith('--') ? rawName : `--${rawName}`
    target.set(key, rawValue)
  }
}

/**
 * Apply `--*` declarations in cascade order over `inherited` variables and
 * substitute `var(...)` / `token(...)` in regular declarations. Declarations
 * whose `var(...)` is unresolved with no fallback (or cyclic) are omitted per CSS.
 */
export function resolveCustomProperties(
  declarations: readonly NativeQssDeclaration[],
  inherited?: ReadonlyMap<string, string>,
): { declarations: NativeQssDeclaration[], variables: Map<string, string> } {
  const rawVars = new Map<string, string>(inherited)
  const regular: NativeQssDeclaration[] = []
  for (const decl of declarations) {
    if (isCustomPropertyName(decl.name)) {
      rawVars.set(decl.name, decl.value.trim())
    }
    else {
      regular.push(decl)
    }
  }

  // Resolve custom property values lazily with cycle detection.
  const resolvedVars = new Map<string, string | null>()
  const visiting = new Set<string>()
  const lookupVar = (name: string): string | undefined => {
    const normalized = name.startsWith('--') ? name : `--${name}`
    if (resolvedVars.has(normalized))
      return resolvedVars.get(normalized) ?? undefined
    if (visiting.has(normalized)) {
      resolvedVars.set(normalized, null)
      return undefined
    }
    const raw = rawVars.get(normalized)
    if (raw === undefined)
      return undefined
    visiting.add(normalized)
    const substituted = substituteValue(raw, lookupVar)
    visiting.delete(normalized)
    resolvedVars.set(normalized, substituted ?? null)
    return substituted
  }

  const finalVars = new Map<string, string>()
  for (const key of rawVars.keys()) {
    const val = lookupVar(key)
    if (val !== undefined)
      finalVars.set(key, val)
  }

  const substitutedDecls: NativeQssDeclaration[] = []
  for (const decl of regular) {
    if (!hasVariableReference(decl.value)) {
      substitutedDecls.push(decl)
      continue
    }
    const substituted = substituteValue(decl.value, lookupVar)
    if (substituted !== undefined)
      substitutedDecls.push({ ...decl, value: substituted })
  }

  return { declarations: substitutedDecls, variables: finalVars }
}

function substituteValue(
  value: string,
  lookup: (name: string) => string | undefined,
): string | undefined {
  let output = ''
  let cursor = 0
  while (cursor < value.length) {
    const rest = value.slice(cursor)
    const match = /\b(var|token)\s*\(/i.exec(rest)
    if (!match) {
      output += rest
      break
    }
    output += rest.slice(0, match.index)
    const open = cursor + match.index + match[0].length - 1
    const close = findMatchingDelimiter(value, open, '(', ')')
    if (close === -1)
      return undefined
    const parsed = splitVarCall(value.slice(open + 1, close))
    if (!parsed)
      return undefined
    const fnName = match[1].toLowerCase()
    if (fnName === 'var' && !isCustomPropertyName(parsed.name))
      return undefined
    const resolved = lookup(parsed.name)
    if (resolved !== undefined) {
      output += resolved
    }
    else if (parsed.fallback !== undefined) {
      const fb = substituteValue(parsed.fallback, lookup)
      if (fb === undefined)
        return undefined
      output += fb
    }
    else {
      return undefined
    }
    cursor = close + 1
  }
  return output.trim()
}

function splitVarCall(inner: string): { name: string, fallback?: string } | undefined {
  let depth = 0
  let commaIndex = -1
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]
    if (ch === '(') depth += 1
    else if (ch === ')') depth = Math.max(0, depth - 1)
    else if (ch === ',' && depth === 0) {
      commaIndex = i
      break
    }
  }
  if (commaIndex === -1) {
    const name = inner.trim()
    return name ? { name } : undefined
  }
  const name = inner.slice(0, commaIndex).trim()
  if (!name)
    return undefined
  return { name, fallback: inner.slice(commaIndex + 1).trim() }
}
