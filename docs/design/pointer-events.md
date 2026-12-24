# Wheel, context menu, double-click and drag

Status: implemented in QuaUI. [Section 9](#9-what-differs-from-the-draft) lists where the result differs from the text below.

A node can report a press, a move and a release, but four common interactions cannot be built from them:

- **Wheel.** A map or timeline cannot zoom, because only `Scroll` uses the wheel.
- **Context menu.** The browser opens its own menu, and no event says where to put the application's.
- **Double-click.** Each application would need its own timer.
- **Drag.** Nothing keeps the pointer. Moves stop at the edge of the node, so splitters, reordering and column resizing do not work.

## 1. Events

```tsx
<Box id="map" onWheel="zoom">…</Box>
<TableRow id="file-3" onClick="select" onDoubleClick="open" onContextMenu="menu">…</TableRow>
```

```rust
div().id("map").on_wheel("zoom")
table_row().id("file-3").on_click("select").on_double_click("open").on_context_menu("menu")
```

| Event | Sent when | Metadata |
| --- | --- | --- |
| `wheel` | The wheel turns over the node | pointer data, `deltaX`, `deltaY` in logical pixels, modifiers |
| `contextMenu` | Right press, long press or the menu key | pointer data |
| `doubleClick` | The second click on the same node | pointer data |

As with today's events, the innermost node with a binding receives each one, and a disabled node sends none.

**Pointer data** is `x` and `y` in the node plus `button`, as today. All pointer events also gain `stageX` and `stageY`, the position on the stage. A menu needs them, because `x` / `y` props and Rust `.at()` place a box on the stage:

```tsx
<Stack modal>
  <Backdrop onDismiss="close-menu" />
  <Column role="menu" x={menu.stageX} y={menu.stageY}>…</Column>
</Stack>
```

### Rules

- **Wheel:** the search starts at the innermost node under the pointer and goes outwards. The first `Scroll` that can still move that way, or the first node with `onWheel`, takes the event. A list inside a zooming canvas therefore scrolls until its end, as nested scroll areas do in Chromium. A wheel taken by `onWheel` scrolls nothing else.
- **Context menu:** the DOM backend uses the browser's own `contextmenu` event and suppresses the browser's menu only where a binding took it. Other hosts send it on the right press, or after a touch has rested for 500 ms. From the keyboard, it goes to the focused node at its centre with `button: -1`, which is what Chromium reports.
- **A right press never activates.** It moves focus as in Chromium, but sends no `onClick`.
- **Double-click:** two clicks on one node within 500 ms and 5 logical pixels. Both still send `onClick` first, as in browsers.

## 2. Drag

```tsx
<Row id="task-3" drag={{ data: 'task-3' }} onDragStart="lift" onDrag="carry" onDragEnd="put-down">…</Row>
<Column id="done" onDragEnter="over" onDragLeave="out" onDrop="move-to-done">…</Column>
```

```rust
row().id("task-3").drag(Drag::new().data("task-3")).on_drag_start("lift").on_drag("carry").on_drag_end("put-down")
column().id("done").on_drag_enter("over").on_drag_leave("out").on_drop("move-to-done")
```

| Event | Receiver | Metadata besides pointer data |
| --- | --- | --- |
| `dragStart`, `drag` | The dragged node | `dx`, `dy` since the press |
| `dragEnd` | The dragged node | `dx`, `dy`, `cancelled` |
| `dragEnter`, `dragLeave`, `drop` | The target | `source`, `data` |

`drag` on the node is `{ axis?: 'x' | 'y', data?: string, size?: { value, min?, max? } }`.

### Rules

- **Start:** a primary press that moves more than 4 logical pixels along the allowed axis. Until then it is still a click. After a drag, no click follows. Chromium does send one to a node that captured the pointer, so the DOM backend drops it.
- **While dragging,** the source receives every move, also outside its box and outside the window. Hover does not change on other nodes.
- **Distances** are in the source's own pixels, before `scale` and `rotate`, measured in the space it had at the press. The source can move with the pointer without feeding back into the numbers.
- **Target:** the innermost node with `onDrop` around the topmost node under the pointer, leaving out the source and what is inside it. A dialog above a target covers it.
- **Order at the end:** `drop` on the target, then `dragEnd` on the source, as in HTML.
- **Cancelling:** Escape, a cancelled touch or a lost window sends `dragLeave` to the target and `dragEnd` with `cancelled: true`. Escape does nothing else then.
- **A source that disappears** ends the drag without `dragEnd`. If a node with the same ID is still there, the drag continues, so reordering during a drag works.
- **Touch:** a finger on a node with `drag` drags instead of scrolling. With `axis: 'x'` it still scrolls vertically. In Chromium that is `touch-action: none` and `pan-y`. A list that scrolls by touch needs a drag handle inside its rows.

The application draws what is carried, for example a copy at `stageX` and `stageY`. A plain node without bindings does not cover a target, because it takes no pointer input.

### Sizes

With `size`, the host adds the distance to the starting value, applies the limits and sends the result as `size`. Together with `axis` that makes a splitter:

```tsx
<Box id="split" drag={{ axis: 'x', size: { value: width, min: 160, max: 480 } }} onDrag="resize" />
```

Such a node is also reachable from the keyboard: arrow keys change the size by 10, and Home and End go to the limits. The DOM backend gives it `role="separator"` with its value and limits.

## 3. Column resizing

```tsx
<Table columns={`${name}px 1fr 96px`}>
  <TableRow>
    <TableCell header resize={{ min: 80, max: 400 }} onResize="resize-column">Name</TableCell>
    …
```

```rust
table_cell("Name").header().resize(80..=400).on_resize("resize-column")
```

The compiler knows the column's laid-out width, so it adds a handle at the cell's right edge: a child `{id}:resize` with `drag.size` set to that width. `onResize` receives `column` and `size` for each step, and the application passes the new `columns` back. The handle is 8 pixels wide, unpainted, and styled through the class `resize-handle`.

This works for `auto` and `1fr` columns too: the first drag starts at the width on screen.

## 4. Smaller additions

- **`cursor`** in QSS and Rust: `default`, `pointer`, `text`, `grab`, `grabbing`, `col-resize`, `row-resize`, `move`, `not-allowed`. A splitter without a matching cursor is hard to find. Today the backend picks the cursor from the node's kind, which stays the default.
- **`scroll-padding`** on `Scroll`, with its four sides. Bringing a focused row into view then leaves room for a sticky header. The browser applies it itself, and `nativeUiScrollIntoView` / `Surface::scroll_into_view` learn it.

## 5. One session per language

`src/compiler/shared/pointer.ts` and `native/src/pointer.rs` hold the same `SurfacePointer`. A host passes it presses, moves, releases, wheel turns and cancellations with a time, and gets back intents to send. Like `SurfaceFocus`, it works across several surfaces, so a drag can end in another overlay.

| Decided by | What |
| --- | --- |
| The session | Double-clicks, long presses, drag start, targets, order, distances and sizes |
| The host | Hit-testing, pointer capture, painting, scrolling |

Both languages replay `test/fixtures/pointer.tsx`, whose expectations are written by hand. The DOM backend uses the session for drags, and the browser's own events for the wheel, menus and double-clicks.

## 6. QuaEngine

| Part | Today | Change |
| --- | --- | --- |
| Web | The `wheel` and `pointerup` bindings skip only a fixed list of elements | Also skip input that QuaUI took. Otherwise the demo's wheel-up binding opens its menu while a map zooms |
| Scene host | Routes one button, and a slider drag is its own code | Use the session. `advance` and activation react to the primary button only |
| Godot, Unity | Report only the left button | Report the button and modifiers. Unity also gains `deltaX` |
| Cocos | Builds presses from touches, which carry no button | Read the right button from the mouse events |
| Native | Knows the button, but does not put it in the metadata | Use the session, and send the full pointer data |
| Validation, generative | List the event names | Add the new ones |

- **Order matters for the right button.** Scene input bindings have no `button` field, so once Godot and Unity report right presses, each would advance the story. The primary-only rule has to land with it.
- **Saved surfaces and QPKs** contain none of the new fields and do not change. An older renderer ignores them.
- **Sliders** keep `RangeDrag`, which the session drives.

## 7. Tests

- **The shared fixture:** clicks against drags at the threshold, axes, nested targets, covered targets, cancelling, a source that moves or disappears, sizes at their limits.
- **Chromium:** real mouse, wheel, keyboard and touch input against the DOM backend, compared with plain HTML for menus, double-clicks and nested wheels.
- **Hosts:** the same sequences through the scene host and the native renderer, including a drag from one overlay to another.
- **Todo example:** reorder tasks by dragging, and a context menu on each task, in both languages.

## 8. Left out

- **Files and text from other applications,** and dragging out of the window. They need the platform's own drag and drop.
- **Scrolling a list while dragging near its edge.** The wheel still works during a drag.
- **Pinch and other gestures with several fingers.** A trackpad pinch arrives as a wheel event with `ctrl` in browsers.
- **Dragging from the keyboard.** Only sizes get keys. An application should offer another way to reorder, such as menu items.
- **`rowSpan`.**

## 9. What differs from the draft

- **Column handles** are not children of the cell. `{id}:resize` is a sibling right after it, so a cell's own click and clip do not affect the handle. A cell needs `onResize` to get one, and one with `colSpan` cannot have it. `header` is set on the row, as it was.
- **Rust** writes sizes as `Drag::new().size(240).limits(160..=480)` and styles a column handle with `.resize_handle(|handle| ...)`.
- **A finger** has to move 10 pixels before it drags, because it is less steady than a mouse.
- **A node with `onWheel`** wins over its own scrolling. Shift turns the wheel sideways, as in Chromium.
- **A cancelled size** goes back: the source gets one more `drag` with the starting size before `dragEnd`.
- **The session** also answers which cursor to show, and `dragsOnly` leaves double-clicks and menus to the browser.
- **DOM surfaces** each have their own session. Those that share one `createDomPointer()` can drag into each other.
- **iOS Safari** sends no `contextmenu` for a long press, so `onContextMenu` does not fire there by touch.
