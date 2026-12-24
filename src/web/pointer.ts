import type { NativeUiSurfaceNodeProjection as Node, NativeUiSurfaceIntentProjection as Intent, NativeUiSurfaceRect as Rect } from '../compiler/model/surface.js'
import type { SurfaceNodeIntent } from '../compiler/shared/focus.js'
import { SurfacePointer, type SurfacePointerHost } from '../compiler/shared/pointer.js'
import { positionIn, stagePoint } from './events.js'

/** What the coordinator needs to know of one mounted surface. */
export interface DomPointerSurface {
  container: HTMLElement
  root: () => Node | undefined
  /** The mounted element of a node, and its box before CSS `scale` and `rotate`. */
  mounted: (id: string) => { element: HTMLElement, node: Node, paintBounds: Rect } | undefined
  /** Paint a node as pressed. A fast first move leaves it before the drag starts. */
  setPressed: (id: string, pressed: boolean) => void
  deliver: (intent: Intent) => void
}

/** Drags on one or more DOM surfaces. Create it with {@link createDomPointer}. */
export interface DomPointer {
  /** @internal */
  attach: (surface: DomPointerSurface) => { changed: () => void, dispose: () => void }
}

/** Drags that QuaUI recognized. A surface inside an `Embed` keeps its own from the one around it. */
const taken = new WeakSet<Event>()
/** Page content inside an `Embed` that uses the pointer itself. */
const EDITABLE = 'input,select,textarea,[contenteditable]'

/**
 * Drags between surfaces that are mounted separately, such as the overlays of
 * one stage. Pass it to each `createDomSurface` as `pointer`. A surface without
 * one drags within itself.
 *
 * The browser decides everything else a pointer does, including the wheel,
 * context menus and double-clicks.
 */
export function createDomPointer(): DomPointer {
  // Positions in the session are client pixels, which all surfaces share.
  // Intents get the stage position of their own surface.
  const session = new SurfacePointer({ dragsOnly: true })
  const surfaces = new Map<string, DomPointerSurface>()
  let nextSurface = 0
  let stale = true
  /** Ends listening for the pointer that is down on something draggable. */
  let stop: (() => void) | undefined
  let captured: { element: HTMLElement, pointer: number } | undefined
  let pressed: string | undefined

  const owner = (id: string) => {
    const end = id.indexOf(':') + 1
    return { surface: surfaces.get(id.slice(0, end)), name: id.slice(end) }
  }
  const mounted = (id: string) => {
    const { name, surface } = owner(id)
    return surface?.mounted(name)
  }
  const setPressed = (id: string | undefined, value: boolean) => {
    if (id === undefined) return
    const { name, surface } = owner(id)
    surface?.setPressed(name, value)
  }
  /** The node an element is or is inside of, with the prefix of its surface. */
  const nodeAt = (target: Element, within: Iterable<[string, DomPointerSurface]> = surfaces) => {
    for (let at: Element | null = target; at; at = at.parentElement) {
      const id = at.getAttribute('data-qui-id')
      if (id === null) continue
      for (const [prefix, surface] of within) {
        if (surface.mounted(id)?.element === at) return prefix + id
      }
    }
  }
  const hostOf = (container: HTMLElement): SurfacePointerHost => ({
    hit(x, y, skip) {
      const root = container.getRootNode() as Document | ShadowRoot
      for (const element of root.elementsFromPoint?.(x, y) ?? []) {
        const id = nodeAt(element)
        // Whatever else the page shows on top covers the nodes below.
        if (id === undefined || !skip?.(id)) return id
      }
    },
    local(id, x, y) {
      const entry = mounted(id)
      return entry && positionIn(entry.element, entry.paintBounds, x, y)
    },
    canScroll: () => false,
  })
  const adopt = () => {
    if (!stale) return
    stale = false
    session.commitAll([...surfaces].flatMap(([prefix, surface]) => {
      const root = surface.root()
      return root ? [{ prefix, root }] : []
    }))
  }
  const send = (intents: SurfaceNodeIntent[]) => {
    for (const { id, intent } of intents) {
      const { surface } = owner(id)
      if (!surface) continue
      const { stageX, stageY } = intent.metadata as { stageX: number, stageY: number }
      const [x, y] = stagePoint(surface.container, stageX, stageY)
      surface.deliver({ ...intent, metadata: { ...intent.metadata, stageX: x, stageY: y } })
    }
  }
  /** Keep the pointer on the dragged element, also when it moved in the document. */
  const capture = (pointer: number) => {
    if (pressed !== session.dragging) {
      setPressed(pressed, false)
      pressed = session.dragging
      setPressed(pressed, true)
    }
    const element = session.dragging === undefined ? undefined : mounted(session.dragging)?.element
    if (captured && captured.element !== element) {
      if (captured.element.hasPointerCapture?.(captured.pointer)) captured.element.releasePointerCapture(captured.pointer)
      captured = undefined
    }
    if (!element || element.hasPointerCapture?.(pointer)) return
    // Throws for a pointer that is already gone.
    try { element.setPointerCapture?.(pointer) }
    catch { return }
    captured = { element, pointer }
  }

  function follow(view: Window, container: HTMLElement, pointer: number) {
    const host = hostOf(container)
    const document = container.ownerDocument
    const input = (event: PointerEvent) => ({ x: event.clientX, y: event.clientY, time: event.timeStamp, pointer })
    const apply = (run: () => SurfaceNodeIntent[]) => {
      adopt()
      const intents = run()
      capture(pointer)
      send(intents)
    }
    const move = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return
      // A button released while another stays down is no `pointerup`.
      if (event.pointerType === 'mouse' && !(event.buttons & 1)) up(event)
      else apply(() => session.move(host, input(event)))
    }
    const up = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return
      adopt()
      const intents = session.release(host, input(event))
      if (session.claimed(pointer)) swallowClick(view)
      stop?.()
      send(intents)
    }
    /** Tells the page that a draggable node took this press, before its listeners hear the release. */
    const claim = (event: PointerEvent) => {
      if (event.pointerId === pointer) event.preventDefault()
    }
    const cancel = () => apply(() => session.cancel(host))
    const lost = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return
      cancel()
      stop?.()
    }
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || session.dragging === undefined) return
      event.preventDefault()
      event.stopImmediatePropagation()
      cancel()
    }
    const menu = (event: Event) => {
      if (session.dragging !== undefined) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
      // The menu has the pointer now.
      else cancel()
    }
    // The browser would select text, or drag an image or a link.
    const prevent = (event: Event) => event.preventDefault()
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerup', up)
    document.addEventListener('pointercancel', lost)
    view.addEventListener('pointerup', claim, true)
    view.addEventListener('blur', cancel)
    view.addEventListener('keydown', key, true)
    view.addEventListener('contextmenu', menu, true)
    view.addEventListener('dragstart', prevent, true)
    view.addEventListener('selectstart', prevent, true)
    stop = () => {
      stop = undefined
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerup', up)
      document.removeEventListener('pointercancel', lost)
      view.removeEventListener('pointerup', claim, true)
      view.removeEventListener('blur', cancel)
      view.removeEventListener('keydown', key, true)
      view.removeEventListener('contextmenu', menu, true)
      view.removeEventListener('dragstart', prevent, true)
      view.removeEventListener('selectstart', prevent, true)
      capture(pointer)
    }
  }

  return {
    attach(surface) {
      const prefix = `${nextSurface++}:`
      const { container } = surface
      const view = container.ownerDocument.defaultView
      const press = (event: PointerEvent) => {
        const target = event.target as Element
        if (!view || event.button !== 0 || taken.has(event)) return
        const id = nodeAt(target, [[prefix, surface]])
        if (id === undefined || (target.closest(EDITABLE) && mounted(id)?.element !== target)) return
        adopt()
        // The first finger again, so the release of the last one got lost.
        const lost = event.isPrimary && session.pointer !== undefined && session.pointer !== event.pointerId ? session.cancel(hostOf(container)) : []
        const intents = session.press({ ...hostOf(container), hit: () => id }, {
          x: event.clientX, y: event.clientY, time: event.timeStamp, pointer: event.pointerId, touch: event.pointerType === 'touch',
        })
        if (session.held !== undefined && session.pointer === event.pointerId) {
          taken.add(event)
          stop?.()
          follow(view, container, event.pointerId)
        }
        send([...lost, ...intents])
      }
      const key = (event: KeyboardEvent) => {
        const target = event.target as Element
        const id = target.getAttribute('data-qui-id')
        if (id === null || event.defaultPrevented || event.isComposing) return
        const entry = surface.mounted(id)
        if (entry?.element !== target || !entry.node.drag?.size) return
        adopt()
        const intents = session.key(hostOf(container), prefix + id, event.key, { shift: event.shiftKey, ctrl: event.ctrlKey, alt: event.altKey, meta: event.metaKey })
        if (!intents) return
        event.preventDefault()
        send(intents)
      }
      container.addEventListener('pointerdown', press)
      container.addEventListener('keydown', key)
      surfaces.set(prefix, surface)
      stale = true
      return {
        /** The surface has a new tree, which is in the document. */
        changed() {
          stale = true
          if (captured && session.dragging !== undefined) capture(captured.pointer)
        },
        dispose() {
          container.removeEventListener('pointerdown', press)
          container.removeEventListener('keydown', key)
          surfaces.delete(prefix)
          stale = true
          if (!surfaces.size) stop?.()
        },
      }
    },
  }
}

/** Drop the click a browser sends right after the release that ended a drag. */
function swallowClick(view: Window) {
  const swallow = (event: Event) => {
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  view.addEventListener('click', swallow, true)
  view.addEventListener('dblclick', swallow, true)
  view.setTimeout(() => {
    view.removeEventListener('click', swallow, true)
    view.removeEventListener('dblclick', swallow, true)
  })
}
