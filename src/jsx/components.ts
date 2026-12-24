import type {
  AudioProps,
  BackdropProps,
  BoxProps,
  ButtonProps,
  CanvasProps,
  CheckboxProps,
  ColumnProps,
  DividerProps,
  EmbedComponentProps,
  EmbedProps,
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

export function Stack({ class: c, id, children, show, opacity, scrollX, scrollY, ...rest }: StackProps): QuiNode {
  return createNode('Stack', { class: c, id, show, opacity, scrollX, scrollY, ...rest }, children)
}

export function Box({ class: c, id, children, show, opacity, scrollX, scrollY, ...rest }: BoxProps): QuiNode {
  return createNode('Box', { class: c, id, show, opacity, scrollX, scrollY, ...rest }, children)
}

export function Row({ class: c, id, children, show, opacity, scrollX, scrollY, ...rest }: RowProps): QuiNode {
  return createNode('Row', { class: c, id, show, opacity, scrollX, scrollY, ...rest }, children)
}

export function Column({ class: c, id, children, show, opacity, scrollX, scrollY, ...rest }: ColumnProps): QuiNode {
  return createNode('Column', { class: c, id, show, opacity, scrollX, scrollY, ...rest }, children)
}

export function Layer({ class: c, id, children, show, opacity, scrollX, scrollY, ...rest }: LayerProps): QuiNode {
  return createNode('Layer', { class: c, id, show, opacity, scrollX, scrollY, ...rest }, children)
}

export function Panel({ class: c, id, children, show, opacity, scrollX, scrollY, ...rest }: PanelProps): QuiNode {
  return createNode('Panel', { class: c, id, show, opacity, scrollX, scrollY, ...rest }, children)
}

export function Grid({ class: c, id, children, show, opacity, scrollX, scrollY, columns, rows, gap, columnGap, rowGap, ...rest }: GridProps): QuiNode {
  return createNode('Grid', { class: c, id, show, opacity, scrollX, scrollY, columns, rows, gap, columnGap, rowGap, ...rest }, children)
}

export function SafeArea({ class: c, id, children, show, opacity, scrollX, scrollY, ...rest }: SafeAreaProps): QuiNode {
  return createNode('SafeArea', { class: c, id, show, opacity, scrollX, scrollY, ...rest }, children)
}

export function Scroll({ class: c, id, children, show, opacity, scrollX, scrollY, direction, ...rest }: ScrollProps): QuiNode {
  return createNode('Scroll', { class: c, id, show, opacity, scrollX, scrollY, direction, ...rest }, children)
}

export function Table({ class: c, id, children, ...rest }: TableProps): QuiNode {
  return createNode('Table', { class: c, id, ...rest }, children)
}

export function TableRow({ class: c, id, children, ...rest }: TableRowProps): QuiNode {
  return createNode('TableRow', { class: c, id, ...rest }, children)
}

export function TableCell({ class: c, id, children, ...rest }: TableCellProps): QuiNode {
  const inline = isInline(children)
  return createNode('TableCell', { class: c, id, ...(inline ? textProps('TableCell', id, children) : {}), ...rest }, inline ? undefined : children)
}

// ─── Void / leaf components ─────────────────────────────────────────────────

export function Spacer({ class: c, id, show, ...rest }: SpacerProps): QuiNode {
  return createNode('Spacer', { class: c, id, show, ...rest }, undefined)
}

export function Divider({ class: c, id, show, ...rest }: DividerProps): QuiNode {
  return createNode('Divider', { class: c, id, show, ...rest }, undefined)
}

// ─── Interactive components ─────────────────────────────────────────────────

export function Backdrop({ class: c, id, children, show, opacity, onDismiss, ...rest }: BackdropProps): QuiNode {
  return createNode('Backdrop', { class: c, id, show, opacity, onDismiss, ...rest }, children)
}

export function Button({ class: c, id, children, show, opacity, onClick, disabled, ...rest }: ButtonProps): QuiNode {
  return createNode('Button', { class: c, id, show, opacity, ...textProps('Button', id, children), onClick, disabled, ...rest }, undefined)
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

export function Image({ class: c, id, show, opacity, src, objectFit, objectPosition, ...rest }: ImageProps): QuiNode {
  return createNode('Image', { class: c, id, show, opacity, src, objectFit, objectPosition, ...rest }, undefined)
}

export function Audio(props: AudioProps): QuiNode {
  return createNode('Audio', { ...props }, undefined)
}

export function Video({ class: c, id, show, opacity, src, assetType, objectFit, looped, muted, playbackRate, ...rest }: VideoProps): QuiNode {
  return createNode('Video', { class: c, id, show, opacity, src, assetType, objectFit, looped, muted, playbackRate, ...rest }, undefined)
}

// ─── Embed components ────────────────────────────────────────────────────────

const EMBED_CONTAINER_PROP_KEYS = new Set([
  'style',
  'shaders',
  'x',
  'y',
  'width',
  'height',
  'id',
  'class',
  'role',
  'ariaLabel',
  'ariaPressed',
  'ariaExpanded',
  'ariaSelected',
  'ariaLevel',
  'ariaSort',
  'ariaRowCount',
  'ariaRowIndex',
  'autoFocus',
  'modal',
  'show',
  'opacity',
  'scrollX',
  'scrollY',
  'onClick',
  'disabled',
  'objectFit',
  'objectPosition',
  'src',
  'children',
  'key',
])

export function Embed({ class: c, id, children, show, opacity, scrollX, scrollY, type, src, props, objectFit, objectPosition, ...rest }: EmbedProps): QuiNode {
  return createNode('Embed', { class: c, id, show, opacity, scrollX, scrollY, type, src, props, objectFit, objectPosition, ...rest }, children)
}

export function Canvas({ class: c, id, children, show, opacity, scrollX, scrollY, draw, canvas, commands, viewBox, revision, ...rest }: CanvasProps): QuiNode {
  return createNode('Canvas', { class: c, id, show, opacity, scrollX, scrollY, draw, canvas, commands, viewBox, revision, ...rest }, children)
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
      if (EMBED_CONTAINER_PROP_KEYS.has(key))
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
      ...(container as Omit<EmbedProps, 'type' | 'props'>),
      ...(mappedSrc ? { src: mappedSrc } : {}),
      type,
      ...(Object.keys(embedProps).length > 0 ? { props: embedProps } : {}),
    })
  }
}

// ─── Control components ─────────────────────────────────────────────────────

export function Slider({ class: c, id, children, show, opacity, parts, ...rest }: SliderProps): QuiNode {
  return createNode('Slider', { class: c, id, show, opacity, parts, ...rest }, children)
}

export function Switch({ class: c, id, children, show, opacity, selectedIndex, options, parts, ...rest }: SwitchProps): QuiNode {
  return createNode('Switch', { class: c, id, show, opacity, selectedIndex, options, parts, ...rest }, children)
}

export function Select({ class: c, id, children, show, opacity, selectedIndex, options, parts, ...rest }: SelectProps): QuiNode {
  return createNode('Select', { class: c, id, show, opacity, selectedIndex, options, parts, ...rest }, children)
}

export function TextField({ class: c, id, show, opacity, value, placeholder, maxLength, disabled, onChange, onSubmit, ...rest }: TextFieldProps): QuiNode {
  return createNode('TextField', { class: c, id, show, opacity, value, placeholder, maxLength, disabled, onChange, onSubmit, ...rest }, undefined)
}

export function TextArea({ class: c, id, show, opacity, value, placeholder, maxLength, disabled, onChange, ...rest }: TextAreaProps): QuiNode {
  return createNode('TextArea', { class: c, id, show, opacity, value, placeholder, maxLength, disabled, onChange, ...rest }, undefined)
}

export function Checkbox({ class: c, id, show, opacity, checked, indeterminate, disabled, onChange, ...rest }: CheckboxProps): QuiNode {
  return createNode('Checkbox', { class: c, id, show, opacity, checked, indeterminate, disabled, onChange, ...rest }, undefined)
}

export function Radio({ class: c, id, show, opacity, checked, name, disabled, onChange, ...rest }: RadioProps): QuiNode {
  return createNode('Radio', { class: c, id, show, opacity, checked, name, disabled, onChange, ...rest }, undefined)
}

export function Progress({ class: c, id, show, opacity, value, max, ...rest }: ProgressProps): QuiNode {
  return createNode('Progress', { class: c, id, show, opacity, value, max, ...rest }, undefined)
}

export function Label({ class: c, id, show, opacity, for: target, children, ...rest }: LabelProps): QuiNode {
  return createNode('Label', { class: c, id, show, opacity, labelFor: target, ...textProps('Label', id, children), ...rest }, undefined)
}
