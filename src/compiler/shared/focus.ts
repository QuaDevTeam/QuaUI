import type { NativeUiSurfaceIntentProjection as Intent, NativeUiSurfaceNodeProjection as Node } from '../model/surface.js'

/** One of the surfaces a host shows together. `prefix` goes before its node ids. */
export interface SurfaceFocusRoot {
  prefix: string
  root: Node
}

/** An intent and the node that sends it. */
export interface SurfaceNodeIntent {
  id: string
  intent: Intent
}

interface Entry {
  id: string
  /** Kind and control. A node that changes either is a new component. */
  type: string
  /** Index of the parent, or -1 for a root. */
  parent: number
  /** This node and everything around it is visible. */
  shown: boolean
  /** Tab stops here. */
  focusable: boolean
  /** Content the host mounted, which can take focus on its own terms. */
  embed: boolean
  modal: boolean
  autoFocus: boolean
  textField: boolean
  /** Radios with the same group are one stop. */
  group?: string
  checked: boolean
  focus?: Intent
  blur?: Intent
  keyDown?: Intent
}

/** An open modal, and the nodes to give focus back to, best first. */
interface Scope {
  id: string
  type: string
  restore: string[]
}

function isFocusable(node: Node): boolean {
  if (node.modal || node.accessibility?.disabled) return false
  if (node.control) return node.control.kind !== 'progress'
  if (node.kind === 'Backdrop') return false
  return !!node.intent || !!node.drag?.size || !!node.events?.keyDown || node.kind === 'Scroll'
    || (node.kind === 'Button' && !!node.events && Object.values(node.events).some(Boolean))
}

/**
 * Which node has keyboard focus, for hosts that own it themselves. The DOM
 * backend drives the browser's focus with it. Mirrors `quaui::focus::Focus`.
 *
 * {@link commit} the surface whenever it changes, then report input with
 * {@link press}, {@link step}, {@link focus} and {@link setKeyboard}. Each call
 * returns the `onFocus` and `onBlur` intents to dispatch once the host has
 * adopted the change, after the lifecycle intents of the same commit.
 */
export class SurfaceFocus {
  private entries: Entry[] = []
  private index = new Map<string, number>()
  /** Open modals, the most recent last. */
  private scopes: Scope[] = []
  private focused?: string
  /** The host's focus is in here: on `focused`, or on the open modal's container. */
  private held = false
  private visible = true
  /** The last input came from a key or a controller. Browsers start this way too. */
  private keyboard = true

  /** The focused node, to paint and to edit text in. */
  get current(): string | undefined {
    return this.focused
  }

  /** The container of the open modal, which limits where focus can go. */
  get scope(): string | undefined {
    return this.scopes.at(-1)?.id
  }

  /** The node that receives keys: {@link current}, or the open modal's container while nothing in it has focus. */
  get holder(): string | undefined {
    return this.held ? this.focused ?? this.scope : undefined
  }

  /** Whether `:focus-visible` matches {@link current}. */
  get focusVisible(): boolean {
    return this.focused !== undefined && (this.visible || !!this.find(this.focused)?.textField)
  }

  /** Adopt a new surface. Focus follows node ids, opens and closes modals and applies `autoFocus`. */
  commit(root: Node | undefined): SurfaceNodeIntent[] {
    return this.commitAll(root ? [{ prefix: '', root }] : [])
  }

  /** Adopt several surfaces that are shown together, in stacking order. Every id here then has its surface's prefix. */
  commitAll(surfaces: Iterable<SurfaceFocusRoot>): SurfaceNodeIntent[] {
    const before = this.entries, beforeIndex = this.index
    this.entries = []
    this.index = new Map()
    for (const { prefix, root } of surfaces) this.add(prefix, root, -1, true)
    const previous = (entry: Entry) => {
      const index = beforeIndex.get(entry.id)
      return index !== undefined && before[index]!.type === entry.type ? before[index] : undefined
    }

    // Close modals that are gone. What opened a closed modal gets focus back,
    // or passes that on to a modal still open above it.
    const open: Scope[] = []
    let restore: string[] = []
    for (const scope of this.scopes) {
      const entry = this.find(scope.id)
      if (entry?.shown && entry.modal && entry.type === scope.type) {
        scope.restore.push(...restore)
        restore = []
        open.push(scope)
      }
      else restore = [...scope.restore, ...restore]
    }
    const kept = new Set(open.map(scope => scope.id))
    let opened = false
    for (const entry of this.entries) {
      if (!entry.modal || !entry.shown || kept.has(entry.id)) continue
      open.push({ id: entry.id, type: entry.type, restore: opened ? [] : [...this.focused === undefined ? [] : [this.focused], ...restore] })
      opened = true
    }
    this.scopes = open

    const old = this.focused === undefined ? undefined : before[beforeIndex.get(this.focused)!]
    const available = (id: string | undefined) => {
      const entry = id === undefined ? undefined : this.find(id)
      return entry && this.accepts(entry) ? entry.id : undefined
    }
    const survives = old && this.find(old.id)?.type === old.type
    const auto = this.entries.find(entry => entry.autoFocus && entry.focusable && !previous(entry)?.shown && this.accepts(entry))
    let next = auto?.id ?? (survives ? available(old.id) : undefined)
    if (next === undefined && !opened && this.held) next = restore.find(id => available(id))
    this.held = next !== undefined || opened || (this.held && open.length > 0)
    return this.move(next, survives ? this.find(old.id) : null)
  }

  /** Focus a node, or drop focus to the open modal's container without one. A node that cannot take focus changes nothing. */
  focus(id?: string): SurfaceNodeIntent[] {
    const entry = id === undefined || id === this.scope ? undefined : this.find(id)
    if (id !== undefined && id !== this.scope && !(entry && this.accepts(entry))) return []
    this.held = !!entry || this.scopes.length > 0
    return this.move(entry?.id)
  }

  /** Focus what a pointer press on a node focuses: the nearest focusable node around it. Omit the id for a press beside the surface. */
  press(id?: string): SurfaceNodeIntent[] {
    const inside = id === undefined ? undefined : this.index.get(id)
    if (this.scopes.length && (inside === undefined || !this.contains(inside))) return []
    let at = inside ?? -1
    while (at >= 0 && !this.entries[at]!.focusable && this.entries[at]!.id !== this.scope) at = this.entries[at]!.parent
    const target = at < 0 ? undefined : this.entries[at]!.id
    this.setKeyboard(false)
    // Pressing the focused node keeps its ring, as in browsers.
    return this.held && target === this.focused ? [] : this.focus(target)
  }

  /** Move to the next or previous stop as Tab does, wrapping around. */
  step(direction: 1 | -1, accept?: (id: string) => boolean): SurfaceNodeIntent[] {
    this.setKeyboard(true)
    const order = this.order(accept)
    if (!order.length) return []
    const at = this.focused === undefined ? -1 : order.indexOf(this.focused)
    if (at >= 0) return this.focus(order[(at + direction + order.length) % order.length])
    // Not a stop itself, such as an unselected radio or the modal's container.
    const from = this.held ? this.index.get(this.focused ?? this.scope!) : undefined
    const group = from === undefined ? undefined : this.entries[from]!.group
    const stops = group === undefined ? order : order.filter(id => this.find(id)!.group !== group)
    const next = from === undefined ? undefined : direction > 0
      ? stops.find(id => this.index.get(id)! > from)
      : stops.filter(id => this.index.get(id)! < from).at(-1)
    return this.focus(next ?? (direction > 0 ? stops[0] : stops.at(-1)) ?? order[0])
  }

  /** The nodes that can take focus now, in document order: those within the open modal, or all. A controller moves through these. */
  focusable(): string[] {
    return this.entries.filter(entry => entry.focusable && this.accepts(entry)).map(({ id }) => id)
  }

  /** The nodes Tab stops at: {@link focusable} with one radio per group. `accept` leaves out nodes the host cannot reach now. */
  order(accept?: (id: string) => boolean): string[] {
    const stops = this.entries.filter(entry => entry.focusable && this.accepts(entry) && (!accept || accept(entry.id)))
    const radios = new Map<string, string>()
    for (const { checked, group, id } of stops) {
      if (group !== undefined && (checked || !radios.has(group))) radios.set(group, id)
    }
    return stops.filter(({ group, id }) => group === undefined || radios.get(group) === id).map(({ id }) => id)
  }

  /**
   * Whether the last input came from a key or a controller. Then focus shows
   * its ring; otherwise the next node to gain focus does not. {@link press}
   * and {@link step} set this themselves.
   */
  setKeyboard(keyboard: boolean): void {
    this.keyboard = keyboard
    this.visible ||= keyboard
  }

  /** The `keyDown` intent that receives keys now: the innermost one at or around {@link holder}. */
  keyBinding(): SurfaceNodeIntent | undefined {
    const holder = this.holder
    for (let at = holder === undefined ? -1 : this.index.get(holder)!; at >= 0; at = this.entries[at]!.parent) {
      const { id, keyDown } = this.entries[at]!
      if (keyDown) return { id, intent: keyDown }
    }
  }

  /** Focus went to something outside these surfaces, even from an open modal. */
  release(): SurfaceNodeIntent[] {
    this.held = false
    return this.move(undefined)
  }

  private add(prefix: string, node: Node, parent: number, visible: boolean) {
    const { control, events } = node
    const shown = visible && node.visible !== false
    const index = this.entries.length
    const id = prefix + node.id
    this.entries.push({
      id, parent, shown,
      type: control ? `${node.kind}/${control.kind}` : node.kind,
      focusable: shown && isFocusable(node),
      embed: shown && node.kind === 'Embed',
      modal: node.modal === true,
      autoFocus: node.autoFocus === true,
      textField: control?.kind === 'textField',
      group: control?.kind === 'radio' && control.name ? prefix + control.name : undefined,
      checked: control?.kind === 'radio' && control.checked,
      focus: events?.focus, blur: events?.blur, keyDown: events?.keyDown,
    })
    this.index.set(id, index)
    // The links in a text follow it.
    for (const { accessibility, id, intent } of node.runs ?? []) {
      if (id === undefined || !intent) continue
      this.index.set(prefix + id, this.entries.length)
      this.entries.push({ id: prefix + id, parent: index, shown, type: 'Span', focusable: shown && !accessibility?.disabled, embed: false, modal: false, autoFocus: false, textField: false, checked: false })
    }
    for (const child of node.children ?? []) this.add(prefix, child, index, shown)
  }

  private find(id: string): Entry | undefined {
    const index = this.index.get(id)
    return index === undefined ? undefined : this.entries[index]
  }

  private contains(index: number): boolean {
    const scope = this.scope
    if (scope === undefined) return true
    let at = index
    while (at >= 0 && this.entries[at]!.id !== scope) at = this.entries[at]!.parent
    return at >= 0
  }

  private accepts(entry: Entry): boolean {
    return (entry.focusable || entry.embed) && this.contains(this.index.get(entry.id)!)
  }

  /** `from` is null when the node losing focus is gone. */
  private move(next: string | undefined, from: Entry | null | undefined = this.focused === undefined ? null : this.find(this.focused)): SurfaceNodeIntent[] {
    if (next === this.focused) return []
    this.focused = next
    this.visible = this.keyboard
    const intents: SurfaceNodeIntent[] = []
    if (from?.blur) intents.push({ id: from.id, intent: from.blur })
    const focus = next === undefined ? undefined : this.find(next)!.focus
    if (focus) intents.push({ id: next!, intent: { ...focus, metadata: { ...focus.metadata, focusVisible: this.focusVisible } } })
    return intents
  }
}
