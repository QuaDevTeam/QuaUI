---
title: "布局与滚动状态"
description: "读取节点盒子、滚动位置和布局变化，并用它们实现虚拟列表。"
image: "/brand/quaui.png"
order: 6
---

界面树在编译时完成布局，因此你手中的界面树已经知道每个节点的盒子，在 Rust 和 TypeScript 中都可以同步读取。GPUI 通过上一帧的元素边界提供同样的能力。滚动位置属于宿主，由滚动意图报告给应用；下一棵界面树包含什么，由应用决定。

| 需求 | Rust（`quaui::Surface`） | TypeScript（`@quajs/quaui/runtime`） | GPUI 对应 |
| --- | --- | --- | --- |
| 查找节点 | `surface.node(id)` | `nativeUiSurfaceNode(surface, id)` | 元素 id |
| 布局盒子 | `surface.rect(id)` | `node.bounds` | prepaint 中的 `Bounds` |
| 滚动后在屏幕上的盒子 | `surface.client_rect(id)` | `nativeUiClientRect(surface, id)` | DOM 的 `getBoundingClientRect` |
| 视口、内容尺寸和滚动范围 | `surface.scroll_metrics(id)` | `nativeUiScrollMetrics(surface, id)` | `ScrollHandle::bounds`、`max_offset` |
| 滚动位置 | `on_scroll` 意图：`intent.scroll_offset()` | `onScroll` 意图：`metadata.scrollY` | `ScrollHandle::offset` |
| 移动视口 | 在下一棵界面树上 `.scroll_y(y)` | `scrollY={y}` | `ScrollHandle::set_offset` |
| 让节点进入视口的偏移 | `surface.scroll_into_view(scroll, id, ScrollAlign::Nearest)` | `nativeUiScrollIntoView(surface, scroll, id, 'nearest')` | `scroll_to_item` |
| 指定位置下的节点 | `surface.node_at(x, y)` | `nativeUiNodeAt(surface, x, y)` | 命中测试 |
| 尺寸变化与节点增删 | `next.layout_changes(&previous)` | `nativeUiLayoutChanges(next, previous)` | DOM 的 `ResizeObserver`、`MutationObserver` |

所有坐标都是舞台上的逻辑像素。滚动视口的 `viewport` 是它的内边距盒子。`contentWidth` 和 `contentHeight` 覆盖可见后代的边框盒子；会裁剪自身子节点的后代，其内容不计入。两种语言给出完全相同的结果，由 `test/fixtures/query.json` 相互校验。

## 滚动位置

滚动由宿主完成。带有 `on_scroll`（`onScroll`）的视口会报告新的 `scrollX` 和 `scrollY`。你编写的偏移是受控的：当它与上一棵界面树上的偏移不同时，宿主才会移动过去。把报告的位置原样写回，用户的滚动位置就保持不变；写入新值则会移动视口。

```rust
let mut surface = view(&state).compile_in(width, height)?;
if let Some((x, y)) = intent.scroll_offset() {
    state.scroll_y = y;                       // 写入下一棵界面树
    surface.set_scroll_offset("list", x, y);  // 查询结果与屏幕一致
}
if let Some((_, y)) = surface.scroll_into_view("list", "Row:42", ScrollAlign::Center) {
    state.scroll_y = y;
}
```

## 尺寸变化与节点增删

把每棵新界面树与上一棵比较。`layout_changes` 按文档顺序、以 id 列出 `added`、`removed`、`resized` 和 `moved` 的节点。与 DOM 观察器不同，结果在绘制之前就已得到，后续界面树可以在同一帧内响应。

```ts
const next = compileQuiTsxProjection(view(state))
for (const change of nativeUiLayoutChanges(next, previous)) {
  if (change.id === 'editor' && change.kind === 'resized')
    state.columns = Math.floor(change.after!.width / 80)
}
```

## 虚拟列表

QuaUI 不提供列表组件，用这些基础能力就能写出只编写视口附近行的列表：

1. 用一个容纳全部行高度的内容盒子保持完整的滚动范围。
2. 把每个编写出的行绝对定位到 `序号 × 行高`。
3. 记录报告的 `scrollY`，计算可见范围并多留几行余量，只编写这些行。
4. 第一次编译时从 `scroll_metrics` 读取视口高度，再编译一次。

```tsx
const first = Math.max(0, Math.floor(state.scrollY / ROW) - 3)
const end = Math.min(state.count, Math.ceil((state.scrollY + state.viewport) / ROW) + 3)
const view = <Scroll id="list" scrollY={state.scrollY} onScroll="scrolled" style={{ width: 600, height: 400 }}>
  <Column style={{ position: 'absolute', left: 0, top: 0, width: 600, height: state.count * ROW }}>
    {range(first, end).map(i => <Row key={i} style={{ position: 'absolute', left: 0, top: i * ROW, width: 600, height: ROW }}>…</Row>)}
  </Column>
</Scroll>
```

跳转到某一行时，把 `scrollY` 设为 `序号 × 行高`，并限制在滚动范围内。行高不同时，在每行第一次编译后用 `rect` 缓存它的高度，再累加缓存的高度来放置各行。两种语言的完整实现见 [bench/src/virtual_list.rs](https://github.com/QuaDevTeam/QuaUI/tree/main/bench/src/virtual_list.rs) 和 [bench/web/virtual-list.tsx](https://github.com/QuaDevTeam/QuaUI/tree/main/bench/web/virtual-list.tsx)，基准测试用它们与 GPUI 的 `uniform_list` 对比。
