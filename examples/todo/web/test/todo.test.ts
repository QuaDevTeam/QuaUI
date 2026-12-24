// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mountTodo } from '../src/app.js'
import { initialTodos, update, type Todos } from '../src/model.js'

describe('todo app', () => {
  it('adds trimmed titles, keeps ids unique and ignores blank or unknown input', () => {
    const intent = (action: string, metadata?: Record<string, string | number>) => ({ event: 'ui/intent' as const, action, metadata })
    let todos = update(initialTodos(), intent('draft', { value: ' Tea ' }))
    todos = update(todos, intent('add'))
    todos = update(todos, intent('add', { value: '  ' }))
    todos = update(todos, intent('add', { value: 'Cake' }))
    todos = update(todos, intent('remove', { id: 1 }))
    todos = update(todos, intent('add', { value: 'Jam' }))
    todos = update(todos, intent('filter', { filter: 'later' }))
    todos = update(todos, intent('sort', { sort: 'later' }))
    expect(update(todos, intent('unknown'))).toBe(todos)
    expect(todos).toEqual({ draft: '', filter: 'all', sort: 'manual', menu: undefined, nextId: 4, items: [{ id: 2, title: 'Cake', done: false }, { id: 3, title: 'Jam', done: false }] })
  })

  it('reorders tasks among those listed', () => {
    const items = [1, 2, 3, 4].map(id => ({ id, title: `Task ${id}`, done: id === 2 }))
    const send = (todos: Todos, name: string, metadata: Record<string, string | number>) => update(todos, { event: 'ui/intent', action: name, metadata })
    const ids = (todos: Todos) => todos.items.map(todo => todo.id)
    const todos: Todos = { ...initialTodos(), items }
    expect(ids(send(todos, 'drop', { id: 3, data: '1' }))).toEqual([2, 3, 1, 4])
    expect(ids(send(todos, 'drop', { id: 1, data: '4' }))).toEqual([4, 1, 2, 3])
    expect(ids(send(todos, 'drop', { id: 1, data: '9' }))).toEqual([1, 2, 3, 4])
    // The hidden second task does not count as a step.
    expect(ids(send({ ...todos, filter: 'active' }, 'shift', { id: 3, by: -1 }))).toEqual([3, 1, 2, 4])
    expect(ids(send(todos, 'shift', { id: 1, by: -1 }))).toEqual([1, 2, 3, 4])
  })

  it('runs in the DOM: type, submit with Enter, toggle, filter and persist', () => {
    const saved = new Map<string, string>()
    const storage = { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => void saved.set(key, value) }
    // Checkbox inputs toggle and report changes only while connected to a document.
    const container = document.body.appendChild(document.createElement('div'))
    const app = mountTodo(container, { storage, stage: () => ({ width: 480, height: 640 }) })
    const byId = <T extends HTMLElement>(id: string) => container.querySelector<T>(`[data-qui-id="${id}"]`)
    const field = byId<HTMLInputElement>('draft')!
    expect(byId('empty')?.textContent).toBe('Nothing to do yet. Add a task above.')
    expect(byId<HTMLButtonElement>('add')!.disabled).toBe(true)

    field.value = 'Buy oat milk'
    field.dispatchEvent(new Event('input'))
    expect(byId<HTMLButtonElement>('add')!.disabled).toBe(false)
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    // The same input stays mounted and the app cleared it after adding.
    expect(byId('draft')).toBe(field)
    expect(field.value).toBe('')
    expect(byId('title-1')?.textContent).toBe('Buy oat milk')
    expect(byId('remaining')?.textContent).toBe('1 item left')

    const check = byId<HTMLInputElement>('toggle-1')!
    expect([check.type, check.checked, check.getAttribute('aria-label')]).toEqual(['checkbox', false, 'Buy oat milk'])
    check.click()
    expect(check.checked).toBe(true)
    expect(byId('title-1')?.style.textDecoration).toBe('line-through')
    expect(byId('progress')?.getAttribute('aria-valuenow')).toBe('1')
    // The title is a label: clicking it toggles the task back and forth.
    byId('title-1')!.click()
    expect(check.checked).toBe(false)
    byId('title-1')!.click()
    expect(check.checked).toBe(true)
    const sort = byId<HTMLSelectElement>('sort')!
    expect([sort.tagName, sort.getAttribute('aria-label'), [...sort.options].map(option => option.text)])
      .toEqual(['SELECT', 'Order', ['My order', 'Newest first', 'Open first']])
    sort.value = '2'
    sort.dispatchEvent(new Event('input'))
    byId('filter-active')!.click()
    expect(byId('empty')?.textContent).toBe('All caught up. Show all')
    expect(byId('show-all')?.getAttribute('role')).toBe('link')
    app.dispose()

    // A new mount restores the saved list and filter.
    const again = mountTodo(container, { storage, stage: () => ({ width: 480, height: 640 }) })
    expect(again.state()).toMatchObject({ filter: 'active', sort: 'open', items: [{ id: 1, title: 'Buy oat milk', done: true }] })
    again.dispose()
    container.remove()
  })
})
