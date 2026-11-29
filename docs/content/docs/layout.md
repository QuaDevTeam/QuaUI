---
title: "布局与绘制"
description: "用逻辑像素控制盒模型、流式布局和层叠，使不同后端使用相同的边界与命中顺序。"
image: "/brand/quaui.png"
order: 3
---

## 尺寸和定位

`size(160.0, 48.0)` 和 QSS 的 `width: 160px; height: 48px` 默认指定内容盒。加上四周 8 像素内边距后，外边界为 176 × 64。改用 `border_box()` 或 `box-sizing: border-box` 可将内边距和边框计入给定尺寸。宿主收到的 `bounds` 表示解析后的边框盒。

`row` 和 `column` 按顺序排列子元素，`gap` 指定间距。下面的工具栏使用操作名作为 ID，传入时要保证每个名称唯一。

```rust
use quaui::prelude::*;

fn toolbar(names: &[&str]) -> Result<Surface, LayoutError> {
    row("tools")
        .size(320.0, 64.0)
        .border_box()
        .padding(8.0)
        .gap(6.0)
        .children(names.iter().map(|&name| {
            button(name, name).size(72.0, 36.0).on_click(name)
        }))
        .compile(320.0, 64.0)
}
```

`absolute(left, top)` 按包含块的内边距盒定位。高级网格轨道、百分比和独立边偏移可以通过 `Element.layout` 设置；对应的 Taffy 类型从 `quaui::author::taffy` 导入。渲染后端在最后一步将逻辑坐标映射到屏幕。

## 可见性与层叠

不可见的节点可以保留布局空间。需要完全移出流式布局时，使用 QSS 的 `display: none` 或将 Rust 的 `layout.display` 设为 `Display::None`。

`z_index(0)` 会显式建立层叠上下文；未指定层级的普通父节点允许后代参与外层排序。负层级的后代位于所属上下文的背景之上。宿主将绘制与命中测试按相同的层级处理，顶层可交互元素才能接到点击。

## QSS 支持范围

QSS 按属性和值实现 CSS 子集。用 `analyzeQssSource` 检查规则，并在目标后端测试布局和绘制。属性清单与接受、拒绝示例见 [QSS 注册表](https://github.com/QuaDevTeam/QuaUI/blob/main/src/compiler/registry/qss.ts) 和 [验收用例](https://github.com/QuaDevTeam/QuaUI/blob/main/test/qss-acceptance.test.ts)。
