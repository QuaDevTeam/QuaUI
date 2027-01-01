import type {
  NativeUiSurfaceIntentProjection as Intent,
  NativeUiSurfaceNodeProjection as Node,
  NativeUiSurfaceRangeControlProjection as RangeControl,
  NativeUiSurfaceTextFieldControlProjection as TextControl,
} from '../compiler/model/surface.js'
import type { NativeUiSurfaceCanvasProjection } from '../compiler/model/canvas.js'
import type { LayerShader } from '../jsx/types.js'
import { CanvasBuilder } from '../jsx/canvas.js'
import { nativeUiAcceptedText, nativeUiFieldNumber, nativeUiFileIntent, nativeUiInsertText, nativeUiRangeIntent, nativeUiRangeKeyIntents, nativeUiRangePosition, nativeUiStepNumber, nativeUiTextIntent, nativeUiToggleIntent, RangeDrag } from '../compiler/shared/controls.js'
import { nativeUiSurfaceIndicator, type NativeUiSurfaceIndicator } from '../compiler/shared/indicator.js'
import { LAZY_IMAGE_MARGIN } from '../compiler/shared/assets.js'
import { nativeUiSurfaceCanvasHitTest, sanitizeCanvasProjection } from '../compiler/shared/canvas.js'
import { nativeQssContentBounds, nativeQssPaddingBounds } from '../compiler/projection/layout.js'
import { SurfaceLifecycle } from '../compiler/shared/lifecycle.js'
import { isAriaRole } from '../compiler/shared/roles.js'
export { observeDomViewport, type DomViewport } from './viewport.js'
import { nativeUiInteractionState } from '../compiler/shared/motion.js'
import { contentBox, paintedRotation, paintedScale, placementBox, rotatePoint } from '../compiler/shared/space.js'
import { movesElement, syncAnimations, type RunningAnimation } from './animation.js'
import { applyQuiStyle, borderImageCss, createBoxPainter, transitionList } from './style.js'
import { bindSurfaceEvents, exposeSurfaceEvents, positionIn } from './events.js'
import { createDomFocus } from './focus.js'
import { startFilePicker } from './files.js'
import { createDomPointer, type DomPointer } from './pointer.js'
import { canvasPixels, paintCanvasPixels } from './canvas.js'
import { createDomRuns } from './runs.js'

export { createDomPointer, type DomPointer } from './pointer.js'
export { pickFiles, type PickFilesOptions } from './files.js'
export { createDomTextMeasure, type DomTextMeasure } from './text-measure.js'
export { paintDomCanvas } from './canvas.js'

/** An SVG of a base control's mark in its border-box coordinates, used as a background. */
function indicatorImage(mark: NativeUiSurfaceIndicator, origin: { x: number, y: number }, width: number, height: number, color: string) {
  const fill = `fill="${color}"`
  const shape = mark.kind === 'check'
    ? `<polyline points="${mark.points.map(([x, y]) => `${x - origin.x},${y - origin.y}`).join(' ')}" fill="none" stroke="${color}" stroke-width="${mark.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>`
    : mark.kind === 'dot'
      ? `<circle cx="${mark.rect.x - origin.x + mark.rect.width / 2}" cy="${mark.rect.y - origin.y + mark.rect.height / 2}" r="${mark.rect.width / 2}" ${fill}/>`
      : `<rect x="${mark.rect.x - origin.x}" y="${mark.rect.y - origin.y}" width="${mark.rect.width}" height="${mark.rect.height}" rx="${mark.rect.height / 2}" ${fill}/>`
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${shape}</svg>`)}")`
}

function borderInset(element: HTMLElement | null, side: 'Left' | 'Top') {
  if (!element || element.style[`border${side}Style`] === 'none') return 0
  return Number.parseFloat(element.style[`border${side}Width`]) || 0
}

function syncTextFieldType(input: HTMLInputElement, password: boolean, composing: boolean) {
  const type = password ? 'password' : 'text'
  // Changing the input type cancels the IME's replacement range. Defer a
  // reveal until commit, but always conceal immediately, even without CSS.
  if (composing && input.type !== type) {
    if (!password) return
    if (input.ownerDocument.defaultView?.CSS?.supports?.('-webkit-text-security', 'disc')) {
      input.style.setProperty('-webkit-text-security', 'disc', 'important')
      return
    }
  }
  if (input.type !== type) input.type = type
  input.style.removeProperty('-webkit-text-security')
}

type Field = HTMLInputElement | HTMLTextAreaElement
function fieldSelection(input: Field) {
  return {
    value: input.value, start: input.selectionStart ?? 0, end: input.selectionEnd ?? 0,
    direction: input.selectionDirection ?? 'none',
  }
}
type FieldSelection = ReturnType<typeof fieldSelection> & { inserted?: string }

// DOM selections count UTF-16 units. The surface limits the inserted text in
// Unicode scalar values, keeping both sides of the original selection intact.
function insertFieldText(control: TextControl, value: string, start: number, end: number, inserted: string) {
  const from = Array.from(value.slice(0, start)).length
  const to = from + Array.from(value.slice(start, end)).length
  return nativeUiInsertText(control, value, from, to, inserted)
}

function acceptInsertion(input: Field, control: TextControl, before: FieldSelection): boolean {
  const { value, direction } = before
  let { start, end } = before
  // Autofill and spell correction can replace more than the selection.
  if (!input.value.startsWith(value.slice(0, start)) || !input.value.endsWith(value.slice(end))
    || input.value.length < start + value.length - end) {
    start = 0
    end = value.length
  }
  const actual = input.value.slice(start, input.value.length - (value.length - end))
  const inserted = before.inserted ?? actual
  if (inserted === actual && (control.maxLength === undefined || input.value.length <= control.maxLength)
    && inserted && nativeUiAcceptedText(control, inserted) === inserted) return true
  const result = insertFieldText(control, value, start, end, inserted)
  if (!result) {
    input.value = value
    input.setSelectionRange(before.start, before.end, direction)
    return false
  }
  if (input.value !== result.text || before.inserted !== undefined) {
    input.value = result.text
    const caret = result.text.length - (value.length - end)
    input.setSelectionRange(caret, caret)
  }
  return true
}

/** A key or pointer may move the slider again before the application responds. */
function rangeAtPosition(control: RangeControl, value: number): RangeControl {
  return control.scale ? { ...control, scale: { ...control.scale, value } } : { ...control, selectedIndex: value }
}

function placeElement(parent: HTMLElement, child: HTMLElement, before: Element | null) {
  if (child.parentNode && child.isConnected === parent.isConnected && typeof parent.moveBefore === 'function') {
    parent.moveBefore(child, before)
    return
  }
  const focused = parent.ownerDocument.activeElement as HTMLElement | null
  parent.insertBefore(child, before)
  if (focused && child.contains(focused) && focused !== parent.ownerDocument.activeElement)
    focused.focus({ preventScroll: true })
}

export type DomEmbedTarget = HTMLElement | SVGElement

export interface DomEmbedMountContext {
  node: Node
  provenance?: Node['provenance']
  contentBounds: { x: number, y: number, width: number, height: number }
}

export interface DomEmbedHandle {
  element?: DomEmbedTarget
  update?: (embed: NonNullable<Node['embed']>, context: DomEmbedMountContext) => void
  dispose?: () => void
}

export type DomEmbedHandler = (
  container: HTMLElement,
  embed: NonNullable<Node['embed']>,
  context: DomEmbedMountContext,
) => DomEmbedHandle | DomEmbedTarget | (() => void) | void

export type DomEmbedBinding = DomEmbedTarget | DomEmbedHandle | DomEmbedHandler

export interface DomSurfaceOptions {
  container: HTMLElement
  /** Handlers for named ui/intent actions. Each activation calls one matching handler. */
  actions?: Readonly<Record<string, (intent: Intent) => void>>
  /** Arbitrary on-screen DOM elements, handles, or mount callbacks keyed by `<Embed>` `src`, `id`, or `type`. */
  embeds?: Readonly<Record<string, DomEmbedBinding>>
  /** Optional fallback resolver when an `<Embed>` node's `src`, `id`, or `type` is not statically registered in `embeds`. */
  resolveEmbed?: (embed: NonNullable<Node['embed']>, context: DomEmbedMountContext) => DomEmbedBinding | undefined
  /** Shared by surfaces that nodes can be dragged between. A surface without one drags within itself. */
  pointer?: DomPointer
  /** Physical pixels per CSS pixel of the container, for `Canvas` bitmaps. Include any scale applied
   * outside the container, such as a fitted stage. Defaults to the window's device pixel ratio. */
  pixelRatio?: number
  /** Receives unbound actions and custom events. */
  onIntent?: (intent: Intent) => void
  /** Optional observer notified when `setShaders` or `updateShader` mutates a node's layer shaders in place. */
  onShadersChange?: (nodeId: string, shaders: readonly LayerShader[]) => void
  onError?: (error: unknown) => void
  /** Host-managed URL leases for package assets. Standalone surfaces resolve relative URLs directly. */
  acquireImage?: DomSurfaceOptions['acquireAsset']
  acquireAsset?: (
    image: NonNullable<Node['image']>,
    provenance: Node['provenance'],
    revision: number,
    onChange: (url?: string, error?: Error) => void,
  ) => { dispose: () => void }
}

// Opacity on a shared ancestor makes it a backdrop root. Fade the backdrop
// and its siblings separately through transparent layout wrappers so the
// backdrop can keep sampling the page underneath throughout the transition.
function pageLayers(root: Node): Set<string> {
  const layers = new Set<string>()
  function visit(node: Node): boolean {
    if (node.style?.backdropFilter) {
      layers.add(node.id)
      return true
    }
    const { style } = node
    if (!node.children?.length || node.text || (node.opacity ?? 1) < 1 || (style?.opacity ?? 1) < 1
      || style?.backgroundImage || (style?.backgroundColor && style.backgroundColor !== 'transparent'))
      return false
    const siblings = node.children.filter(child => !visit(child))
    if (siblings.length === node.children.length)
      return false
    for (const child of siblings)
      layers.add(child.id)
    return true
  }
  if (!visit(root))
    layers.add(root.id)
  return layers
}

/** Mount and reconcile a resolved surface in logical CSS pixels. */
export function createDomSurface(options: DomSurfaceOptions) {
  type Entry = ReturnType<typeof createEntry>
  const entries = new Map<string, Entry>()
  const emptyCanvas: NativeUiSurfaceCanvasProjection = { commands: [] }
  const boxes = createBoxPainter(options.container.ownerDocument)
  let imageObserver: IntersectionObserver | undefined
  const embedBindings = new Map<string, DomEmbedBinding>(Object.entries(options.embeds ?? {}))
  let disposed = false
  let revision = 0
  let lastRoot: Node | undefined
  let layers: Set<string> | undefined
  let pageOpacity = 1
  let pixelRatio = options.pixelRatio
  // Radio names are scoped to this surface so separate mounts never share a group.
  const radioScope = `qui-${Math.random().toString(36).slice(2)}`
  const deliver = (intent: Intent) => {
    const { actions } = options
    if (intent.event === 'ui/intent' && intent.action && actions && Object.hasOwn(actions, intent.action)) {
      const handler = actions[intent.action]
      if (typeof handler === 'function') {
        handler(intent)
        return
      }
    }
    options.onIntent?.(intent)
  }
  const lifecycle = new SurfaceLifecycle(deliver)
  const focus = createDomFocus({ container: options.container, element: id => entries.get(id)?.element ?? runElement(id), deliver })
  const pointer = (options.pointer ?? createDomPointer()).attach({
    container: options.container,
    root: () => lastRoot,
    mounted: id => entries.get(id),
    setPressed(id, pressed) {
      const entry = entries.get(id)
      if (!entry || entry.pressed === pressed) return
      entry.pressed = pressed
      paintEntry(entry)
    },
    deliver,
  })
  /** Links and named spans live in their text's element. */
  const runOwners = new Map<string, Entry>()
  function runElement(id: string) {
    return runOwners.get(id)?.runs?.element(id)
  }
  let pendingFile: { current: () => boolean, release: () => void } | undefined
  function openFiles(entry: Entry, direct: boolean): boolean {
    const { element, modalId, effectiveVisible, node: { control } } = entry
    if (control?.kind !== 'file' || (direct && !effectiveVisible)) return false
    const modalRevision = focus.modalRevision
    const config = JSON.stringify(control)
    const current = () => !disposed && entries.get(entry.id) === entry && element.isConnected
      && entry.effectiveVisible === effectiveVisible && !entry.node.accessibility?.disabled
      && entry.modalId === modalId && focus.scope === modalId && focus.modalRevision === modalRevision
      && JSON.stringify(entry.node.control) === config
    // Explicit activation keeps focus on the author's trigger. Direct activation
    // can synchronously replace the picker in an onFocus handler.
    if (!current() || (direct && (!focus.focus(entry.id) || !current()))) return false
    const clear = () => {
      if (pendingFile?.current === current) pendingFile = undefined
    }
    const release = startFilePicker(element.ownerDocument, control, files => {
      clear()
      if (!current()) return
      if (files.length) entry.files = files
      const intent = nativeUiFileIntent(control, files.map(file => file.name))
      if (intent) deliver(intent)
    }, clear)
    if (!release) return false
    pendingFile = { current, release }
    return true
  }
  const tagFor = (node: Node) => node.video || node.kind === 'Video' ? 'video' : node.audio || node.kind === 'Audio' ? 'audio' :
     node.control?.kind === 'select' ? 'select' : node.control?.kind === 'textField' && node.control.multiline ? 'textarea'
       : ['range', 'textField', 'checkbox', 'radio'].includes(node.control?.kind ?? '') ? 'input' : node.kind === 'Button' ? 'button' : node.kind === 'Image' ? 'img' : 'div'
  /** Checkbox and radio inputs always show the application's state, even after a native toggle. */
  const syncChecked = () => {
    for (const { element, node } of entries.values()) {
      if (node.control?.kind === 'checkbox' || node.control?.kind === 'radio') {
        (element as HTMLInputElement).checked = node.control.checked
        ;(element as HTMLInputElement).indeterminate = node.control.kind === 'checkbox' && node.control.indeterminate === true
      }
    }
  }
  // Browsers can round a range's value even with step="any". Keep the exact
  // position between surface updates and expose it when the input loses digits.
  function setRangePosition(entry: Entry, position: number) {
    const input = entry.element as HTMLInputElement
    const control = entry.node.control
    entry.rangePosition = position
    input.value = String(position)
    if (control?.kind === 'range' && !control.scale)
      input.setAttribute('aria-valuetext', control.options[position]?.label ?? input.value)
    else if (Number(input.value) !== position)
      input.setAttribute('aria-valuetext', String(position))
    else input.removeAttribute('aria-valuetext')
  }
  function createEntry(node: Node) {
    const tag = tagFor(node)
    const element = options.container.ownerDocument.createElement(tag)
    element.dataset.quiId = node.id
    element.dataset.quaInputIgnore = ''
    // A range input cannot host the authored track and thumb. Its box paints
    // them and the focus treatment, and keeps the input in the same layer.
    const rangeBox = node.control?.kind === 'range' ? element.ownerDocument.createElement('div') : undefined
    if (rangeBox) {
      rangeBox.dataset.quiRange = node.id
      rangeBox.append(element)
    }
    const entry = {
      /** Listen only for what the node binds. */
      syncEvents: undefined as (() => void) | undefined,
      id: node.id, kind: node.kind, controlKind: node.control?.kind, tag,
      element,
      node,
      /** The element's box in its parent's coordinates. CSS `scale` applies to it. */
      paintBounds: node.bounds,
      paintStyle: node.style,
      contentBounds: node.bounds,
      parentX: 0,
      parentY: 0,
      isRoot: false,
      hover: false,
      pressed: false,
      focused: false,
      composition: undefined as (FieldSelection & { controlled: string }) | undefined,
      fieldValue: undefined as string | undefined,
      focusVisible: false,
      rangeBox,
      animations: [] as RunningAnimation[],
      thumbOutline: '',
      rangePosition: 0,
      selectIndex: -1,
      files: undefined as readonly File[] | undefined,
      modalId: undefined as string | undefined,
      effectiveVisible: true,
      source: { key: '' } as AssetSlot,
      background: { key: '' } as AssetSlot,
      borderImage: { key: '' } as AssetSlot,
      playing: false,
      requestedScrollX: undefined as number | undefined,
      requestedScrollY: undefined as number | undefined,
      provenance: undefined as Node['provenance'],
      plainText: undefined as Text | undefined,
      runs: undefined as ReturnType<typeof createDomRuns> | undefined,
      /** The element around a sticky one, which is as large as the area it may move in. */
      stickyArea: undefined as HTMLElement | undefined,
      stickyLayout: '',
      canvasMount: undefined as {
        element: HTMLCanvasElement
        canvas?: NativeUiSurfaceCanvasProjection
        revision?: number
        left: number
        top: number
        width: number
        height: number
      } | undefined,
      embedMount: undefined as { binding: DomEmbedBinding, key: string, host: HTMLElement, element?: DomEmbedTarget, handle?: DomEmbedHandle } | undefined,
    }
    const dispatch = (intent: Intent | undefined) => {
      if (intent && !disposed && entries.get(entry.id) === entry) deliver(intent)
    }
    const paint = () => paintEntry(entry)
    entry.syncEvents = bindSurfaceEvents(element, entry, options.container, dispatch)
    element.onpointerenter = () => {
      entry.hover = true
      paint()
    }
    element.onpointerleave = () => {
      entry.hover = false
      entry.pressed = false
      paint()
    }
    element.onpointerdown = () => {
      entry.pressed = true
      paint()
    }
    element.onpointercancel = element.onpointerup = () => {
      entry.pressed = false
      paint()
    }
    element.onfocus = () => {
      // A modal's container holds focus without looking focused.
      entry.focused = !entry.node.modal
      paint()
    }
    element.onblur = () => {
      entry.focused = false
      entry.composition = undefined
      entry.pressed = false
      paint()
    }
    // A key can switch :focus-visible on without changing the focused node.
    element.addEventListener('keydown', () => {
      if (entry.focused && !entry.focusVisible && element.matches(':focus-visible')) paint()
    })
    element.onclick = (event) => {
      event.stopPropagation()
      if (!entry.effectiveVisible || entry.node.accessibility?.disabled)
        return
      if (entry.node.labelFor) {
        const target = entries.get(entry.node.labelFor)
        if (!target || target.node.labelFor || !target.effectiveVisible || target.node.accessibility?.disabled
          || target.modalId !== entry.modalId) return
        const kind = target.node.control?.kind
        if ((!kind && target.node.kind !== 'Button') || kind === 'progress') return
        // Focus can synchronously remove or replace the control.
        target.element.focus()
        if (entries.get(target.id) === target && target.focused && target.effectiveVisible && !target.node.accessibility?.disabled
          && (kind === 'checkbox' || kind === 'radio' || kind === 'switch' || target.node.kind === 'Button'))
          target.element.click()
      }
      else if (entry.node.control?.kind === 'file') {
        openFiles(entry, true)
      }
      else if (entry.node.control?.kind === 'switch') {
        dispatch(nativeUiToggleIntent(entry.node.control))
      }
      else if (!entry.node.control) {
        dispatch(entry.node.intent)
      }
    }
    if (!['button', 'input', 'select', 'textarea'].includes(tag)) {
      element.onkeydown = (event) => {
        if (event.target === element && (entry.node.intent || entry.node.control?.kind === 'switch') && ['Enter', ' '].includes(event.key)) {
          event.preventDefault()
          element.click()
        }
      }
    }
    let drag: { pointer: number, range: RangeDrag, modalRevision: number } | undefined
    /** The browser's own `change` still to come belongs to a finished drag. */
    let dragged = false
    // Native input (e.g. assistive technology) can round even the minimum
    // outside the authored limits. Reapply the same grid as keys and drags.
    const readRange = (control: RangeControl) =>
      nativeUiRangePosition(rangeAtPosition(control, Number((element as HTMLInputElement).value)))
    const enabled = () => entry.effectiveVisible && !entry.node.accessibility?.disabled
    // A text field reports its edited text with each intent. The application
    // decides the next value; the browser keeps the caret and IME composition.
    let before: FieldSelection | undefined
    const edited = (submit = false, insertion?: FieldSelection) => {
      const control = entry.node.control
      const input = element as Field
      if (control?.kind !== 'textField' || !enabled() || (!submit && control.readOnly))
        return
      if (insertion && !acceptInsertion(input, control, insertion)) return
      entry.fieldValue = input.value
      dispatch(nativeUiTextIntent(control, input.value, submit))
    }
    if (node.control?.kind === 'textField') {
      const input = element as Field
      // Single-line inputs turn pasted line breaks into spaces. WebKit does
      // so even before beforeinput. Pass the original text to the shared rule.
      if (tag === 'input') element.addEventListener('paste', (event) => {
        if (event.defaultPrevented || !event.cancelable || input.readOnly || !enabled()) return
        const inserted = (event as ClipboardEvent).clipboardData?.getData('text/plain')
        if (!inserted || !/[\r\n]/.test(inserted)) return
        event.preventDefault()
        edited(false, { ...fieldSelection(input), inserted })
      })
      element.addEventListener('beforeinput', (event) => {
        const { data, inputType, isComposing } = event as InputEvent
        if (entry.composition || isComposing) return
        before = inputType?.startsWith('insert') ? fieldSelection(input) : undefined
        const control = entry.node.control
        if (!before || !data || control?.kind !== 'textField') return
        // WebKit can also turn tabs into non-breaking spaces in a textarea.
        if (/[\r\n\t]/.test(data)) before.inserted = data
        // Refuse a wholly invalid edit before it can clear the browser's undo history.
        const { value, start, end } = before
        if (event.cancelable && (control.maxLength !== undefined && value.length - (end - start) >= control.maxLength
          || control.type === 'number') && !insertFieldText(control, value, start, end, data)) {
          event.preventDefault()
          before = undefined
        }
      })
      element.addEventListener('compositionstart', () => {
        const control = entry.node.control
        before = undefined
        if (control?.kind === 'textField')
          entry.composition = { ...fieldSelection(input), controlled: control.value }
      })
      element.addEventListener('compositionend', (event) => {
        const original = entry.composition
        entry.composition = undefined
        paint()
        if (!original) return
        const data = (event as CompositionEvent).data
        if (data && /[\r\n\t]/.test(data)) original.inserted = data
        edited(false, original)
      })
    }
    element.oninput = (event) => {
      const control = entry.node.control
      if (control?.kind === 'textField') {
        const { inputType, isComposing } = event as InputEvent
        // Firefox's final composition input follows compositionend. Chromium's precedes it.
        if (entry.composition || isComposing || inputType === 'insertCompositionText') return
        const input = element as Field
        // Browsers can send one input per line of a single insertion, each
        // carrying the complete result, even before a controlled update.
        if (!before && inputType?.startsWith('insert') && input.value === entry.fieldValue) return
        // Autofill can provide just an input event, replacing the entire field.
        const insertion = before ?? ((!inputType || inputType.startsWith('insert')) && input.value
          ? { value: control.value, start: 0, end: control.value.length, direction: 'none' as const }
          : undefined)
        before = undefined
        edited(false, insertion)
      }
      else if (control?.kind === 'range' && drag) {
        // The browser also drags its own, inset thumb. It can keep sending
        // input until pointerup even after a dialog interrupted the gesture.
        setRangePosition(entry, drag.modalRevision === focus.modalRevision ? drag.range.position : entry.rangePosition)
      }
      else if (control?.kind === 'range' && !drag && enabled()) {
        dragged = false
        const position = readRange(control)
        setRangePosition(entry, position)
        dispatch(nativeUiRangeIntent(control, position))
      }
      else if (control?.kind === 'select' && enabled()) {
        const index = (element as HTMLSelectElement).selectedIndex
        if (index >= 0 && index !== entry.selectIndex) {
          entry.selectIndex = index
          dispatch(control.options[index]?.intent)
        }
      }
    }
    if (tag === 'input') {
      const input: HTMLElement = element
      // Browsers inset the range by their own thumb. The authored thumb covers
      // the whole width, so find the value under the pointer here.
      const dragTo = (event: PointerEvent) => {
        const control = entry.node.control
        if (!drag || drag.pointer !== event.pointerId || drag.modalRevision !== focus.modalRevision || control?.kind !== 'range' || !enabled())
          return
        const width = entry.paintBounds.width
        const [x] = positionIn(element, entry.paintBounds, event.clientX, event.clientY)
        const moves = drag.range.move(control, width > 0 ? x / width : 0)
        setRangePosition(entry, drag.range.position)
        moves.forEach(dispatch)
      }
      const endDrag = (event: PointerEvent) => {
        const control = entry.node.control
        if (!drag || drag.pointer !== event.pointerId)
          return
        const { range, modalRevision } = drag
        drag = undefined
        dragged = true
        if (modalRevision === focus.modalRevision && control?.kind === 'range' && enabled()) {
          setRangePosition(entry, nativeUiRangePosition(rangeAtPosition(control, range.position)))
          range.end(control).forEach(dispatch)
        }
      }
      input.addEventListener('pointerdown', (event) => {
        const control = entry.node.control
        if (control?.kind !== 'range' || drag?.modalRevision === focus.modalRevision || event.button > 0 || !enabled())
          return
        drag = { pointer: event.pointerId, range: new RangeDrag(rangeAtPosition(control, entry.rangePosition)), modalRevision: focus.modalRevision }
        element.setPointerCapture?.(event.pointerId)
        dragTo(event)
      })
      input.addEventListener('pointermove', dragTo)
      input.addEventListener('pointerup', endDrag)
      input.addEventListener('pointercancel', endDrag)
    }
    // The browser toggles the input first; report the requested state, then show the application's.
    element.onchange = () => {
      const control = entry.node.control
      if ((control?.kind === 'checkbox' || control?.kind === 'radio') && entry.effectiveVisible && !entry.node.accessibility?.disabled) {
        const checked = (element as HTMLInputElement).checked
        if (control.change && (control.kind === 'checkbox' || checked))
          dispatch({ ...control.change, metadata: { ...control.change.metadata, checked } })
      }
      // A pointer reports its own resting value.
      if (control?.kind === 'range' && !drag && !dragged && enabled())
        dispatch(nativeUiRangeIntent(control, readRange(control), true))
      syncChecked()
    }
    if (tag === 'input') {
      element.onkeydown = (event) => {
        const control = entry.node.control
        if (event.isComposing || entry.composition || event.defaultPrevented)
          return
        if (control?.kind === 'range' && control.scale && (control.change || control.commit) && enabled() && !drag) {
          // A native range can round a whole key step away before firing input.
          let key = event.key
          if ((key === 'ArrowLeft' || key === 'ArrowRight') && element.ownerDocument.defaultView?.getComputedStyle(element).direction === 'rtl')
            key = key === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft'
          const intents = nativeUiRangeKeyIntents(rangeAtPosition(control, entry.rangePosition), key)
          if (intents) {
            event.preventDefault()
            const position = intents[0]?.metadata?.value
            if (typeof position === 'number') setRangePosition(entry, position)
            intents.forEach(dispatch)
          }
          return
        }
        if (control?.kind !== 'textField')
          return
        if (event.key === 'Enter') {
          event.preventDefault()
          edited(true)
        }
        else if (control.type === 'number' && (event.key === 'ArrowUp' || event.key === 'ArrowDown') && enabled()) {
          event.preventDefault()
          const input = element as HTMLInputElement
          const next = nativeUiStepNumber(control, input.value, event.key === 'ArrowUp')
          if (next !== undefined) {
            input.value = next
            edited()
          }
        }
      }
    }
    return entry
  }
  function paintThumbOutline(entry: Entry) {
    const { rangeBox, node: { control } } = entry
    if (!rangeBox || control?.kind !== 'range') return
    const thumb = entries.get(control.parts.thumb)?.element
    if (thumb && rangeBox.contains(thumb)) thumb.style.outline = entry.thumbOutline || 'none'
  }
  function paintEntry(entry: Entry, visitingChildren = false) {
    const { element, node } = entry
    entry.focusVisible = entry.focused && element.matches(':focus-visible')
    const state = nativeUiInteractionState(node, {
      hovered: entry.hover, pressed: entry.pressed, focused: entry.focused,
      focusVisible: entry.focusVisible,
    })
    const variant = state && node.stateStyles?.[state]
    // Bind only the resolved state. A reset such as background-image: none
    // must release the previous lease without reacquiring the resting image.
    const style = variant?.style ?? node.style ?? {}
    bindAsset(entry, 'background', style.backgroundImage, entry.provenance)
    bindAsset(entry, 'borderImage', style.borderImage?.source, entry.provenance)
    const painted = variant?.bounds || node.bounds
    const bounds = placementBox(painted, style)
    const previous = entry.paintStyle
    entry.paintBounds = bounds
    entry.paintStyle = style
    entry.contentBounds = contentBox(painted, style)
    const fade = (node.opacity ?? 1) * (layers?.has(node.id) ? pageOpacity : 1)
    const opacity = fade * (style.opacity ?? 1)
    const properties: Partial<CSSStyleDeclaration> = {
      display: entry.effectiveVisible ? 'block' : 'none',
      zIndex: node.zIndex === undefined ? 'auto' : String(node.zIndex),
      isolation: node.stackingContext || !!node.shaders?.length || node.kind === 'Layer' || entry.isRoot ? 'isolate' : 'auto',
      cursor: 'inherit',
      overflow: node.kind === 'Scroll' ? 'auto' : node.clipChildren ? 'hidden' : 'visible',
    }
    applyQuiStyle(properties, { ...style, opacity })
    if (entry.background.url)
      properties.backgroundImage = `url(${JSON.stringify(entry.background.url)})`
    if (style.borderImage && entry.borderImage.url)
      properties.borderImage = borderImageCss(style.borderImage, entry.borderImage.url)
    const mark = nativeUiSurfaceIndicator(node, bounds, { ...style, scale: undefined })
    if (mark && mark.kind !== 'fill') {
      // A control's mark sits above its authored image or gradient. Keep
      // both layers in the painter's cache so a retained frame is a no-op.
      const under = properties.backgroundImage
      const layers = (top: string, bottom: string) => under ? `${top}, ${bottom}` : top
      const image = indicatorImage(mark, bounds, bounds.width, bounds.height, style.color ?? '#ffffff')
      properties.backgroundImage = layers(image, under ?? 'none')
      properties.backgroundOrigin = layers('border-box', 'padding-box')
      properties.backgroundClip = 'border-box'
      properties.backgroundSize = layers('100% 100%', properties.backgroundSize ?? 'auto')
      properties.backgroundRepeat = layers('no-repeat', properties.backgroundRepeat ?? 'repeat')
      properties.backgroundPosition = layers('0% 0%', properties.backgroundPosition ?? '0% 0%')
    }
    const button = element.tagName === 'BUTTON' ? element as HTMLButtonElement : undefined
    if (button)
      Object.assign(properties, { cursor: style.cursor ?? (node.intent ? 'pointer' : 'default'), pointerEvents: 'auto', overflow: 'hidden', whiteSpace: style.whiteSpace || 'nowrap' })
    if (node.intent || node.control || node.kind === 'Scroll' || node.kind === 'Panel'
      || (node.kind === 'Backdrop' && node.accessibility?.disabled))
      properties.pointerEvents = 'auto'
    if (node.intent || node.control)
      properties.cursor = style.cursor ?? (node.accessibility?.disabled || node.control?.kind === 'progress' ? 'default' : 'pointer')
    const placed = movesElement(entry.animations)
    entry.animations = syncAnimations(entry.rangeBox ?? element, entry.animations,
      entry.effectiveVisible ? variant?.animations ?? node.animations ?? [] : [], { node, bounds, opacity: fade })
    properties.transition = transitionList(node.transitions, placed || movesElement(entry.animations))
    const host = outerElement(entry).parentElement
    const insetX = borderInset(host, 'Left'), insetY = borderInset(host, 'Top')
    const left = bounds.x - entry.parentX - insetX
    const top = bounds.y - entry.parentY - insetY
    if (entry.stickyArea)
      Object.assign(properties, stickyStyle(entry), { pointerEvents: 'auto' })
    layoutStickyArea(entry, insetX, insetY)
    const ring = entry.focusVisible && state !== 'focus' && state !== 'focus-visible'
    if (entry.rangeBox && node.control?.kind === 'range') {
      const { parts } = node.control
      const thumb = node.children?.find(child => child.id === parts.thumb && child.visible)
      const outline = ring ? `2px solid ${style.color ?? '#294b43'}` : 'none'
      entry.thumbOutline = thumb ? outline : ''
      properties.outline = thumb ? 'none' : outline
      boxes.paint(entry.rangeBox, properties, left, top, bounds.width, bounds.height)
      boxes.paint(element, { opacity: '0', cursor: 'inherit', pointerEvents: 'auto', touchAction: 'pan-y' },
        -borderInset(entry.rangeBox, 'Left'), -borderInset(entry.rangeBox, 'Top'), bounds.width, bounds.height)
      if (!visitingChildren) paintThumbOutline(entry)
    }
    else {
      if (ring) properties.outline = '2px solid currentColor'
      boxes.paint(element, properties, left, top, bounds.width, bounds.height)
    }
    if (button) {
      button.disabled = (!node.intent && !node.control && !node.events && !node.drag) || node.accessibility?.disabled === true
      button.type = 'button'
    }
    if (node.kind === 'Scroll' && !node.accessibility?.disabled)
      element.tabIndex = 0
    exposeSurfaceEvents(element, node)
    if (node.intent && !button && !node.control && !node.modal && node.kind !== 'Backdrop') {
      if (!node.accessibility?.disabled) element.tabIndex = 0
      if (!isAriaRole(node.role)) element.setAttribute('role', 'button')
    }
    if (node.modal)
      element.tabIndex = -1
    if (node.control?.kind === 'switch') {
      if (node.accessibility?.disabled) {
        // WebKit keeps the current focus after tabindex is removed.
        if (entry.focused) element.blur()
        element.removeAttribute('tabindex')
      }
      else element.tabIndex = 0
      element.setAttribute('role', 'switch')
      element.setAttribute('aria-checked', String(node.control.selectedIndex === 1))
    }
    if (node.control?.kind === 'textField') {
      const input = element as HTMLInputElement
      const { type, readOnly = false, min } = node.control
      if (element.tagName === 'INPUT') {
        // A browser's own number input hides partial text such as `-` from the application.
        syncTextFieldType(input, type === 'password', !!entry.composition)
        // Decimal keyboards have no minus sign.
        const mode = type === 'number' ? (min !== undefined && min >= 0 ? 'decimal' : 'text') : type === 'password' ? undefined : type
        if (mode) input.inputMode = mode
        else input.removeAttribute('inputmode')
        if (type === 'number') element.setAttribute('role', 'spinbutton')
        else if (type === 'search') element.setAttribute('role', 'searchbox')
        for (const [name, value] of [['min', min], ['max', node.control.max], ['now', nativeUiFieldNumber(node.control.value)]] as const) {
          if (type !== 'number' || value === undefined) element.removeAttribute(`aria-value${name}`)
          else element.setAttribute(`aria-value${name}`, String(value))
        }
      }
      else element.style.resize = 'none'
      input.readOnly = readOnly
      input.placeholder = node.control.placeholder ?? ''
      // WebKit clips to maxlength in UTF-16 before beforeinput, losing emoji
      // and valid digits after filtered characters. Enforce the limit on edit.
      if (node.control.maxLength === undefined) input.removeAttribute('maxlength')
      else input.maxLength = entry.focused ? 0x7fffffff : Math.min(0x7fffffff, Math.max(node.control.maxLength, input.value.length))
      input.autocomplete = 'off'
      Object.assign(element.style, { pointerEvents: 'auto', cursor: style.cursor ?? (node.accessibility?.disabled ? 'default' : 'text') })
    }
    if (node.control?.kind === 'checkbox' || node.control?.kind === 'radio') {
      const input = element as HTMLInputElement
      input.type = node.control.kind
      if (node.control.kind === 'radio' && node.control.name)
        input.name = `${radioScope}:${encodeURIComponent(entry.modalId ?? '')}:${encodeURIComponent(node.control.name)}`
      else input.removeAttribute('name')
      input.checked = node.control.checked
      input.indeterminate = node.control.kind === 'checkbox' && node.control.indeterminate === true
      // The author's style is the whole look, as with CSS `appearance: none`.
      Object.assign(element.style, { appearance: 'none', pointerEvents: 'auto', cursor: style.cursor ?? (node.accessibility?.disabled ? 'default' : 'pointer') })
    }
    if (node.control?.kind === 'progress') {
      const { value, max } = node.control
      element.setAttribute('role', 'progressbar')
      element.setAttribute('aria-valuemin', '0')
      element.setAttribute('aria-valuemax', String(max))
      if (value === undefined) element.removeAttribute('aria-valuenow')
      else element.setAttribute('aria-valuenow', String(value))
      // The fill is a backend-owned element inside the padding box, not a surface node.
      let fill = element.querySelector<HTMLElement>(':scope > [data-qui-progress-fill]')
      if (mark?.kind === 'fill') {
        if (!fill) {
          fill = options.container.ownerDocument.createElement('div')
          fill.dataset.quiProgressFill = ''
          element.prepend(fill)
        }
        fill.style.cssText = 'position:absolute;pointer-events:none;'
        Object.assign(fill.style, {
          left: `${mark.rect.x - bounds.x - borderInset(element, 'Left')}px`,
          top: `${mark.rect.y - bounds.y - borderInset(element, 'Top')}px`,
          width: `${mark.rect.width}px`, height: `${mark.rect.height}px`,
          borderRadius: `${mark.radius}px`, backgroundColor: style.color ?? '#ffffff',
        })
      }
      else fill?.remove()
    }
    if (node.labelFor)
      Object.assign(element.style, { pointerEvents: 'auto', cursor: style.cursor ?? 'default' })
    // An explicit opt-out wins over intrinsic controls and event bindings.
    // A range has two potential targets: its visible box and the native input.
    if (node.pointerEventsNone) {
      element.style.pointerEvents = 'none'
      if (entry.rangeBox) entry.rangeBox.style.pointerEvents = 'none'
    }
    if (node.control && ['INPUT', 'SELECT', 'TEXTAREA'].includes(element.tagName))
      (element as HTMLInputElement | HTMLSelectElement).disabled = node.accessibility?.disabled === true
    if (node.control?.kind === 'select') {
      // The browser paints the selected label, arrow and list. Only the
      // value's typography belongs on the select, never its box or cursor.
      const parts = node.control.parts
      const label = node.children?.find(child => child.id === parts.value)
      const labelStyle = label?.style
      // Generated parts inherit the resting style. Keep those values in
      // sync with :hover and :focus-visible while preserving part overrides.
      const text = <K extends keyof typeof style>(key: K) =>
        labelStyle?.[key] === node.style?.[key] ? style[key] : labelStyle?.[key] ?? style[key]
      if (labelStyle)
        applyQuiStyle(element.style, {
          fontFamily: text('fontFamily'), fontSize: text('fontSize'), fontWeight: text('fontWeight'),
          fontStyle: text('fontStyle'), letterSpacing: text('letterSpacing'), textAlign: text('textAlign'),
          textDecoration: text('textDecoration'), textShadow: text('textShadow'), textTransform: text('textTransform'),
        })
      if (label) {
        const inset = contentBox(label.bounds, labelStyle).x - node.bounds.x - borderInset(element, 'Left')
        const available = nativeQssPaddingBounds(bounds, style).width - (style.padding?.right ?? 0)
        element.style.paddingLeft = `${Math.max(0, Math.min(inset, available))}px`
      }
      const ink = text('color')
      if (!ink && !style.backgroundColor && !style.backgroundGradient && !style.backgroundImage)
        element.style.backgroundColor = 'Field'
      element.style.color = ink ?? 'FieldText'
      // A clipped, unbroken line can paint over the browser's own arrow.
      element.style.textOverflow = text('textOverflow') ?? 'ellipsis'
      // Browsers center the line this way, which the reset above clears.
      element.style.alignItems = 'center'
      element.style.whiteSpace = 'nowrap'
      element.style.appearance = 'auto'
      element.style.lineHeight = 'normal'
    }
    const media = node.audio || node.video
    if (media) {
      const target = element as HTMLMediaElement
      target.loop = media.looped ?? false
      target.muted = media.muted ?? false
      target.volume = media.volume ?? 1
      target.playbackRate = media.playbackRate ?? 1
      if (element.tagName === 'VIDEO') {
        (target as HTMLVideoElement).playsInline = true
        if (!style.objectFit && node.video?.objectFit)
          element.style.objectFit = node.video.objectFit
      }
    }
    if (element.tagName === 'IMG')
      (element as HTMLImageElement).alt = node.accessibility?.label ?? ''
    if (element.tagName === 'IMG' || media) {
      const previous = element.getAttribute('src')
      if (entry.source.url && entry.source.url !== previous)
        element.setAttribute('src', entry.source.url)
      else if (!entry.source.url && previous !== null)
        element.removeAttribute('src')
      if (media) {
        const target = element as HTMLMediaElement
        const play = !!(entry.effectiveVisible && media.autoplay && entry.source.url)
        if (play && (!entry.playing || previous !== entry.source.url)) {
          target.play()?.catch((error: Error) => {
            if (error.name !== 'AbortError' && error.name !== 'NotAllowedError') options.onError?.(error)
          })
        }
        else if (!play && entry.playing) target.pause()
        entry.playing = play
      }
    }
    // CSS absolute positioning begins inside the parent's border. QUI bounds
    // are already authored stage positions, including during hover paint.
    if (node.kind === 'Canvas')
      syncCanvas(entry)
    // A pointer/focus repaint does not otherwise visit the descendants.
    // During reconciliation each canvas will already be visited once.
    if (!visitingChildren && node.children?.length && (previous?.scale?.x !== style.scale?.x
      || previous?.scale?.y !== style.scale?.y || previous?.rotateDeg !== style.rotateDeg)) {
      for (const canvas of element.querySelectorAll<HTMLCanvasElement>('canvas[data-qui-canvas-for]')) {
        const descendant = entries.get(canvas.dataset.quiCanvasFor!)
        if (descendant && descendant !== entry && descendant.canvasMount?.element === canvas)
          syncCanvas(descendant)
      }
    }
    if (entry.embedMount) {
      layoutEmbedHost(entry.embedMount.host, bounds, style)
      if (entry.embedMount.element)
        applyEmbedElementFit(entry.embedMount.element, style)
    }
    const box = entry.rangeBox ?? element
    if (!box.firstElementChild) return
    const insetLeft = borderInset(box, 'Left')
    const insetTop = borderInset(box, 'Top')
    for (let childElement: Element | null = box.firstElementChild; childElement; childElement = childElement.nextElementSibling) {
      const child = entries.get(childElement.getAttribute('data-qui-id') || childElement.getAttribute('data-qui-sticky') || childElement.getAttribute('data-qui-range') || '')
      if (!child || child === entry)
        continue
      if (child.stickyArea) {
        layoutStickyArea(child, insetLeft, insetTop)
        continue
      }
      const left = `${child.paintBounds.x - child.parentX - insetLeft}px`
      const top = `${child.paintBounds.y - child.parentY - insetTop}px`
      const placed = outerElement(child)
      if (placed.style.left !== left) placed.style.left = left
      if (placed.style.top !== top) placed.style.top = top
    }
  }
  /** What stands for a node among the children of its parent's element. */
  function outerElement(entry: Entry): HTMLElement {
    return entry.stickyArea ?? entry.rangeBox ?? entry.element
  }
  /** `position: sticky` needs a box in the flow, so give the element a parent of its own to stick in. */
  function syncSticky(entry: Entry, parent: HTMLElement) {
    const { node } = entry
    const element = entry.rangeBox ?? entry.element
    if (!!entry.stickyArea === !!node.sticky) return
    if (entry.stickyArea) {
      placeElement(parent, element, entry.stickyArea.parentElement === parent ? entry.stickyArea : null)
      entry.stickyArea.remove()
      entry.stickyArea = undefined
      entry.stickyLayout = ''
      return
    }
    const area = options.container.ownerDocument.createElement('div')
    area.dataset.quiSticky = node.id
    if (element.parentElement === parent) placeElement(parent, area, element)
    placeElement(area, element, null)
    entry.stickyArea = area
  }
  /** Surface insets are for `bounds`; CSS ones are for the element's box. */
  function stickyStyle({ node: { bounds, sticky }, paintBounds: box }: Entry): Partial<CSSStyleDeclaration> {
    const length = (inset: number | undefined, change: number) => inset === undefined ? 'auto' : `${inset + change}px`
    return {
      position: 'sticky',
      gridArea: '2 / 2',
      justifySelf: 'start',
      alignSelf: 'start',
      top: length(sticky!.top, box.y - bounds.y),
      right: length(sticky!.right, bounds.x + bounds.width - box.x - box.width),
      bottom: length(sticky!.bottom, bounds.y + bounds.height - box.y - box.height),
      left: length(sticky!.left, box.x - bounds.x),
    }
  }
  function layoutStickyArea(entry: Entry, insetX: number, insetY: number) {
    const { node: { bounds, sticky }, paintBounds: box, stickyArea } = entry
    if (!stickyArea || !sticky) return
    const { within } = sticky
    const x = Math.min(box.x, within.x + box.x - bounds.x)
    const y = Math.min(box.y, within.y + box.y - bounds.y)
    const right = Math.max(0, within.x + within.width - bounds.x - bounds.width) + box.x + box.width
    const bottom = Math.max(0, within.y + within.height - bounds.y - bounds.height) + box.y + box.height
    const css = `all:initial;position:absolute;pointer-events:none;display:${entry.effectiveVisible ? 'grid' : 'none'};`
      + `left:${x - entry.parentX - insetX}px;top:${y - entry.parentY - insetY}px;width:${right - x}px;height:${bottom - y}px;`
      + `grid-template:${box.y - y}px minmax(0,1fr) / ${box.x - x}px minmax(0,1fr);`
    if (entry.stickyLayout !== css) {
      stickyArea.style.cssText = css
      entry.stickyLayout = css
    }
  }
  interface AssetSlot { key: string, url?: string, lease?: { dispose: () => void }, resume?: () => void }

  // Relative URLs use the browser's native img.loading. Observing is only
  // necessary when acquiring the URL itself can start package I/O.
  function getImageObserver() {
    const Observer = options.container.ownerDocument.defaultView?.IntersectionObserver
    if (!imageObserver && Observer) {
      const margin = `${LAZY_IMAGE_MARGIN}px`
      imageObserver = new Observer((changes) => {
        for (const { target, isIntersecting } of changes) {
          if (!isIntersecting) continue
          const entry = entries.get((target as HTMLElement).dataset.quiId!)
          if (entry?.element === target && entry.effectiveVisible) {
            try { entry.source.resume?.() }
            catch (error) { options.onError?.(error) }
          }
        }
      }, 'scrollMargin' in Observer.prototype ? { scrollMargin: margin } : { rootMargin: margin })
    }
    return imageObserver
  }

  function isDomEmbedTarget(value: unknown): value is DomEmbedTarget {
    return typeof value === 'object' && value !== null && 'nodeType' in value && (value as { nodeType?: unknown }).nodeType === 1 && 'style' in value
  }
  function applyEmbedElementFit(target: DomEmbedTarget, style: Node['style']) {
    target.style.width = '100%'
    target.style.height = '100%'
    target.style.display = 'block'
    target.style.objectFit = style?.objectFit || ''
    target.style.objectPosition = style?.objectPosition
      ? `${style.objectPosition.x * 100}% ${style.objectPosition.y * 100}%`
      : ''
  }
  function embedRadius(style: Node['style']) {
    const p = style?.padding
    return p && (p.left > 0 || p.right > 0 || p.top > 0 || p.bottom > 0) ? '0px' : 'inherit'
  }
  function layoutEmbedHost(host: HTMLElement, bounds: Node['bounds'], style: Node['style']) {
    const paddingBox = nativeQssPaddingBounds(bounds, style)
    const contentBox = nativeQssContentBounds(bounds, style)
    Object.assign(host.style, {
      position: 'absolute',
      left: `${contentBox.x - paddingBox.x}px`,
      top: `${contentBox.y - paddingBox.y}px`,
      width: `${contentBox.width}px`,
      height: `${contentBox.height}px`,
      overflow: 'hidden',
      pointerEvents: 'none',
      borderRadius: embedRadius(style),
    })
  }
  function disposeCanvasMount(entry: Entry) {
    if (!entry.canvasMount)
      return
    entry.canvasMount.element.remove()
    entry.canvasMount = undefined
  }
  /** Physical lengths of the canvas axes after the resolved transforms. Read
   * retained styles so resizing a backing store never forces DOM layout. */
  function canvasResolution(entry: Entry, width: number, height: number) {
    const dpr = options.container.ownerDocument.defaultView?.devicePixelRatio || 1
    const ratio = pixelRatio && Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : dpr
    let right: [number, number] = [ratio, 0], down: [number, number] = [0, ratio]
    for (let at: HTMLElement | null = entry.element; at && at !== options.container; at = at.parentElement) {
      const owner = entries.get(at.dataset.quiId ?? '')
      if (!owner || owner.element !== at) continue
      const style = owner.paintStyle
      if (!style?.scale && !style?.rotateDeg) continue
      const { x, y } = paintedScale(style)
      const angle = paintedRotation(style)
      right = rotatePoint(right[0] * x, right[1] * y, angle)
      down = rotatePoint(down[0] * x, down[1] * y, angle)
    }
    // A large CSS zoom must not request an arbitrarily large bitmap. Limit
    // additional resolution without shrinking an existing unscaled DPR size.
    const pixels = (length: number, axis: [number, number]) => {
      const normal = canvasPixels(length, dpr)
      const scaled = canvasPixels(length, Math.hypot(...axis))
      return Number.isFinite(scaled) ? Math.min(scaled, Math.max(normal, 8192)) : normal
    }
    return [pixels(width, right), pixels(height, down)] as const
  }
  function syncCanvas(entry: Entry, force = false) {
    const { element, node, paintBounds: bounds, paintStyle: style } = entry
    const paddingBox = nativeQssPaddingBounds(bounds, style)
    const contentBounds = nativeQssContentBounds(bounds, style)
    const left = contentBounds.x - paddingBox.x
    const top = contentBounds.y - paddingBox.y
    const drawing = node.canvas ?? emptyCanvas
    const rev = drawing.revision ?? 0
    if (!entry.canvasMount) {
      const canvasEl = options.container.ownerDocument.createElement('canvas')
      canvasEl.className = 'qui-canvas-surface'
      canvasEl.dataset.quiCanvasFor = node.id
      element.prepend(canvasEl)
      entry.canvasMount = {
        element: canvasEl,
        canvas: undefined,
        revision: undefined,
        left,
        top,
        width: -1,
        height: -1,
      }
    }
    // Keep CSS size and the last painted dimensions in sync. A hidden resize
    // can be undone before reveal, in which case neither needs to change.
    if (!entry.effectiveVisible) return
    const mount = entry.canvasMount
    const resized = mount.width !== contentBounds.width || mount.height !== contentBounds.height
    if (resized || mount.left !== left || mount.top !== top || mount.element.style.borderRadius !== embedRadius(style))
      layoutEmbedHost(mount.element, bounds, style)
    mount.left = left
    mount.top = top
    const [width, height] = canvasResolution(entry, contentBounds.width, contentBounds.height)
    if (!force && mount.canvas === drawing && mount.revision === rev && !resized
      && mount.element.width === width && mount.element.height === height)
      return
    paintCanvasPixels(mount.element, drawing, contentBounds, width, height)
    mount.canvas = drawing
    mount.revision = rev
    mount.width = contentBounds.width
    mount.height = contentBounds.height
  }
  function resolveEmbedBinding(embed: NonNullable<Node['embed']>, node: Node, context: DomEmbedMountContext): DomEmbedBinding | undefined {
    return (embed.src ? embedBindings.get(embed.src) : undefined)
      ?? embedBindings.get(node.id)
      ?? (embed.type ? embedBindings.get(embed.type) : undefined)
      ?? options.resolveEmbed?.(embed, context)
  }
  function disposeEmbedMount(entry: Entry) {
    if (!entry.embedMount)
      return
    try {
      entry.embedMount.handle?.dispose?.()
    }
    finally {
      const mountedElement = entry.embedMount.element
      if (mountedElement && mountedElement.parentElement === entry.embedMount.host)
        mountedElement.remove()
      entry.embedMount.host.remove()
      entry.embedMount = undefined
    }
  }
  function syncEmbed(entry: Entry, provenance: Node['provenance']) {
    const { element, node } = entry
    if (node.kind !== 'Embed') {
      element.removeAttribute('data-qui-embed-type')
      element.removeAttribute('data-qui-embed-src')
      disposeEmbedMount(entry)
      return
    }
    const embed = node.embed ?? {}
    if (embed.type)
      element.dataset.quiEmbedType = embed.type
    else
      delete element.dataset.quiEmbedType
    if (embed.src)
      element.dataset.quiEmbedSrc = embed.src
    else
      delete element.dataset.quiEmbedSrc
    const { contentBounds } = entry
    const context: DomEmbedMountContext = {
      node,
      provenance,
      contentBounds,
    }
    const binding = resolveEmbedBinding(embed, node, context)
    if (!binding) {
      disposeEmbedMount(entry)
      return
    }
    const mountKey = `${embed.type ?? ''}\0${embed.src ?? ''}`
    if (entry.embedMount && entry.embedMount.binding === binding && entry.embedMount.key === mountKey) {
      layoutEmbedHost(entry.embedMount.host, entry.paintBounds, node.style)
      if (entry.embedMount.element) {
        if (entry.embedMount.element.parentElement !== entry.embedMount.host)
          entry.embedMount.host.append(entry.embedMount.element)
        applyEmbedElementFit(entry.embedMount.element, node.style)
      }
      entry.embedMount.handle?.update?.(embed, context)
      return
    }
    disposeEmbedMount(entry)
    const host = options.container.ownerDocument.createElement('div')
    host.className = 'qui-embed-host'
    host.dataset.quiEmbedHost = embed.type || embed.src || node.id
    layoutEmbedHost(host, entry.paintBounds, node.style)
    element.prepend(host)
    entry.embedMount = {
      binding,
      key: mountKey,
      host,
      element: undefined,
      handle: undefined,
    }
    try {
      if (isDomEmbedTarget(binding)) {
        host.append(binding)
        applyEmbedElementFit(binding, node.style)
        entry.embedMount.element = binding
      }
      else if (typeof binding === 'function') {
        const result = binding(host, embed, context)
        if (isDomEmbedTarget(result)) {
          if (result.parentElement !== host)
            host.append(result)
          applyEmbedElementFit(result, node.style)
          entry.embedMount.element = result
        }
        else if (typeof result === 'function') {
          entry.embedMount.handle = { dispose: result }
        }
        else if (result && typeof result === 'object') {
          entry.embedMount.handle = result
          if (result.element && isDomEmbedTarget(result.element)) {
            if (result.element.parentElement !== host)
              host.append(result.element)
            applyEmbedElementFit(result.element, node.style)
            entry.embedMount.element = result.element
          }
        }
      }
      else if (binding && typeof binding === 'object') {
        entry.embedMount.handle = binding
        if (binding.element && isDomEmbedTarget(binding.element)) {
          if (binding.element.parentElement !== host)
            host.append(binding.element)
          applyEmbedElementFit(binding.element, node.style)
          entry.embedMount.element = binding.element
        }
        binding.update?.(embed, context)
      }
    }
    catch (error) {
      disposeEmbedMount(entry)
      throw error
    }
  }

  function bindAsset(entry: Entry, name: 'source' | 'background' | 'borderImage', asset: Node['image'], provenance: Node['provenance'], lazy = false) {
    const key = asset ? JSON.stringify([asset, provenance, revision]) : ''
    const previous = entry[name]
    if (key === previous.key) {
      if (!lazy) previous.resume?.()
      return
    }
    const slot: AssetSlot = { key }
    entry[name] = slot
    if (previous.resume) imageObserver?.unobserve(entry.element)
    previous.lease?.dispose()
    if (!asset) return
    const acquire = options.acquireAsset || options.acquireImage
    if (!acquire) {
      slot.url = asset.assetName
      return
    }
    const isCurrent = () => !disposed && entry[name] === slot && entries.get(entry.id) === entry
    // Synchronous leases are already visible to the paint binding them.
    let binding = true
    const start = () => {
      const lease = acquire(asset, provenance, revision, (url, error) => {
        if (!isCurrent()) return
        slot.url = url
        if (!binding) paintEntry(entry)
        if (error) options.onError?.(error)
      })
      if (isCurrent()) slot.lease = lease
      else lease.dispose()
    }
    const observer = lazy && getImageObserver()
    if (observer) {
      slot.resume = () => {
        observer.unobserve(entry.element)
        slot.resume = undefined
        start()
      }
      observer.observe(entry.element)
    }
    else start()
    binding = false
  }
  function release(run: () => void, errors: unknown[]) {
    try { run() }
    catch (error) { errors.push(error) }
  }
  function reportCleanup(errors: unknown[]) {
    if (options.onError) errors.forEach(error => options.onError!(error))
    else if (errors.length === 1) throw errors[0]
    else if (errors.length) throw new AggregateError(errors, 'surface cleanup failed')
  }
  function removeEntry(entry: Entry, sharedErrors?: unknown[]) {
    const errors = sharedErrors ?? []
    entries.delete(entry.id)
    entry.files = undefined
    for (const { animation } of entry.animations) animation.cancel()
    if (entry.source.resume) imageObserver?.unobserve(entry.element)
    if (entry.canvasMount) release(() => disposeCanvasMount(entry), errors)
    if (entry.embedMount) release(() => disposeEmbedMount(entry), errors)
    if (entry.element.tagName === 'AUDIO' || entry.element.tagName === 'VIDEO') {
      const media = entry.element as HTMLMediaElement
      release(() => {
        media.pause()
        media.removeAttribute('src')
        media.load()
      }, errors)
    }
    if (entry.source.lease) release(() => entry.source.lease!.dispose(), errors)
    if (entry.background.lease) release(() => entry.background.lease!.dispose(), errors)
    if (entry.borderImage.lease) release(() => entry.borderImage.lease!.dispose(), errors)
    outerElement(entry).remove()
    if (!sharedErrors) reportCleanup(errors)
  }
  function update(root: Node | undefined) {
    if (disposed)
      return
    const errors: unknown[] = []
    layers = root && pageOpacity !== 1 ? pageLayers(root) : undefined
    focus.quietly(() => reconcile(root, errors))
    lastRoot = root
    pointer.changed()
    const focused = focus.commit(root)
    if (pendingFile && !pendingFile.current()) pendingFile.release()
    if (errors.length) {
      release(() => lifecycle.commit(root, focused), errors)
      reportCleanup(errors)
    }
    else {
      lifecycle.commit(root, focused)
    }
  }
  function reconcile(root: Node | undefined, errors: unknown[]) {
    const seen = new Set<string>()
    const order = new Map<HTMLElement, HTMLElement[]>()
    const visit = (node: Node, parent: HTMLElement, parentX: number, parentY: number, inheritedProvenance?: Node['provenance'], parentVisible = true, modalId?: string) => {
      if (seen.has(node.id))
        throw new Error(`Duplicate QUI node id: ${node.id}`)
      seen.add(node.id)
      let entry = entries.get(node.id)
      if (entry && (entry.kind !== node.kind || entry.tag !== tagFor(node) || entry.controlKind !== node.control?.kind)) {
        removeEntry(entry)
        entry = undefined
      }
      const reused = !!entry
      if (!entry) {
        entry = createEntry(node)
        entries.set(node.id, entry)
      }
      entry.effectiveVisible = parentVisible && node.visible
      entry.modalId = node.modal ? node.id : modalId
      entry.node = node
      entry.isRoot = node === root
      entry.parentX = parentX
      entry.parentY = parentY
      const element = entry.element
      if (reused) {
        for (const name of ['role', 'aria-level', 'aria-disabled', 'aria-label', 'aria-expanded', 'aria-selected', 'aria-modal', 'aria-sort', 'aria-rowcount', 'aria-rowindex', 'aria-posinset', 'aria-setsize', 'aria-colspan', 'aria-orientation', 'aria-valuenow', 'aria-valuemin', 'aria-valuemax', 'tabindex'])
          element.removeAttribute(name)
      }
      entry.syncEvents?.()
      syncSticky(entry, parent)
      if (outerElement(entry).parentElement !== parent)
        placeElement(parent, outerElement(entry), null)
      // Preserve DOM identities and focus across projection updates.
      if (element.getAttribute('data-qui-kind') !== node.kind)
        element.dataset.quiKind = node.kind
      // Form controls keep the role of the element that implements them.
      if (isAriaRole(node.role) && !node.control)
        element.setAttribute('role', node.role)
      const level = node.accessibility?.level ?? (node.role === 'heading' ? 2 : undefined)
      if (level !== undefined)
        element.setAttribute('aria-level', String(level))
      if (node.role === 'button' && !node.intent && !node.control)
        element.setAttribute('aria-disabled', 'true')
      if (node.modal && (node.role === 'dialog' || node.role === 'alertdialog'))
        element.setAttribute('aria-modal', 'true')
      if (node.accessibility?.expanded !== undefined)
        element.setAttribute('aria-expanded', String(node.accessibility.expanded))
      if (node.accessibility?.selected !== undefined)
        element.setAttribute('aria-selected', String(node.accessibility.selected))
      for (const [name, value] of [['sort', node.accessibility?.sort], ['rowcount', node.accessibility?.rowCount], ['rowindex', node.accessibility?.rowIndex], ['posinset', node.accessibility?.posInSet], ['setsize', node.accessibility?.setSize], ['colspan', node.accessibility?.colSpan]] as const) {
        if (value !== undefined) element.setAttribute(`aria-${name}`, String(value))
      }
      // What a controller can activate or adjust, whatever its role.
      element.toggleAttribute('data-qui-control', !node.accessibility?.disabled && !node.modal && node.kind !== 'Backdrop'
        && (node.control ? node.control.kind !== 'progress' : !!node.intent || (node.kind === 'Button' && !!node.events)))
      if (node.accessibility?.disabled)
        element.setAttribute('aria-disabled', 'true')
      if (node.accessibility?.label)
        element.setAttribute('aria-label', node.accessibility.label)
      if (node.accessibility?.pressed !== undefined)
        element.setAttribute('aria-pressed', String(node.accessibility.pressed))
      else element.removeAttribute('aria-pressed')
      if (node.runs?.length) {
        entry.plainText = undefined
        for (const { id } of node.runs) {
          if (id === undefined) continue
          if (seen.has(id)) throw new Error(`Duplicate QUI node id: ${id}`)
          seen.add(id)
          runOwners.set(id, entry)
        }
        const owner = entry
        entry.runs ??= createDomRuns(element, (intent) => {
          if (intent && !disposed && owner.effectiveVisible && entries.get(owner.id) === owner) deliver(intent)
        })
        entry.runs.update(node.runs, node.pointerEventsNone)
      }
      else if ((!node.control || node.control.kind === 'file') && node.kind !== 'Embed' && node.kind !== 'Canvas') {
        // Own only the text node. Clearing textContent would detach retained
        // children and can take focus from a nested control.
        entry.runs?.update([])
        entry.runs = undefined
        if (node.text === undefined || node.text === '') {
          entry.plainText?.remove()
          entry.plainText = undefined
        }
        else if (!entry.plainText) {
          entry.plainText = element.ownerDocument.createTextNode(node.text)
          element.prepend(entry.plainText)
        }
        else if (entry.plainText.data !== node.text) entry.plainText.data = node.text
      }
      // Only a new surface resets controls, so repaints keep in-progress edits.
      if (node.control?.kind === 'textField') {
        const input = element as Field
        // An unchanged controlled value must not replace the browser's preedit.
        if (entry.composition?.controlled !== node.control.value) {
          entry.composition = undefined
          if (input.value !== node.control.value) input.value = node.control.value
          entry.fieldValue = input.value
        }
      }
      if (node.control?.kind === 'select') {
        const select = element as HTMLSelectElement
        const { options: choices, selectedIndex } = node.control
        if (select.options.length !== choices.length || choices.some(({ label }, index) => select.options[index].textContent !== label)) {
          select.replaceChildren(...choices.map(({ label }, index) => Object.assign(select.ownerDocument.createElement('option'), { text: label, value: String(index) })))
        }
        select.value = String(selectedIndex)
        entry.selectIndex = select.selectedIndex
      }
      if (node.control?.kind === 'range') {
        const input = element as HTMLInputElement
        input.type = 'range'
        const { scale, options: choices } = node.control
        input.min = String(scale?.min ?? 0)
        input.max = String(scale?.max ?? choices.length - 1)
        input.step = scale ? (scale.step > 0 ? String(scale.step) : 'any') : '1'
        setRangePosition(entry, nativeUiRangePosition(node.control))
      }
      const provenance = node.provenance || inheritedProvenance
      entry.provenance = provenance
      if (element.tagName === 'IMG') {
        if (node.imageLoading) element.setAttribute('loading', node.imageLoading)
        else element.removeAttribute('loading')
      }
      bindAsset(entry, 'source', node.audio || node.video || node.image, provenance, element.tagName === 'IMG' && node.imageLoading === 'lazy')
      paintEntry(entry, true)
      // WebKit on macOS can skip implicit form stops, even when clicking a
      // button. Named radios get their single group stop in focus.commit.
      if (!node.modal && (node.control || node.kind === 'Button') && element.matches(':enabled'))
        element.tabIndex = 0
      syncEmbed(entry, provenance)
      const siblings = order.get(parent) || []
      siblings.push(outerElement(entry))
      order.set(parent, siblings)
      if (entry.canvasMount) {
        const owned = order.get(element) || []
        owned.push(entry.canvasMount.element)
        order.set(element, owned)
      }
      if (entry.embedMount) {
        const owned = order.get(element) || []
        owned.push(entry.embedMount.host)
        order.set(element, owned)
      }
      const childHost = entry.rangeBox ?? element
      if (node.control?.kind !== 'select') {
        for (const child of node.children || []) visit(child, childHost, node.bounds.x, node.bounds.y, provenance, entry.effectiveVisible, entry.modalId)
      }
      if (entry.rangeBox) {
        // The transparent native control receives input above its painted parts.
        const owned = order.get(childHost) ?? []
        owned.push(element)
        order.set(childHost, owned)
        paintThumbOutline(entry)
      }
      if (node.kind === 'Scroll' && entry.effectiveVisible) {
        const x = node.scrollOffsetX ?? 0
        const y = node.scrollOffsetY ?? 0
        if (entry.requestedScrollX !== x)
          element.scrollLeft = x
        if (entry.requestedScrollY !== y)
          element.scrollTop = y
        entry.requestedScrollX = x
        entry.requestedScrollY = y
      }
      if (node.control && node.control.kind !== 'file' && !node.accessibility?.label) {
        const labelId = node.id.replace(/-(slider-control|select|switch-track)$/, '-label')
        element.setAttribute('aria-label', entries.get(labelId)?.node.text || node.text
          || (node.control.kind === 'textField' ? node.control.placeholder : undefined) || node.id)
      }
    }
    if (root)
      visit(root, options.container, 0, 0)
    // A label names its control for assistive technology, as `<label for>` does.
    for (const { node, modalId, effectiveVisible } of entries.values()) {
      const target = node.labelFor && seen.has(node.id) && effectiveVisible ? entries.get(node.labelFor) : undefined
      if (target && target.modalId === modalId && (target.node.control || target.node.kind === 'Button')
        && !target.node.accessibility?.label && node.text)
        target.element.setAttribute('aria-label', node.text)
    }
    for (const [parent, children] of order) {
      for (let index = 0; index < children.length; index++) {
        const child = children[index]!
        const before = parent.children[index] || null
        if (before !== child)
          placeElement(parent, child, before)
      }
    }
    for (const [id, entry] of entries) {
      if (!seen.has(id)) {
        removeEntry(entry, errors)
      }
    }
    for (const id of runOwners.keys()) {
      if (!seen.has(id)) runOwners.delete(id)
    }
  }
  return {
    update,
    /** Open a mounted picker, even if hidden, without moving focus. Call during user activation. */
    openFilePicker(nodeId: string): boolean {
      const entry = entries.get(nodeId)
      return !!entry && openFiles(entry, false)
    },
    /** The mounted file picker's last selection. Cancelling keeps it, unmounting releases it. */
    files(nodeId: string): readonly File[] {
      return entries.get(nodeId)?.files ?? []
    },
    /** Paint a page transition without changing its tree or replaying lifecycle events. */
    setPageOpacity(value: number) {
      const next = Number.isFinite(value) ? Math.max(0, Math.min(value, 1)) : 1
      if (disposed || next === pageOpacity)
        return
      pageOpacity = next
      if (!lastRoot)
        return
      layers ??= pageLayers(lastRoot)
      for (const id of layers) {
        const entry = entries.get(id)
        if (entry)
          paintEntry(entry)
      }
      if (next === 1)
        layers = undefined
    },
    scrollToEdge(nodeId: string, edge: 'start' | 'end') {
      const element = entries.get(nodeId)?.element
      if (element)
        element.scrollTop = edge === 'start' ? 0 : element.scrollHeight
    },
    /** Focus a node. Returns false when it cannot take focus now, for example behind an open modal. */
    focus(nodeId: string): boolean {
      return !disposed && focus.focus(nodeId)
    },
    /** Take focus out of this surface. */
    blur() {
      if (!disposed) focus.blur()
    },
    refreshAssets() {
      revision++
      update(lastRoot)
    },
    /** Redraw `Canvas` bitmaps at a new density, after the window's device pixel ratio or a scale
     * outside the container changes. Omit the ratio to follow the window. */
    setPixelRatio(ratio?: number) {
      if (disposed) return
      pixelRatio = ratio
      for (const entry of entries.values()) {
        if (entry.canvasMount) syncCanvas(entry)
      }
    },
    setCanvas(nodeId: string, canvasOrDraw: NativeUiSurfaceCanvasProjection | ((canvas: CanvasBuilder) => void)): boolean {
      if (disposed) return false
      const entry = entries.get(nodeId)
      if (!entry || entry.node.kind !== 'Canvas') return false
      const prevRevision = entry.node.canvas?.revision ?? 0
      let next: NativeUiSurfaceCanvasProjection
      if (typeof canvasOrDraw === 'function') {
        const builder = new CanvasBuilder()
        if (entry.node.canvas?.viewBox) {
          const vb = entry.node.canvas.viewBox
          builder.viewBox(vb.x, vb.y, vb.width, vb.height)
        }
        canvasOrDraw(builder)
        next = sanitizeCanvasProjection(builder.build())
      }
      else {
        next = sanitizeCanvasProjection(canvasOrDraw)
      }
      const nextRevision = next.revision && next.revision > prevRevision ? next.revision : prevRevision + 1
      entry.node.canvas = {
        ...(next.viewBox ? { viewBox: next.viewBox } : {}),
        revision: nextRevision,
        commands: next.commands,
      }
      syncCanvas(entry, true)
      return true
    },
    canvasHitTest(nodeId: string, stageX: number, stageY: number): string | undefined {
      return nativeUiSurfaceCanvasHitTest(lastRoot, nodeId, stageX, stageY)
    },
    setShaders(nodeId: string, shaders: readonly LayerShader[]): boolean {
      if (disposed) return false
      const entry = entries.get(nodeId)
      if (!entry) return false
      entry.node.shaders = shaders.length ? [...shaders] : undefined
      const isolates = entry.node.stackingContext || !!entry.node.shaders?.length || entry.node.kind === 'Layer' || entry.isRoot
      entry.element.style.isolation = isolates ? 'isolate' : 'auto'
      options.onShadersChange?.(nodeId, entry.node.shaders ?? [])
      return true
    },
    updateShader(nodeId: string, index: number, mutate: (shader: LayerShader) => void): boolean {
      if (disposed) return false
      const entry = entries.get(nodeId)
      if (!entry?.node.shaders || index < 0 || index >= entry.node.shaders.length) return false
      const next = [...entry.node.shaders]
      const current = next[index]!
      const draft: LayerShader = {
        wgsl: current.wgsl,
        ...(current.progress !== undefined ? { progress: current.progress } : {}),
        ...(current.params ? { params: [...current.params] as [number, number, number, number] } : {}),
        ...(current.data ? { data: [...current.data] } : {}),
      }
      mutate(draft)
      next[index] = draft
      entry.node.shaders = next
      options.onShadersChange?.(nodeId, next)
      return true
    },
    setEmbed(key: string, binding: DomEmbedBinding | undefined) {
      if (disposed) return
      if (binding === undefined)
        embedBindings.delete(key)
      else
        embedBindings.set(key, binding)
      if (!disposed && lastRoot)
        update(lastRoot)
    },
    clearEmbeds() {
      embedBindings.clear()
      if (!disposed && lastRoot)
        update(lastRoot)
    },
    dispose() {
      if (disposed) return
      disposed = true
      pendingFile?.release()
      embedBindings.clear()
      lastRoot = undefined
      imageObserver?.disconnect()
      boxes.dispose()
      const errors: unknown[] = []
      focus.quietly(() => { for (const entry of entries.values()) removeEntry(entry, errors) })
      entries.clear()
      pointer.dispose()
      focus.dispose()
      release(() => lifecycle.dispose(), errors)
      reportCleanup(errors)
    },
  }
}
