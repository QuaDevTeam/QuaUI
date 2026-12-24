import type { NativeUiSurfaceIntentProjection as Intent } from '@quajs/quaui/runtime'

export interface Todo {
  id: number
  title: string
  done: boolean
}

export type Filter = 'all' | 'active' | 'done'
export const filters: readonly (readonly [Filter, string])[] = [['all', 'All'], ['active', 'Active'], ['done', 'Done']]

/** The order tasks are listed in. They are kept in the order they were added. */
export type Sort = 'oldest' | 'newest' | 'open'
export const sorts: readonly (readonly [Sort, string])[] = [['oldest', 'Oldest first'], ['newest', 'Newest first'], ['open', 'Open first']]

/** Application state. The DOM keeps focus, caret and scroll positions itself. */
export interface Todos {
  items: readonly Todo[]
  draft: string
  filter: Filter
  sort: Sort
  nextId: number
}

/** The longest task title, in Unicode scalar values. */
export const MAX_TITLE = 120

export const initialTodos = (): Todos => ({ items: [], draft: '', filter: 'all', sort: 'oldest', nextId: 1 })

export const remaining = (todos: Todos) => todos.items.filter(todo => !todo.done).length
export const allDone = (todos: Todos) => todos.items.length > 0 && todos.items.every(todo => todo.done)
export const admits = (filter: Filter, todo: Todo) => filter === 'all' || (filter === 'done') === todo.done

/** The tasks to list, filtered and in order. */
export function listed({ items, filter, sort }: Todos): readonly Todo[] {
  const visible = items.filter(todo => admits(filter, todo))
  if (sort === 'newest') return visible.reverse()
  return sort === 'open' ? visible.sort((a, b) => Number(a.done) - Number(b.done)) : visible
}

/** Apply one intent reported by the surface. Mirrors `Todos::update` in Rust. */
export function update(todos: Todos, intent: Intent): Todos {
  const { id, value, filter, sort, checked } = intent.metadata ?? {}
  switch (intent.action) {
    case 'draft':
      return { ...todos, draft: typeof value === 'string' ? value : '' }
    case 'add': {
      // Enter reports the field's text; the Add button uses the current draft.
      const title = (typeof value === 'string' ? value : todos.draft).trim()
      return title
        ? { ...todos, draft: '', nextId: todos.nextId + 1, items: [...todos.items, { id: todos.nextId, title, done: false }] }
        : { ...todos, draft: '' }
    }
    case 'toggle':
      // A checkbox reports the state it asks for; other hosts may just flip it.
      return { ...todos, items: todos.items.map(todo => todo.id === id ? { ...todo, done: typeof checked === 'boolean' ? checked : !todo.done } : todo) }
    case 'remove':
      return { ...todos, items: todos.items.filter(todo => todo.id !== id) }
    case 'filter':
      return filters.some(([key]) => key === filter) ? { ...todos, filter: filter as Filter } : todos
    case 'sort':
      return sorts.some(([key]) => key === sort) ? { ...todos, sort: sort as Sort } : todos
    case 'toggle-all': {
      const done = !allDone(todos)
      return { ...todos, items: todos.items.map(todo => ({ ...todo, done })) }
    }
    case 'clear-done':
      return { ...todos, items: todos.items.filter(todo => !todo.done) }
    default:
      return todos
  }
}
