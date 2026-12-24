import type { NativeUiSurfaceIntentProjection as Intent } from '@quajs/quaui/runtime'
import { createDomSurface, observeDomViewport } from '@quajs/quaui/web'
import { initialTodos, sorts, update, type Todos } from './model.js'
import { HEIGHT, todoSurface, WIDTH } from './view.js'

export interface MountOptions {
  /** Persist state between visits. Pass `null` to keep it in memory only. */
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
  /** The stage size for the next frame. Defaults to the container's size. */
  stage?: () => { width: number, height: number }
}

const KEY = 'quaui-todo'

function restore(storage: MountOptions['storage']): Todos {
  try {
    const saved = JSON.parse(storage?.getItem(KEY) ?? 'null') as Partial<Todos> | null
    if (saved && Array.isArray(saved.items)) {
      const fresh = initialTodos()
      return {
        ...fresh, ...saved,
        draft: typeof saved.draft === 'string' ? saved.draft : '',
        sort: sorts.find(([key]) => key === saved.sort)?.[0] ?? fresh.sort,
        // Nothing is open or held after a reload.
        menu: undefined, drag: undefined,
      }
    }
  }
  catch { /* Start over when saved state is unreadable. */ }
  return initialTodos()
}

/**
 * Mount the todo app in `container`. The DOM backend reconciles each new
 * surface with the same elements, so focus, caret and scroll survive renders.
 */
export function mountTodo(container: HTMLElement, options: MountOptions = {}) {
  const storage = options.storage === undefined ? globalThis.localStorage : options.storage
  let size = { width: container.clientWidth || WIDTH, height: container.clientHeight || HEIGHT }
  let todos = restore(storage)
  const render = () => {
    const { width, height } = options.stage?.() ?? size
    dom.update(todoSurface(todos, width, height).root)
  }
  const dom = createDomSurface({
    container,
    // Every action goes through one update function, as in the Rust app.
    onIntent(intent: Intent) {
      todos = update(todos, intent)
      storage?.setItem(KEY, JSON.stringify(todos))
      render()
    },
  })
  render()
  const stop = options.stage ? undefined : observeDomViewport(container, ({ width, height }) => {
    if (!width || !height || (width === size.width && height === size.height)) return
    size = { width, height }
    render()
  })
  return { render, dispose() { stop?.(); dom.dispose() }, state: () => todos }
}
