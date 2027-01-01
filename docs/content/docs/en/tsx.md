---
title: "TSX and QSS authoring"
description: "Install and configure @quajs/quaui, author interfaces with TSX, typed inline styles and QSS stylesheets, and mount them in the DOM."
image: "/brand/quaui.png"
order: 2
---

The TSX path includes an automatic JSX runtime, type-checked `UiStyle` inline styles, QSS/SCSS parsing and diagnostics, and a platform-neutral layout compiler (`@quajs/quaui/runtime`) suitable for browsers, scene graphs, and embedded JavaScript runtimes. See the [TypeScript / TSX API Reference](/docs/en/api/tsx) and [QSS Style & Property Reference](/docs/en/api/qss) for complete prop and property tables.

This page covers `@quajs/quaui` 0.3. To upgrade from 0.2, see the [migration guide](/docs/en/migration).

## Install and configure JSX

Use Node.js 22.12 or later and install the package in your application directory.

```sh
pnpm add @quajs/quaui@^0.3.0
```

Enable the automatic JSX transform in `tsconfig.json`:

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "@quajs/quaui"
  }
}
```

Package entry points stay separated by role: `@quajs/quaui` exports components and intent helpers; `@quajs/quaui/runtime` contains the platform-neutral compiler, QSS parser, queries, and indicator geometry; `@quajs/quaui/web` and `@quajs/quaui/scene` provide DOM and scene-graph backends; and `@quajs/quaui/compiler` adds formatting, editor language services, and optional SCSS compilation.

## Mount a button

```tsx
import { Button, Column, Text, type UiStyle } from '@quajs/quaui'
import { compileQuiTsxProjection } from '@quajs/quaui/runtime'
import { createDomSurface } from '@quajs/quaui/web'

const primary = {
  width: 144,
  height: 44,
  boxSizing: 'border-box',
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: '#c47f95',
  borderRadius: 22,
  fontFamily: '"Nunito Variable", Arial',
  fontSize: 16,
  fontWeight: 750,
  textAlign: 'center',
  backgroundColor: '#a34161',
  color: '#ffffff',
  ':hover': { backgroundColor: '#85344f' },
  ':active': { backgroundColor: '#69223a' },
  ':focus-visible': { backgroundColor: '#573361' },
  ':disabled': { opacity: 0.45 },
} satisfies UiStyle

export function mountMenu(stage: HTMLElement, advance: () => void) {
  const tree = (
    <Column style={{ width: 240, padding: 16, gap: 10 }}>
      <Text style={{ fontSize: 18, fontWeight: 700, color: '#222222' }}>Paused</Text>
      <Button id="next" style={primary} onClick="advance">Continue →</Button>
    </Column>
  )

  const dom = createDomSurface({
    container: stage,
    actions: { advance },
  })
  dom.update(compileQuiTsxProjection(tree).root)
  return dom.dispose
}
```

Give `stage` `position: relative` and enough CSS-pixel room for the root box. Plain numbers in `style` are logical pixels, and `satisfies UiStyle` validates property names and pseudo-state keys while preserving literal types. Clicking, pressing Enter, or pressing Space calls `actions.advance`. On state updates, recompile with `compileQuiTsxProjection(nextTree)` and pass `surface.root` to `dom.update`, which reconciles existing DOM elements by ID. Call `dom.dispose()` on unmount to clean up listeners and asset leases.

## Transitions and animations

A transition runs when an element's style changes, such as on hover. An animation plays `@keyframes` as soon as the element appears:

```tsx
import { Button, Image, Text } from '@quajs/quaui'

<Text style={{
  '@keyframes pulse': { '50%': { opacity: 0.4, scale: 1.1 } },
  animation: 'pulse 1.2s ease-out infinite',
  ':hover': { animationPlayState: 'paused' },
}}>Live</Text>

<Image src="busy.png" style={{
  width: 24, height: 24,
  '@keyframes spin': { to: { rotate: '360deg' } },
  animation: 'spin 800ms steps(8) infinite',
}} />

<Button style={{
  backgroundColor: '#a34161',
  transition: 'background-color 120ms ease-out, scale 200ms cubic-bezier(0.2, 0, 0, 1) 40ms',
  ':hover': { backgroundColor: '#85344f', scale: 1.02 },
}}>Save</Button>
```

Inline keyframes belong to their element. Put a `@keyframes` rule in a QSS stylesheet to share it. Keyframes change paint and transforms, never the layout. See [Animations](/docs/en/api/qss#animations) for delays, direction, fill and the accepted properties.

## Actions and parameters

`onClick`, `Backdrop`'s `onDismiss`, form `onChange`/`onSubmit`, and low-level input props all accept an `ActionBinding`—either a plain action name or a `QuiIntent`:

```tsx
import { Button, action, ui } from '@quajs/quaui'

// Plain named action
<Button id="resume" onClick="resume">Continue</Button>

// Action with serializable parameters
<Button id="slot-2" onClick={action('save', { slot: 2, overwrite: true })}>
  Save Slot 2
</Button>

// Built-in navigation helpers (ui.open / close / back / toggle / confirm / block)
<Button id="open-settings" onClick={ui.open('settings')}>Settings</Button>
```

Handle them in `createDomSurface`:

```ts
const dom = createDomSurface({
  container: stage,
  actions: {
    resume: () => resumeGame(),
    save: (intent) => saveSlot(Number(intent.metadata?.slot)),
    open: (intent) => navigate(String(intent.metadata?.arg0)),
  },
  // Unbound actions and input events fall through to onIntent
  onIntent: (intent) => console.log('Unhandled intent:', intent),
})
```

## Mixed styles and links in text

`Text`, `RichText`, `Button` and `Label` take strings, numbers and `Span` elements, in any mix. The whole sentence wraps as one paragraph:

```tsx
import { Span, Text, type UiStyle } from '@quajs/quaui'

const link = {
  color: '#a34161',
  textDecoration: 'underline',
  ':hover': { color: '#85344f' },
} satisfies UiStyle

const Saved = ({ count }: { count: number }) => (
  <Text id="saved" style={{ fontSize: 16, color: '#3b2a33' }}>
    Saved <Span style={{ fontWeight: 700 }}>{count} files</Span> to{' '}
    <Span onClick="open-folder" style={link}>Desktop</Span>.
  </Text>
)
```

- A span can set its font, size, color, background, letter spacing, line height, decoration and `text-transform`. Everything else, such as padding, is ignored. It inherits what it does not set, and QSS selects it by kind, class and ID like any element.
- State styles change only the color, background and decoration, so hovering a link never moves the text around it.
- A span with `onClick` is a link: a Tab stop with the `link` role that Enter activates. Use `role="button"` for one that acts like a button, which Space activates too. A `Button`, `FilePicker` or `Label` is already one target, so a span inside it cannot have `onClick`.
- Spans hold only strings and numbers, and do not nest. As everywhere in JSX, write `{' '}` for a space at the end of a line.
- Give a link an `id` or a `key` when the links before it can change, so it keeps focus.

## Controlled form controls

Form controls take their state from the application. The DOM backend renders real HTML form elements with `appearance: none`, so your styles define their visual look while the browser supplies carets, IME composition, keyboard navigation, and accessibility semantics.

### Text entry (`TextField` / `TextArea`)

```tsx
<TextField
  id="draft"
  value={state.draft}
  placeholder="What needs to be done?"
  maxLength={120}
  onChange="draft"
  onSubmit="add"
  style={{
    width: 280,
    height: 44,
    boxSizing: 'border-box',
    padding: '0 14px',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: '#cdbcc4',
    borderRadius: 8,
    ':focus': { borderColor: '#a34161' },
  }}
/>
```

Both `onChange` and `onSubmit` carry the edited string in `intent.metadata?.value`. Pressing Enter during IME composition commits the composition instead of firing `onSubmit`, and repaints from hover or focus preserve edits until a new `value` arrives. `<TextArea>` omits `onSubmit` and single-line type, password and numeric options (Enter inserts a line break). Assign a stable `id` so focus and caret position survive updates.

`type` says what a `TextField` is for, and `readOnly` keeps its text selectable but not editable:

```tsx
<TextField id="pin" type="password" value={state.pin} maxLength={6} onChange="pin" />
<TextField id="amount" type="number" min={0} max={10} step={0.5} value={state.amount} onChange="amount" />
<TextField id="serial" readOnly value={state.serial} />
```

- `password` hides the text.
- `number` accepts only the characters of a number, and the up and down arrow keys step it between `min` and `max`. The value stays text, because `-` and `1.` are valid while typing. Convert it with `Number(value)` and check typed values against your limits.
- `email`, `search`, `tel` and `url` choose a touch keyboard. They do not validate.

### Password visibility and file selection

Initialize `revealed` to false. In `toggle-password`, invert it and render the same field ID. The mask only changes what is drawn. The value and edit intents contain the original string, so keep them out of logs.

```tsx
const password = (
  <Row>
    <TextField id="password" width={220} height={36} type="password"
      value={state.password} passwordVisible={state.revealed} onChange="edit-password" />
    <Button ariaPressed={state.revealed} onClick="toggle-password">
      {state.revealed ? 'Hide' : 'Show'}
    </Button>
  </Row>
)

const attachment = (
  <FilePicker id="attachments" accept=".pdf,image/png" multiple
    onChange="picked" onCancel="cancel-files"
    style={{ width: 156, height: 36, borderRadius: 8, textAlign: 'center',
      backgroundColor: '#a34161', color: '#ffffff', ':hover': { backgroundColor: '#85344f' } }}>
    <Span style={{ fontWeight: 700 }}>+ </Span>Choose files
  </FilePicker>
)
```

In the DOM backend, read `surface.files("attachments")` in the `picked` handler. The result contains real `File` objects. Cancellation keeps the previous selection. Read the files before removing the picker.

A regular button can also open the chooser directly. Bind the action on `<Button onClick="importText">Import text</Button>` to the following handler. It calls `pickFiles` during user activation and works without mounting a `FilePicker`.

```ts
import { pickFiles } from '@quajs/quaui/web'

async function importText() {
  try {
    const files = await pickFiles({ accept: '.txt', multiple: true })
    if (files.length) attach(files)
  } catch (error) {
    reportError(error)
  }
}
```

Cancelling returns an empty array. To reuse a mounted picker’s filters and actions, hide it with `style={{ display: 'none' }}` and call `surface.openFilePicker("attachments")` in another button’s click handler. See [Host integration](/docs/en/hosts).

### Checkboxes, radios, progress bars, and labels

`Checkbox`, `Radio`, `Progress`, and `Label` lay out like ordinary boxes. Check marks, indeterminate dashes, radio dots, and progress fills are painted in `color` inside the content box, so `padding` sets their size.

```tsx
const checkStyle = {
  width: 22,
  height: 22,
  boxSizing: 'border-box',
  padding: 5,
  borderWidth: 2,
  borderStyle: 'solid',
  borderColor: '#cdbcc4',
  borderRadius: 6,
  backgroundColor: '#ffffff',
  color: '#ffffff',
  ':checked': { backgroundColor: '#a34161', borderColor: '#a34161' },
  ':focus-visible': { borderColor: '#573361' },
} satisfies UiStyle

const remember = (
  <Row style={{ width: 240, height: 24, gap: 8, alignItems: 'center' }}>
    <Checkbox id="remember" checked={state.remember} onChange="remember" style={checkStyle} />
    <Label for="remember" style={{ height: 24, lineHeight: 24 }}>Remember me</Label>
  </Row>
)
```

Activating a `Checkbox` or `Radio` fires `onChange` with `intent.metadata?.checked`. `Checkbox` accepts `indeterminate` for a dash; `Radio` controls sharing a `name` form an arrow-key navigable group; `<Progress value={3} max={4} />` fills 75% (omit `value` for indeterminate); and `<Label for="remember">` activates or focuses its target control while supplying its `aria-label`.

### Composite controls (`Slider`, `Switch`, `Select`)

A `Slider` with a `value` moves over numbers, like `<input type="range">`. Draw the track and thumb as children and place them from the current value:

```tsx
const share = state.volume / 100

const volume = (
  <Slider id="volume" value={state.volume} min={0} max={100} step={5}
    onChange="volume" onCommit="save-volume" style={{ width: 200, height: 20 }}>
    <Box id="slider-progress" style={{ position: 'absolute', left: 0, top: 8, width: 200 * share, height: 4, backgroundColor: '#a34161' }} />
    <Box id="slider-thumb" style={{ position: 'absolute', left: 200 * share - 8, top: 2, width: 16, height: 16, borderRadius: 8, backgroundColor: '#a34161' }} />
  </Slider>
)
```

`onChange` reports each value while the thumb moves and `onCommit` reports the one it rests at, so save or send over the network from `onCommit`. Both carry a number in `intent.metadata?.value`. The value under the pointer is its share of the control's width, so center the thumb at that share. `min`, `max` and `step` default to 0, 100 and 1, and `step={0}` allows every value.

`Select`, `Switch` and stepped `Slider` accept `selectedIndex`, labels and a single `onChange`. For example, `<Select selectedIndex={state.qualityIndex} options={['Low', 'High']} onChange="set-quality" />` reports the requested index in `metadata.selectedIndex`. Update application state from the action. You can also bind each option individually as shown below.

```tsx
<Select
  id="quality"
  selectedIndex={state.qualityIndex}
  options={[
    { label: 'Low', intent: action('set-quality', { level: 'low' }) },
    { label: 'Medium', intent: action('set-quality', { level: 'medium' }) },
    { label: 'High', intent: action('set-quality', { level: 'high' }) },
  ]}
  style={{ width: 180, height: 36 }}
/>
```

Give `Select` a size. Without children it generates two clipped text parts, `<id>:select-value` and `<id>:select-chevron`. The first shows the selected option on one line. Supplying children gives you control of both parts, whose default IDs are then `select-value` and `select-chevron`. The browser uses a real `<select>` with its own arrow and list. It reads typography and the left inset from the value part. Background, focus styling and cursor belong to the select.

## Lists

Use a list for rows of different heights. Its items can hold text, spans or a custom layout. Set a height to scroll, and style the viewport and items independently.

```tsx
<List id="files" height={180} ariaLabel="Files">
  <ListItem height={28} style={{ paddingLeft: 8 }}>Recent</ListItem>
  <ListItem><Button id="notes" onClick="open">Notes</Button></ListItem>
</List>
```

For long lists of equal-height rows, [`VirtualList`](/docs/en/layout-state#virtual-list-patterns) builds just the visible rows and a few neighbors.

## Sticky headers and tables

`Table` lines up its cells in columns that fit the widest cell of any row. `columns` sets their widths:

```tsx
<Scroll id="files" height={320}>
  <Table columns="minmax(160px, 1fr) 90px" ariaLabel="Files">
    <TableRow header style={{ position: 'sticky', top: 0, backgroundColor: '#fffaf2' }}>
      <TableCell ariaSort="ascending" onClick="sort-name">Name</TableCell>
      <TableCell>Size</TableCell>
    </TableRow>
    {files.map(file => (
      <TableRow id={`file-${file.id}`} class="file" onClick={action('open-file', { id: file.id })}>
        <TableCell>{file.name}</TableCell>
        <TableCell>{file.size}</TableCell>
      </TableRow>
    ))}
  </Table>
</Scroll>
```

- A row covers its whole line of the table, so its background, border and click do too. Its height is a minimum, and its padding and border do not inset the cells. Put padding on the cells.
- A cell holds text and `Span`s, or other elements laid out as in a `Box`. `colSpan` makes it cover several columns.
- Anything else in a table or row is a compile error, and so is a row outside a table. A cell cannot cover several rows.
- Screen readers get the roles `table`, `row`, `cell` and, in a `header` row, `columnheader`. An authored `role` replaces them.

`position: 'sticky'` with an inset such as `top: 0` works on any element inside a `Scroll`. As in CSS:

- It keeps its place in the layout and stops at that distance from the `Scroll`'s padding. `left: 0` on the cells of a column keeps the column in view.
- It never leaves its parent, so the end of a section pushes the section's header out.
- A box between it and the `Scroll` that clips its content, such as one with `overflow: hidden`, stops it from sticking.
- Without a `zIndex` it is painted above its siblings, and it takes clicks meant for what it covers. Give it a background, or the rows show through.

Add `scrollPadding: '40px 0 0'` to the `Scroll` when its header is 40 pixels high, so that a row brought into view does not end up beneath it.

### Resizable columns

`onResize` on a cell adds a handle at its right edge that changes the width of its column. It sends the `column`, counted from 0, and its new `size`. Pass the width back in `columns`:

```tsx
<Table columns={`${state.nameWidth}px 1fr 90px`}>
  <TableRow header>
    <TableCell onResize="resize-column" resize={{ min: 80, max: 400 }}>Name</TableCell>
    <TableCell>Kind</TableCell>
    <TableCell>Size</TableCell>
  </TableRow>
</Table>
```

The first drag starts at the width on screen, so `auto` and `1fr` columns work too. The handle is 8 pixels wide and paints nothing. Style it with the class `resize-handle`, for example `.resize-handle:hover { background: #3b82f6; }`. A cell with `colSpan` cannot have `onResize`.

[Virtual list patterns](/docs/en/layout-state#virtual-list-patterns) shows a table that compiles only its visible rows.

## Stage viewport and browser text measurement

Unsized `Text`, `Button`, and `Label` nodes are measured at compile time. A `Column` stretches text to its width and wraps lines vertically, whereas a `Row` lays out items at their natural width and shrinks them no narrower than their longest unbreakable word. Passing `viewport: { width, height }` lays out inside a stage (matching Rust `compile_in`), while `x` and `y` place an element directly at stage coordinates out of flow (`position: 'fixed'`).

In browsers, pass `createDomTextMeasure()` after `document.fonts.ready` to measure with loaded web fonts:

```tsx
import { compileQuiTsxProjection } from '@quajs/quaui/runtime'
import { createDomSurface, createDomTextMeasure } from '@quajs/quaui/web'

const measureText = createDomTextMeasure()
await document.fonts.ready

const surface = compileQuiTsxProjection(tree, {
  viewport: { width: 1280, height: 720 },
  measureText,
})
dom.update(surface.root)

// Remove the hidden measuring element on unmount
// measureText.dispose()
```

Without `measureText`, the compiler uses `estimateTextSize`, matching Rust's `EstimatedText` identically. Non-browser hosts can pass any `(text, style, maxWidth) => ({ width, height })` callback. [Mixed text](/docs/en/hosts#mixed-text) describes the optional `baseline` it can report.

## Keyboard, pointer, and scroll events

Attach `onKeyDown`, `onPointerDown`, `onPointerUp`, `onPointerMove`, `onPointerEnter`, `onPointerLeave`, `onWheel`, `onContextMenu`, `onDoubleClick`, and `onScroll` to any element:

```tsx
const editor = (
  <Column id="editor" onKeyDown="shortcut">
    <Box
      id="canvas"
      style={{ width: 320, height: 200 }}
      onPointerDown="stroke"
      onPointerMove="ink"
    />
    <Scroll id="log" scrollY={state.scrollY} style={{ height: 160 }} onScroll="log-scrolled">
      {lines.map((line, i) => <Text key={i}>{line}</Text>)}
    </Scroll>
  </Column>
)
```

Event metadata arrives in `intent.metadata`: keyboard bindings receive `key`, `code`, `shift`, `ctrl`, `alt`, `meta`, and `repeat` on the innermost focused element with an `onKeyDown` handler (which the DOM backend marks `tabIndex = 0`); pointer bindings receive border-box-relative `x`, `y`, the position on the stage as `stageX`, `stageY`, and `button`; and scroll bindings receive `scrollX` and `scrollY`. Disabled nodes and nodes with `pointerEvents: 'none'` emit no input intents.

- **`onWheel`** also receives `deltaX` and `deltaY` in logical pixels and the modifier keys. The innermost node under the pointer that uses the wheel takes it: a `Scroll` that can still move that way, or a node with `onWheel`. A list inside a zooming map scrolls to its end first.
- **`onContextMenu`** comes from the right button, a finger that rests for half a second, or the menu key. It replaces the browser's own menu. From the keyboard, `button` is `-1` and the position is the middle of the focused node. A right press never sends `onClick`.
- **`onDoubleClick`** follows the second `onClick` of two quick clicks on one node.

`stageX` and `stageY` place a menu at the pointer:

```tsx
<Stack modal onKeyDown="menu-key">
  <Backdrop onDismiss="close-menu" />
  <Column role="menu" x={menu.stageX} y={menu.stageY} class="menu">
    <Button role="menuitem" autoFocus onClick={action('delete-task', { id: menu.id })}>Delete</Button>
  </Column>
</Stack>
```

## Drag and drop

A node with `onDragStart`, `onDrag` or `onDragEnd` can be dragged, and a node with `onDrop` is a target:

```tsx
<Row id={`task-${task.id}`} drag={{ data: task.id }} onDragStart="lift" onDrag="carry" onDragEnd="put-down">
  <Text>{task.title}</Text>
</Row>
<Column id="done" onDragEnter="over" onDragLeave="out" onDrop="move-to-done">
  <Text>Done</Text>
</Column>
```

| Event | Sent to | Metadata besides the pointer's |
| --- | --- | --- |
| `onDragStart`, `onDrag` | The dragged node | `dx`, `dy`: the distance since the press, in the node's own pixels |
| `onDragEnd` | The dragged node, after the target's `onDrop` | `dx`, `dy`, `cancelled` |
| `onDragEnter`, `onDragLeave`, `onDrop` | The innermost target under the pointer | `source`: the dragged node's `id`; `data`: its `drag.data` |

- A press becomes a drag after 4 pixels, or 10 for a finger, and sends no `onClick` then. `drag={{ axis: 'x' }}` or `'y'` allows one direction only.
- The dragged node receives every move, also outside its box. Your application draws what is carried, for example a copy at `stageX` and `stageY`.
- Escape, or losing the window, sends `onDragLeave` to the target and `onDragEnd` with `cancelled: true`.
- Reordering during a drag works, because the drag follows the node's `id`. If the node disappears, the drag ends without `onDragEnd`.
- A finger on a draggable node drags instead of scrolling. In a list that scrolls by touch, put `drag` on a small handle inside each row.
- Only sizes can be changed from the keyboard. Offer another way to reorder, such as menu items.

### Splitters

`drag.size` turns the distance into a size within limits, which arrives as `size`:

```tsx
<Box
  class="splitter"
  ariaLabel="Sidebar width"
  drag={{ axis: 'x', size: { value: state.sidebar, min: 160, max: 480 } }}
  onDrag="resize-sidebar"
  style={{ cursor: 'col-resize' }}
/>
```

It can take focus: arrow keys change the size by 10, and Home and End go to the limits. Screen readers get a `separator` with its value. A cancelled drag sends the starting size again.

## Focus and dialogs

Mount the active overlay after the page in the root stack. Pass the current stage size in logical pixels. The app owns the field value and removes the layer when it receives a save or cancel intent.

```tsx
const stage = { width, height }
const settings = (
  <Dialog id="settings" stage={stage} width={320} height={160}
    ariaLabel="Settings" onDismiss="cancel"
    style={{ padding: 16, backgroundColor: '#fff', borderRadius: 12 }}
    backdropStyle={{ backgroundColor: '#00000055' }}
    container={<Column style={{ gap: 8 }} />}
    header={<Text height={28}>Settings</Text>}
    closeButton={<Button ariaLabel="Close" width={28} height={28}
      style={{ position: 'absolute', right: 0, top: 0 }}>×</Button>}
    footer={<Button width={96} height={36} onClick="save">Save</Button>}>
    <TextField id="name" value={name} width={260} height={36} autoFocus
      onChange="edit" onSubmit="save" />
  </Dialog>
)

const tools = <Drawer id="tools" stage={stage} side="right" size={280} onDismiss="cancel" />
const menu = <Popup id="menu" stage={stage} anchor={anchor} width={180} height={120} onDismiss="cancel" />
```

All three components start with a transparent panel and backdrop. The optional container keeps its existing children, followed by the header, close button, body and footer. A close button without a click handler uses the dismissal action. You can also place a button with its own action anywhere in the header.

A dialog is centered. A drawer spans its edge. A popup uses the anchor rectangle from `nativeUiClientRect(surface, id)`, opens below it and flips above when that side has more room and the popup would overflow. The panel stays within the stage and clips excess content. Use `<Scroll>` for long forms. Customize panel and backdrop with `style` / `backdropStyle`. The layer defaults to stack level 1. Use `zIndex` to place it above higher page content.

All three trap Tab and Shift+Tab, skip hidden and disabled controls, and restore focus to the opener when available. A read-only field stays focusable. A radio group has one Tab stop and uses arrow keys within the group. Clicking blank panel space keeps the layer open. Clicking outside it requests dismissal.

For a custom layout, compose the same primitives directly.

`modal` keeps keyboard focus inside a container while it is shown, and gives it back to whatever had it when the container closes. `autoFocus` takes focus when an element is first shown:

```tsx
const confirm = (
  <Stack id="confirm" modal role="alertdialog" ariaLabel="Delete save?" onKeyDown="confirm-key">
    <Backdrop onDismiss="cancel" />
    <Panel>
      <Text>Delete this save?</Text>
      <Button autoFocus onClick="cancel">Cancel</Button>
      <Button onClick="delete">Delete</Button>
    </Panel>
  </Stack>
)
```

- Put `modal` on the element that contains the `Backdrop`, so that a press on the backdrop can still dismiss the dialog.
- When no element inside has `autoFocus`, the container itself holds focus, without a focus ring.
- Escape uses the last visible, enabled direct backdrop with a dismissal action. An `onKeyDown` handler between focus and the modal takes precedence. Bindings outside the modal do not receive its keys.
- `onFocus` and `onBlur` report focus on that exact element, not on its children. Focus metadata has `focusVisible`, which is false after a pointer press on anything but a text field. An element that is removed or disabled while focused sends no blur.

`role` takes an [ARIA role](https://developer.mozilla.org/docs/Web/Accessibility/ARIA/Reference/Roles), which the DOM backend writes to the element. `ariaExpanded`, `ariaSelected` and `ariaLevel` add the state that menus, tabs, options and headings need. Form controls keep their own role.

## Shared QSS stylesheets and SCSS

Alongside inline `style` objects, QSS stylesheets let you share rules across components by component name, `class`, `#id`, and pseudo-state:

```ts
import { analyzeQssSource, compileQuiTsxProjection } from '@quajs/quaui/runtime'

const qss = analyzeQssSource(`
  Button.primary {
    background-color: #a34161;
    color: #ffffff;
    font-weight: 600;
    border-radius: 10px;
  }
  Button.primary:hover {
    background-color: #85344f;
  }
  Checkbox:checked {
    background-color: #a34161;
    border-color: #a34161;
  }
`)

if (qss.diagnostics.length > 0) {
  console.warn(qss.diagnostics)
}

const surface = compileQuiTsxProjection(tree, { qss })
```

Cascade layers resolve in this order: matching QSS stylesheet rules (by specificity and source order), inline `style` base properties, explicit geometry props (`x`, `y`, `width`, `height`), and active pseudo-state overrides (`:hover`, `:focus`, `:focus-visible`, `:active`, `:disabled`, `:checked`).

For SCSS variables, nesting, mixins, or `@use`, install the optional `sass-embedded` peer dependency and use `compileQssScss(scss, { url })` from `@quajs/quaui/compiler`, which flattens SCSS and checks every declaration against QSS rules. The same subpath exports `formatQssSource`, `getQssCompletions`, and `getQssHover` for editor tooling.

Continue to [Layout and paint](/docs/en/layout), [Media and layer effects](/docs/en/media), or the [TypeScript / TSX API Reference](/docs/en/api/tsx) and [QSS Style & Property Reference](/docs/en/api/qss).
