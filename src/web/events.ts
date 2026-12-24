import type {
  NativeUiSurfaceIntentProjection as Intent,
  NativeUiSurfaceNodeProjection as Node,
  NativeUiSurfaceRect as Rect,
} from '../compiler/model/surface.js'
import { paintedRotation, rotatePoint } from '../compiler/shared/space.js'

interface EventTarget {
  node: Node
  /** The box before CSS `scale` and `rotate`. */
  paintBounds: Rect
  effectiveVisible: boolean
}

// Key and pointer events bubble through nested entries; the innermost node
// with a binding handles each one. Ancestors still see the event, so their
// hover and pressed paint keep working.
const handled = new WeakSet<Event>()

/** A client position in the element's own border box, before it and everything around it is scaled and turned. */
export function positionIn(element: HTMLElement, { width, height }: Rect, clientX: number, clientY: number): [number, number] {
  const rect = element.getBoundingClientRect()
  // Where the element's right and down unit vectors point, up to a uniform
  // scale the page applies in some other way.
  let right: [number, number] = [1, 0], down: [number, number] = [0, 1], turned = false
  const view = element.ownerDocument.defaultView
  for (let at: Element | null = view && element; at; at = at.parentElement) {
    const { rotate, scale } = view!.getComputedStyle(at)
    const [x = 1, y = x] = (scale || '1').split(' ').map(value => Number.parseFloat(value) || 1)
    const angle = paintedRotation({ rotateDeg: Number.parseFloat(rotate) || 0 })
    turned ||= angle !== 0
    right = rotatePoint(right[0] * x, right[1] * y, angle)
    down = rotatePoint(down[0] * x, down[1] * y, angle)
  }
  if (!turned) {
    const scaleX = width > 0 && rect.width > 0 ? rect.width / width : 1
    const scaleY = height > 0 && rect.height > 0 ? rect.height / height : 1
    return [(clientX - rect.left) / scaleX, (clientY - rect.top) / scaleY]
  }
  // The center of the box around a turned element is still its own center.
  const extent = Math.abs(right[0]) * width + Math.abs(down[0]) * height
  const zoom = extent > 0 && rect.width > 0 ? rect.width / extent : 1
  const x = (clientX - rect.left - rect.width / 2) / zoom, y = (clientY - rect.top - rect.height / 2) / zoom
  const area = right[0] * down[1] - right[1] * down[0]
  return [width / 2 + (down[1] * x - down[0] * y) / area, height / 2 + (right[0] * y - right[1] * x) / area]
}

/**
 * Send a node's keyboard, pointer and scroll intents with the event's data in
 * `metadata`. Pointer positions are logical pixels from the node's corner,
 * before its own or an ancestor's `scale` and `rotate`. `createDomFocus` sends
 * the focus intents.
 */
export function bindSurfaceEvents(element: HTMLElement, target: EventTarget, dispatch: (intent: Intent | undefined) => void) {
  const binding = (event: Event, name: keyof NonNullable<Node['events']>) => {
    const intent = target.node.events?.[name]
    if (!intent || handled.has(event) || !target.effectiveVisible || target.node.accessibility?.disabled)
      return
    handled.add(event)
    return intent
  }
  const send = (intent: Intent, data: Record<string, boolean | number | string>) => {
    dispatch({ ...intent, metadata: { ...intent.metadata, ...data } })
  }
  const pointer = (name: 'pointerDown' | 'pointerUp' | 'pointerMove' | 'pointerEnter' | 'pointerLeave') => (event: PointerEvent) => {
    const intent = binding(event, name)
    // Reading the rect can flush pending layout, including on ancestors of
    // the element that already handled this bubbling event.
    if (!intent) return
    const [x, y] = positionIn(element, target.paintBounds, event.clientX, event.clientY)
    send(intent, { x, y, button: Math.max(0, event.button) })
  }
  element.addEventListener('keydown', (event) => {
    if (event.isComposing)
      return
    const intent = binding(event, 'keyDown')
    if (!intent) return
    send(intent, {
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
    const intent = binding(event, 'scroll')
    if (intent) send(intent, { scrollX: element.scrollLeft, scrollY: element.scrollTop })
  })
}

/** Make a node with bindings receive pointer input, and keyboard focus for keys. */
export function exposeSurfaceEvents(element: HTMLElement, node: Node) {
  const events = node.events
  if (!events || node.accessibility?.disabled)
    return
  const { keyDown, scroll: _scroll, focus: _focus, blur: _blur, ...pointer } = events
  if (Object.values(pointer).some(Boolean))
    element.style.pointerEvents = 'auto'
  if (keyDown && element.tabIndex < 0)
    element.tabIndex = 0
}
