import type {
  NativePackageProvenance,
  NativeQuiActionArgument,
  NativeQuiActionArgumentValue,
  NativeQuiAstNode,
  NativeQuiProp,
  NativeUiSurfaceEmbedProjection,
  NativeUiSurfaceIntentProjection,
  NativeUiSurfaceNodeKind,
} from '../model/types.js'
import type { NativeUiTemplateScope } from './template.js'
import { findNativeUiComponent } from '../registry/index.js'
import { isSafeNativeAssetType, isSafePackageAssetName } from '../shared/assets.js'
import {
  propLiteralString,
  stripQuotes,
} from './props.js'
import {
  currentLoopScopedKey,
  evaluateQuiExpression,
  resolvedActionArgument,
  scopedNodeId,
  templateStringProp,
  templateStringValue,
} from './template.js'

interface NativeProjectionProvenanceOptions {
  contentPackageId?: string
  requiredRuntimePackages?: readonly string[]
}

export const BASE_NODE_KINDS = new Set<NativeUiSurfaceNodeKind>([
  'Audio',
  'Video',
  'Backdrop',
  'Box',
  'Button',
  'Canvas',
  'Column',
  'Divider',
  'Embed',
  'Fragment',
  'Grid',
  'Image',
  'Layer',
  'Panel',
  'RichText',
  'Row',
  'SafeArea',
  'Scroll',
  'Spacer',
  'Stack',
  'Text',
])

export function packageProvenanceFromOptions(
  options: NativeProjectionProvenanceOptions,
): NativePackageProvenance | undefined {
  const contentPackageId = options.contentPackageId?.trim()
  const requiredRuntimePackages = Array.from(new Set(
    (options.requiredRuntimePackages ?? [])
      .map(packageId => packageId.trim())
      .filter(Boolean),
  )).sort()

  if (!contentPackageId && requiredRuntimePackages.length === 0)
    return undefined

  const provenance: NativePackageProvenance = {}
  if (contentPackageId)
    provenance.contentPackageId = contentPackageId
  if (requiredRuntimePackages.length > 0)
    provenance.requiredRuntimePackages = requiredRuntimePackages
  return provenance
}

export function isSupportedSurfaceKind(name: string): boolean {
  return BASE_NODE_KINDS.has(name as NativeUiSurfaceNodeKind) && Boolean(findNativeUiComponent(name))
}

export function nodeId(node: NativeQuiAstNode, scope: NativeUiTemplateScope): string {
  const explicit = templateStringProp(node.props, 'id', scope)
  if (explicit)
    return scopedNodeId(explicit, scope)
  return stableNodeId(node, scope)
}

function stableNodeId(node: NativeQuiAstNode, scope: NativeUiTemplateScope): string {
  const key = templateStringProp(node.props, 'key', scope)
  if (key)
    return `${node.name}:${currentLoopScopedKey(scope, key)}`
  return scopedNodeId(`${node.name}:${node.nameRange.start.line}:${node.nameRange.start.character}`, scope)
}

export function textFromNode(
  source: string,
  node: NativeQuiAstNode,
  scope: NativeUiTemplateScope,
): string | undefined {
  if (node.name !== 'Text' && node.name !== 'RichText' && node.name !== 'Button')
    return templateStringProp(node.props, 'text', scope) || templateStringProp(node.props, 'label', scope)

  return templateStringProp(node.props, 'text', scope)
    || templateStringProp(node.props, 'label', scope)
    || textContentFromBody(source, node, scope)
}

function textContentFromBody(
  source: string,
  node: NativeQuiAstNode,
  scope: NativeUiTemplateScope,
): string | undefined {
  if (node.children.length > 0 || !node.bodyRange)
    return undefined

  const start = offsetAtPosition(source, node.bodyRange.start)
  const end = offsetAtPosition(source, node.bodyRange.end)
  const raw = source.slice(start, end).trim()
  const text = templateStringValue(raw, scope)?.trim() || stripQuotes(raw).trim()
  return text || undefined
}

export function imageFromProps(props: readonly NativeQuiProp[], defaultType = 'images') {
  const src = propLiteralString(props, 'src') || propLiteralString(props, 'image')
  if (!src || !isSafePackageAssetName(src))
    return undefined

  const assetType = propLiteralString(props, 'asset-type') || defaultType
  if (!isSafeNativeAssetType(assetType))
    return undefined

  return { assetType, assetName: src }
}

const EMBED_TYPE_PATTERN = /^[a-z0-9][a-z0-9._:-]{0,63}$/i
const MAX_EMBED_PROP_DEPTH = 8
const QUI_EMBED_RESERVED_PROPS = new Set([
  'id',
  'key',
  'class',
  'style',
  'show',
  'opacity',
  'scroll-x',
  'scroll-y',
  'x',
  'y',
  'width',
  'height',
  'type',
  'src',
  'props',
  'if',
  'else-if',
  'else',
  'for',
  'slot',
  'object-fit',
  'object-position',
  'text',
  'label',
  'role',
  'disabled',
])

export function isSafeEmbedType(value: string): boolean {
  return EMBED_TYPE_PATTERN.test(value)
}

export function isSafeEmbedSrc(value: string): boolean {
  return isSafePackageAssetName(value)
}

export function sanitizeEmbedProps(raw: unknown, depth = 0): Record<string, unknown> | undefined {
  if (raw === undefined || raw === null)
    return undefined
  if (typeof raw !== 'object' || Array.isArray(raw))
    throw new TypeError('Embed props must be a plain object')
  if (depth >= MAX_EMBED_PROP_DEPTH)
    throw new TypeError('Embed props exceed maximum nesting depth')

  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (value === undefined)
      continue
    result[key] = sanitizeEmbedJsonValue(value, depth + 1)
  }
  return Object.keys(result).length > 0 ? result : undefined
}

function sanitizeEmbedJsonValue(value: unknown, depth: number): unknown {
  if (depth > MAX_EMBED_PROP_DEPTH)
    throw new TypeError('Embed props exceed maximum nesting depth')
  if (value === null || typeof value === 'string' || typeof value === 'boolean')
    return value
  if (typeof value === 'number') {
    if (!Number.isFinite(value))
      throw new TypeError('Embed props numeric values must be finite')
    return value
  }
  if (Array.isArray(value))
    return value.map(item => item === undefined ? null : sanitizeEmbedJsonValue(item, depth + 1))
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (entry !== undefined)
        out[key] = sanitizeEmbedJsonValue(entry, depth + 1)
    }
    return out
  }
  throw new TypeError(`Unsupported Embed prop value type: ${typeof value}`)
}

export function embedFromQuiProps(
  props: readonly NativeQuiProp[],
  scope: NativeUiTemplateScope,
): NativeUiSurfaceEmbedProjection {
  const type = templateStringProp(props, 'type', scope)?.trim()
  if (type && !isSafeEmbedType(type))
    throw new TypeError(`Embed node requires a safe non-empty type identifier (received "${type}")`)
  const src = templateStringProp(props, 'src', scope)?.trim()
  if (src && !isSafeEmbedSrc(src))
    throw new TypeError(`Embed node requires a safe package-relative src reference (received "${src}")`)

  const merged: Record<string, unknown> = {}
  const explicitProps = props.find(prop => prop.name === 'props')?.value?.trim()
  if (explicitProps) {
    const evaluated = evaluateQuiExpression(explicitProps, scope)
    if (evaluated && typeof evaluated === 'object' && !Array.isArray(evaluated))
      Object.assign(merged, sanitizeEmbedProps(evaluated) ?? {})
    else if (typeof evaluated === 'string') {
      try {
        const parsed: unknown = JSON.parse(evaluated)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
          Object.assign(merged, sanitizeEmbedProps(parsed) ?? {})
      }
      catch {
        // Ignore invalid literal JSON strings in template props; direct props may still supply attributes.
      }
    }
  }

  for (const prop of props) {
    if (QUI_EMBED_RESERVED_PROPS.has(prop.name))
      continue
    const evaluated = prop.value !== undefined ? evaluateQuiExpression(prop.value, scope) : true
    const resolved = evaluated !== undefined ? evaluated : stripQuotes(prop.value ?? '')
    if (resolved !== undefined)
      merged[prop.name] = sanitizeEmbedJsonValue(resolved, 1)
  }

  const sanitized = Object.keys(merged).length > 0 ? sanitizeEmbedProps(merged) : undefined
  return {
    ...(type ? { type } : {}),
    ...(src ? { src } : {}),
    ...(sanitized ? { props: sanitized } : {}),
  }
}

export function intentFromNode(
  node: NativeQuiAstNode,
  scope: NativeUiTemplateScope,
): NativeUiSurfaceIntentProjection | undefined {
  const action = node.actions[0]
  if (!action)
    return undefined

  const metadata = literalActionMetadata(action.arguments, scope)
  return {
    event: action.event,
    action: action.action,
    metadata: Object.keys(metadata).length > 0 ? metadata : undefined,
  }
}

function literalActionMetadata(
  args: readonly NativeQuiActionArgument[],
  scope: NativeUiTemplateScope,
): Record<string, NativeQuiActionArgumentValue> {
  const metadata: Record<string, NativeQuiActionArgumentValue> = {}
  args.forEach((argument, index) => {
    const value = resolvedActionArgument(argument, scope)
    if (value !== undefined)
      metadata[`arg${index}`] = value
  })
  return metadata
}

function offsetAtPosition(source: string, position: { character: number, line: number }): number {
  const lineStarts = createLineStartOffsets(source)
  const line = Math.max(0, Math.min(position.line, lineStarts.length - 1))
  const nextLineStart = lineStarts[line + 1] ?? source.length
  return Math.min(lineStarts[line] + Math.max(0, position.character), nextLineStart)
}

function createLineStartOffsets(source: string): number[] {
  const starts = [0]
  for (let index = 0; index < source.length; index += 1) {
    if (source.charCodeAt(index) === 10)
      starts.push(index + 1)
  }
  return starts
}
