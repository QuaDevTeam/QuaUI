/** @jsxImportSource @quajs/quaui */
// Keyboard, pointer, scroll and focus bindings, and accessibility state. native/tests/events.rs builds the
// same tree with the Rust builder and must produce an identical surface.
import { action, Box, Button, Column, Panel, Scroll, Text, TextField } from '../../src/jsx/index.js'
import { compileQuiTsxProjection } from '../../src/compiler/runtime.js'

export const tree = (
  <Column id="editor" style={{ width: 200, height: 300 }} onKeyDown="shortcut">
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
  </Column>
)

export const compiled = compileQuiTsxProjection(tree)
