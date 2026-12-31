import type {
  NativeUiSurfaceIntentProjection as Intent,
  NativeUiSurfaceNodeProjection as Node,
} from '../compiler/model/surface.js'
import { SurfaceFocus, type SurfaceNodeIntent } from '../compiler/shared/focus.js'
import { closesPicker } from './events.js'

/** What Tab can reach inside content an `Embed` mounted. */
const TABBABLE = 'a[href],area[href],button,input,select,textarea,summary,iframe,audio[controls],video[controls],[contenteditable],[tabindex]'

interface DomFocusOptions {
  container: HTMLElement
  /** The mounted element of a node. */
  element: (id: string) => HTMLElement | undefined
  /** Dispatch what user input changed. A commit returns its intents instead. */
  deliver: (intent: Intent) => void
}

/**
 * Keeps the browser's focus and a {@link SurfaceFocus} in step. The browser
 * decides what input focuses; the session decides `autoFocus`, modals and where
 * focus returns to.
 */
export function createDomFocus({ container, deliver, element }: DomFocusOptions) {
  const session = new SurfaceFocus()
  /** Focus changes this backend causes itself, whose browser events say nothing new. */
  let quiet = 0
  /** What had focus outside this surface when its first modal opened. */
  let opener: HTMLElement | undefined
  /** The active modal's container, which carries `data-qui-modal` for the host. */
  let marked: HTMLElement | undefined
  let modalRevision = 0
  const radioStops = new Map<string, HTMLInputElement>()

  const send = (intents: SurfaceNodeIntent[]) => intents.forEach(({ intent }) => deliver(intent))
  const active = () => (container.getRootNode() as Document | ShadowRoot).activeElement as HTMLElement | null
  /** The surface node an element is, or is inside of. Embeds can hold another surface. */
  const nodeAt = (target: EventTarget | null) => {
    if (!target || !container.contains(target as HTMLElement)) return
    for (let at = target as HTMLElement | null; at && at !== container; at = at.parentElement) {
      const id = at.getAttribute('data-qui-id')
      if (id !== null && element(id) === at) return id
    }
  }
  const quietly = (run: () => void) => {
    quiet++
    try { run() }
    finally { quiet-- }
  }
  /** Give the browser's focus to the node the session chose. */
  const sync = () => quietly(() => {
    const at = active()
    const holder = session.holder
    if (holder === undefined) {
      const id = nodeAt(at)
      // A browser leaves focus on an element that was hidden until it next paints.
      // A link's text is what gets hidden.
      if (id !== undefined && [at!, at!.parentElement!].some(item => item.style.display === 'none')) at!.blur()
      return
    }
    const target = element(holder)
    if (!target || at === target || (session.current === holder && nodeAt(at) === holder)) return
    target.focus({ preventScroll: holder === session.scope })
  })
  const restoreOpener = (had: boolean) => {
    const at = active()
    if (had && opener?.isConnected && (!at || at === container.ownerDocument.body || nodeAt(at) !== undefined))
      quietly(() => opener!.focus({ preventScroll: true }))
    opener = undefined
  }

  // A click or focus(id) can land on a different member than Tab would.
  // Keep that member as the group's one stop until focus leaves the group.
  const radioFocus = (target: EventTarget | null, focused: boolean) => {
    const radio = target as HTMLInputElement | null
    if (radio?.type !== 'radio') return
    const stop = radioStops.get(radio.name)
    if (!stop || stop === radio) return
    stop.tabIndex = focused ? -1 : 0
    radio.tabIndex = focused ? 0 : -1
  }
  const onFocusIn = ({ target }: FocusEvent) => {
    radioFocus(target, true)
    const id = quiet ? undefined : nodeAt(target)
    if (id === undefined) return
    session.setKeyboard((target as HTMLElement).matches(':focus-visible'))
    const intents = session.focus(id)
    if (session.holder === id) send(intents)
    else if (session.scope === undefined) send(session.release())
    else {
      // Focus landed behind the open modal.
      if (session.holder === undefined) session.focus()
      sync()
    }
  }
  const onFocusOut = ({ relatedTarget, target }: FocusEvent) => {
    radioFocus(target, false)
    // Within the surface, the focus event that follows reports both ends. A
    // window that is deactivated keeps its focused element.
    if (quiet || nodeAt(relatedTarget) !== undefined || target === active()) return
    send(session.release())
  }
  const onMouseDown = (event: MouseEvent) => {
    session.setKeyboard(false)
    const id = nodeAt(event.target)
    const scope = session.scope === undefined ? undefined : element(session.scope)
    // Form controls behind a modal still work with a pointer, so only
    // `focusin` takes focus back from them.
    if (id !== undefined && scope && !scope.contains(event.target as HTMLElement)
      && !(event.target as HTMLElement).matches('input,select,textarea'))
      event.preventDefault()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing || closesPicker(event)) return
    if (!['Alt', 'Control', 'Meta', 'Shift'].includes(event.key)) session.setKeyboard(true)
    const scope = session.scope === undefined ? undefined : element(session.scope)
    if (event.key === 'Escape' && !event.defaultPrevented && !event.repeat
      && scope?.contains(event.target as HTMLElement)) {
      const dismiss = session.dismiss()
      if (dismiss) {
        event.preventDefault()
        deliver(dismiss.intent)
      }
    }
    if (event.key !== 'Tab' || !scope || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
    const stops = new Set(session.order())
    const tabbable = [...scope.querySelectorAll<HTMLElement>(TABBABLE)].filter((item) => {
      const id = item.getAttribute('data-qui-id')
      if (id !== null && element(id) === item)
        return item.matches('input[type=radio][name]') ? item.tabIndex >= 0 : stops.has(id)
      return item.tabIndex >= 0 && !item.matches(':disabled') && item.checkVisibility?.() !== false
    })
    const at = active()
    const first = tabbable[0] ?? scope, last = tabbable.at(-1) ?? scope
    // The browser moves between stops. Only leaving the modal has to wrap.
    if (event.shiftKey ? at === first || at === scope : at === last) {
      event.preventDefault()
      const next = event.shiftKey ? last : first
      // A dialog containing only this group wraps to its usual entry point.
      const group = next === at && next.matches('input[type=radio]') && radioStops.get((next as HTMLInputElement).name)
      ;(group || next).focus()
    }
  }
  container.addEventListener('focusin', onFocusIn)
  container.addEventListener('focusout', onFocusOut)
  container.addEventListener('mousedown', onMouseDown)
  container.addEventListener('keydown', onKeyDown)

  return {
    /** The current dialog, including when an action targets a non-focusable node. */
    get scope() { return session.scope },
    /** A gesture interrupted by a modal stays cancelled even if that modal closes again. */
    get modalRevision() { return modalRevision },
    /** Reconcile the DOM without reporting the focus changes it causes. */
    quietly,
    /** Adopt the surface now in the DOM. Returns the intents to deliver. */
    commit(root: Node | undefined): Intent[] {
      const had = session.holder !== undefined
      const modal = session.scope !== undefined
      const at = active()
      const intents = session.commit(root)
      // For an unchecked group Chromium otherwise enters at the last radio
      // with Shift+Tab. The shared order picks the same stop both ways.
      radioStops.clear()
      const radios = container.querySelectorAll<HTMLInputElement>('input[type=radio][name][data-qui-id]')
      if (radios.length) {
        const stops = new Set(session.order())
        for (const radio of radios) {
          const id = radio.dataset.quiId!
          if (element(id) !== radio) continue
          radio.tabIndex = stops.has(id) ? 0 : -1
          if (radio.tabIndex === 0) radioStops.set(radio.name, radio)
        }
        radioFocus(at, true)
      }
      if (!modal && session.scope !== undefined && at && at !== container.ownerDocument.body && nodeAt(at) === undefined)
        opener = at
      const dialog = session.scope === undefined ? undefined : element(session.scope)
      if (dialog !== marked) {
        if (dialog) modalRevision++
        marked?.removeAttribute('data-qui-modal')
        dialog?.setAttribute('data-qui-modal', '')
        marked = dialog
      }
      sync()
      if (session.scope === undefined && opener) restoreOpener(had && session.holder === undefined)
      return intents.map(({ intent }) => intent)
    },
    focus(id: string): boolean {
      const intents = session.focus(id)
      if (session.holder !== id) return false
      sync()
      send(intents)
      return true
    },
    blur() {
      const at = active()
      const intents = session.release()
      if (nodeAt(at) !== undefined) quietly(() => at!.blur())
      send(intents)
    },
    /** Call after the surface left the DOM. */
    dispose() {
      radioStops.clear()
      container.removeEventListener('focusin', onFocusIn)
      container.removeEventListener('focusout', onFocusOut)
      container.removeEventListener('mousedown', onMouseDown)
      container.removeEventListener('keydown', onKeyDown)
      restoreOpener(session.holder !== undefined)
    },
  }
}
