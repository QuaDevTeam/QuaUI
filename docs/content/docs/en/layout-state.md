---
title: "Layout and scroll state"
description: "Read node boxes, scroll positions and layout changes, and build virtual lists from them."
image: "/brand/quaui.png"
order: 6
---

Layout resolves when a surface compiles. The surface you hold therefore knows every node's box, and you can read it synchronously in Rust or TypeScript. GPUI offers the same thing through bounds from the previous frame. The host owns scroll positions and reports them with scroll intents. The application decides what the next surface contains.

| Need | Rust (`quaui::Surface`) | TypeScript (`@quajs/quaui/runtime`) | GPUI counterpart |
| --- | --- | --- | --- |
| Find a node | `surface.node(id)` | `nativeUiSurfaceNode(surface, id)` | element id |
| Layout box | `surface.rect(id)` | `node.bounds` | `Bounds` in prepaint |
| Box on screen after scrolling | `surface.client_rect(id)` | `nativeUiClientRect(surface, id)` | `getBoundingClientRect` in the DOM |
| Viewport, content size, scroll range | `surface.scroll_metrics(id)` | `nativeUiScrollMetrics(surface, id)` | `ScrollHandle::bounds`, `max_offset` |
| Scroll position | `on_scroll` intent: `intent.scroll_offset()` | `onScroll` intent: `metadata.scrollY` | `ScrollHandle::offset` |
| Move a viewport | `.scroll_y(y)` on the next surface | `scrollY={y}` | `ScrollHandle::set_offset` |
| Offset that reveals a node | `surface.scroll_into_view(scroll, id, ScrollAlign::Nearest)` | `nativeUiScrollIntoView(surface, scroll, id, 'nearest')` | `scroll_to_item` |
| Node under a point | `surface.node_at(x, y)` | `nativeUiNodeAt(surface, x, y)` | hit testing |
| Resizes and mutations | `next.layout_changes(&previous)` | `nativeUiLayoutChanges(next, previous)` | `ResizeObserver` and `MutationObserver` in the DOM |

All coordinates are logical pixels on the stage. A scroll viewport's `viewport` is its padding box. `contentWidth` and `contentHeight` cover the border boxes of visible descendants. The contents of descendants that clip their own children do not count. Both languages give identical answers; `test/fixtures/query.json` checks them against each other.

## Scroll positions

The host scrolls. A viewport with `on_scroll` (`onScroll`) reports the new `scrollX` and `scrollY`. The offset you author is controlled: the host moves to it when it differs from the offset on the previous surface. If you echo the reported position back, the user's scroll stays where it is. Author a new value to move the viewport.

```rust
let mut surface = view(&state).compile_in(width, height)?;
if let Some((x, y)) = intent.scroll_offset() {
    state.scroll_y = y;                       // authored on the next surface
    surface.set_scroll_offset("list", x, y);  // queries now match the screen
}
if let Some((_, y)) = surface.scroll_into_view("list", "Row:42", ScrollAlign::Center) {
    state.scroll_y = y;
}
```

## Resizes and mutations

Compare each new surface with the previous one. `layout_changes` lists nodes that were `added`, `removed`, `resized` or `moved`, by id, in document order. Unlike DOM observers, the answer is available before anything is painted, so a follow-up surface can react in the same frame.

```ts
const next = compileQuiTsxProjection(view(state))
for (const change of nativeUiLayoutChanges(next, previous)) {
  if (change.id === 'editor' && change.kind === 'resized')
    state.columns = Math.floor(change.after!.width / 80)
}
```

## A virtual list

QuaUI does not ship a list component. These primitives are enough to write one that only authors rows near the viewport:

1. Size a content box for every row, so the viewport keeps its full scroll range.
2. Place each authored row absolutely at `index × rowHeight`.
3. Keep the reported `scrollY`, compute the visible range plus a few rows of overscan, and author only those rows.
4. On the first compile, read the viewport height from `scroll_metrics` and compile once more.

```tsx
const first = Math.max(0, Math.floor(state.scrollY / ROW) - 3)
const end = Math.min(state.count, Math.ceil((state.scrollY + state.viewport) / ROW) + 3)
const view = <Scroll id="list" scrollY={state.scrollY} onScroll="scrolled" style={{ width: 600, height: 400 }}>
  <Column style={{ position: 'absolute', left: 0, top: 0, width: 600, height: state.count * ROW }}>
    {range(first, end).map(i => <Row key={i} style={{ position: 'absolute', left: 0, top: i * ROW, width: 600, height: ROW }}>…</Row>)}
  </Column>
</Scroll>
```

To jump to a row, set `scrollY` to `index × rowHeight`, clamped to the scroll range. For rows of different heights, cache each row's height from `rect` after it first compiles, and sum the cached heights to place the rows. The complete list in both languages, which the benchmark compares with GPUI's `uniform_list`, is in [bench/src/virtual_list.rs](https://github.com/QuaDevTeam/QuaUI/tree/main/bench/src/virtual_list.rs) and [bench/web/virtual-list.tsx](https://github.com/QuaDevTeam/QuaUI/tree/main/bench/web/virtual-list.tsx).
