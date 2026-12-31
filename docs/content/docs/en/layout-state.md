---
title: "Layout and scroll state"
description: "Synchronous layout queries, scroll metrics, frame diff tracking, and virtual list patterns."
order: 6
image: "/brand/quaui.png"
---

A compiled surface carries synchronous layout geometry immediately after compilation. Scroll offsets remain owned by the host and flow back into application state through `on_scroll` (`onScroll` in TSX).

## Query API reference

Geometry and hit-testing queries run synchronously against a compiled surface or `PreparedSurface` without touching a browser DOM (verified across both languages by `test/fixtures/query.json`):

| Query | Rust | TypeScript (`@quajs/quaui/runtime`) | GPUI / DOM equivalent |
| --- | --- | --- | --- |
| Find node | `surface.node(id)` | `nativeUiSurfaceNode(surface, id)` | `document.getElementById` |
| Border box from layout | `surface.rect(id)` / `node.bounds` | `node.bounds` | `offsetLeft` / `offsetWidth` |
| Border box on the stage | `surface.client_rect(id)` | `nativeUiClientRect(surface, id)` | `getBoundingClientRect` |
| Padding box of a node | `node.padding_box()` | `nativeUiScrollMetrics(surface, id).viewport`, for scroll viewports | `clientWidth` / `clientHeight` |
| Scroll metrics | `surface.scroll_metrics(id)` | `nativeUiScrollMetrics(surface, id)` | `scrollWidth` / `scrollHeight` |
| Set live scroll offset | `prepared.set_scroll_offset(id, x, y)` | `dom.scrollToEdge` / `scrollOffset` callback | `element.scrollTo` |
| Read scroll event offset | `intent.scroll_offset()` | `intent.metadata.scrollX` / `scrollY` | `scrollLeft` / `scrollTop` |
| Initial scroll position | `.scroll_x(x).scroll_y(y)` | `scrollX` / `scrollY` | Initial `scrollTop` |
| Compute reveal offset | `surface.scroll_into_view(...)` | `nativeUiScrollIntoView(...)` | `scrollIntoView` |
| Coordinate hit test | `surface.node_at(x, y)` | `nativeUiNodeAt(surface, x, y)` | `document.elementFromPoint` |
| Hit test for input | `surface.pointer_target(x, y, skip)` | `nativeUiPointerTarget(surface, x, y, skip?)` | `elementFromPoint` with `pointer-events` |
| Layout diff summary | `surface.layout_changes(&prev)` | `nativeUiLayoutChanges(next, prev)` | `ResizeObserver` / layout diff |

In `scroll_metrics` (`nativeUiScrollMetrics`), `viewport` reflects the container's padding box, while `contentWidth` and `contentHeight` ignore overflowed descendants nested inside clipping containers.

## Border box vs. client rect

`rect` (and `node.bounds`) returns a node's border box from layout. Scrolling does not move it, and inside a node with `scale` it is in that node's unscaled units. To place an overlay beside a node, use `client_rect` (`nativeUiClientRect`), which returns the border box on the stage after enclosing viewports scroll and transforms apply. For a turned box it is the smallest upright box around it, as with `getBoundingClientRect`. To clip contents or compute the available inner width, use the padding box, which excludes `borderWidth`.

## Diff-controlled scroll offsets and `scroll_into_view`

In native and scene-graph hosts, routine wheel or drag scrolling updates `PreparedSurface::set_scroll_offset` directly without recompiling layout. When keyboard navigation or validation errors require bringing an item on-screen, call `scroll_into_view` (`nativeUiScrollIntoView` in TypeScript).

The `scroll-padding` of the `Scroll` stays free at its edges, for example for a sticky header.

`ScrollAlign` controls alignment and clamps the target offset within `0.0..=max_scroll_x` and `0.0..=max_scroll_y`:

| Alignment | Behavior |
| --- | --- |
| `Nearest` | Returns `None` when already visible; aligns to start if above, end if below |
| `Start` | Aligns the target's leading edge with the viewport start |
| `Center` | Centers the target inside the scroll container viewport |
| `End` | Aligns the target's trailing edge with the viewport end |

## Tracking frame layout diffs (`layout_changes`)

After text reflows, panel toggles, or model updates, `layout_changes` (`nativeUiLayoutChanges`) compares a compiled surface with the previous one and returns one `{ id, kind, before, after }` entry per changed node, where `kind` is `added`, `removed`, `resized` or `moved`:

```ts
import { nativeUiLayoutChanges } from "@quajs/quaui/runtime";

const changes = nativeUiLayoutChanges(nextSurface, prevSurface);
if (changes.some(({ id, kind }) => id === "active-row" && kind !== "removed")) {
  // Inspect updated coordinates and recompile or scroll within the same frame
}
```

Because layout resolves synchronously, an app can adjust scroll positions and recompile within the same frame without waiting for browser layout observers.

## Hit-testing rules (`node_at`)

`node_at` (`nativeUiNodeAt`) searches geometry in reverse paint order, including nodes with `pointer-events: none`. Use `pointer_target` (`nativeUiPointerTarget`) for input to skip nodes that do not take the pointer. Both queries follow these rules.

- Accumulates active scroll offsets across nested scroll containers.
- Finds sticky boxes where they are painted now, above the rows they cover.
- Skips hidden nodes, regions clipped by ancestor overflow boxes, and `Spacer` nodes.
- Resolves overlapping elements or stacking contexts strictly by compiled `PaintOrder`.

## Virtual list patterns

Use `List` and `ListItem` (`list` and `list_item` in Rust) when all items fit comfortably in memory. A virtual list builds only the current window. Both compile to the same scroll viewport and accept your styles.

### Fixed-height rows

Feed `metadata.scrollY` from the scroll intent back into your state and recompile. Rust reads it with `intent.scroll_offset()`. To jump to an item, pass its zero-based index times its height. The list clamps the offset when the data shrinks.

```tsx
<VirtualList id="feed" width={280} height={200} scrollY={state.scrollY}
  itemCount={items.length} itemHeight={40} overscan={2} onScroll="list-scroll"
  renderItem={i => (
    <ListItem id={`row-${items[i].id}`} style={{ paddingLeft: 8 }}>
      <Button id={`open-${items[i].id}`} height={36}
        onClick={action("open", { id: items[i].id })}>{items[i].title}</Button>
    </ListItem>
  )} />
```

```rust
let window = ListWindow::new(items.len(), 40, 200, state.scroll_y).overscan(2);
let feed = virtual_list("feed", window, |i| {
    let item = &items[i];
    list_item(button(&item.title).id(format!("open-{}", item.id)).h(36)
        .on_click(action("open").param("id", item.id)))
        .id(format!("row-{}", item.id)).pl(8)
}).w(280).on_scroll("list-scroll");
```

Each row occupies `itemHeight` logical pixels including borders and padding. Keep vertical spacing inside the row. The viewport height must match the space available to rows. `overscan` defaults to two extra rows on each side. `renderItem` receives the original index. It may return a styled item or its contents. Only mounted items participate in Tab order. Use stable ids for interactive descendants. If the focused row unmounts, focus returns to the list unless a dialog or another control takes it.

Each row carries its one-based `posInSet` and full `setSize` for accessibility. The DOM renderer maps these to `aria-posinset` and `aria-setsize`. The viewport and items use the `List` and `ListItem` QSS selectors.

### Tables

An empty `TableRow` with a height stands in for the rows above the window, and another for the rows below. Give the columns fixed or `fr` widths, because `auto` ones would change with the rows on screen.

```tsx
const ROW = 40, OVERSCAN = 2

function FileTable({ files, scrollY, viewHeight }: Props) {
  const start = Math.min(files.length, Math.max(0, Math.floor(scrollY / ROW) - OVERSCAN));
  const end = Math.min(files.length, start + Math.ceil(viewHeight / ROW) + OVERSCAN * 2);

  return (
    <Scroll id="files" height={viewHeight} onScroll="files-scroll">
      <Table columns="1fr 90px" ariaRowCount={files.length + 1}>
        <TableRow header ariaRowIndex={1} height={ROW} style={{ position: "sticky", top: 0 }}>
          <TableCell>Name</TableCell>
          <TableCell>Size</TableCell>
        </TableRow>
        <TableRow id="rows-above" role="presentation" height={start * ROW} />
        {files.slice(start, end).map((file, i) => (
          <TableRow id={`file-${file.id}`} key={file.id} height={ROW} ariaRowIndex={start + i + 2}>
            <TableCell>{file.name}</TableCell>
            <TableCell>{file.size}</TableCell>
          </TableRow>
        ))}
        <TableRow id="rows-below" role="presentation" height={(files.length - end) * ROW} />
      </Table>
    </Scroll>
  );
}
```

```rust
const ROW: f64 = 40.;
const OVERSCAN: usize = 2;

fn file_table(files: &[File], scroll_y: f64, view_height: f64) -> Element {
    let start = ((scroll_y / ROW) as usize).saturating_sub(OVERSCAN).min(files.len());
    let end = (start + (view_height / ROW).ceil() as usize + OVERSCAN * 2).min(files.len());
    let blank = |id: &str, rows: usize| table_row().id(id).role("presentation").h(rows as f64 * ROW);
    let header = table_row()
        .header()
        .row_index(1)
        .h(ROW)
        .sticky()
        .top(0)
        .child(table_cell("Name"))
        .child(table_cell("Size"));
    let rows = files[start..end].iter().enumerate().map(|(i, file)| {
        table_row()
            .id(format!("file-{}", file.id))
            .h(ROW)
            .row_index((start + i + 2) as u32)
            .child(table_cell(&file.name))
            .child(table_cell(&file.size))
    });
    scroll().id("files").h(view_height).on_scroll("files-scroll").child(
        table()
            .grid_template_cols([fr(1), px(90.0).into()])
            .row_count(files.len() as u32 + 1)
            .child(header)
            .child(blank("rows-above", start))
            .children(rows)
            .child(blank("rows-below", files.len() - end)),
    )
}
```

### Variable-height rows

When rows wrap text or vary in height, seed a prefix-sum array with estimated heights. After compiling the visible slice, read exact heights back with `surface.rect(rowId)` and incrementally update prefix sums and total content extent.

Complete virtual list benchmarks in both languages live in the repository at [bench/src/virtual_list.rs](https://github.com/QuaDevTeam/QuaUI/tree/main/bench/src/virtual_list.rs) and [bench/web/virtual-list.tsx](https://github.com/QuaDevTeam/QuaUI/tree/main/bench/web/virtual-list.tsx).
