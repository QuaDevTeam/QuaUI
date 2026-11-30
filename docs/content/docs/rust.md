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
    column()
        .size(240, 132)
        .border_box()
        .p(16)
        .gap(8)
        .child(text("Paused").text_lg())
        .child(button("Continue").id("resume").size(160, 44).on_click("resume"))
        .compile()
}
```

`column` 按列排布子元素，`gap` 是相邻元素之间的距离。直接写的数字都是逻辑像素，`relative(0.5)` 表示 50%，`auto()` 对应 CSS 的 `auto`。`border_box` 让内边距计入菜单的 240 × 132 尺寸。标题没有指定尺寸，会在编译时测量：列把它拉伸到自身宽度，高度取文字行的高度。`compile()` 按根元素自身的尺寸布局；某个方向没有像素尺寸时，根元素按内容收缩。需要在舞台或视口中布局，让根元素使用 `w_full` 或 `relative` 时，调用 `compile_in(width, height)`。

修饰方法沿用 GPUI 和 Tailwind 的命名：`w`、`h`、`size_full`、`p`、`px`、`mt`、`flex_col`、`items_center`、`justify_between`、`flex_1`、`absolute`、`top`、`bg`、`text_color`、`text_lg`、`font_bold` 和 `rounded`。`child` 接受元素或字符串，字符串会成为文本元素。

没有 `id` 的元素在编译时命名为 `Kind:N`。编号在子元素之后分配，与 TSX 编译器为无 ID 元素编号的方式完全一致。宿主需要在更新之间保留焦点、媒体播放器或动作时，给控件设置稳定的 `id`。列表项使用 `key`，例如 `button(slot.name).key(slot.index)` 会命名为 `Button:<index>`。

## 把样式组合成类

`class` 把修饰方法组合成一个值，其中也可以包含 `hover`、`active`、`focus` 和 `focus_visible` 的绘制。类可以放进主题、随意克隆，再用 `.class(&primary)` 应用。伪状态闭包接受同一套绘制修饰方法，只需写出变化的部分。

```rust
use quaui::prelude::*;

let primary = class(|e| {
    e.size(160, 44).rounded(10)
        .bg(rgb(0xa34161)).text_color(white())
        .font_semibold().text_center()
        .hover(|s| s.bg(rgb(0x85344f)))
        .focus_visible(|s| s.bg(rgb(0x573361)))
});
let danger = primary.with(|e| e.bg(rgb(0xb42318)));

let save = button("Save").class(&primary);
let quit = button("Quit").class(&danger).w(120);
```

类和链上的其他修饰一样按顺序生效。写在 `.class` 之后的修饰会覆盖类中的值，`with` 在已有类的基础上派生变体。类可以捕获主题颜色等运行时数据。`.class` 也接受 `fn primary(e: Element) -> Element` 这样的函数。

`.at(x, y)` 按舞台坐标放置元素并使其脱离文档流，与 TSX 的 `x`、`y` 属性相同。`translate`、`scale` 与 `origin` 可用于元素，也可用于状态闭包，例如 `.hover(|s| s.scale(1.05))`。[Rust 与 TSX 对照](/docs/reference) 列出了每个方法对应的 TSX 写法。

颜色可以写成 `rgb(0xa34161)`、`rgba(0xa3416180)`、`white()`、`black()`、`transparent()` 或任意 CSS 颜色字符串，`.alpha(0.5)` 可调整 `Color` 的不透明度。`font_family` 接受单个字体名或回退列表，例如 `["Nunito", "Arial"]`。

## 给按钮绑定函数

`on_click_with` 将函数绑定到控件 ID，也接受能捕获局部变量的闭包。

```rust
fn resume_button(actions: &mut Actions<'_>, primary: &Class, resume: fn()) -> Element {
    button("Continue")
        .id("resume")
        .class(primary)
        .on_click_with(actions, resume)
}
```

给当前界面创建一个 `Actions::new()`，输入宿主收到控件意图时调用 `actions.dispatch(intent)`。每次命中已绑定动作会调用一次函数并返回 `true`。再次绑定同名动作会替换旧函数。没有 `id` 的控件会从绑定表获得 `action:N`，只有每次按相同顺序重建绑定表时这个名字才保持稳定。长期复用绑定表时，请给控件设置 ID，并用 `actions.unbind("resume")` 释放已移除控件的回调。

按钮独有的参数可以直接放入闭包，例如 `.on_click_with(&mut actions, move || save(slot))`。多个控件共用一个动作时，给它们绑定同一个名字。需要把参数传给其他宿主时，用命名动作携带参数。

```rust
let save_slot = button("Save").key(2).on_click(action("save").param("slot", 2));
```

宿主用 `actions.bind("save", |intent| { /* 读取 intent.metadata["slot"] */ })` 注册一次即可。禁用按钮可以写 `.when(!can_save, |b| b.disabled(true).opacity(0.45))`。`.when_some(badge, |e, label| e.child(label))` 只在值为 `Some` 时应用修饰。禁用期间按钮保留布局，跳过动作和交互态。

实现 `NativePaintHost` 后调用 `pause_menu()?.paint(&mut host)`。内容或可用空间变化时重新编译，后续帧可以复用同一个 `Surface`。[宿主接入](/docs/hosts)

## 接收文字输入

`text_field(value)` 创建单行输入框，显示应用状态中的文字。宿主把每次编辑报告为 `on_change` 动作，把回车报告为 `on_submit`，并附上编辑后的文字，可用 `intent.value()` 读取。

```rust
let draft = text_field(state.draft.as_str())
    .id("draft")
    .size(280, 44)
    .border_box()
    .px(14)
    .placeholder("What needs to be done?")
    .max_length(120)
    .focus(|s| s.border_color(rgb(0xa34161)))
    .on_change("draft")
    .on_submit("add");
```

`draft` 动作的处理函数保存 `intent.value().unwrap_or_default()`，下一次界面就会显示它。`on_change_with(&mut actions, |text| ...)` 和 `on_submit_with` 绑定名为 `{id}:change` 与 `{id}:submit` 的回调。`scroll()` 视口纵向排列子元素，裁剪它们并交给宿主滚动。

## 定制表单标签

`checkbox(checked)`、`radio(checked)`、`text_area(value)`、`progress(value, max)` 和 `label(text)` 与同名 HTML 元素对应，状态由应用提供。它们都是普通盒子，使用相同的修饰方法设置样式。勾选标记、半选横线、单选圆点和进度填充用 `text_color` 绘制在内容盒中，因此内边距决定它们的大小。`.checked(|s| ...)` 为选中状态换样式，`hover`、`active` 和 `focus_visible` 仍然叠加在其上。

```rust
let check = class(|e| {
    e.size(22, 22).border_box().p(5)
        .border(2).border_color(rgb(0xcdbcc4)).rounded(6)
        .bg(white()).text_color(white())
        .checked(|s| s.bg(rgb(0xa34161)).border_color(rgb(0xa34161)))
        .focus_visible(|s| s.border_color(rgb(0x573361)))
});

let remember = row().size(240, 24).gap(8).items_center()
    .child(checkbox(state.remember).id("remember").class(&check).on_change("remember"))
    .child(label("Remember me").for_id("remember").size(200, 24).line_height(24));
```

激活时发送 `on_change` 动作，请求的状态放在 `checked` 参数中。也可以用 `on_toggle_with(&mut actions, |checked| ...)` 绑定回调。`.indeterminate(true)` 让复选框显示横线，或去掉进度条的填充。`.name("size")` 相同的单选按钮组成一组，可用方向键切换。`label(...).for_id(id)` 激活对应控件或聚焦文字输入框。原生宿主用 `quaui::paint::indicator` 绘制这些标记。

## 按内容确定文字尺寸

没有宽度或高度的文本、按钮和标签会在编译时测量。列把文字拉伸到自身宽度并在此换行；行先按自然宽度排布每一项，再收缩，但不会窄于最长的单词，与 CSS 弹性布局一致。没有尺寸的行和列会随子元素增长。除非 `white_space` 另有设置，按钮标签保持单行。

没有字体时，`compile()` 使用 `EstimatedText` 测量。它与 TSX 编译器的估算结果完全相同，所以同一视图的两个版本得到相同的盒子。绘制真实字体的宿主可以用自己的字体测量：

```rust
struct Fonts { /* 宿主的排版引擎 */ }

impl TextMeasure for Fonts {
    fn measure(&mut self, text: &str, style: &Paint, max_width: Option<f64>) -> TextSize {
        // 用样式中的字体排版 `text`，给出 `max_width` 时按它换行。
        let (width, height) = self.layout(text, style, max_width);
        TextSize { width, height }
    }
}

let surface = view.compile_with(&mut fonts)?;
```

`max_width` 为 `None` 时求自然宽度，为 `Some(0.0)` 时求最窄的换行宽度。结果对齐到 1/64 像素。也可以传入闭包 `|text, style, max_width| TextSize { .. }`；在舞台中测量时用 `compile_in_with(width, height, &mut fonts)`。

## 处理按键、指针和滚动

`on_key_down`、`on_pointer_down`、`on_pointer_up`、`on_pointer_move`、`on_pointer_enter`、`on_pointer_leave` 和 `on_scroll` 为每种输入绑定动作，宿主把事件数据附加到意图上。

```rust
let canvas = div()
    .id("canvas")
    .size(320, 200)
    .on_pointer_down("stroke")
    .on_pointer_move("ink")
    .on_key_down("shortcut");

let log = scroll()
    .id("log")
    .h(160)
    .on_scroll("log-scrolled")
    .children(state.lines.iter().map(|line| text(line.as_str())));

let editor = column().id("editor").on_with(&mut actions, Event::KeyDown, |intent| {
    if intent.key() == Some("s") && intent.modifiers().ctrl {
        save();
    }
});
```

用 `intent.key()`、`intent.key_code()`、`intent.modifiers()`、`intent.pointer()` 和 `intent.scroll_offset()` 读取数据。指针位置是相对元素的逻辑像素。按键交给获得焦点、且绑定了按键的最内层元素，宿主会让这样的元素可以获得焦点。`on_with(&mut actions, Event::PointerDown, |intent| ...)` 绑定名为 `{id}:pointerDown` 的回调。禁用的元素不发送任何输入意图。原生宿主用 `intent.with_key(..)`、`with_pointer(x, y, button)` 和 `with_scroll(x, y)` 上报输入，应用在各个后端读到相同的数据。

## 在仓库中运行

从 QuaUI 根目录运行下面的示例。它会将按钮的解析结果写成 JSON，供本站的 DOM 预览读取。原生绘制可直接接收 Rust 对象。

```sh
cargo run --locked --manifest-path native/Cargo.toml --example continue_button
```

[待办示例](https://github.com/QuaDevTeam/QuaUI/tree/main/examples/todo) 是用两种语言分别编写的完整应用，测试会检查二者得到相同的界面树。它的原生窗口用 wgpu 绘制 Rust 界面，并由宿主负责文字编辑：

```sh
cargo run --release --manifest-path examples/todo/native/Cargo.toml
```

用 `div`、`row`、`column`、`grid` 或 `panel` 组合子树。`child` 添加单个元素或字符串，`children` 追加数组或迭代器中的元素。高级布局可以直接使用 `Element.layout` 设置 Taffy 样式，控件、伪状态、来源和图层过渡可以直接写入 `Element.node`。[布局与绘制](/docs/layout)
