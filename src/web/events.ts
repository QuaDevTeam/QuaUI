import type {
  NativeUiSurfaceIntentProjection as Intent,
  NativeUiSurfaceNodeProjection as Node,
  NativeUiSurfaceRect as Rect,
} from '../compiler/model/surface.js'

interface EventTarget {
  node: Node
  paintBounds: Rect
  effectiveVisible: boolean
}

// Key and pointer events bubble through nested entries; the innermost node
// with a binding handles each one. Ancestors still see the event, so their
// hover and pressed paint keep working.
const handled = new WeakSet<Event>()

/**
 * Send a node's keyboard, pointer and scroll intents with the event's data in
 * `metadata`. Pointer positions are logical pixels relative to the node.
 */
export function bindSurfaceEvents(element: HTMLElement, target: EventTarget, dispatch: (intent: Intent | undefined) => void) {
  const send = (event: Event, intent: Intent | undefined, data: Record<string, boolean | number | string>) => {
    if (!intent || handled.has(event) || !target.effectiveVisible || target.node.accessibility?.disabled)
      return
    handled.add(event)
    dispatch({ ...intent, metadata: { ...intent.metadata, ...data } })
  }
  const pointer = (name: 'pointerDown' | 'pointerUp' | 'pointerMove' | 'pointerEnter' | 'pointerLeave') => (event: PointerEvent) => {
    const rect = element.getBoundingClientRect()
    const bounds = target.paintBounds
    const scaleX = bounds.width > 0 && rect.width > 0 ? rect.width / bounds.width : 1
    const scaleY = bounds.height > 0 && rect.height > 0 ? rect.height / bounds.height : 1
    send(event, target.node.events?.[name], {
      x: (event.clientX - rect.left) / scaleX,
      y: (event.clientY - rect.top) / scaleY,
      button: Math.max(0, event.button),
    })
  }
  element.addEventListener('keydown', (event) => {
    if (event.isComposing)
      return
    send(event, target.node.events?.keyDown, {
      key: event.key,
      code: event.code,
      shift: event.shiftKey,
      ctrl: event.ctrlKey,
      alt: event.altKey,
      meta: event.metaKey,
      repeat: event.repeat,
    })
  })
  element.addEventListener('pointerdown', pointer('pointerDown'))
  element.addEventListener('pointerup', pointer('pointerUp'))
  element.addEventListener('pointermove', pointer('pointerMove'))
  element.addEventListener('pointerenter', pointer('pointerEnter'))
  element.addEventListener('pointerleave', pointer('pointerLeave'))
  element.addEventListener('scroll', (event) => {
    send(event, target.node.events?.scroll, { scrollX: element.scrollLeft, scrollY: element.scrollTop })
  })
}

/** Make a node with bindings receive pointer input, and keyboard focus for keys. */
export function exposeSurfaceEvents(element: HTMLElement, node: Node) {
  const events = node.events
  if (!events || node.accessibility?.disabled)
    return
  const { keyDown, scroll: _scroll, ...pointer } = events
  if (Object.values(pointer).some(Boolean))
    element.style.pointerEvents = 'auto'
  if (keyDown && element.tabIndex < 0)
    element.tabIndex = 0
}
