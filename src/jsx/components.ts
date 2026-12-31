import type {
  AudioProps,
  BackdropProps,
  BoxProps,
  ButtonProps,
  CanvasProps,
  CheckboxProps,
  ColumnProps,
  ContentProps,
  DividerProps,
  EmbedComponentProps,
  EmbedContainerProps,
  EmbedProps,
  FilePickerProps,
  GridProps,
  ImageProps,
  LabelProps,
  LayerProps,
  PanelProps,
  ProgressProps,
  QuiNode,
  RadioProps,
  RichTextProps,
  RowProps,
  SafeAreaProps,
  ScrollProps,
  SelectProps,
  SliderProps,
  SpacerProps,
  SpanProps,
  StackProps,
  SwitchProps,
  TableCellProps,
  TableProps,
  TableRowProps,
  TextAreaProps,
  TextFieldProps,
  TextProps,
  VideoProps,
} from './types.js'
import { createNode } from './jsx-runtime.js'
import { isInline, textProps } from './text.js'

// ─── Container components ───────────────────────────────────────────────────

export function Stack({ children, ...props }: StackProps): QuiNode {
  return createNode('Stack', props, children)
}

export function Box({ children, ...props }: BoxProps): QuiNode {
  return createNode('Box', props, children)
}

export function Row({ children, ...props }: RowProps): QuiNode {
  return createNode('Row', props, children)
}

export function Column({ children, ...props }: ColumnProps): QuiNode {
  return createNode('Column', props, children)
}

export function Layer({ children, ...props }: LayerProps): QuiNode {
  return createNode('Layer', props, children)
}

export function Panel({ children, ...props }: PanelProps): QuiNode {
  return createNode('Panel', props, children)
}

export function Grid({ children, ...props }: GridProps): QuiNode {
  return createNode('Grid', props, children)
}

export function SafeArea({ children, ...props }: SafeAreaProps): QuiNode {
  return createNode('SafeArea', props, children)
}

export function Scroll({ children, ...props }: ScrollProps): QuiNode {
  return createNode('Scroll', props, children)
}

export function Table({ children, ...props }: TableProps): QuiNode {
  return createNode('Table', props, children)
}

export function TableRow({ children, ...props }: TableRowProps): QuiNode {
  return createNode('TableRow', props, children)
}

/** Content slots share the same text, span and element normalization. */
export function contentNode<P extends ContentProps>(
  kind: 'Button' | 'FilePicker' | 'Label' | 'ListItem' | 'TableCell',
  { children, ...props }: P,
): QuiNode {
  return isInline(children)
    ? createNode(kind, { ...props, ...textProps(kind, props.id, children) }, undefined)
    : createNode(kind, props, children)
}

export function TableCell(props: TableCellProps): QuiNode {
  return contentNode('TableCell', props)
}

// ─── Void / leaf components ─────────────────────────────────────────────────

export function Spacer(props: SpacerProps): QuiNode {
  return createNode('Spacer', { ...props }, undefined)
}

export function Divider(props: DividerProps): QuiNode {
  return createNode('Divider', { ...props }, undefined)
}

// ─── Interactive components ─────────────────────────────────────────────────

export function Backdrop({ children, ...props }: BackdropProps): QuiNode {
  return createNode('Backdrop', props, children)
}

export function Button(props: ButtonProps): QuiNode {
  return contentNode('Button', props)
}

export function FilePicker(props: FilePickerProps): QuiNode {
  return contentNode('FilePicker', props)
}

// ─── Text components ────────────────────────────────────────────────────────

export function Text({ class: c, id, show, opacity, children, ...rest }: TextProps): QuiNode {
  return createNode('Text', { class: c, id, show, opacity, ...textProps('Text', id, children), ...rest }, undefined)
}

/** A part of the `Text`, `Label` or `Button` around it with its own style, or a link in it with `onClick`. */
export function Span({ class: c, id, children, ...rest }: SpanProps): QuiNode {
  return createNode('Span', { class: c, id, ...rest, text: textProps('Span', id, children).text }, undefined)
}

export function RichText({ class: c, id, show, opacity, children, ...rest }: RichTextProps): QuiNode {
  return createNode('RichText', { class: c, id, show, opacity, ...textProps('RichText', id, children), ...rest }, undefined)
}

// ─── Media components ───────────────────────────────────────────────────────

export function Image(props: ImageProps): QuiNode {
  return createNode('Image', { ...props }, undefined)
}

export function Audio(props: AudioProps): QuiNode {
  return createNode('Audio', { ...props }, undefined)
}

export function Video(props: VideoProps): QuiNode {
  return createNode('Video', { ...props }, undefined)
}

// ─── Embed components ────────────────────────────────────────────────────────

// Keep wrapper props in sync with Embed. Other keys, including custom
// on-prefixed data, belong to the embedded component.
const EMBED_CONTAINER_PROP_KEYS = {
  key: true, id: true, class: true, style: true, shaders: true, children: true,
  x: true, y: true, width: true, height: true, show: true, opacity: true,
  scrollX: true, scrollY: true, objectFit: true, objectPosition: true, src: true,
  role: true, ariaLabel: true, ariaPressed: true, ariaExpanded: true, ariaSelected: true,
  ariaLevel: true, ariaSort: true, ariaRowCount: true, ariaRowIndex: true,
  ariaPosInSet: true, ariaSetSize: true, autoFocus: true, modal: true, disabled: true,
  onMount: true, onUpdate: true, onUnmount: true,
  onClick: true, onDoubleClick: true, onContextMenu: true, onKeyDown: true,
  onFocus: true, onBlur: true, onWheel: true, onScroll: true,
  onPointerDown: true, onPointerUp: true, onPointerMove: true, onPointerEnter: true, onPointerLeave: true,
  drag: true, onDragStart: true, onDrag: true, onDragEnd: true,
  onDragEnter: true, onDragLeave: true, onDrop: true,
} satisfies Record<keyof EmbedContainerProps | 'key', true>

export function Embed({ children, ...props }: EmbedProps): QuiNode {
  return createNode('Embed', props, children)
}

export function Canvas({ children, ...props }: CanvasProps): QuiNode {
  return createNode('Canvas', props, children)
}

/** Bind a typed TSX wrapper around `<Embed type={type} />`, forwarding container/style/intent/src props cleanly. */
export function defineQuiEmbed<P extends object = Record<string, unknown>>(
  type: string,
  mapProps?: (props: P) => Record<string, unknown>,
): (props: EmbedComponentProps<P>) => QuiNode {
  return (allProps: EmbedComponentProps<P>): QuiNode => {
    const container: Record<string, unknown> = {}
    const domain: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(allProps)) {
      if (Object.hasOwn(EMBED_CONTAINER_PROP_KEYS, key))
        container[key] = value
      else if (value !== undefined)
        domain[key] = value
    }
    const mapped = mapProps ? mapProps(domain as P) : domain
    const mappedSrc = typeof mapped.src === 'string' && container.src === undefined ? mapped.src : undefined
    const embedProps: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(mapped)) {
      if (value !== undefined && !(mappedSrc !== undefined && key === 'src'))
        embedProps[key] = value
    }
    return Embed({
      ...(container as EmbedContainerProps),
      ...(mappedSrc ? { src: mappedSrc } : {}),
      type,
      ...(Object.keys(embedProps).length > 0 ? { props: embedProps } : {}),
    })
  }
}

// ─── Control components ─────────────────────────────────────────────────────

export function Slider({ children, ...props }: SliderProps): QuiNode {
  return createNode('Slider', props, children)
}

export function Switch({ children, ...props }: SwitchProps): QuiNode {
  return createNode('Switch', props, children)
}

export function Select({ children, ...props }: SelectProps): QuiNode {
  return createNode('Select', props, children)
}

export function TextField(props: TextFieldProps): QuiNode {
  return createNode('TextField', { ...props }, undefined)
}

export function TextArea(props: TextAreaProps): QuiNode {
  return createNode('TextArea', { ...props }, undefined)
}

export function Checkbox(props: CheckboxProps): QuiNode {
  return createNode('Checkbox', { ...props }, undefined)
}

export function Radio(props: RadioProps): QuiNode {
  return createNode('Radio', { ...props }, undefined)
}

export function Progress(props: ProgressProps): QuiNode {
  return createNode('Progress', { ...props }, undefined)
}

export function Label({ for: labelFor, ...props }: LabelProps): QuiNode {
  return contentNode('Label', { ...props, labelFor })
}
