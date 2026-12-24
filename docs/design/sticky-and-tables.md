# Sticky positioning and tables

Status: implemented in QuaUI and QuaEngine.

Before this, a `Grid` with `auto` and `minmax()` columns already aligned a table's cells. Three things were missing:

- **Headers scroll away.** Nothing can stay at the edge of a `Scroll`.
- **Rows do not exist.** The cells of a `Grid` are its direct children, so a row cannot have a background, a click or a role.
- **No table semantics.** Assistive technology cannot tell which header a cell belongs to.

## 1. Sticky positioning

```tsx
<Scroll id="files" height={320}>
  <Text style={{ position: 'sticky', top: 0 }}>Today</Text>
  …
</Scroll>
```

```rust
scroll().id("files").h(320).child(text("Today").sticky().top(0))
```

`position: sticky` in QSS, inline styles and Rust `.sticky()`, with `top`, `right`, `bottom` and `left` in pixels or percentages. An axis without an inset does not stick.

### Rules

These are CSS rules, which I measured in Chromium:

- The box keeps its place in the layout. Sticking moves only where it is painted and hit.
- It sticks to its nearest scrolling ancestor, at the inset from that ancestor's **content box**. The `Scroll`'s padding therefore stays free, and percentages are of that box.
- It never leaves its parent's content box, less its own margins. A section header is pushed out by the end of its section.
- When `top` and `bottom` conflict, `top` wins. So does `left` over `right`.
- An ancestor that clips without scrolling (`overflow: hidden`, `SafeArea`) captures it, so it never moves. There is no warning, because the compiler has no channel for one.
- Sticky boxes nest. An inner one moves with the outer one first.

### Paint order

In CSS a sticky box is above its ordinary siblings, because it is positioned and they are not. QuaUI paints all siblings in document order, so a header would be painted *under* the rows that follow it.

A sticky node without an authored `z-index` therefore compiles to `zIndex: 1`, and its parent to a stacking context. The parent's context keeps the header from rising above anything outside the parent, such as a dialog later in the tree. An authored `z-index`, including `0`, is used as it is and changes nothing on the parent.

One difference from CSS remains: a `z-index` on another child of that parent no longer reaches outside the parent.

### Contract

```ts
interface NativeUiSurfaceStickyProjection {
  /** Distances from the content box of the nearest `Scroll`, in pixels. */
  top?: number
  right?: number
  bottom?: number
  left?: number
  /** Where the box may move, in the coordinates of its `bounds`. */
  within: NativeUiSurfaceRect
}
```

- `bounds` stays the place in the layout. An older renderer ignores `sticky` and shows a header that scrolls away.
- `within` is resolved when compiled, so no backend needs the parent's margins or padding.
- A node with nothing to stick to has no `sticky`.

### One function per language

`nativeUiStickyShift` and `quaui::sticky_shift` return how far a node moves for a scroll position. They live beside the coordinate mapping in `space.ts` and `space.rs`, and replay one fixture. These use them:

| | Change |
| --- | --- |
| Paint (`native/src/renderer.rs`, `src/scene/surface.ts`) | Adds the shift to the node's offset, clips included |
| `client_rect`, `node_at`, `canvas_hit_test` and the TSX versions | Report where the box is now. `rect` keeps the place in the layout |
| Pointer | A sticky box takes it even without an action, so a click on a header does not reach the row under it |
| `scroll_metrics` | Ignores the shift, because sticking never makes content larger |
| `scroll_into_view` | Uses the place in the layout for a sticky target |
| `PreparedSurface::paint_visible` | Keeps a sticky child when any place it can stick to is visible, because the skipping uses positions in the layout |

### DOM

The browser does the sticking, so a header stays still while the compositor scrolls. A script that follows `scroll` events would lag behind.

QuaUI places every element absolutely, and an absolute element cannot be sticky. Each sticky node therefore gets a wrapper the size of `within`, which ignores the pointer, and is `position: sticky` inside it. I tried this in Chromium: positions, `z-index` and hit testing match ordinary CSS.

## 2. Table

```tsx
<Scroll id="files" height={320}>
  <Table columns="minmax(160px, 1fr) 90px 120px" class="files" ariaLabel="Files">
    <TableRow header class="head">
      <TableCell ariaSort="ascending" onClick="sort-name">Name</TableCell>
      <TableCell>Size</TableCell>
      <TableCell>Modified</TableCell>
    </TableRow>
    {files.map(file => (
      <TableRow id={file.id} class="file" onClick={open(file.id)}>
        <TableCell>{file.name}</TableCell>
        <TableCell>{file.size}</TableCell>
        <TableCell><Badge date={file.modified} /></TableCell>
      </TableRow>
    ))}
  </Table>
</Scroll>
```

```rust
scroll().id("files").h(320).child(
    table()
        .grid_template_cols([minmax(160, fr(1)), px(90.0).into(), px(120.0).into()])
        .child(
            table_row()
                .header()
                .class(&head)
                .child(table_cell("Name").sort(Sort::Ascending).on_click("sort-name"))
                .child(table_cell("Size"))
                .child(table_cell("Modified")),
        )
        .children(files.iter().map(|file| {
            table_row()
                .id(&file.id)
                .child(table_cell(&file.name))
                .child(table_cell(&file.size))
                .child(table_cell(badge(file.modified)))
        })),
)
```

A sticky header is `.head { position: sticky; top: 0 }`, and a sticky first column is `left: 0` on its cells. `Table` has no props of its own for either.

### Layout

- `Table` is a grid. Its cells are the grid's items, so a column is as wide as its widest cell in any row.
- `columns` takes a track list or a number of equal ones, as `.grid_template_cols` and `.grid_cols` do in Rust. Without it there is one `auto` column per cell of the longest row.
- `gap`, `column-gap` and `row-gap` work as on `Grid`.
- A `TableRow` is a box around its whole grid row. It can have a background, radius, border, minimum height, action and state styles. Its height is a minimum, and its padding and border do not inset the cells.
- A cell fills its place. `colSpan` (`.col_span`) works. `rowSpan` is an error for now, because the boxes of two rows would overlap.
- Text or `Span`s directly in a cell are its text. Anything else is laid out as in a `Box`.
- A `TableRow` outside a `Table`, or anything but a `TableRow` in one, is a compile error in TSX. Rust drops them, as it does an invalid span.

Taffy has no `subgrid`. The compiler gives the grid the cells plus one empty item per row that spans every column, then moves the cells into their rows. The TSX engine does the same with its own grid.

### Contract

There are no new node kinds. A table compiles to `Grid`, `Row` and `Box` or `Text`, which every renderer already draws. QSS still selects `Table`, `TableRow` and `TableCell`, and automatic ids use those names.

### Semantics

| Element | Role |
| --- | --- |
| `Table` | `table` |
| `TableRow` | `row` |
| `TableCell` | `cell`, or `columnheader` in a `header` row |

An authored `role` replaces these, for example `grid` and `gridcell`. New properties, written to the DOM:

| TSX | Rust | On |
| --- | --- | --- |
| `ariaSort` | `.sort` | A column header |
| `ariaRowCount` | `.row_count` | A table that shows only some of its rows |
| `ariaRowIndex` | `.row_index` | A row of such a table |

`colSpan` is also written as `aria-colspan`.

### Long tables

Only the visible rows are compiled, as in the virtual list guide. An empty `TableRow` with a height stands in for the rows above, and another for the rows below. The columns need fixed or `fr` widths, because `auto` would change with the rows on screen. The guide gets this example in both languages.

## 3. QuaEngine

Nothing in the engine stuck or laid out a table before, so there was no such code to replace. The work carried the feature through and removed one duplicate that would have given wrong results:

- **Native scrolling:** the renderer paints through `quaui::renderer`, so sticking came with it. Its scroll input repeated QuaUI's coordinate and extent rules on raw JSON, missed a `Scroll` inside a sticky box and measured only direct children. It now uses `Surface::scroll_at`, `Surface::local_point` and `ScrollMetrics`.
- **Native rows and texts:** a `Row` and a `Text` can now be pressed, a `Text` paints its background, border and shadow, and rows, other groups and texts paint one-sided borders. Tables need these, but existing screens that already authored such styles will show them too.
- **Scene renderer:** scrolling moves the sticky boxes of the mounted nodes, and a sticky box blocks the pointer from what lies beneath it.
- **Validation:** native JSON validation and `services/generative` accept the new fields and components.
- **Docs:** the ui-surface guide and the skill files. The native draw command fingerprint is unchanged.

## 4. Tests

- **Fixtures replayed by both languages:** sticky positions over scroll offsets, and table layouts with spans, gaps, empty rows and missing cells.
- **Chromium:** the same cases against independently written CSS: sticky in blocks, grids and `subgrid` rows, both axes at once, nesting, clipping ancestors, paint order and hit order.
- **Backends:** native paint with and without `paint_visible`, scene paint, and scrolling in QuaEngine's native renderer.
- **Todo example:** it has no heading or table to use these on, so it stays as it is.

## 5. Left out

- **Column resizing** needs dragging, which is the next step of the roadmap. The application can already change `columns`.
- **`rowSpan`, column groups and captions.**
- **Keyboard focus behind a sticky header.** The browser can scroll a focused row to a place under the header. CSS solves this with `scroll-padding`, which I would add with the event work.
- **Arrow-key movement between cells** of a `grid`. It belongs to the focus session and needs its own rules.
