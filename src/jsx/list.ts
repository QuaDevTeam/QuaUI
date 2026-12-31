// See native/src/author/list.rs. Both paths emit the same ordinary scroll tree.
import { contentNode, Spacer } from './components.js'
import { createNode } from './jsx-runtime.js'
import type { ActionBinding, ClickableProps, ContentProps, QuiNode, ScrollProps, TextChildren, UiStyle } from './types.js'

export type ListProps = ScrollProps

export interface ListItemProps extends ContentProps, ClickableProps {}

/** An unstyled, scrollable list. Give it a height to bound its viewport. */
export function List({ children, role = 'list', ...props }: ListProps): QuiNode {
  return createNode('List', { role, ...props }, children)
}

/** A list item containing text and spans, or custom elements. */
export function ListItem({ role = 'listitem', ...props }: ListItemProps): QuiNode {
  return contentNode('ListItem', { role, ...props })
}

export interface VirtualListProps extends Omit<ListProps, 'children' | 'direction'> {
  id: string
  itemCount: number
  /** Height of each row's border box, in logical pixels. */
  itemHeight: number
  /** Viewport height, in logical pixels. */
  height: number
  /** Pass the offset from the last scroll intent back on the next render. */
  scrollY: number
  onScroll: ActionBinding
  /** Extra items on each side of the visible window. Defaults to two. */
  overscan?: number
  /** Return a styled ListItem or its content. Give controls stable ids. */
  renderItem: (index: number) => TextChildren
}

const length = (n: number) => Number.isFinite(n) ? Math.max(0, n) : 0

/** Mount only the rows intersecting the viewport and their neighbors. */
export function VirtualList({ id, itemCount, itemHeight, height, scrollY, overscan = 2, renderItem, ...props }: VirtualListProps): QuiNode {
  const count = Math.min(0xffffffff, Math.floor(length(itemCount)))
  const row = length(itemHeight)
  const viewport = length(height)
  const offset = viewport ? Math.min(length(scrollY), Math.max(0, count * row - viewport)) : 0
  const children: QuiNode[] = []
  if (count && row && viewport) {
    const extra = Math.floor(length(overscan))
    const start = Math.max(0, Math.floor(offset / row) - extra)
    const end = Math.min(count, Math.ceil((offset + viewport) / row) + extra)
    if (start) children.push(Spacer({ id: `${id}:before`, height: start * row }))
    for (let index = start; index < end; index++) {
      const content = renderItem(index)
      const item = content && typeof content === 'object' && 'kind' in content && content.kind === 'ListItem'
        ? content
        : ListItem({ children: content })
      children.push({
        ...item,
        id: item.id ?? (item.key == null ? `${id}:item:${index}` : undefined),
        props: {
          ...item.props, height: row, ariaPosInSet: index + 1, ariaSetSize: count,
          style: { ...item.props.style as UiStyle, boxSizing: 'border-box', overflow: 'hidden' },
        },
      })
    }
    if (end < count) children.push(Spacer({ id: `${id}:after`, height: (count - end) * row }))
  }
  return List({ ...props, id, height: viewport, scrollY: offset, children })
}
