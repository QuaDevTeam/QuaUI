import type { NativeUiSurfaceIntentProjection as Intent } from '@quajs/quaui/runtime'

export interface Todo {
  id: number
  title: string
  done: boolean
}

export type Filter = 'all' | 'active' | 'done'
export const filters: readonly (readonly [Filter, string])[] = [['all', 'All'], ['active', 'Active'], ['done', 'Done']]

/** The order tasks are listed in. They are kept in the order the user gave them. */
export type Sort = 'manual' | 'newest' | 'open'
export const sorts: readonly (readonly [Sort, string])[] = [['manual', 'My order'], ['newest', 'Newest first'], ['open', 'Open first']]

/** Application state. The DOM keeps focus, caret and scroll positions itself. */
export interface Todos {
  items: readonly Todo[]
  draft: string
  filter: Filter
  sort: Sort
  nextId: number
  /** The task whose context menu is open, and where on the stage it opened. */
  menu?: { id: number, x: number, y: number }
  /** The task being dragged, and the one it would take the place of. */
  drag?: { id: number, over?: number }
}

/** The longest task title, in Unicode scalar values. */
export const MAX_TITLE = 120

export const initialTodos = (): Todos => ({ items: [], draft: '', filter: 'all', sort: 'manual', nextId: 1 })

export const remaining = (todos: Todos) => todos.items.filter(todo => !todo.done).length
export const allDone = (todos: Todos) => todos.items.length > 0 && todos.items.every(todo => todo.done)
export const admits = (filter: Filter, todo: Todo) => filter === 'all' || (filter === 'done') === todo.done

/** The tasks to list, filtered and in order. */
export function listed({ items, filter, sort }: Todos): readonly Todo[] {
  const visible = items.filter(todo => admits(filter, todo))
  if (sort === 'newest') return visible.sort((a, b) => b.id - a.id)
  return sort === 'open' ? visible.sort((a, b) => Number(a.done) - Number(b.done)) : visible
}

/** Put a task where another one is, which moves the ones between them. */
function moved(items: readonly Todo[], id: number, target: number | undefined): readonly Todo[] {
  const from = items.findIndex(todo => todo.id === id), to = items.findIndex(todo => todo.id === target)
  if (from < 0 || to < 0) return items
  const next = [...items]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

/** Apply one intent reported by the surface. Mirrors `Todos::update` in Rust. */
export function update(todos: Todos, intent: Intent): Todos {
  const { id, value, filter, sort, checked, key, by, data, stageX, stageY } = intent.metadata ?? {}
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
      return { ...todos, menu: undefined, items: todos.items.map(todo => todo.id === id ? { ...todo, done: typeof checked === 'boolean' ? checked : !todo.done } : todo) }
    case 'remove':
      return { ...todos, menu: undefined, items: todos.items.filter(todo => todo.id !== id) }
    case 'menu':
      return { ...todos, menu: { id: Number(id), x: Number(stageX), y: Number(stageY) } }
    case 'close-menu':
      return { ...todos, menu: undefined }
    case 'menu-key':
      return key === 'Escape' ? { ...todos, menu: undefined } : todos
    case 'shift': {
      // Up or down past the next task that is listed.
      const visible = listed(todos)
      const neighbor = visible[visible.findIndex(todo => todo.id === id) + Number(by)]
      return { ...todos, menu: undefined, items: moved(todos.items, Number(id), neighbor?.id) }
    }
    case 'lift':
      return { ...todos, drag: { id: Number(id) } }
    case 'over':
      return todos.drag ? { ...todos, drag: { ...todos.drag, over: Number(id) } } : todos
    case 'out':
      return todos.drag ? { ...todos, drag: { id: todos.drag.id } } : todos
    case 'drop':
      return { ...todos, items: moved(todos.items, Number(data), Number(id)) }
    case 'put-down':
      return { ...todos, drag: undefined }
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
