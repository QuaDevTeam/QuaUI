import type { NativeUiSurfaceCanvasProjection } from './canvas.js'
import type {
  NativeQssBackgroundImageValue,
  NativeQssInteractivePseudoState,
  NativeQssResolvedStyle,
  NativeQssAnimationValue,
  NativeQssTransitionValue,
} from './qss.js'
import type {
  NativeQuiActionArgumentValue,
  NativeQuiActionEvent,
} from './types.js'

/** What a `Span` can change about the text around it. */
export type NativeUiSurfaceTextRunStyle = Pick<NativeQssResolvedStyle,
  'backgroundColor' | 'color' | 'fontFamily' | 'fontSize' | 'fontStyle' | 'fontWeight' | 'letterSpacing' | 'lineHeight' | 'textDecoration' | 'textTransform'>

/**
 * A part of a paragraph. A run with an `intent` is a link: hosts give it focus
 * after its node and send the intent on a click or Enter. Mirrors Rust
 * `UiSurfaceTextRunProjection`.
 */
export interface NativeUiSurfaceTextRunProjection {
  text: string
  /** What the span sets. Everything else comes from the node's style. */
  style?: NativeUiSurfaceTextRunStyle
  /** Unique among the nodes and runs of the surface. Present on links and on spans the author named. */
  id?: string
  /** `button` for a link that acts like one. A run with an intent is otherwise a `link`. */
  role?: string
  intent?: NativeUiSurfaceIntentProjection
  accessibility?: { label?: string, disabled?: boolean }
  /** Colors and decoration laid over `style`, which never change the layout. */
  stateStyles?: Partial<Record<NativeQssInteractivePseudoState, NativeUiSurfaceTextRunStyle>>
}

export interface NativeUiSurfaceProjection {
  root?: NativeUiSurfaceNodeProjection
}

export interface NativePackageProvenance {
  contentPackageId?: string
  requiredRuntimePackages?: readonly string[]
}

export type NativeUiSurfaceNodeKind
  = | 'Audio'
    | 'Backdrop'
    | 'Box'
    | 'Button'
    | 'Canvas'
    | 'Checkbox'
    | 'Column'
    | 'Divider'
    | 'Embed'
    | 'Fragment'
    | 'Grid'
    | 'Image'
    | 'Label'
    | 'Layer'
    | 'Panel'
    | 'Progress'
    | 'Radio'
    | 'RichText'
    | 'Row'
    | 'SafeArea'
    | 'Scroll'
    | 'Select'
    | 'Slider'
    | 'Spacer'
    | 'Stack'
    | 'Switch'
    | 'Text'
    | 'TextArea'
    | 'TextField'
    | 'Video'

export interface NativeUiSurfaceRect {
  height: number
  width: number
  x: number
  y: number
}

export interface NativeUiSurfaceIntentProjection {
  action?: string
  choiceId?: string
  event: NativeQuiActionEvent
  metadata?: Record<string, NativeQuiActionArgumentValue>
}

export interface NativeUiSurfaceControlOptionProjection {
  intent: NativeUiSurfaceIntentProjection
  label: string
}

/** The values of a numeric slider, like `<input type="range">`. */
export interface NativeUiSurfaceRangeScaleProjection {
  value: number
  min: number
  max: number
  /** Allowed values are whole steps from `min`. Zero allows every value. */
  step: number
}

/**
 * A slider over labelled `options`, or over numbers when it has a `scale`. A
 * numeric slider has no options and sends `change` while it moves and `commit`
 * once it rests, both with the number in `metadata.value`. The host can move
 * the `parts` while dragging: the thumb's center is at the value's share of
 * the control's width, and the progress part ends there.
 */
export interface NativeUiSurfaceRangeControlProjection {
  kind: 'range'
  options: readonly NativeUiSurfaceControlOptionProjection[]
  parts: {
    progress: string
    thumb: string
    thumbHalo?: string
    value: string
  }
  selectedIndex: number
  scale?: NativeUiSurfaceRangeScaleProjection
  change?: NativeUiSurfaceIntentProjection
  commit?: NativeUiSurfaceIntentProjection
}

export interface NativeUiSurfaceSelectControlProjection {
  kind: 'select'
  options: readonly NativeUiSurfaceControlOptionProjection[]
  parts: {
    chevron: string
    value: string
  }
  selectedIndex: number
}

export interface NativeUiSurfaceSwitchControlProjection {
  kind: 'switch'
  options: readonly NativeUiSurfaceControlOptionProjection[]
  parts: {
    thumb: string
    track: string
    value: string
  }
  selectedIndex: number
}

/** What a text field is for. Anything but `text` is written on the wire. */
export type NativeUiSurfaceTextFieldType = 'text' | 'password' | 'number' | 'email' | 'search' | 'tel' | 'url'

/**
 * A single-line text entry. The application owns `value` and receives each
 * edit as the `change` intent and Enter as the `submit` intent, both with
 * `metadata.value` set to the current text. Hosts own focus, caret, selection
 * and IME composition.
 */
export interface NativeUiSurfaceTextFieldControlProjection {
  kind: 'textField'
  value: string
  placeholder?: string
  /**
   * `password` hides its text and `number` accepts only the characters of a
   * number, which ArrowUp and ArrowDown step. The others select a keyboard.
   */
  type?: Exclude<NativeUiSurfaceTextFieldType, 'text'>
  /** Focusable and submittable, but not editable. */
  readOnly?: true
  /** Limits and step of the arrow keys in a `number` field. Typed text can be outside them. */
  min?: number
  max?: number
  step?: number
  /** Maximum length in Unicode scalar values. */
  maxLength?: number
  /** A TextArea: Enter inserts a line break and text wraps from the top. */
  multiline?: true
  change?: NativeUiSurfaceIntentProjection
  submit?: NativeUiSurfaceIntentProjection
}

/**
 * A checkbox, like `<input type="checkbox">`. Activation sends `change` with
 * `metadata.checked` set to the requested state. The host paints a check mark,
 * or a dash while indeterminate, in the node's `color` inside its content box.
 */
export interface NativeUiSurfaceCheckboxControlProjection {
  kind: 'checkbox'
  checked: boolean
  indeterminate?: true
  change?: NativeUiSurfaceIntentProjection
}

/**
 * A radio button, like `<input type="radio">`. Radios sharing a `name` form a
 * group that arrow keys move through. Selecting an unchecked radio sends
 * `change` with `metadata.checked: true`. The host paints a dot in `color`
 * filling the content box while checked.
 */
export interface NativeUiSurfaceRadioControlProjection {
  kind: 'radio'
  checked: boolean
  name?: string
  change?: NativeUiSurfaceIntentProjection
}

/**
 * A progress bar, like `<progress>`. The host fills `value / max` of the
 * content box from the start edge in `color`. Without a value it is
 * indeterminate and paints no fill.
 */
export interface NativeUiSurfaceProgressControlProjection {
  kind: 'progress'
  value?: number
  max: number
}

/** A file selection button. Local files and their paths stay with the host. */
export interface NativeUiSurfaceFileControlProjection {
  kind: 'file'
  accept?: string
  multiple?: true
  change?: NativeUiSurfaceIntentProjection
  cancel?: NativeUiSurfaceIntentProjection
}

export type NativeUiSurfaceControlProjection
  = | NativeUiSurfaceRangeControlProjection
    | NativeUiSurfaceFileControlProjection
    | NativeUiSurfaceSelectControlProjection
    | NativeUiSurfaceSwitchControlProjection
    | NativeUiSurfaceTextFieldControlProjection
    | NativeUiSurfaceCheckboxControlProjection
    | NativeUiSurfaceRadioControlProjection
    | NativeUiSurfaceProgressControlProjection

/**
 * Intents a host sends for input on a node, with the event's data in
 * `metadata`. Key events carry `key`, `code`, `shift`, `ctrl`, `alt`, `meta`
 * and `repeat` and go to the innermost focused node with a binding. Pointer
 * events carry `x` and `y` relative to the node's border box, `stageX` and
 * `stageY` on the stage, and `button`. Scroll carries a scroll viewport's
 * `scrollX` and `scrollY`. Focus and blur go to that exact node; focus carries
 * `focusVisible`. A disabled node sends none of them. `SurfacePointer` decides
 * the events from `wheel` on. Mirrors Rust `UiSurfaceEventsProjection`.
 */
export interface NativeUiSurfaceEventsProjection {
  keyDown?: NativeUiSurfaceIntentProjection
  pointerDown?: NativeUiSurfaceIntentProjection
  pointerUp?: NativeUiSurfaceIntentProjection
  pointerMove?: NativeUiSurfaceIntentProjection
  pointerEnter?: NativeUiSurfaceIntentProjection
  pointerLeave?: NativeUiSurfaceIntentProjection
  scroll?: NativeUiSurfaceIntentProjection
  focus?: NativeUiSurfaceIntentProjection
  blur?: NativeUiSurfaceIntentProjection
  /** The wheel turned over the node, which takes it from the viewports around it: `deltaX`, `deltaY` and modifiers. */
  wheel?: NativeUiSurfaceIntentProjection
  /** A right press, a long press or the menu key, whose `button` is -1. */
  contextMenu?: NativeUiSurfaceIntentProjection
  doubleClick?: NativeUiSurfaceIntentProjection
  /** The three drag events of a dragged node carry `dx`, `dy` and, for a resized one, `size`. */
  dragStart?: NativeUiSurfaceIntentProjection
  drag?: NativeUiSurfaceIntentProjection
  /** Also carries `cancelled`. */
  dragEnd?: NativeUiSurfaceIntentProjection
  /** The three events of a drop target carry the `source` id and its `data`. */
  dragEnter?: NativeUiSurfaceIntentProjection
  dragLeave?: NativeUiSurfaceIntentProjection
  drop?: NativeUiSurfaceIntentProjection
}

/** How a node is dragged. One with a drag event and without this moves freely. */
export interface NativeUiSurfaceDragProjection {
  /** The only direction it is dragged in. */
  axis?: 'x' | 'y'
  /** What a drop target receives as `data`. */
  data?: string
  /** A size the drag changes along its `axis`, which then has no drop targets. Arrow keys change it too. */
  size?: NativeUiSurfaceDragSizeProjection
}

export interface NativeUiSurfaceDragSizeProjection {
  value: number
  /** Defaults to 0. */
  min?: number
  max?: number
}

/** What assistive technology is told about a node. Unset fields are omitted. */
export interface NativeUiSurfaceAccessibilityProjection {
  label?: string
  pressed?: boolean
  expanded?: boolean
  selected?: boolean
  /** A heading's level. Headings without one are level 2. */
  level?: number
  /** How a table is sorted by this column header. */
  sort?: 'ascending' | 'descending' | 'other'
  /** All rows of a table that shows only some of them, counted from 1 with its header. */
  rowCount?: number
  /** The place of a row among them, from 1. */
  rowIndex?: number
  /** One-based position in a partially mounted list. */
  posInSet?: number
  /** Full count including unmounted items. */
  setSize?: number
  /** The columns a table cell covers, when more than one. */
  colSpan?: number
  disabled?: boolean
}

/** Host-resolved media asset and declarative playback properties. */
export interface NativeUiSurfaceMediaProjection {
  autoplay?: boolean
  volume?: number
  assetName: string
  assetType: string
  looped?: boolean
  muted?: boolean
  /** Playback rate multiplier (1 = normal speed). Omitted when 1. */
  playbackRate?: number
}

export interface NativeUiSurfaceVideoProjection extends NativeUiSurfaceMediaProjection {
  objectFit?: import('./qss.js').NativeQssObjectFitValue
}

export type ImageLoading = 'eager' | 'lazy'

export interface NativeUiSurfaceEmbedProjection {
  type?: string
  src?: string
  props?: Record<string, unknown>
}

export interface NativeUiSurfaceNodeProjection {
  shaders?: readonly import('../../jsx/types.js').LayerShader[]
  audio?: NativeUiSurfaceMediaProjection
  /** An explicit zero z-index or a resolved transform establishes a stacking context. */
  stackingContext?: boolean
  accessibility?: NativeUiSurfaceAccessibilityProjection
  /** Take focus when the node is first shown. See `SurfaceFocus`. */
  autoFocus?: true
  bounds: NativeUiSurfaceRect
  children?: NativeUiSurfaceNodeProjection[]
  clipChildren?: boolean
  control?: NativeUiSurfaceControlProjection
  canvas?: NativeUiSurfaceCanvasProjection
  embed?: NativeUiSurfaceEmbedProjection
  id: string
  image?: NativeQssBackgroundImageValue
  /** Loading policy for the foreground image. Omission means eager. */
  imageLoading?: ImageLoading
  intent?: NativeUiSurfaceIntentProjection
  lifecycle?: import('../shared/lifecycle.js').LifecycleBindings
  /** Keyboard, pointer, scroll and focus intents beyond activation. */
  events?: NativeUiSurfaceEventsProjection
  drag?: NativeUiSurfaceDragProjection
  /** Omit this node from pointer hit testing. Children keep their own targets. */
  pointerEventsNone?: true
  kind: NativeUiSurfaceNodeKind
  /** A Label's target, like `<label for>`. Activating the label activates or focuses that node. */
  labelFor?: string
  /** Keep focus inside this container while it is shown. See `SurfaceFocus`. */
  modal?: true
  opacity?: number
  provenance?: NativePackageProvenance
  /** An ARIA role, or a `ui-*` paint hint that only the host reads. */
  role?: string
  /** The parts of `text` when they differ in style or are links. Joined together they are `text`. */
  runs?: readonly NativeUiSurfaceTextRunProjection[]
  scrollOffsetX?: number
  scrollOffsetY?: number
  /** Set when the node stays in view while its `Scroll` moves. */
  sticky?: NativeUiSurfaceStickyProjection
  style?: NativeQssResolvedStyle
  stateStyles?: Partial<Record<NativeQssInteractivePseudoState, NativeUiSurfaceNodeStateProjection>>
  text?: string
  /** Run by the host's clock. A state can replace the list. */
  animations?: NativeQssAnimationValue[]
  transitions?: NativeQssTransitionValue[]
  video?: NativeUiSurfaceVideoProjection
  visible: boolean
  zIndex?: number
}

/**
 * How a node of `position: sticky` keeps to the edges of the nearest `Scroll`.
 * `bounds` is its place in the layout; `nativeUiStickyShift` gives the distance
 * it is painted away from there. Mirrors Rust `UiSurfaceStickyProjection`.
 */
export interface NativeUiSurfaceStickyProjection {
  /** Pixels between an edge of the box and that edge of the `Scroll`'s content box. */
  top?: number
  right?: number
  bottom?: number
  left?: number
  /** The area the box stays in, in the coordinates of its `bounds`. */
  within: NativeUiSurfaceRect
}

export interface NativeUiSurfaceNodeStateProjection {
  /** Replaces the node's `animations` in this state. Entries that keep their name keep running. */
  animations?: NativeQssAnimationValue[]
  bounds: NativeUiSurfaceRect
  style: NativeQssResolvedStyle
}
