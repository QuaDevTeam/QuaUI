---
title: "布局与滚动状态"
description: "编译后同步查询节点边界、滚动度量、布局变化与虚拟滚动实现模式。"
order: 6
image: "/brand/quaui.png"
---

Surface 编译完成后即带有完整的布局坐标，应用可以在渲染前同步读取每个节点的尺寸和滚动边界。滚动偏移则由宿主持有，并通过 `on_scroll`（TSX 为 `onScroll`）回传给应用。

## 查询接口对照

所有几何与命中查询均可在无需浏览器 DOM 的情况下直接针对编译产物或 `PreparedSurface` 执行（对照行为由 `test/fixtures/query.json` 固定覆盖）：

| 查询能力 | Rust | TypeScript (`@quajs/quaui/runtime`) | GPUI / 浏览器 DOM 对应 |
| --- | --- | --- | --- |
| 查找节点 | `surface.node(id)` | `nativeUiSurfaceNode(surface, id)` | `document.getElementById` |
| 布局边框盒 | `surface.rect(id)` / `node.bounds` | `node.bounds` | `offsetLeft` / `offsetWidth` |
| 舞台上的边框盒 | `surface.client_rect(id)` | `nativeUiClientRect(surface, id)` | `getBoundingClientRect` |
| 节点的内边距盒 | `node.padding_box()` | `nativeUiScrollMetrics(surface, id).viewport`（滚动容器） | `clientWidth` / `clientHeight` |
| 滚动度量 | `surface.scroll_metrics(id)` | `nativeUiScrollMetrics(surface, id)` | `scrollWidth` / `scrollHeight` |
| 设置实时滚动偏移 | `prepared.set_scroll_offset(id, x, y)` | `dom.scrollToEdge` / `scrollOffset` 回调 | `element.scrollTo` |
| 读取滚动事件偏移 | `intent.scroll_offset()` | `intent.metadata.scrollX` / `scrollY` | `scrollLeft` / `scrollTop` |
| 声明初始滚动偏移 | `.scroll_x(x).scroll_y(y)` | `scrollX` / `scrollY` | 初始 `scrollTop` |
| 计算滚入视口偏移 | `surface.scroll_into_view(...)` | `nativeUiScrollIntoView(...)` | `scrollIntoView` |
| 坐标命中测试 | `surface.node_at(x, y)` | `nativeUiNodeAt(surface, x, y)` | `document.elementFromPoint` |
| 用于输入的命中测试 | `surface.pointer_target(x, y, skip)` | `nativeUiPointerTarget(surface, x, y, skip?)` | 考虑 `pointer-events` 的 `elementFromPoint` |
| 帧间布局变更集 | `surface.layout_changes(&prev)` | `nativeUiLayoutChanges(next, prev)` | `ResizeObserver` / 布局差异对比 |

其中 `scroll_metrics` / `nativeUiScrollMetrics` 返回的 `viewport` 对应容器的 padding box；`contentWidth` 与 `contentHeight` 计算子节点范围时会自动跳过带裁切容器内部溢出的后代尺寸。

## 边框盒与视口盒的区别

`rect`（以及 `node.bounds`）返回布局得到的边框盒，滚动不会移动它；位于带 `scale` 的节点内部时，使用该节点缩放前的单位。若要在节点旁放置浮层，请使用 `client_rect`（`nativeUiClientRect`），它返回外层视口滚动、祖先缩放与旋转之后舞台上的边框盒；盒子旋转后，结果是能包住它的最小直立矩形，与 `getBoundingClientRect` 一致。计算裁剪边界或内部可用宽度时，请使用扣除 `borderWidth` 的内边距盒。

## 差异受控滚动与滚入视口

在原生和场景图宿主中，常规鼠标滚轮或触控拖拽应直接更新 `PreparedSurface::set_scroll_offset`，而不需要重新编译整棵布局树。当应用通过键盘快捷键切换选中行或跳转到错误表单项时，调用 `scroll_into_view`（TS 为 `nativeUiScrollIntoView`）计算把目标节点带入滚动视口所需的目标偏移。

`Scroll` 边缘处的 `scroll-padding` 会保持空出，例如留给粘性表头。

对齐模式由 `ScrollAlign` 控制，结果自动钳位在 `0.0..=max_scroll_x` 与 `0.0..=max_scroll_y` 之间：

| 对齐模式 | 行为 |
| --- | --- |
| `Nearest` | 目标已在视口内时返回 `None`；在上方则贴顶，在下方则贴底 |
| `Start` | 将目标节点的起始边缘对齐滚动容器视口起点 |
| `Center` | 将目标节点居中放置于滚动容器视口中央 |
| `End` | 将目标节点的结束边缘对齐滚动容器视口终点 |

## 捕捉布局变更（`layout_changes`）

文本换行、面板折叠或数据刷新后，通过 `layout_changes`（TS 为 `nativeUiLayoutChanges`）对比新旧两次编译的 surface 树。每个变化的节点对应一项 `{ id, kind, before, after }`，其中 `kind` 为 `added`、`removed`、`resized` 或 `moved`：

```ts
import { nativeUiLayoutChanges } from "@quajs/quaui/runtime";

const changes = nativeUiLayoutChanges(nextSurface, prevSurface);
if (changes.some(({ id, kind }) => id === "active-row" && kind !== "removed")) {
  // 同一帧内读取新坐标并调整聚焦行滚动位置
}
```

因为查询在编译后立刻可用，应用可以在当前帧直接完成重新编译与滚动对齐，不必等浏览器下一帧布局回调。

## 命中测试规则（`node_at`）

`node_at`（`nativeUiNodeAt`）按绘制顺序从上到下查询几何位置，即使节点设置了 `pointer-events: none`，也可能被查到。处理指针输入时用 `pointer_target`（`nativeUiPointerTarget`），它会跳过不接收指针的节点。两种查询都遵循下列规则。

- 递归叠加沿途嵌套滚动容器的当前滚动偏移。
- 粘性元素按当前绘制位置命中，并遮住其下方的行。
- 自动跳过隐藏节点、被祖先容器裁剪到视口之外的区域以及 `Spacer`。
- 多个兄弟或层叠上下文重叠时，严格依据编译期计算出的 `PaintOrder` 决出最上层节点。

## 虚拟列表模式

普通列表使用 `List` 和 `ListItem`，Rust 使用 `list` 和 `list_item`。数据较多时，虚拟列表只构建当前窗口内的行。两种列表都使用同一个滚动视口，外观由开发者控制。

### 等高行模式

收到滚动意图时，把 `metadata.scrollY` 存回状态并重新编译。Rust 通过 `intent.scroll_offset()` 读取偏移。跳转到指定行时，传入从 0 开始的索引乘行高。数据变少时，列表会把偏移限制在新的滚动范围内。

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

每行的 `itemHeight` 包含边框和内边距，行间留白应放在行内。视口高度应与行可用的空间一致。`overscan` 默认在上下各预渲染两行。`renderItem` 收到的是原始索引，可返回带样式的列表项或行内容。Tab 只遍历已挂载的控件。请为交互控件指定稳定的 ID。焦点所在行卸载时，若没有弹窗或其他控件接管焦点，焦点会回到列表。

每行携带从 1 开始的 `posInSet` 和完整行数 `setSize`。DOM 渲染器将其写为 `aria-posinset` 和 `aria-setsize`。可通过 `List` 和 `ListItem` 两个 QSS 选择器设置视口和行的样式。

### 表格

用一个设置了高度的空 `TableRow` 代替窗口上方的行，再用一个代替下方的行。列宽应为固定值或 `fr`，因为 `auto` 会随屏幕上的行变化。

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

### 不定高行模式

当列表条目高度随内容换行变化时，使用估算高度建立初始前缀和数组；每次可见切片编译完成后，通过 `surface.rect(rowId)` 读回真实高度并增量更新前缀和，再用更新后的总高度与偏移维持平滑滚动条比例。

两个语言完整的虚拟滚动基准实现参阅仓库源码：[bench/src/virtual_list.rs](https://github.com/QuaDevTeam/QuaUI/tree/main/bench/src/virtual_list.rs) 与 [bench/web/virtual-list.tsx](https://github.com/QuaDevTeam/QuaUI/tree/main/bench/web/virtual-list.tsx)。
