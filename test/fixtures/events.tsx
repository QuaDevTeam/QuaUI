/** @jsxImportSource @quajs/quaui */
// Keyboard, pointer and scroll bindings. native/tests/events.rs builds the
// same tree with the Rust builder and must produce an identical surface.
import { action, Box, Button, Column, Scroll, Text } from '../../src/jsx/index.js'
import { compileQuiTsxProjection } from '../../src/compiler/runtime.js'

export const tree = (
  <Column id="editor" style={{ width: 200, height: 160 }} onKeyDown="shortcut">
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
    <Button id="locked" disabled onMount="setup" onUpdate="changed" onUnmount="cleanup" onPointerDown="ignored">Locked</Button>
  </Column>
)

export const compiled = compileQuiTsxProjection(tree)
