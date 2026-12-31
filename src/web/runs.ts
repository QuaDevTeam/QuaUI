import type { NativeUiSurfaceIntentProjection as Intent, NativeUiSurfaceNodeProjection as Node, NativeUiSurfaceTextRunProjection as Run } from '../compiler/model/surface.js'
import { nativeUiInteractionState } from '../compiler/shared/motion.js'
import { applyQuiStyle } from './style.js'

interface RunEntry {
  element: HTMLElement
  run: Run
  hover: boolean
  pressed: boolean
  focused: boolean
}

/** The inline style of a run. Everything it does not set comes from the element around it. */
export function applyRunStyle(element: HTMLElement, style: Run['style'] = {}) {
  element.style.cssText = 'all:unset;'
  applyQuiStyle(element.style, style)
}

/**
 * The runs of one text, as inline spans the browser wraps. A span is kept for
 * the same id, or the same place without one, so a link keeps focus while the
 * text around it changes.
 */
export function createDomRuns(parent: HTMLElement, dispatch: (intent: Intent | undefined) => void) {
  const entries = new Map<string, RunEntry>()
  let pointerEventsNone = false

  function paint({ element, focused, hover, pressed, run }: RunEntry) {
    const focusVisible = focused && element.matches(':focus-visible')
    const state = nativeUiInteractionState(run, { hovered: hover, pressed, focused, focusVisible })
    applyRunStyle(element, { ...run.style, ...state && run.stateStyles?.[state] })
    if (!pointerEventsNone && (run.intent || run.accessibility?.disabled || run.stateStyles)) {
      element.style.pointerEvents = 'auto'
      element.style.cursor = run.accessibility?.disabled ? 'default' : run.intent ? 'pointer' : 'inherit'
    }
    if (focusVisible && state !== 'focus' && state !== 'focus-visible')
      element.style.outline = '2px solid currentColor'
  }

  function create(run: Run): RunEntry {
    const element = parent.ownerDocument.createElement('span')
    const entry: RunEntry = { element, run, hover: false, pressed: false, focused: false }
    const change = (next: Partial<RunEntry>) => () => {
      Object.assign(entry, next)
      paint(entry)
    }
    element.onpointerenter = change({ hover: true })
    element.onpointerleave = change({ hover: false, pressed: false })
    element.onpointerdown = change({ pressed: true })
    element.onpointerup = element.onpointercancel = change({ pressed: false })
    element.onfocus = change({ focused: true })
    element.onblur = change({ focused: false, pressed: false })
    element.onclick = (event) => {
      if (!entry.run.intent && !entry.run.accessibility?.disabled) return
      event.stopPropagation()
      if (!entry.run.accessibility?.disabled) dispatch(entry.run.intent)
    }
    element.onkeydown = (event) => {
      if (event.isComposing || entry.run.accessibility?.disabled) return
      if (entry.focused) paint(entry)
      if (!entry.run.intent || (event.key !== 'Enter' && !(event.key === ' ' && entry.run.role === 'button'))) return
      event.preventDefault()
      element.click()
    }
    return entry
  }

  return {
    /** The mounted link or named span with this id. */
    element: (id: string) => entries.get(`#${id}`)?.element,
    update(runs: NonNullable<Node['runs']>, ignorePointer = false) {
      pointerEventsNone = ignorePointer
      const seen = new Set<string>()
      runs.forEach((run, index) => {
        const key = run.id === undefined ? String(index) : `#${run.id}`
        seen.add(key)
        let entry = entries.get(key)
        if (!entry) entries.set(key, entry = create(run))
        entry.run = run
        const { element } = entry
        const attribute = (name: string, value: string | undefined) => {
          if (value === undefined) element.removeAttribute(name)
          else if (element.getAttribute(name) !== value) element.setAttribute(name, value)
        }
        const link = run.intent || run.accessibility?.disabled
        attribute('data-qui-id', run.id)
        attribute('role', link ? run.role ?? 'link' : undefined)
        const enabled = run.intent && !run.accessibility?.disabled
        attribute('tabindex', enabled ? '0' : undefined)
        attribute('data-qui-control', enabled ? '' : undefined)
        attribute('aria-label', run.accessibility?.label)
        attribute('aria-disabled', run.accessibility?.disabled ? 'true' : undefined)
        if (element.textContent !== run.text) element.textContent = run.text
        paint(entry)
      })
      for (const [key, { element }] of entries) {
        if (!seen.has(key)) {
          entries.delete(key)
          element.remove()
        }
      }
      // Moving a focused element would take its focus, so move the others around it.
      const active = parent.ownerDocument.activeElement
      const order = runs.map((run, index) => entries.get(run.id === undefined ? String(index) : `#${run.id}`)!.element)
      const kept = order.findIndex(element => element === active)
      for (const child of [...parent.childNodes]) {
        if (!order.includes(child as HTMLElement)) child.remove()
      }
      if (order.some((element, index) => parent.childNodes[index] !== element)) {
        if (kept < 0) parent.append(...order)
        else {
          order[kept]!.parentNode !== parent && parent.append(order[kept]!)
          order[kept]!.before(...order.slice(0, kept))
          order[kept]!.after(...order.slice(kept + 1))
        }
      }
    },
  }
}
