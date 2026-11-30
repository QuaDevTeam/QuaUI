---
title: "布局与绘制"
description: "用逻辑像素控制盒模型、流式布局和层叠，使不同后端使用相同的边界与命中顺序。"
image: "/brand/quaui.png"
order: 3
---

## 尺寸和定位

`size(160, 48)` 和 QSS 的 `width: 160px; height: 48px` 默认指定内容盒。加上四周 8 像素内边距后，外边界为 176 × 64。改用 `border_box()` 或 `box-sizing: border-box` 可将内边距和边框计入给定尺寸。宿主收到的 `bounds` 表示解析后的边框盒。

`row` 和 `column` 按顺序排列子元素，`gap` 指定间距。下面的工具栏用操作名作为 `key`，按钮会命名为 `Button:<name>`，传入时要保证每个名称唯一。

```rust
use quaui::prelude::*;

fn toolbar(names: &[&str]) -> Result<Surface, LayoutError> {
    row()
        .size(320, 64)
        .border_box()
        .p(8)
        .gap(6)
        .children(names.iter().map(|&name| {
            button(name).key(name).size(72, 36).on_click(name)
        }))
        .compile()
}
```

`absolute()` 配合 `top`、`right`、`bottom`、`left` 或 `inset`，按包含块的内边距盒定位。`w_full`、`w(relative(0.5))`、`mx(auto())`、`flex_1` 和 `grid_cols(3)` 覆盖常见的弹性布局。命名网格轨道等其他 Taffy 样式可以通过 `Element.layout` 设置，对应类型从 `quaui::author::taffy` 导入。渲染后端在最后一步将逻辑坐标映射到屏幕。

## 内容尺寸

没有宽度或高度的元素按内容确定尺寸：文本、按钮和标签会被测量，容器累计子元素的尺寸。弹性子项在交叉轴上默认拉伸，除非设置了对齐方式；收缩时不会窄于内容，长单词不会压到相邻元素上。`Box`、`Panel` 与 `Scroll` 像 CSS 块级元素那样纵向排列子元素，`Stack` 让子元素叠放，`Grid` 把子元素放入等宽轨道。Rust 与 TSX 对这些布局的解析完全一致，换行、百分比以及最小和最大尺寸也不例外。

## 定位

没有设置定位方式时，`left` 与 `top` 在布局后移动元素，与 CSS 的 `position: relative` 相同，相邻元素保持不动。`position: absolute` 在父元素的内边距盒中定位。`position: fixed` 按舞台坐标放置元素并使其脱离文档流；Rust 中写作 `.fixed()` 或 `.at(x, y)`，TSX 的 `x`、`y` 属性是它的简写。以舞台坐标编写的游戏界面或对话框应使用 `position: fixed`。[Rust 与 TSX 对照](/docs/reference) 列出了全部对应写法。

## 可见性与层叠

不可见的节点可以保留布局空间。需要完全移出流式布局时，使用 QSS 的 `display: none` 或 Rust 的 `.hidden()`。`.invisible()` 跳过绘制但保留空间。

`z_index(0)` 会显式建立层叠上下文；未指定层级的普通父节点允许后代参与外层排序。负层级的后代位于所属上下文的背景之上。宿主将绘制与命中测试按相同的层级处理，顶层可交互元素才能接到点击。

## QSS 支持范围

QSS 按属性和值实现 CSS 子集。用 `analyzeQssSource` 检查规则，并在目标后端测试布局和绘制。属性清单与接受、拒绝示例见 [QSS 注册表](https://github.com/QuaDevTeam/QuaUI/blob/main/src/compiler/registry/qss.ts) 和 [验收用例](https://github.com/QuaDevTeam/QuaUI/blob/main/test/qss-acceptance.test.ts)。
