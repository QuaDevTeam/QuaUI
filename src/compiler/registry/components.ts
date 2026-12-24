import type { NativeUiComponentDefinition } from '../model/types.js'
import { nativeQuiDirectiveNames } from './directives.js'

export const nativeUiComponents: readonly NativeUiComponentDefinition[] = [
  component('Fragment', 'base', 'Structural grouping node with no draw command.'),
  component('Box', 'base', 'Generic rectangular layout and paint primitive.', ['default']),
  component('Stack', 'base', 'Structural overlay layout group.', ['default']),
  component('Row', 'base', 'Horizontal structural layout group.', ['default']),
  component('Column', 'base', 'Vertical structural layout group.', ['default']),
  component('Grid', 'base', 'Grid structural layout group.', ['default'], ['cell']),
  component('Table', 'base', 'Table of rows whose cells share column widths.', ['default']),
  component('TableRow', 'base', 'Row of a Table, painted behind its cells.', ['default']),
  component('TableCell', 'base', 'Cell of a TableRow with text or other content.', ['default']),
  component('Layer', 'base', 'Structural z-index group with no draw command.', ['default']),
  component('SafeArea', 'base', 'Structural safe-area clip container.', ['default']),
  component('Spacer', 'base', 'Structural spacing node with no draw command.', [], [], 'none'),
  component('Divider', 'base', 'Visual separator for composite components.', [], [], 'none'),
  component('Backdrop', 'base', 'Semantic overlay backdrop surface.', ['default'], ['surface']),
  component('Panel', 'base', 'Semantic panel container surface.', ['header', 'body', 'footer'], ['header', 'body', 'footer']),
  component('Scroll', 'base', 'Scrollable clipped surface projection.', ['default'], ['viewport', 'content', 'thumb']),
  component('Button', 'base', 'Interactive surface that emits declarative action intents.', ['default'], ['label', 'icon']),
  component('Text', 'base', 'Plain text leaf projection.', [], ['content'], 'text'),
  component('Span', 'base', 'Part of a text with its own style or link.', [], [], 'text'),
  component('TextField', 'base', 'Single-line text entry with application-owned value.', [], [], 'none'),
  component('TextArea', 'base', 'Multi-line text entry with application-owned value.', [], [], 'none'),
  component('Checkbox', 'base', 'Checkbox with application-owned state and a check mark painted in its color.', [], [], 'none'),
  component('Radio', 'base', 'Radio button grouped by name, with a dot painted in its color.', [], [], 'none'),
  component('Progress', 'base', 'Progress bar filling its content box in its color.', [], [], 'none'),
  component('Label', 'base', 'Text that activates or focuses the control it names.', [], ['content'], 'text'),
  component('RichText', 'base', 'Rich text leaf projection backed by text capability.', [], ['content'], 'text'),
  component('Audio', 'base', 'Audio playback leaf.', [], ['media'], 'none'),
  component('Video', 'base', 'Video playback leaf.', [], ['media'], 'none'),
  component('Image', 'base', 'Image leaf projection backed by package assets.', [], ['media'], 'none'),
  component('Canvas', 'base', '2D vector drawing surface backed by serializable draw commands and optional overlaid children.', ['default'], ['surface']),
  component('Embed', 'base', 'Embedded surface container backed by an arbitrary on-screen target or presenter.', ['default'], ['surface']),
  component('Slider', 'composite', 'Stepped range composite control.', ['default'], ['progress', 'thumb', 'thumbHalo', 'value']),
  component('Switch', 'composite', 'Two-state toggle switch composite control.', ['default'], ['track', 'thumb', 'value']),
  component('Select', 'composite', 'Drop-down option selector composite control.', ['default'], ['value', 'chevron']),
] as const

function component(
  name: string,
  kind: NativeUiComponentDefinition['kind'],
  description: string,
  slots: readonly string[] = [],
  styleParts: readonly string[] = [],
  content: NativeUiComponentDefinition['content'] = 'children',
): NativeUiComponentDefinition {
  return {
    name,
    kind,
    content,
    description,
    slots,
    styleParts,
    props: nativeQuiDirectiveNames,
  }
}
