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
quaui = { git = "https://github.com/QuaDevTeam/QuaUI.git", rev = "b776a79ff7d8a0b387e0084aae98193a12bebfc6" }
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

## 给按钮绑定函数和样式

`on_click_with` 将函数绑定到控件 ID，也接受能捕获局部变量的闭包。下面把常用样式提取成函数，悬停和键盘焦点只需改一个颜色。

```rust
use quaui::prelude::*;

fn primary(e: Element) -> Element {
    e.size(160.0, 44.0).rounded(10.0)
        .bg("#a34161").color("#ffffff")
        .hover(|s| s.bg("#85344f"))
        .focus_visible(|s| s.bg("#573361"))
}

fn resume_button(actions: &mut Actions<'_>, resume: fn()) -> Element {
    button("resume", "Continue")
        .style(primary)
        .on_click_with(actions, resume)
}
```

给当前界面创建一个 `Actions::new()`，输入宿主收到控件意图时调用 `actions.dispatch(intent)`。每次命中已绑定动作会调用一次函数并返回 `true`。控件 ID 在树中应唯一，并在更新之间保持稳定。再次绑定同名动作会替换旧函数。长期复用绑定表时，可用 `actions.unbind("resume")` 释放已移除控件的回调。

按钮独有的参数可以直接放入闭包，例如 `.on_click_with(&mut actions, move || save(slot))`。多个控件共用一个动作时，给它们绑定同一个名字。需要把参数传给其他宿主时，用命名动作携带参数。

```rust
let save_slot = button("slot-2", "Save").on_click(action("save").param("slot", 2));
```

宿主用 `actions.bind("save", |intent| { /* 读取 intent.metadata["slot"] */ })` 注册一次即可。禁用按钮可以写 `.when(!can_save, |b| b.disabled(true).opacity(0.45))`。禁用期间按钮保留布局，跳过动作和交互态。

实现 `NativePaintHost` 后调用 `pause_menu()?.paint(&mut host)`。内容或可用空间变化时重新编译，后续帧可以复用同一个 `Surface`。[宿主接入](/docs/hosts)

## 在仓库中运行

从 QuaUI 根目录运行下面的示例。它会将按钮的解析结果写成 JSON，供本站的 DOM 预览读取。原生绘制可直接接收 Rust 对象。

```sh
cargo run --locked --manifest-path native/Cargo.toml --example continue_button
```

用 `row`、`column`、`grid` 或 `panel` 组合子树。`child` 添加单个元素，`children` 追加数组或迭代器中的元素。高级布局可以直接使用 `Element.layout` 设置 Taffy 样式，控件、伪状态、来源和图层过渡可以直接写入 `Element.node`。[布局与绘制](/docs/layout)
