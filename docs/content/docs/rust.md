---
title: "纯 Rust 入门"
description: "用一个 prelude 构造按钮、组织子元素、设置样式，并把类型化界面直接交给绘制宿主。"
image: "/brand/quaui.png"
order: 1
---

## 引入 crate

在应用的 `Cargo.toml` 中添加 QuaUI。若使用本地源码，可以将依赖写成 `quaui = { path = "../QuaUI/native" }`。下面的 `rev` 固定到包含本页接口的提交。

```toml
[dependencies]
quaui = { git = "https://github.com/QuaDevTeam/QuaUI.git", rev = "73f866390244b763fd582287fe916b9740a22791" }
```

## 组合一个暂停菜单

```rust
use quaui::prelude::*;

fn pause_menu() -> Result<Surface, LayoutError> {
    column("menu")
        .size(240.0, 132.0)
        .border_box()
        .padding(16.0)
        .gap(8.0)
        .child(text("title", "Paused").height(24.0).font_size(18.0))
        .child(button("resume", "Continue").size(160.0, 44.0).on_click("resume"))
        .compile(240.0, 132.0)
}
```

`column` 按列排布子元素，`gap` 是相邻元素之间的距离。`size` 和 `padding` 的单位都是逻辑像素，`border_box` 让内边距计入菜单的 240 × 132 尺寸。为文字指定行高所需的空间，例如这里 `height(24.0)`，方便不同宿主使用同一份几何数据。`compile` 的参数是可用布局空间。

## 接收动作与绘制

`on_click("resume")` 生成事件 `ui/intent`，动作名为 `resume`。如需参数，可传入 `Intent::new("save").with_metadata("slot", 2.into())`。同一棵树中的 ID 必须唯一，更新之间应保持稳定。

实现 `NativePaintHost` 后调用 `pause_menu()?.paint(&mut host)` 即可绘制。应用在输入或尺寸发生变化时重新编译，可在后续帧重复绘制同一个 `Surface`。[接入绘制宿主](/docs/hosts)

## 在仓库中运行

从 QuaUI 根目录运行下面的示例。它会将按钮的解析结果写成 JSON，供本站的 DOM 预览读取。原生绘制可直接接收 Rust 对象。

```sh
cargo run --locked --manifest-path native/Cargo.toml --example continue_button
```

用 `row`、`column`、`grid` 或 `panel` 组合子树。`child` 添加单个元素，`children` 追加数组或迭代器中的元素。高级布局可以直接使用 `Element.layout` 设置 Taffy 样式，控件、伪状态、来源和图层过渡可以直接写入 `Element.node`。[布局与绘制](/docs/layout)
