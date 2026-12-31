import type {
  NativeUiSurfaceIntentProjection as Intent,
  NativeUiSurfaceNodeProjection as Node,
  NativeUiSurfaceRect as Rect,
} from '../compiler/model/surface.js'
import { isAriaRole } from '../compiler/shared/roles.js'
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

/** Escape belongs to the browser's picker before the containing dialog. */
export function closesPicker(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null
  return event.key === 'Escape' && target?.tagName === 'SELECT'
    && !!target.ownerDocument.defaultView?.CSS?.supports?.('selector(select:open)') && target.matches(':open')
}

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
    // A box without a side is scaled like its other one.
    const across = width > 0 && rect.width > 0 ? rect.width / width : undefined
    const along = height > 0 && rect.height > 0 ? rect.height / height : undefined
    const scaleX = across ?? along ?? right[0], scaleY = along ?? across ?? down[1]
    return [(clientX - rect.left) / scaleX, (clientY - rect.top) / scaleY]
  }
  // The center of the box around a turned element is still its own center.
  const extent = Math.abs(right[0]) * width + Math.abs(down[0]) * height
  const zoom = extent > 0 && rect.width > 0 ? rect.width / extent : 1
  const x = (clientX - rect.left - rect.width / 2) / zoom, y = (clientY - rect.top - rect.height / 2) / zoom
  const area = right[0] * down[1] - right[1] * down[0]
  return [width / 2 + (down[1] * x - down[0] * y) / area, height / 2 + (right[0] * y - right[1] * x) / area]
}

/** A client position on the stage a surface's container shows, in logical pixels. */
export function stagePoint(container: HTMLElement, clientX: number, clientY: number): [number, number] {
  const box = { x: 0, y: 0, width: container.offsetWidth, height: container.offsetHeight }
  const [x, y] = positionIn(container, box, clientX, clientY)
  // The root is placed inside the container's border, except for an inline one.
  const inset = (side: 'Left' | 'Top') => container.style[`border${side}Style`] === 'none' ? 0 : Number.parseFloat(container.style[`border${side}Width`]) || 0
  return [
    x - container.clientLeft + inset('Left') + container.scrollLeft,
    y - container.clientTop + inset('Top') + container.scrollTop,
  ]
}

/** Logical pixels in a line of the wheel, for browsers that report lines. */
const WHEEL_LINE = 40

/** How far a wheel turns in client pixels. */
function wheelDelta(event: WheelEvent): [number, number] {
  const view = event.view ?? window
  const [x, y] = event.deltaMode === 1 ? [WHEEL_LINE, WHEEL_LINE] : event.deltaMode === 2 ? [view.innerWidth, view.innerHeight] : [1, 1]
  // Only some platforms turn the wheel sideways themselves while Shift is down.
  return event.shiftKey && event.deltaX === 0 ? [event.deltaY * y, 0] : [event.deltaX * x, event.deltaY * y]
}

/** Whether the browser can scroll something between the wheel's target and the node around it. */
function scrollsWithin(event: WheelEvent, around: HTMLElement, [deltaX, deltaY]: [number, number]) {
  const room = (delta: number, at: number, max: number) => delta < 0 ? at > 0 : delta > 0 && at < max - 1
  for (let at = event.target as Element | null; at && at !== around; at = at.parentElement) {
    const x = room(deltaX, at.scrollLeft, at.scrollWidth - at.clientWidth), y = room(deltaY, at.scrollTop, at.scrollHeight - at.clientHeight)
    if (!x && !y) continue
    const { overflowX, overflowY } = around.ownerDocument.defaultView!.getComputedStyle(at)
    if ((x && /auto|scroll/.test(overflowX)) || (y && /auto|scroll/.test(overflowY))) return true
  }
  return false
}

/**
 * Send a node's keyboard, pointer, wheel and scroll intents with the event's
 * data in `metadata`. Pointer positions are logical pixels from the node's
 * corner, before its own or an ancestor's `scale` and `rotate`, and on the
 * stage. `createDomFocus` sends the focus intents and `createDomPointer` those
 * of drags. Call the result when the node changes.
 */
export function bindSurfaceEvents(element: HTMLElement, target: EventTarget, container: HTMLElement, dispatch: (intent: Intent | undefined) => void): () => void {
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
  const place = ({ clientX, clientY }: MouseEvent) => {
    const [x, y] = positionIn(element, target.paintBounds, clientX, clientY)
    const [stageX, stageY] = stagePoint(container, clientX, clientY)
    return { x, y, stageX, stageY }
  }
  const pointer = (name: 'pointerDown' | 'pointerUp' | 'pointerMove' | 'pointerEnter' | 'pointerLeave') => (event: PointerEvent) => {
    const intent = binding(event, name)
    // Reading the rect can flush pending layout, including on ancestors of
    // the element that already handled this bubbling event.
    if (!intent) return
    send(intent, { ...place(event), button: Math.max(0, event.button) })
  }
  element.addEventListener('keydown', (event) => {
    if (event.isComposing || closesPicker(event))
      return
    const intent = binding(event, 'keyDown')
    // A key inside a modal belongs to that scope, even without a binding.
    if (target.node.modal) handled.add(event)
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
  element.addEventListener('dblclick', (event) => {
    const intent = binding(event, 'doubleClick')
    if (intent) send(intent, { ...place(event), button: 0 })
  })
  element.addEventListener('contextmenu', (event) => {
    const intent = binding(event, 'contextMenu')
    if (!intent) return
    event.preventDefault()
    // A long press has no button. The menu key gives -1.
    send(intent, { ...place(event), button: (event as PointerEvent).pointerType === 'touch' ? 0 : event.button })
  })
  element.addEventListener('scroll', (event) => {
    const intent = binding(event, 'scroll')
    if (intent) send(intent, { scrollX: element.scrollLeft, scrollY: element.scrollTop })
  })
  const wheel = (event: WheelEvent) => {
    if (event.defaultPrevented) return
    const delta = wheelDelta(event)
    if (scrollsWithin(event, element, delta)) return
    const intent = binding(event, 'wheel')
    if (!intent) return
    event.preventDefault()
    // From client to stage pixels.
    const [left, top] = stagePoint(container, 0, 0), [right, bottom] = stagePoint(container, ...delta)
    send(intent, {
      ...place(event), button: 0,
      deltaX: right - left, deltaY: bottom - top,
      shift: event.shiftKey, ctrl: event.ctrlKey, alt: event.altKey, meta: event.metaKey,
    })
  }
  // A browser scrolls more smoothly over elements that cannot stop it.
  let listening = false
  return () => {
    const wanted = !!target.node.events?.wheel
    if (wanted === listening) return
    listening = wanted
    if (wanted) element.addEventListener('wheel', wheel, { passive: false })
    else element.removeEventListener('wheel', wheel)
  }
}

/** Make a node with bindings or a drag receive pointer input, and keyboard focus for keys and sizes. */
export function exposeSurfaceEvents(element: HTMLElement, node: Node) {
  const { drag, events } = node
  if (node.accessibility?.disabled)
    return
  if (drag) {
    element.style.pointerEvents = 'auto'
    // A finger drags along the axis and still scrolls across it.
    element.style.touchAction = drag.axis === 'x' ? 'pan-y' : drag.axis === 'y' ? 'pan-x' : 'none'
    if (drag.size) {
      const { max, min = 0, value } = drag.size
      element.tabIndex = 0
      if (!isAriaRole(node.role)) element.setAttribute('role', 'separator')
      element.setAttribute('aria-orientation', drag.axis === 'y' ? 'horizontal' : 'vertical')
      for (const [name, limit] of [['now', value], ['min', min], ['max', max]] as const) {
        if (limit === undefined) element.removeAttribute(`aria-value${name}`)
        else element.setAttribute(`aria-value${name}`, String(limit))
      }
    }
  }
  if (!events)
    return
  const { keyDown, scroll: _scroll, focus: _focus, blur: _blur, ...pointer } = events
  if (Object.values(pointer).some(Boolean))
    element.style.pointerEvents = 'auto'
  if (keyDown && element.tabIndex < 0)
    element.tabIndex = 0
}
