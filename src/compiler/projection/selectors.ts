import type {
  NativeQssDeclaration,
  NativeQssDocument,
  NativeQssInteractivePseudoState,
  NativeQssResolvedNodeStyle,
  NativeQssRule,
  NativeQuiAstNode,
  NativeUiDiagnostic,
} from '../model/types.js'
import { keyframesFromAtRule, resolveAnimations, type KeyframesByName } from '../qss/style/keyframes.js'
import { resolveNativeQssDeclarations } from '../qss/style/resolve.js'
import { DEFAULT_QSS_ROOT_FONT_SIZE, parseQssLengthPx } from '../qss/style/units.js'
import { extractDocumentTokens, resolveCustomProperties } from '../qss/style/variables.js'
import { validateDeclaration } from '../qss/validation/declaration.js'
import { splitTopLevel } from '../shared/source.js'
import { interactiveStates, readInlineStyle } from './inline-style.js'
import { propString } from './props.js'

export interface NativeQuiPartOwner {
  component: string
  parts: Readonly<Record<string, string>>
}

export interface NativeQuiProjectionStyleContext {
  ancestors: readonly NativeQuiAstNode[]
  node: NativeQuiAstNode
  disabled?: boolean
  /** A checked Checkbox or Radio. Like `:disabled`, `:checked` resolves into the base style. */
  checked?: boolean
  indeterminate?: boolean
  selected?: boolean
  open?: boolean
  partOwners?: readonly NativeQuiPartOwner[]
  viewport?: { width: number, height: number }
  parentFontSize?: number
  rootFontSize?: number
  variables?: ReadonlyMap<string, string>
}

type StaticPseudoClass = 'checked' | 'disabled' | 'enabled' | 'indeterminate' | 'open' | 'root' | 'selected'

interface AttributeMatcher {
  caseInsensitive: boolean
  name: string
  operator?: '=' | '~=' | '|=' | '^=' | '$=' | '*='
  value?: string
}

interface SelectorSegment {
  attributes: AttributeMatcher[]
  classes: string[]
  component?: string
  id?: string
  part?: string
  pseudos: StaticPseudoClass[]
}

interface SelectorChain {
  direct: boolean[]
  interactivePseudo?: NativeQssInteractivePseudoState
  segments: SelectorSegment[]
  specificity: number
}

interface MatchedRule {
  order: number
  rule: NativeQssRule
  specificity: number
}

export interface ProjectionStylesheet {
  /** The last rule of a name applies, as in CSS. */
  keyframes: KeyframesByName
  tokens: ReadonlyMap<string, string>
  selectors: (MatchedRule & { chain: SelectorChain })[]
}

/** Parse and order the selectors once per projection. Media queries still
 * resolve against the current root's font size and viewport. */
export function prepareStylesheet(documents: readonly NativeQssDocument[]): ProjectionStylesheet {
  const selectors: ProjectionStylesheet['selectors'] = []
  for (const [order, rule] of documents.flatMap(doc => doc.rules).entries()) {
    if (rule.supports !== undefined && !matchesSupportsPrelude(rule.supports))
      continue
    for (const { text } of splitTopLevel(rule.selector, ',')) {
      const chain = parseSelectorChain(text.trim())
      if (chain)
        selectors.push({ rule, chain, order, specificity: chain.specificity })
    }
  }
  return {
    keyframes: new Map(documents.flatMap(doc => doc.atRules).flatMap(rule => [keyframesFromAtRule(rule)].filter(entry => entry !== undefined))),
    tokens: extractDocumentTokens(documents),
    selectors: selectors.sort(compareMatchedRules),
  }
}

const STATIC_PSEUDOS = new Set<StaticPseudoClass>([
  'checked', 'disabled', 'enabled', 'indeterminate', 'open', 'root', 'selected',
])

const INTERACTIVE_PSEUDOS = new Set<NativeQssInteractivePseudoState>([
  'hover', 'active', 'focus', 'focus-visible',
])

export function resolveStyleForNodeWithCascade(
  context: NativeQuiProjectionStyleContext,
  sheet: ProjectionStylesheet,
  style?: unknown,
): {
  resolved: NativeQssResolvedNodeStyle
  variables: Map<string, string>
  effectiveFontSize: number
  /** The number of a unitless `line-height`, which spans multiply by their own font size. */
  lineHeightRatio?: number
} {
  const docTokens = sheet.tokens
  const inheritedVars = context.variables
    ? (docTokens.size > 0 ? new Map([...docTokens, ...context.variables]) : context.variables)
    : docTokens

  const matches: Partial<Record<NativeQssInteractivePseudoState | 'base', MatchedRule[]>> = {}
  for (const selector of sheet.selectors) {
    const state = selector.chain.interactivePseudo
    if ((state && context.disabled) || !matchesSelectorChain(context, selector.chain))
      continue
    const { media } = selector.rule
    if (media !== undefined && !matchesMediaPrelude(media, context.viewport, context.rootFontSize))
      continue
    const group = matches[state ?? 'base'] ??= []
    group.push(selector)
  }
  const baseMatched = matches.base ?? []
  const inline = style === undefined ? undefined : readInlineStyle(style)
  const baseDecls = baseMatched
    .flatMap(item => item.rule.declarations)
    .concat(
      inline ? inline.base : [],
      inline && context.checked ? inline.states.checked ?? [] : [],
      inline && context.disabled ? inline.states.disabled ?? [] : [],
    )

  const { declarations: resolvedBaseDecls, variables } = resolveCustomProperties(baseDecls, inheritedVars)
  const unitOptions = {
    isRoot: context.ancestors.length === 0,
    parentFontSize: context.parentFontSize,
    rootFontSize: context.rootFontSize,
    viewport: context.viewport,
  }
  const resolved = resolveNativeQssDeclarations(resolvedBaseDecls, unitOptions)
  const rest = resolved.layout?.transform
  const keyframes = inline?.keyframes.size ? new Map([...sheet.keyframes, ...inline.keyframes]) : sheet.keyframes
  const animate = ({ animationTimings = [] }: NativeQssResolvedNodeStyle, declarations: readonly NativeQssDeclaration[], own: ReadonlyMap<string, string>) =>
    resolveAnimations(animationTimings, keyframes, { declarations, options: unitOptions, variables: own, rest })
  const animations = animate(resolved, resolvedBaseDecls, variables)
  if (animations.length)
    resolved.animations = animations
  const effectiveFontSize = resolved.style.fontSize
    ?? context.parentFontSize
    ?? context.rootFontSize
    ?? DEFAULT_QSS_ROOT_FONT_SIZE

  for (const state of context.disabled ? [] : interactiveStates) {
    if (!matches[state] && !inline?.states[state]?.length)
      continue
    // A pressed node is also hovered, and visible focus is focus.
    const implied = state === 'active' ? 'hover' : state === 'focus-visible' ? 'focus' : undefined
    const stateMatched = [...(implied && matches[implied]) ?? [], ...matches[state] ?? []]
    const overrides = [...(implied && inline?.states[implied]) ?? [], ...inline?.states[state] ?? []]
    const inlineBase = inline ? inline.base.concat(context.checked ? inline.states.checked ?? [] : []) : []
    const stateRules = stateMatched.length ? [...baseMatched, ...stateMatched].sort(compareMatchedRules) : baseMatched
    const rawStateDecls = stateRules
      .flatMap(item => item.rule.declarations)
      .concat(inlineBase, overrides)
    const { declarations: subStateDecls, variables: stateVariables } = resolveCustomProperties(rawStateDecls, inheritedVars)
    const stateResolved = resolveNativeQssDeclarations(subStateDecls, unitOptions)
    const stateAnimations = animate(stateResolved, subStateDecls, stateVariables)
    resolved.stateStyles ||= {}
    // A state's style is laid over the base, so undo a transform it does not have.
    if (resolved.style.scale)
      stateResolved.style.scale ??= { x: 1, y: 1 }
    if (resolved.style.transformOrigin)
      stateResolved.style.transformOrigin ??= { x: 0.5, y: 0.5 }
    if (resolved.style.rotateDeg)
      stateResolved.style.rotateDeg ??= 0
    resolved.stateStyles[state] = {
      ...(JSON.stringify(stateAnimations) !== JSON.stringify(animations) ? { animations: stateAnimations } : {}),
      style: stateResolved.style,
      ...(stateResolved.layout?.transform
        ? { layout: { transform: stateResolved.layout.transform } }
        : {}),
    }
  }

  const lineHeight = resolved.style.lineHeight === undefined ? undefined : resolvedBaseDecls.filter(({ name }) => name === 'line-height').at(-1)?.value.trim()
  const lineHeightRatio = lineHeight && /^\+?(?:\d+(?:\.\d*)?|\.\d+)$/.test(lineHeight) ? Number(lineHeight) : undefined

  return { resolved, variables, effectiveFontSize, lineHeightRatio }
}

export function resolveStyleForNode(
  context: NativeQuiProjectionStyleContext,
  sheet: ProjectionStylesheet,
  style?: unknown,
): NativeQssResolvedNodeStyle {
  return resolveStyleForNodeWithCascade(context, sheet, style).resolved
}

function unwrapBalancedParens(raw: string): string {
  let text = raw.trim()
  while (text.startsWith('(') && text.endsWith(')')) {
    let depth = 0
    let wrapsAll = true
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '(')
        depth++
      else if (text[i] === ')')
        depth--
      if (depth === 0 && i < text.length - 1) {
        wrapsAll = false
        break
      }
    }
    if (!wrapsAll)
      break
    text = text.slice(1, -1).trim()
  }
  return text
}

const SUPPORTS_EMPTY_RANGE = { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }

function matchesSupportsPrelude(prelude: string): boolean {
  const inner = unwrapBalancedParens(prelude)
  if (/^(?:renderer\((?:wgpu|preview)\)|native-feature\((?:video|audio-levels|filters|blend-modes|virtualization|focus-navigation)\))$/i.test(inner))
    return true
  const colon = inner.indexOf(':')
  if (colon > 0) {
    const name = inner.slice(0, colon).trim().toLowerCase()
    const value = inner.slice(colon + 1).trim()
    if (!name || !value)
      return false
    const diagnostics: NativeUiDiagnostic[] = []
    validateDeclaration({
      name,
      value,
      range: SUPPORTS_EMPTY_RANGE,
      nameRange: SUPPORTS_EMPTY_RANGE,
      valueRange: SUPPORTS_EMPTY_RANGE,
    }, diagnostics, {})
    return diagnostics.every(d => d.severity !== 'error')
  }
  return false
}

function matchesMediaPrelude(
  prelude: string,
  viewport: { width: number, height: number } | undefined,
  rootFontSize?: number,
): boolean {
  const branches = prelude.split(',').map(b => b.trim()).filter(Boolean)
  if (branches.length === 0)
    return false
  return branches.some((branch) => {
    const stripped = branch.replace(/^(?:only\s+)?(?:screen|all)\s+and\s+/i, '').trim()
    if (/^(?:only\s+)?(?:screen|all)$/i.test(stripped))
      return true
    if (!viewport)
      return false
    const clauses = stripped.split(/\s+and\s+/i).map(c => c.trim()).filter(Boolean)
    return clauses.length > 0 && clauses.every(clause => matchesMediaClause(clause, viewport, rootFontSize))
  })
}

function matchesMediaClause(
  clause: string,
  viewport: { width: number, height: number },
  rootFontSize?: number,
): boolean {
  const inner = clause.replace(/^\(\s*|\s*\)$/g, '').trim()
  const colon = inner.indexOf(':')
  if (colon === -1)
    return false
  const feature = inner.slice(0, colon).trim().toLowerCase()
  const rawVal = inner.slice(colon + 1).trim().toLowerCase()
  if (feature === 'orientation') {
    return rawVal === 'landscape'
      ? viewport.width >= viewport.height
      : rawVal === 'portrait'
        ? viewport.height > viewport.width
        : false
  }
  const px = parseQssLengthPx(rawVal, {
    allowNegative: false,
    allowUnitless: false,
    context: { rootFontSize: rootFontSize ?? DEFAULT_QSS_ROOT_FONT_SIZE, viewport },
  })
  if (px === undefined)
    return false
  switch (feature) {
    case 'min-width': return viewport.width >= px
    case 'max-width': return viewport.width <= px
    case 'min-height': return viewport.height >= px
    case 'max-height': return viewport.height <= px
    default: return false
  }
}

function compareMatchedRules(left: MatchedRule, right: MatchedRule): number {
  return left.specificity - right.specificity || left.order - right.order
}

function parseSelectorChain(selector: string): SelectorChain | undefined {
  if (selector === '*') {
    return {
      segments: [{ classes: [], attributes: [], pseudos: [] }],
      direct: [],
      specificity: 0,
    }
  }
  if (!selector)
    return undefined

  const rawParts = tokenizeSelectorCombinators(selector)
  if (!rawParts || rawParts.length === 0 || rawParts.includes('*'))
    return undefined

  const segments: SelectorSegment[] = []
  const direct: boolean[] = []
  let nextDirect = false
  let interactivePseudo: NativeQssInteractivePseudoState | undefined

  for (let i = 0; i < rawParts.length; i++) {
    const part = rawParts[i]
    if (part === '>') {
      if (segments.length === 0 || nextDirect)
        return undefined
      nextDirect = true
      continue
    }
    const isLast = i === rawParts.length - 1
    const parsed = parseSelectorSegment(part, isLast)
    if (!parsed)
      return undefined
    if (parsed.interactivePseudo) {
      if (!isLast)
        return undefined
      interactivePseudo = parsed.interactivePseudo
    }
    segments.push(parsed.segment)
    if (segments.length > 1)
      direct.push(nextDirect)
    nextDirect = false
  }

  return segments.length > 0 && !nextDirect
    ? {
        segments,
        direct,
        interactivePseudo,
        specificity: selectorSpecificity(segments) + (interactivePseudo ? 10 : 0),
      }
    : undefined
}

function tokenizeSelectorCombinators(selector: string): string[] | undefined {
  const tokens: string[] = []
  let current = ''
  let bracketDepth = 0
  let parenDepth = 0
  let quote: '"' | '\'' | undefined
  for (const ch of selector.trim()) {
    if (quote) {
      current += ch
      if (ch === quote)
        quote = undefined
      continue
    }
    if (ch === '"' || ch === '\'') {
      quote = ch
      current += ch
      continue
    }
    if (ch === '[') {
      bracketDepth += 1
      current += ch
      continue
    }
    if (ch === ']') {
      bracketDepth -= 1
      if (bracketDepth < 0)
        return undefined
      current += ch
      continue
    }
    if (ch === '(') {
      parenDepth += 1
      current += ch
      continue
    }
    if (ch === ')') {
      parenDepth -= 1
      if (parenDepth < 0)
        return undefined
      current += ch
      continue
    }
    if (bracketDepth === 0 && parenDepth === 0) {
      if (ch === '>') {
        if (current.trim()) {
          tokens.push(current.trim())
          current = ''
        }
        tokens.push('>')
        continue
      }
      if (/\s/.test(ch)) {
        if (current.trim()) {
          tokens.push(current.trim())
          current = ''
        }
        continue
      }
    }
    current += ch
  }
  if (quote || bracketDepth !== 0 || parenDepth !== 0)
    return undefined
  if (current.trim())
    tokens.push(current.trim())
  return tokens
}

function parseSelectorSegment(
  source: string,
  allowInteractive: boolean,
): { segment: SelectorSegment, interactivePseudo?: NativeQssInteractivePseudoState } | undefined {
  const componentMatch = /^(?:[A-Z]\w*|audio|video|image|img)/.exec(source)
  let cursor = componentMatch?.[0].length ?? 0
  const segment: SelectorSegment = { classes: [], attributes: [], pseudos: [] }
  let interactivePseudo: NativeQssInteractivePseudoState | undefined

  if (componentMatch) {
    const comp = componentMatch[0]
    segment.component = ({ img: 'Image', image: 'Image', video: 'Video', audio: 'Audio' } as Record<string, string>)[comp] ?? comp
  }

  while (cursor < source.length) {
    const rest = source.slice(cursor)
    if (rest.startsWith('::part(')) {
      const partMatch = /^::part\(\s*([A-Za-z_][\w-]*)\s*\)/.exec(rest)
      if (!partMatch || segment.part)
        return undefined
      segment.part = partMatch[1]
      cursor += partMatch[0].length
      continue
    }
    if (rest.startsWith('::'))
      return undefined
    if (rest.startsWith(':')) {
      const pseudoMatch = /^:([a-z-]+)/i.exec(rest)
      if (!pseudoMatch)
        return undefined
      const pseudo = pseudoMatch[1].toLowerCase()
      if (INTERACTIVE_PSEUDOS.has(pseudo as NativeQssInteractivePseudoState)) {
        if (!allowInteractive || interactivePseudo)
          return undefined
        interactivePseudo = pseudo as NativeQssInteractivePseudoState
      }
      else if (STATIC_PSEUDOS.has(pseudo as StaticPseudoClass)) {
        segment.pseudos.push(pseudo as StaticPseudoClass)
      }
      else {
        return undefined
      }
      cursor += pseudoMatch[0].length
      continue
    }
    if (rest.startsWith('[')) {
      const close = rest.indexOf(']')
      if (close === -1)
        return undefined
      const attr = parseAttributeMatcher(rest.slice(1, close))
      if (!attr)
        return undefined
      segment.attributes.push(attr)
      cursor += close + 1
      continue
    }
    const prefix = rest[0]
    const ident = /^[-_A-Z][\w-]*/i.exec(rest.slice(1))
    if (!ident)
      return undefined
    if (prefix === '.') {
      segment.classes.push(ident[0])
    }
    else if (prefix === '#') {
      if (segment.id)
        return undefined
      segment.id = ident[0]
    }
    else {
      return undefined
    }
    cursor += ident[0].length + 1
  }

  const nonEmpty = Boolean(
    segment.component
    || segment.id
    || segment.classes.length > 0
    || segment.attributes.length > 0
    || segment.pseudos.length > 0
    || segment.part
    || interactivePseudo,
  )
  return nonEmpty ? { segment, interactivePseudo } : undefined
}

function parseAttributeMatcher(inner: string): AttributeMatcher | undefined {
  const trimmed = inner.trim()
  const match = /^([A-Za-z_][\w-]*)(?:\s*(=|~=\||\|=|\^=|\$=|\*=|~=)\s*(?:"([^"]*)"|'([^']*)'|([\w-]+))(?:\s+([is]))?)?$/i.exec(trimmed)
  if (!match)
    return undefined
  const name = match[1]
  const operator = match[2] as AttributeMatcher['operator']
  if (!operator)
    return { name, caseInsensitive: false }
  const value = match[3] ?? match[4] ?? match[5] ?? ''
  const flag = match[6]?.toLowerCase()
  return { name, operator, value, caseInsensitive: flag === 'i' }
}

function selectorSpecificity(segments: readonly SelectorSegment[]): number {
  return segments.reduce((total, segment) => {
    const id = segment.id ? 100 : 0
    const classesAndAttrs = (segment.classes.length + segment.attributes.length + segment.pseudos.length) * 10
    const typeAndPart = (segment.component ? 1 : 0) + (segment.part ? 1 : 0)
    return total + id + classesAndAttrs + typeAndPart
  }, 0)
}

function matchesSelectorChain(context: NativeQuiProjectionStyleContext, chain: SelectorChain): boolean {
  const last = chain.segments[chain.segments.length - 1]

  if (last.part) {
    const hostAnchorIndex = matchPartTarget(context, last)
    if (hostAnchorIndex === undefined)
      return false
    return matchAncestorSegments(context, chain, chain.segments.length - 2, hostAnchorIndex - 1)
  }

  if (!matchesNodeSegment(context.node, last, context, true))
    return false
  return matchAncestorSegments(context, chain, chain.segments.length - 2, context.ancestors.length - 1)
}

function matchPartTarget(context: NativeQuiProjectionStyleContext, segment: SelectorSegment): number | undefined {
  const partName = segment.part!
  const explicitPart = propString(context.node.props, 'part')
  const nodeId = propString(context.node.props, 'id')

  // Search from nearest ancestor outward for the host declaring `::part(partName)`.
  for (let i = context.ancestors.length - 1; i >= 0; i--) {
    const host = context.ancestors[i]
    const hostSegment: SelectorSegment = {
      ...segment,
      part: undefined,
    }
    if (!matchesNodeSegment(host, hostSegment, context, false, i === 0))
      continue
    const owner = context.partOwners?.find(o => o.component === host.name && nodeId !== undefined && o.parts[partName] === nodeId)
    if (owner || explicitPart === partName)
      return i
  }
  return undefined
}

function matchAncestorSegments(
  context: NativeQuiProjectionStyleContext,
  chain: SelectorChain,
  startSegmentIndex: number,
  startAncestorIndex: number,
): boolean {
  let ancestorIndex = startAncestorIndex
  for (let segmentIndex = startSegmentIndex; segmentIndex >= 0; segmentIndex -= 1) {
    const segment = chain.segments[segmentIndex]
    if (segment.part)
      return false
    const mustBeDirect = chain.direct[segmentIndex]

    if (mustBeDirect) {
      if (ancestorIndex < 0 || !matchesNodeSegment(context.ancestors[ancestorIndex], segment, context, false, ancestorIndex === 0))
        return false
      ancestorIndex -= 1
      continue
    }

    let matched = false
    while (ancestorIndex >= 0) {
      if (matchesNodeSegment(context.ancestors[ancestorIndex], segment, context, false, ancestorIndex === 0)) {
        matched = true
        ancestorIndex -= 1
        break
      }
      ancestorIndex -= 1
    }
    if (!matched)
      return false
  }
  return true
}

function matchesNodeSegment(
  node: NativeQuiAstNode,
  segment: SelectorSegment,
  context: NativeQuiProjectionStyleContext,
  isTargetNode: boolean,
  isRootOverride?: boolean,
): boolean {
  if (node.kind !== 'component')
    return false
  if (segment.component && node.name !== segment.component)
    return false
  if (segment.id && propString(node.props, 'id') !== segment.id)
    return false
  if (!segment.classes.every(className => node.classes.includes(className)))
    return false
  if (!segment.attributes.every(attr => matchesAttribute(node, attr)))
    return false
  const isRoot = isRootOverride ?? (isTargetNode && context.ancestors.length === 0)
  return segment.pseudos.every(pseudo => matchesStaticPseudo(node, pseudo, isTargetNode ? context : undefined, isRoot))
}

function matchesStaticPseudo(
  node: NativeQuiAstNode,
  pseudo: StaticPseudoClass,
  targetContext: NativeQuiProjectionStyleContext | undefined,
  isRoot: boolean,
): boolean {
  const boolAttr = (name: string) => propString(node.props, name) === 'true'
  const disabled = targetContext?.disabled ?? boolAttr('disabled')
  const checked = targetContext?.checked ?? boolAttr('checked')
  const indeterminate = targetContext?.indeterminate ?? boolAttr('indeterminate')
  const selected = targetContext?.selected ?? (boolAttr('selected') || boolAttr('aria-selected'))
  const open = targetContext?.open ?? (boolAttr('open') || boolAttr('aria-expanded'))

  switch (pseudo) {
    case 'root':
      return isRoot
    case 'disabled':
      return disabled
    case 'enabled':
      return !disabled
    case 'checked':
      return checked
    case 'indeterminate':
      return indeterminate
    case 'selected':
      return selected
    case 'open':
      return open
  }
}

function matchesAttribute(node: NativeQuiAstNode, matcher: AttributeMatcher): boolean {
  const actual = readNodeAttribute(node, matcher.name)
  if (actual === undefined)
    return false
  if (!matcher.operator)
    return true
  const left = matcher.caseInsensitive ? actual.toLowerCase() : actual
  const right = matcher.caseInsensitive ? (matcher.value ?? '').toLowerCase() : (matcher.value ?? '')
  switch (matcher.operator) {
    case '=':
      return left === right
    case '~=':
      return right.length > 0 && left.split(/\s+/).includes(right)
    case '|=':
      return left === right || left.startsWith(`${right}-`)
    case '^=':
      return right.length > 0 && left.startsWith(right)
    case '$=':
      return right.length > 0 && left.endsWith(right)
    case '*=':
      return right.length > 0 && left.includes(right)
  }
}

function readNodeAttribute(node: NativeQuiAstNode, attrName: string): string | undefined {
  const lower = attrName.toLowerCase()
  if (lower === 'class')
    return node.classes.length > 0 ? node.classes.join(' ') : undefined
  const direct = propString(node.props, attrName) ?? propString(node.props, lower)
  if (direct !== undefined)
    return direct
  const camel = lower.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase())
  if (camel !== attrName) {
    const camelVal = propString(node.props, camel)
    if (camelVal !== undefined)
      return camelVal
  }
  if (lower === 'for')
    return propString(node.props, 'labelFor')
  return undefined
}
