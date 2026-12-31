/** @jsxImportSource @quajs/quaui */
// Keyboard, pointer, scroll and focus bindings, and accessibility state. native/tests/events.rs builds the
// same tree with the Rust builder and must produce an identical surface.
import { action, Box, Button, Column, defineQuiEmbed, FilePicker, Label, Panel, Scroll, Text, TextField } from '../../src/jsx/index.js'
import { compileQuiTsxProjection } from '../../src/compiler/runtime.js'

// The wrapper must preserve fields that only exist on one variant.
const Meter = defineQuiEmbed<{ onPeak: string } | { average: number }>('meter')
const glass = { y: 0, width: 24, height: 20, style: { pointerEvents: 'none' } } as const

export const tree = (
  <Column id="editor" style={{ width: 200, height: 320 }} onKeyDown="shortcut">
    <Box
      id="canvas"
      style={{ height: 60 }}
      onPointerDown={action('stroke', { layer: 2 })}
      onPointerMove="hover-ink"
      onPointerUp="lift"
      onPointerEnter="show-cursor"
      onPointerLeave="hide-cursor"
    />
    <Scroll id="log" style={{ height: 60 }} onScroll="log-scrolled">
      <Text>Saved</Text>
    </Scroll>
    <Button id="locked" disabled onMount="setup" onUpdate="changed" onUnmount="cleanup" onPointerDown="ignored" onFocus="ignored">Locked</Button>
    <TextField id="title" value="Plan" autoFocus onFocus={action('edit', { field: 'title' })} onBlur="check" />
    <Box
      id="card"
      style={{ height: 20, 'cursor': 'grab', ':active': { cursor: 'grabbing' } }}
      drag={{ axis: 'y', data: 'card-1' }}
      onWheel="zoom"
      onContextMenu="open-menu"
      onDoubleClick="rename"
      onDragStart="lift-card"
      onDrag="carry"
      onDragEnd={action('put-down', { list: 1 })}
      onDragEnter="over"
      onDragLeave="out"
      onDrop="receive"
    />
    <Box id="split" style={{ height: 8, cursor: 'row-resize' }} drag={{ axis: 'y', size: { value: 120, min: 80 } }} onDrag="resize" />
    <Scroll id="rows" style={{ height: 10, scrollPadding: '4px 6px', scrollPaddingTop: 24 }} drag={{ size: { value: 10, max: 40 } }} />
    <Box id="stuck" drag={{ data: 'x' }} onDrag="ignored" disabled />
    <Panel id="menu" modal role="menu" ariaExpanded ariaSelected={false}>
      <Text id="heading" role="heading" ariaLevel={3}>Menu</Text>
    </Panel>
    <FilePicker id="attach" accept=".txt, image/*" multiple onChange={action('attach', { form: 2 })}
      onCancel="cancel-files" style={{ width: 120, height: 28, ':focus-visible': { color: '#225588' } }}>Attach</FilePicker>
    <FilePicker ariaLabel="Browse" disabled width={28} height={28}><Panel width={16} height={16} /></FilePicker>
    <FilePicker onChange="one">Choose a file</FilePicker>
    <Meter id="meter" x={180} y={0} width={14} height={14} onPeak="red"
      onMount="attach-meter" onUpdate="sample" onUnmount="detach-meter"
      onPointerDown="start" onKeyDown="adjust" onFocus="focus-meter" onBlur="leave-meter"
      onWheel="zoom-meter" drag={{ axis: 'x', data: 'level' }} onDrag="move-meter" />
    <Panel id="glass-panel" x={0} {...glass}>
      <Button id="inside" width={10} height={10} onClick="inside" />
    </Panel>
    <Button id="glass-button" x={30} {...glass} onClick="ignored" onPointerDown="ignored" onMount="mounted" />
    <Scroll id="glass-scroll" x={60} {...glass} onScroll="ignored" />
    <Label id="glass-label" x={90} {...glass} for="title">T</Label>
    <TextField id="glass-field" x={120} {...glass} value="A" onChange="edit" />
  </Column>
)

export const compiled = compileQuiTsxProjection(tree)
