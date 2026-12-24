import type { QuiNode, TextChildren } from './types.js'

/** Plain text, or a `Span` node. */
export type TextPart = string | QuiNode

/** The children of a `Fragment` that has text among them, which only text elements read. */
export const INLINE_CHILDREN = 'inlineChildren'

export function hasText(children: unknown): boolean {
  return Array.isArray(children) ? children.some(hasText) : typeof children === 'string' || typeof children === 'number'
}

/** Whether children hold text or a `Span`, rather than only other elements. */
export function isInline(children: TextChildren): boolean {
  if (Array.isArray(children)) return children.some(isInline)
  if (typeof children !== 'object' || children === null) return typeof children === 'number' || (typeof children === 'string' && children !== '')
  const node = children as QuiNode
  return node.kind === 'Span' || (node.kind === 'Fragment' && isInline((node.props[INLINE_CHILDREN] as TextChildren | undefined) ?? node.children))
}

function collect(children: TextChildren, owner: string, spans: boolean, parts: TextPart[]) {
  if (children === undefined || children === null || children === false) return
  if (Array.isArray(children)) {
    for (const child of children) collect(child, owner, spans, parts)
    return
  }
  if (typeof children !== 'object') {
    const text = String(children)
    if (typeof parts.at(-1) === 'string') parts[parts.length - 1] += text
    else if (text) parts.push(text)
    return
  }
  const node = children as QuiNode
  if (node.kind === 'Fragment') {
    collect((node.props[INLINE_CHILDREN] as TextChildren | undefined) ?? node.children, owner, spans, parts)
    return
  }
  if (node.kind !== 'Span' || !spans)
    throw new TypeError(`${owner} can only contain text${spans ? ' and Span' : ''}, not ${node.kind}`)
  if (node.props.text) parts.push(node)
}

/** The `text` and, when a part of it is a `Span`, the `runs` of a text element. */
export function textProps(kind: string, id: string | undefined, children: TextChildren): { text?: string, runs?: readonly TextPart[] } {
  const parts: TextPart[] = []
  collect(children, id ? `${kind} "${id}"` : kind, kind !== 'Span', parts)
  if (!parts.length) return {}
  return {
    text: parts.map(part => typeof part === 'string' ? part : part.props.text).join(''),
    ...(parts.some(part => typeof part !== 'string') ? { runs: parts } : {}),
  }
}
