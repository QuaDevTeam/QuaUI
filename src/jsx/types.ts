/**
 * All component kinds mirroring the native renderer's NativeUiSurfaceNodeKind.
 * Fragment is a virtual container that is flattened during projection.
 */
export type QuiNodeKind
  = | 'Audio'
    | 'Backdrop'
    | 'Box'
    | 'Button'
    | 'Canvas'
    | 'Checkbox'
    | 'Column'
    | 'Divider'
    | 'Embed'
    | 'FilePicker'
    | 'Fragment'
    | 'Grid'
    | 'Image'
    | 'Label'
    | 'Layer'
    | 'List'
    | 'ListItem'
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
    | 'Span'
    | 'Stack'
    | 'Switch'
    | 'Table'
    | 'TableCell'
    | 'TableRow'
    | 'Text'
    | 'TextArea'
    | 'TextField'
    | 'Video'

/**
 * An intent that maps directly to a NativeUiSurfaceIntentProjection.
 * Create instances via the `ui` and `choice` helpers in intents.ts.
 */
export interface QuiIntent {
  readonly __quiIntent: true
  readonly event: string
  readonly action?: string
  readonly choiceId?: string
  readonly metadata?: Readonly<Record<string, boolean | null | number | string>>
}

/** Payload delivered to logic-layer TSX action callbacks lowered via createQuiActions(). */
export interface QuiActionPayload {
  readonly event?: string
  readonly action?: string
  readonly nodeId?: string
  readonly surfaceKey?: string
  readonly choiceId?: string
  readonly metadata?: Readonly<Record<string, boolean | null | number | string>>
}

/** Logic-layer callback lowered into a pure JSON ui/intent action during TSX compilation. */
export type QuiActionCallback = (payload: QuiActionPayload) => void | Promise<void>

/** A named ui/intent action, explicit event descriptor, or logic-layer callback. */
export type ActionBinding = string | QuiIntent | QuiActionCallback

/** Typed inline QSS. Paint overrides use the familiar CSS pseudo-class names. */
type CamelCase<Key extends string> = Key extends `${infer Head}-${infer Tail}`
  ? `${Head}${Capitalize<CamelCase<Tail>>}` : Key
type QssKey = import('../compiler/registry/qss.js').SupportedQssProperty
type StateKey = (typeof import('../compiler/registry/qss.js').inlineStateProperties)[number]
type InlineProperties = Partial<Record<CamelCase<QssKey>, string | number>> & {
  readonly [custom: `--${string}`]: string | number | undefined
}
type StateProperties = Partial<Record<CamelCase<StateKey>, string | number>> & {
  readonly [custom: `--${string}`]: string | number | undefined
}
type KeyframeKey = (typeof import('../compiler/registry/qss.js').keyframeProperties)[number]
/** What an inline `'@keyframes name'` holds: property values at points of the animation. */
export type UiKeyframes = {
  readonly [Stop in 'from' | 'to' | `${number}%` | `${string},${string}`]?: Partial<Record<CamelCase<KeyframeKey>, string | number>>
}
export type UiStyle = InlineProperties & {
  readonly [State in ':hover' | ':active' | ':focus' | ':focus-visible' | ':disabled' | ':checked']?: StateProperties
} & {
  /** Keyframes that `animation` of this element can name. They take precedence over those of a stylesheet. */
  readonly [name: `@keyframes ${string}`]: UiKeyframes | undefined
}

/** Inline text and spans, or element children in a custom content slot. */
export type TextChildren
  = | QuiNode
    | string
    | number
    | boolean
    | null
    | undefined
    | readonly TextChildren[]

/** Recursive child type accepted by JSX expressions. */
export type QuiChildren
  = | QuiNode
    | null
    | undefined
    | false
    | readonly QuiChildren[]

/**
 * Intermediate node produced by the JSX runtime.
 * This is NOT the final projection — it still needs QSS resolution and
 * layout computation (see compileQuiTsxProjection in @quajs/quaui/runtime).
 */
export interface QuiNode {
  readonly kind: QuiNodeKind
  readonly id?: string
  readonly classes: readonly string[]
  readonly props: Readonly<Record<string, unknown>>
  readonly children: readonly QuiNode[]
  readonly key?: string | number | null
}

// ─── Shared base props ─────────────────────────────────────────────────────

/** An isolated WGSL pass over this element and its painted descendants. */
export interface LayerShader {
  wgsl: string
  progress?: number
  params?: readonly [number, number, number, number]
  /** Optional read-only float buffer exposed to WGSL as `quaData` (`dataLen()`, `readData(i)`, `sampleData(t)`). */
  data?: readonly number[]
}

/** How a node is dragged. */
export interface DragOptions {
  /** The only direction it is dragged in. Defaults to `'x'` with a `size`, and to any direction otherwise. */
  axis?: 'x' | 'y'
  /** What a drop target receives as `data`. */
  data?: string
  /** Change a size along `axis`, as a splitter does. Arrow keys, Home and End change it too. */
  size?: { value: number, min?: number, max?: number }
}

export interface QuiBaseProps {
  /** Disable this element's own activation, drag and input bindings. */
  disabled?: boolean
  style?: UiStyle
  shaders?: readonly LayerShader[]
  /** Resolved logical-stage geometry. Explicit values override QSS bounds. */
  x?: number
  y?: number
  width?: number
  height?: number
  id?: string
  class?: string
  /** An ARIA role for assistive technology, or a `ui-*` hint for the host. */
  role?: import('../compiler/shared/roles.js').AriaRole | `ui-${string}`
  ariaLabel?: string
  ariaPressed?: boolean
  /** Whether what this node opens, such as a menu, is shown. */
  ariaExpanded?: boolean
  /** Whether this tab, option, row or cell is the selected one. */
  ariaSelected?: boolean
  /** The level of a `heading` role, from 1. Defaults to 2. */
  ariaLevel?: number
  /** How the rows are sorted by this column header. */
  ariaSort?: 'ascending' | 'descending' | 'other'
  /** The number of rows of a table that shows only some of them, header rows included. */
  ariaRowCount?: number
  /** The place of a row among all rows of such a table, from 1. */
  ariaRowIndex?: number
  /** One-based position in a partially mounted list. */
  ariaPosInSet?: number
  /** Full count including unmounted items. */
  ariaSetSize?: number
  /** Take focus when this node is first shown. */
  autoFocus?: boolean
  /**
   * Keep focus inside this container while it is shown, and give it back when
   * it closes. Put it on the element that contains the dialog's `Backdrop`.
   */
  modal?: boolean
  show?: boolean
  opacity?: number
  /** Horizontal scroll offset in pixels (layout via QSS, offset via prop). */
  scrollX?: number
  /** Vertical scroll offset in pixels (layout via QSS, offset via prop). */
  scrollY?: number
  /** A key pressed while this node or a descendant has focus; metadata has `key`, `code` and modifiers. */
  onKeyDown?: ActionBinding
  /** Logical component lifecycle, delivered by the host after a surface commit. */
  onMount?: ActionBinding
  onUpdate?: ActionBinding
  onUnmount?: ActionBinding
  /** Pointer input over this node; metadata has `x`, `y` (relative to the node), `stageX`, `stageY` and `button`. */
  onPointerDown?: ActionBinding
  onPointerUp?: ActionBinding
  onPointerMove?: ActionBinding
  onPointerEnter?: ActionBinding
  onPointerLeave?: ActionBinding
  /** The wheel turned over this node, instead of scrolling; metadata has `deltaX`, `deltaY` and modifiers. */
  onWheel?: ActionBinding
  /** A right press, long press or the menu key. Place a menu with `x={stageX}` and `y={stageY}`. */
  onContextMenu?: ActionBinding
  /** The second of two quick clicks, after their `onClick`. */
  onDoubleClick?: ActionBinding
  /** How this node is dragged. A node with one of the next three events can be dragged without it. */
  drag?: DragOptions
  /** A drag of this node; metadata has `dx`, `dy` and, with `drag.size`, `size`. */
  onDragStart?: ActionBinding
  onDrag?: ActionBinding
  /** The drag ended, after the target's `onDrop`; metadata also has `cancelled`. */
  onDragEnd?: ActionBinding
  /** Something can be dropped on this node; metadata has the dragged node's id as `source` and its `data`. */
  onDrop?: ActionBinding
  /** A dragged node came over this drop target, or left it without a drop. */
  onDragEnter?: ActionBinding
  onDragLeave?: ActionBinding
  /** The host scrolled this Scroll viewport; metadata has `scrollX` and `scrollY`. */
  onScroll?: ActionBinding
  /** This node gained focus; metadata has `focusVisible`. Focus inside a child is not reported. */
  onFocus?: ActionBinding
  /** This node lost focus. A removed or disabled node does not report it. */
  onBlur?: ActionBinding
}

// ─── Per-component prop types ───────────────────────────────────────────────

/** Elements activated directly, by pointer or keyboard. */
export interface ClickableProps extends QuiBaseProps {
  onClick?: ActionBinding
}

export interface ContainerProps extends ClickableProps {
  children?: QuiChildren
}

/** A caption with optional spans, or custom element children. */
export interface ContentProps extends QuiBaseProps {
  children?: TextChildren
}

export type StackProps = ContainerProps
export interface BoxProps extends ContainerProps {}
export type RowProps = ContainerProps
export type ColumnProps = ContainerProps
export type LayerProps = ContainerProps
export interface PanelProps extends ContainerProps {}
export interface SafeAreaProps extends ContainerProps {}

export interface GridProps extends ContainerProps {
  columns?: number
  rows?: number
  gap?: number
  columnGap?: number
  rowGap?: number
}

/** A grid of `TableRow`s, whose columns are as wide as their widest cell. */
export interface TableProps extends ContainerProps {
  /** Tracks as in `grid-template-columns`, or a number of equal ones. Defaults to an `auto` one per cell. */
  columns?: string | number
  gap?: number
  columnGap?: number
  rowGap?: number
}

/** A row of `TableCell`s. It covers its row of the table; a height is a minimum. */
export interface TableRowProps extends ContainerProps {
  /** Its cells are column headers. */
  header?: boolean
}

/** A cell with text and `Span`s, or with other elements as in a `Box`. */
export interface TableCellProps extends ContentProps, ClickableProps {
  /** Columns it covers. Defaults to 1. */
  colSpan?: number
  /**
   * The new width of this cell's column as `size`, with its `column` from 0,
   * from a handle at the cell's right edge. Style the handle through the class
   * `resize-handle`, and pass the width back in the table's `columns`.
   */
  onResize?: ActionBinding
  /** The limits of `onResize`. */
  resize?: { min?: number, max?: number }
}

export interface ScrollProps extends ContainerProps {
  direction?: 'horizontal' | 'vertical'
}

export type SpacerProps = QuiBaseProps
export type DividerProps = ClickableProps

export interface BackdropProps extends QuiBaseProps {
  /** Intent fired when the backdrop is tapped/clicked. */
  onDismiss?: ActionBinding
  children?: QuiChildren
}

export interface ButtonProps extends ContentProps, ClickableProps {}

/** Controls report changes to application-owned state. */
export interface ControlProps extends QuiBaseProps {
  onChange?: ActionBinding
}

/** A user-activated file chooser. Style its button and supply text or custom content. */
export interface FilePickerProps extends ContentProps, ControlProps {
  /** Comma-separated extensions (with a dot) or MIME types, as in HTML. */
  accept?: string
  multiple?: boolean
  /** Cancelling leaves the previous selection intact. */
  onCancel?: ActionBinding
}

// ─── Control components ─────────────────────────────────────────────────────

/** A labelled option with an individual action in a Slider, Switch or Select. */
export interface QuiControlOption {
  label: string
  intent: ActionBinding
}

interface SliderBaseProps extends QuiBaseProps {
  children?: QuiChildren
  parts?: { progress?: string, thumb?: string, thumbHalo?: string, value?: string }
}

/** Give all labels one change handler, or bind actions to individual options. */
export type ChoiceProps<Labels extends readonly string[] = readonly string[]>
  = { selectedIndex: number } & (
    | { options: Labels, onChange: ActionBinding }
    | { options: { [I in keyof Labels]: QuiControlOption }, onChange?: never }
  )

/** A slider over labelled options. */
export type OptionSliderProps = SliderBaseProps & ChoiceProps

/**
 * A slider over numbers, like `<input type="range">`. `onChange` reports each
 * value while it moves and `onCommit` the one it rests at, both as a number in
 * `metadata.value`.
 */
export interface NumberSliderProps extends SliderBaseProps, ControlProps {
  value: number
  /** Defaults to 0. */
  min?: number
  /** Defaults to 100. */
  max?: number
  /** Distance between allowed values, counted from `min`. Defaults to 1; 0 allows every value. */
  step?: number
  onCommit?: ActionBinding
}

/** Draw the track, thumb and value as children, and place them from the current value. */
export type SliderProps = OptionSliderProps | NumberSliderProps

export type SwitchProps = QuiBaseProps & ChoiceProps<readonly [string, string]> & {
  children?: QuiChildren
  parts?: { track?: string, thumb?: string, value?: string }
}

export type SelectProps = QuiBaseProps & ChoiceProps & {
  children?: QuiChildren
  parts?: { value?: string, chevron?: string }
}

/**
 * A controlled single-line text entry. Pass the current `value` from
 * application state and update it from the `onChange` action, whose intent
 * carries the edited text in `metadata.value`. Enter emits `onSubmit`.
 */
export interface TextFieldProps extends ControlProps {
  value: string
  /**
   * `password` hides its text. `number` accepts only the characters of a
   * number and steps with the arrow keys; `metadata.value` is still the text,
   * such as `-` while typing. The others choose a touch keyboard. Defaults to `text`.
   */
  type?: import('../compiler/model/surface.js').NativeUiSurfaceTextFieldType
  /** Show a password as plain text while true. Other field types ignore this. */
  passwordVisible?: boolean
  /** Keep the text focusable and selectable but not editable. */
  readOnly?: boolean
  /** Limits and step of the arrow keys in a `number` field. Check typed values yourself. */
  min?: number
  max?: number
  /** Defaults to 1; 0 steps by 1 from any value. */
  step?: number
  placeholder?: string
  /** Maximum length in Unicode scalar values. */
  maxLength?: number
  onSubmit?: ActionBinding
}

/** A controlled multi-line text entry. Enter inserts a line break; `onChange` reports each edit. */
export type TextAreaProps = Omit<TextFieldProps, 'onSubmit' | 'type' | 'passwordVisible' | 'min' | 'max' | 'step'>

/**
 * A controlled checkbox, like `<input type="checkbox">`. Style it as any box;
 * the check mark is painted in `color` inside the content box, and the
 * `':checked'` style applies while `checked` is true. `onChange` receives the
 * requested state in `metadata.checked`.
 */
export interface CheckboxProps extends ControlProps {
  checked: boolean
  /** Show a dash instead of the check, as for a partly selected group. */
  indeterminate?: boolean
}

/**
 * A controlled radio button, like `<input type="radio">`. Radios with the same
 * `name` form a group that arrow keys move through. A checked radio paints a
 * dot in `color` filling its content box.
 */
export interface RadioProps extends ControlProps {
  checked: boolean
  name?: string
}

/**
 * A progress bar, like `<progress>`. The fill covers `value / max` of the
 * content box in `color`. Omit `value` for an indeterminate bar.
 */
export interface ProgressProps extends QuiBaseProps {
  value?: number
  /** Defaults to 1. */
  max?: number
}

/** Text that activates or focuses the control with ID `for`, like `<label for>`. */
export interface LabelProps extends ContentProps {
  for: string
}

export interface TextProps extends ClickableProps {
  /** Text content — prefer JSX children: <Text>Hello <Span class="name">{name}</Span></Text> */
  children?: TextChildren
}

/** A part of the text around it, with its own text style. With `onClick` it is a link. */
export interface SpanProps {
  id?: string
  class?: string
  /** Text properties and `background-color`. States can change `color`, `background-color` and `text-decoration`. */
  style?: UiStyle
  onClick?: ActionBinding
  disabled?: boolean
  /** A link by default. */
  role?: 'link' | 'button'
  ariaLabel?: string
  children?: TextChildren
}

export interface RichTextProps extends TextProps {}

export interface ImageProps extends ClickableProps {
  src: string
  assetType?: string
  alt?: string
  /** Like HTML img.loading. Lazy images can wait until they approach the viewport. */
  loading?: import('../compiler/model/surface.js').ImageLoading
  objectFit?: 'contain' | 'cover' | 'fill' | 'none' | 'scale-down'
  objectPosition?: string
}

export interface AudioProps extends QuiBaseProps {
  src: string
  assetType?: string
  /** Start playback while this node is visible. Defaults to false. */
  autoplay?: boolean
  loop?: boolean
  looped?: boolean
  muted?: boolean
  volume?: number
  playbackRate?: number
}

export interface VideoProps extends AudioProps {
  objectFit?: ImageProps['objectFit']
  objectPosition?: string
}

/** Embedded surface node backed by an arbitrary on-screen DOM/Scene/GPU target or presenter. */
export interface EmbedProps extends ContainerProps {
  type?: string
  src?: string
  props?: Record<string, unknown>
  objectFit?: ImageProps['objectFit']
  objectPosition?: string
}

/** 2D vector canvas surface backed by serializable draw commands and optional overlaid children. */
export interface CanvasProps extends ContainerProps {
  /** Imperative builder callback executed during projection compilation. */
  draw?: (canvas: import('./canvas.js').CanvasBuilder) => void
  /** Pre-built canvas projection payload (merged with `viewBox` / `revision` if specified). */
  canvas?: import('../compiler/model/canvas.js').NativeUiSurfaceCanvasProjection
  /** Direct list of draw commands (alternative to `draw` or `canvas`). */
  commands?: readonly import('../compiler/model/canvas.js').NativeUiSurfaceDrawCommand[]
  /** Coordinate space mapped onto the node's content box. */
  viewBox?: import('../compiler/model/surface.js').NativeUiSurfaceRect
  /** Cache token for host GPU/texture reuse. */
  revision?: number
}

export type EmbedContainerProps = Omit<EmbedProps, 'type' | 'props'>
// Omit host keys from each variant separately so a discriminated union keeps
// fields specific to each kind of embedded component.
export type EmbedComponentProps<P extends object = Record<string, unknown>>
  = P extends unknown ? EmbedContainerProps & Omit<P, keyof EmbedContainerProps> : never

// ─── JSX namespace ──────────────────────────────────────────────────────────
// Consumed by TypeScript when jsxImportSource = "@quajs/quaui".

// eslint-disable-next-line ts/no-namespace
export namespace JSX {
  // QuiNode | null — JSX factory can return null for filtered/conditional nodes
  export type Element = QuiNode | null
  export interface ElementChildrenAttribute {
    children: object
  }
  export interface IntrinsicElements {
    audio: AudioProps
    video: VideoProps
    img: ImageProps
    image: ImageProps
  }
  export interface IntrinsicAttributes {
    key?: string | number | null
  }
}
