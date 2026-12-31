import type { NativeQssCursorValue as Cursor } from '../model/qss.js'
import type { NativeUiSurfaceDragProjection as Drag, NativeUiSurfaceEventsProjection as Events, NativeUiSurfaceNodeProjection as Node, NativeUiSurfaceProjection as Surface } from '../model/surface.js'
import type { SurfaceFocusRoot, SurfaceNodeIntent } from './focus.js'
import { nativeUiLocalPoint, nativeUiPointerTarget, nativeUiScrollMetrics } from './query.js'
import { layoutBox } from './space.js'

type Point = [number, number]
type Data = Record<string, boolean | number | string>

/** Where things are on the stage. Ids have the prefix of their surface. */
export interface SurfacePointerHost {
  /** The topmost node at a stage point that takes the pointer, leaving out the nodes that `skip` accepts. */
  hit: (x: number, y: number, skip?: (id: string) => boolean) => string | undefined
  /** A stage point in logical pixels from the top left corner of a node, before it and its ancestors are transformed. */
  local: (id: string, x: number, y: number) => Point | undefined
  /** Whether a `Scroll` can still move by some of this distance. */
  canScroll: (id: string, deltaX: number, deltaY: number) => boolean
}

/** A press, move or release at a stage point. `time` is in milliseconds from any start. */
export interface SurfacePointerInput {
  x: number
  y: number
  time: number
  /** 0 for the primary button, 1 for the middle and 2 for the right one. */
  button?: number
  /** Tells fingers apart. */
  pointer?: number
  touch?: boolean
}

export interface SurfaceKeyModifiers { shift?: boolean, ctrl?: boolean, alt?: boolean, meta?: boolean }

export interface SurfaceWheelInput extends SurfaceKeyModifiers {
  x: number
  y: number
  /** Logical pixels, positive to the right and down. */
  deltaX: number
  deltaY: number
}

/** Find nodes in the surfaces themselves, the topmost last, for a host without hit testing of its own. */
export function nativeUiPointerHost(surfaces: readonly SurfaceFocusRoot[]): SurfacePointerHost {
  const owner = <T>(id: string, read: (surface: Surface, name: string) => T | undefined): T | undefined => {
    for (const { prefix, root } of surfaces) {
      const found = id.startsWith(prefix) ? read({ root }, id.slice(prefix.length)) : undefined
      if (found !== undefined) return found
    }
  }
  return {
    hit(x, y, skip) {
      for (const { prefix, root } of [...surfaces].reverse()) {
        const node = nativeUiPointerTarget({ root }, x, y, skip && (id => skip(prefix + id)))
        if (node) return prefix + node.id
      }
    },
    local(id, x, y) {
      const point = owner(id, (surface, name) => nativeUiLocalPoint(surface, name, x, y))
      return point && [point.x, point.y]
    },
    canScroll(id, deltaX, deltaY) {
      const metrics = owner(id, nativeUiScrollMetrics)
      const room = (delta: number, at: number, max: number) => delta < 0 ? at > 0 : delta > 0 && at < max
      return !!metrics && (room(deltaX, metrics.scrollX, metrics.maxScrollX) || room(deltaY, metrics.scrollY, metrics.maxScrollY))
    },
  }
}

/** Milliseconds between the presses of a double-click, and before a resting finger opens a menu. */
const DOUBLE_CLICK_TIME = 500, LONG_PRESS_TIME = 500
/** How far apart the presses of a double-click may be. */
const DOUBLE_CLICK_DISTANCE = 5
/** How far a press moves before it is no click any more. A finger is less steady. */
const MOUSE_SLOP = 4, TOUCH_SLOP = 10
const KEY_STEP = 10

interface Entry {
  id: string
  /** The id without the prefix of its surface. */
  name: string
  type: string
  /** Index of the parent, or -1 for a root. */
  parent: number
  width: number
  height: number
  disabled: boolean
  scroll: boolean
  /** A control that uses presses and moves itself. */
  control: boolean
  events: Events
  /** Set on a node that can be dragged. */
  drag?: Drag
  cursor?: Cursor
  /** While it is dragged. */
  dragCursor?: Cursor
}

interface Source {
  id: string
  name: string
  drag: Drag
  /** What moving one pixel right or down on the stage means in the node, at the press. */
  right: Point
  down: Point
}

interface Contact {
  pointer: number
  touch: boolean
  time: number
  /** The press, and the last place. */
  start: Point
  at: Point
  hit?: string
  source?: Source
  /** The source vanished. Keep it just long enough to send dragLeave. */
  retired?: boolean
  dragging: boolean
  target?: string
  /** When it opens a context menu. */
  menuAt?: number
  /** It was cancelled or opened a menu, and does nothing until it ends. */
  spent: boolean
}

const length = ([x, y]: Point) => Math.sqrt(x * x + y * y)
const distance = ([ax, ay]: Point, [bx, by]: Point) => length([ax - bx, ay - by])
const clamp = (value: number, { max = Infinity, min = 0 }: { min?: number, max?: number }) => Math.max(min, Math.min(max, value))

function defaultCursor(node: Node): Cursor | undefined {
  if (node.accessibility?.disabled || node.labelFor || node.control?.kind === 'progress') return 'default'
  if (node.control?.kind === 'textField') return 'text'
  if (node.intent || node.control) return 'pointer'
  return node.kind === 'Button' ? 'default' : undefined
}

/**
 * Double-clicks, context menus, the wheel and drags, for hosts that receive
 * pointer input themselves. The DOM backend uses it for drags. Mirrors
 * `quaui::pointer::Pointer`.
 *
 * {@link commit} the surface whenever it changes, and report every press, move
 * and release. A host still sends clicks and the plain pointer events itself,
 * before the intents returned here, but no click for a release once the
 * pointer is {@link claimed}. While {@link dragging}, no other node is hovered.
 */
export class SurfacePointer {
  private entries: Entry[] = []
  private index = new Map<string, number>()
  private contact?: Contact
  private claim?: number
  private click?: { id: string, time: number, at: Point }

  /**
   * With `dragsOnly`, the platform reports double-clicks and context menus.
   */
  constructor(private readonly options: { dragsOnly?: boolean } = {}) {}

  /** The node a pointer went down on that can be dragged. */
  get held(): string | undefined {
    return this.contact?.retired ? undefined : this.contact?.source?.id
  }

  /** The pointer that is down. */
  get pointer(): number | undefined {
    return this.contact?.pointer
  }

  /** The node that is being dragged. */
  get dragging(): string | undefined {
    return this.contact?.dragging ? this.held : undefined
  }

  /** When to call {@link tick}, for a finger that rests on a node with a context menu. */
  get deadline(): number | undefined {
    return this.contact?.menuAt
  }

  /** The press of this pointer became a drag or a context menu, or was cancelled, so its release is no click. */
  claimed(pointer = 0): boolean {
    return this.claim === pointer
  }

  /** Whether moving a finger this way drags a node. Otherwise it may scroll, after which the host calls {@link cancel}. */
  captures(deltaX: number, deltaY: number): boolean {
    const contact = this.contact
    if (!contact?.source || contact.spent || contact.retired) return false
    const { axis } = contact.source.drag
    return contact.dragging || axis === undefined || (axis === 'x') === (Math.abs(deltaX) > Math.abs(deltaY))
  }

  /** Adopt a new surface. A drag follows its node by id, and ends silently without it. */
  commit(root: Node | undefined): void {
    this.commitAll(root ? [{ prefix: '', root }] : [])
  }

  /** Adopt several surfaces that are shown together. Every id here then has its surface's prefix. */
  commitAll(surfaces: Iterable<SurfaceFocusRoot>): void {
    const before = this.entries, index = this.index
    this.entries = []
    this.index = new Map()
    for (const { prefix, root } of surfaces) this.add(prefix, root, -1)
    const retained = (id: string) => {
      const entry = this.find(id), old = index.get(id)
      return entry && !entry.disabled && old !== undefined && entry.type === before[old]!.type ? entry : undefined
    }
    const { click, contact } = this
    if (click && !retained(click.id)?.events.doubleClick) this.click = undefined
    if (!contact) return
    if (contact.target !== undefined && !retained(contact.target)?.events.drop) contact.target = undefined
    if (contact.hit !== undefined && !retained(contact.hit)) contact.hit = undefined
    if (contact.menuAt !== undefined && !this.bound(contact.hit, 'contextMenu')) contact.menuAt = undefined
    if (contact.source && !retained(contact.source.id)?.drag) contact.retired = true
  }

  press(host: SurfacePointerHost, input: SurfacePointerInput): SurfaceNodeIntent[] {
    const { button = 0, pointer = 0, time, touch = false } = input
    const at: Point = [input.x, input.y]
    const intents: SurfaceNodeIntent[] = []
    const { contact } = this
    if (contact && !contact.spent) {
      // Another finger or button. The same one again means its release was lost.
      contact.menuAt = undefined
      if (contact.pointer !== pointer || button !== 0) return intents
      intents.push(...this.cancel(host))
    }
    const hit = host.hit(...at)
    if (button === 2) {
      this.click = undefined
      return [...intents, ...this.send(host, this.bound(hit, 'contextMenu'), 'contextMenu', at, 2)]
    }
    if (button !== 0) return intents
    this.claim = undefined
    this.contact = {
      pointer, touch, time, hit,
      start: at, at,
      source: this.source(host, hit),
      dragging: false,
      menuAt: touch && this.bound(hit, 'contextMenu') ? time + LONG_PRESS_TIME : undefined,
      spent: false,
    }
    return intents
  }

  move(host: SurfacePointerHost, input: SurfacePointerInput): SurfaceNodeIntent[] {
    const { contact } = this
    if (!contact || contact.pointer !== (input.pointer ?? 0)) return []
    const intents = this.tick(host, input.time)
    if (contact.spent) return intents
    const at: Point = [input.x, input.y]
    const slop = contact.touch ? TOUCH_SLOP : MOUSE_SLOP
    if (distance(contact.start, at) > slop) contact.menuAt = undefined
    const { source } = contact
    const moved = distance(contact.at, at) > 0
    contact.at = at
    if (!source) return intents
    if (contact.retired) return [...intents, ...this.abandon(host, contact)]
    if (!moved) return intents
    if (!contact.dragging) {
      if (length(this.travel(contact)) <= slop) return intents
      contact.dragging = true
      contact.menuAt = undefined
      this.claim = contact.pointer
      intents.push(...this.sendDrag(host, contact, 'dragStart'))
    }
    intents.push(...this.sendDrag(host, contact, 'drag'))
    if (!source.drag.size) intents.push(...this.aim(host, contact))
    return intents
  }

  release(host: SurfacePointerHost, input: SurfacePointerInput): SurfaceNodeIntent[] {
    const { button = 0, pointer = 0 } = input
    const { contact } = this
    if (!contact || contact.pointer !== pointer || button !== 0) return []
    const intents = this.move(host, input)
    this.contact = undefined
    if (contact.dragging) {
      if (contact.target !== undefined) intents.push(...this.sendTarget(host, contact, 'drop'))
      return [...intents, ...this.sendDrag(host, contact, 'dragEnd', { cancelled: false })]
    }
    const pressed = this.bound(contact.hit, 'doubleClick')
    const last = this.click
    this.click = undefined
    if (contact.spent || !pressed || pressed !== this.bound(host.hit(...contact.at), 'doubleClick')) return intents
    if (last?.id === pressed.id && contact.time - last.time <= DOUBLE_CLICK_TIME && distance(last.at, contact.start) <= DOUBLE_CLICK_DISTANCE)
      return [...intents, ...this.send(host, pressed, 'doubleClick', contact.at, 0)]
    this.click = { id: pressed.id, time: contact.time, at: contact.start }
    return intents
  }

  /**
   * End a drag without a drop: the system took the pointer, the window lost it
   * or the finger scrolls instead. A changed size goes back to its start.
   */
  cancel(host: SurfacePointerHost): SurfaceNodeIntent[] {
    const { contact } = this
    this.click = undefined
    if (!contact || contact.spent) return []
    const { dragging, source } = contact
    contact.menuAt = undefined
    contact.spent = true
    contact.dragging = false
    this.claim = contact.pointer
    if (!dragging || !source) return []
    const intents = contact.target === undefined ? [] : this.sendTarget(host, contact, 'dragLeave')
    contact.target = undefined
    if (contact.retired) return intents
    if (source.drag.size) {
      const changed = this.size(source, this.travel(contact)) !== this.size(source, [0, 0])
      contact.start = contact.at
      if (changed) intents.push(...this.sendDrag(host, contact, 'drag'))
    }
    return [...intents, ...this.sendDrag(host, contact, 'dragEnd', { cancelled: true })]
  }

  /** Time passed without input. Call it at {@link deadline}. */
  tick(host: SurfacePointerHost, time: number): SurfaceNodeIntent[] {
    const { contact } = this
    if (contact?.menuAt === undefined || time < contact.menuAt) return []
    contact.menuAt = undefined
    contact.spent = true
    this.claim = contact.pointer
    return this.send(host, this.bound(contact.hit, 'contextMenu'), 'contextMenu', contact.start, 0)
  }

  /**
   * What the wheel does: the innermost node there with `onWheel`, or viewport
   * that can still move that way, takes it. The host moves the viewport `scroll`.
   */
  wheel(host: SurfacePointerHost, input: SurfaceWheelInput): { scroll?: string, intents: SurfaceNodeIntent[] } {
    const { alt = false, ctrl = false, deltaX, deltaY, meta = false, shift = false, x, y } = input
    const hit = host.hit(x, y)
    for (let entry = hit === undefined ? undefined : this.find(hit); entry; entry = this.entries[entry.parent]) {
      if (entry.events.wheel && !entry.disabled)
        return { intents: this.send(host, entry, 'wheel', [x, y], 0, { deltaX, deltaY, shift, ctrl, alt, meta }) }
      if (entry.scroll && host.canScroll(entry.id, deltaX, deltaY)) return { scroll: entry.id, intents: [] }
    }
    return { intents: [] }
  }

  /**
   * A key, named as in the DOM, with the focused node. Escape cancels a drag,
   * the menu key or Shift+F10 opens a context menu, and arrows, Home and End
   * change a size. `undefined` when it does none of these.
   */
  key(host: SurfacePointerHost, focused: string | undefined, key: string, { alt, ctrl, meta, shift }: SurfaceKeyModifiers = {}): SurfaceNodeIntent[] | undefined {
    if (key === 'Escape') return this.dragging !== undefined ? this.cancel(host) : undefined
    const entry = focused === undefined ? undefined : this.find(focused)
    if (!entry) return undefined
    if (key === 'ContextMenu' || (key === 'F10' && shift)) {
      const bound = this.bound(entry.id, 'contextMenu')
      return bound && this.send(host, bound, 'contextMenu', this.center(host, entry), -1)
    }
    const { axis, size } = entry.drag ?? {}
    if (!size || alt || ctrl || meta) return undefined
    const [less, more] = axis === 'y' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight']
    const next = key === less ? clamp(size.value - KEY_STEP, size)
      : key === more ? clamp(size.value + KEY_STEP, size)
        : key === 'Home' ? size.min ?? 0
          : key === 'End' && size.max !== undefined ? clamp(size.max, size) : undefined
    if (next === undefined) return undefined
    if (next === size.value) return []
    const change = next - size.value
    const data = { dx: axis === 'y' ? 0 : change, dy: axis === 'y' ? change : 0, size: next }
    const center = this.center(host, entry)
    return [...this.send(host, entry, 'drag', center, -1, data), ...this.send(host, entry, 'dragEnd', center, -1, { ...data, cancelled: false })]
  }

  /** The pointer shape at a stage point: the dragged node's, or that of the innermost node there with one. */
  cursor(host: SurfacePointerHost, x: number, y: number): Cursor {
    const dragged = this.dragging
    const hit = dragged ?? host.hit(x, y)
    for (let entry = hit === undefined ? undefined : this.find(hit); entry; entry = this.entries[entry.parent]) {
      const cursor = dragged === undefined ? entry.cursor : entry.dragCursor
      if (cursor) return cursor
    }
    return 'default'
  }

  private add(prefix: string, node: Node, parent: number) {
    if (node.visible === false) return
    const { control, drag, events = {}, runs, stateStyles, style } = node
    const { height, width } = layoutBox(node.bounds, style)
    const index = this.entries.length
    const id = prefix + node.id
    const disabled = !!node.accessibility?.disabled
    const cursor = stateStyles?.hover?.style?.cursor ?? style?.cursor ?? defaultCursor(node)
    this.index.set(id, index)
    this.entries.push({
      id, parent, disabled, events, cursor,
      name: node.id,
      type: node.kind,
      width,
      height,
      scroll: node.kind === 'Scroll',
      control: !!control && control.kind !== 'progress',
      drag: disabled ? undefined : drag ?? (events.dragStart || events.drag || events.dragEnd ? {} : undefined),
      dragCursor: stateStyles?.active?.style?.cursor ?? cursor,
    })
    // Links in the text belong to it.
    for (const { accessibility, id: run, intent } of runs ?? []) {
      if (run === undefined || !intent) continue
      const cursor = accessibility?.disabled ? 'default' : 'pointer'
      this.index.set(prefix + run, this.entries.length)
      this.entries.push({ id: prefix + run, name: run, type: 'Span', parent: index, width: 0, height: 0, disabled: false, scroll: false, control: false, events: {}, cursor, dragCursor: cursor })
    }
    for (const child of node.children ?? []) this.add(prefix, child, index)
  }

  private find(id: string): Entry | undefined {
    const index = this.index.get(id)
    return index === undefined ? undefined : this.entries[index]
  }

  /** The innermost enabled node with this binding, at or around a node. */
  private bound(id: string | undefined, event: keyof Events): Entry | undefined {
    if (this.options.dragsOnly && (event === 'contextMenu' || event === 'doubleClick')) return undefined
    let entry = id === undefined ? undefined : this.find(id)
    while (entry && (entry.disabled || !entry.events[event])) entry = this.entries[entry.parent]
    return entry
  }

  private source(host: SurfacePointerHost, id: string | undefined): Source | undefined {
    let entry = id === undefined ? undefined : this.find(id)
    while (entry && !entry.drag) {
      if (entry.control && !entry.disabled) return undefined
      entry = this.entries[entry.parent]
    }
    if (!entry?.drag) return undefined
    // Far apart, so that a node small on the stage is measured exactly.
    const [origin, right, down] = [host.local(entry.id, 0, 0), host.local(entry.id, 1024, 0), host.local(entry.id, 0, 1024)]
    if (!origin || !right || !down) return undefined
    const unit = ([x, y]: Point): Point => [(x - origin[0]) / 1024, (y - origin[1]) / 1024]
    return { id: entry.id, name: entry.name, drag: entry.drag, right: unit(right), down: unit(down) }
  }

  /** The dragged node is gone or cannot be dragged any more. */
  private abandon(host: SurfacePointerHost, contact: Contact): SurfaceNodeIntent[] {
    const intents = contact.target === undefined ? [] : this.sendTarget(host, contact, 'dragLeave')
    contact.spent = contact.dragging
    contact.source = undefined
    contact.dragging = false
    contact.target = undefined
    return intents
  }

  /** How far the pointer moved since the press, in the source's own pixels and along its axis. */
  private travel({ at, source, start }: Contact): Point {
    const { drag: { axis }, down, right } = source!
    const x = at[0] - start[0], y = at[1] - start[1]
    // Adding 0 turns -0 into 0.
    return [axis === 'y' ? 0 : right[0] * x + down[0] * y + 0, axis === 'x' ? 0 : right[1] * x + down[1] * y + 0]
  }

  private size({ drag: { axis, size } }: Source, [dx, dy]: Point): number {
    return clamp(size!.value + (axis === 'y' ? dy : dx), size!)
  }

  private within(id: string, ancestor: string): boolean {
    let entry = this.find(id)
    while (entry && entry.id !== ancestor) entry = this.entries[entry.parent]
    return !!entry
  }

  /** Find the drop target under the pointer, which nothing in the dragged node is. */
  private aim(host: SurfacePointerHost, contact: Contact): SurfaceNodeIntent[] {
    const { id } = contact.source!
    const next = this.bound(host.hit(...contact.at, hit => this.within(hit, id)), 'drop')?.id
    if (next === contact.target) return []
    const intents = contact.target === undefined ? [] : this.sendTarget(host, contact, 'dragLeave')
    contact.target = next
    return next === undefined ? intents : [...intents, ...this.sendTarget(host, contact, 'dragEnter')]
  }

  /** The middle of a node on the stage. */
  private center(host: SurfacePointerHost, entry: Entry): Point {
    while (entry.type === 'Span' && this.entries[entry.parent]) entry = this.entries[entry.parent]!
    const [origin, right, down] = [host.local(entry.id, 0, 0), host.local(entry.id, 1024, 0), host.local(entry.id, 0, 1024)]
    if (!origin || !right || !down) return [0, 0]
    const a = (right[0] - origin[0]) / 1024, b = (right[1] - origin[1]) / 1024
    const c = (down[0] - origin[0]) / 1024, d = (down[1] - origin[1]) / 1024
    const x = entry.width / 2 - origin[0], y = entry.height / 2 - origin[1], area = a * d - b * c
    return area === 0 ? [0, 0] : [(d * x - c * y) / area, (a * y - b * x) / area]
  }

  private send(host: SurfacePointerHost, entry: Entry | undefined, event: keyof Events, [stageX, stageY]: Point, button: number, data?: Data): SurfaceNodeIntent[] {
    const intent = entry?.events[event]
    if (!intent) return []
    const [x, y] = host.local(entry.id, stageX, stageY) ?? [0, 0]
    return [{ id: entry.id, intent: { ...intent, metadata: { ...intent.metadata, x, y, stageX, stageY, button, ...data } } }]
  }

  private sendDrag(host: SurfacePointerHost, contact: Contact, event: 'dragStart' | 'drag' | 'dragEnd', data?: Data): SurfaceNodeIntent[] {
    const source = contact.source!, [dx, dy] = this.travel(contact)
    return this.send(host, this.find(source.id), event, contact.at, 0, { dx, dy, ...source.drag.size ? { size: this.size(source, [dx, dy]) } : {}, ...data })
  }

  private sendTarget(host: SurfacePointerHost, { at, source, target }: Contact, event: 'dragEnter' | 'dragLeave' | 'drop'): SurfaceNodeIntent[] {
    const { drag: { data }, name } = source!
    return this.send(host, this.find(target!), event, at, 0, { source: name, ...data === undefined ? {} : { data } })
  }
}
