---
title: "纯 Rust 入门"
description: "引入 quaui crate，使用 prelude 构造布局、复用样式类、绑定回调与命名动作、处理表单输入并接入文字测量。"
image: "/brand/quaui.png"
order: 1
---

纯 Rust 路径不依赖任何 JavaScript 运行时或 JSON 序列化。调用编译函数后直接得到强类型 `Surface` 结构，原生宿主（例如基于 wgpu 的渲染器）可以直接遍历绘制。需要查阅完整方法签名或修饰符清单时，可以参考 [Rust API 参考](/docs/api/rust) 或 [Rust 与 TSX 对照](/docs/reference)。

本页对应 Rust crate 0.2。从 0.1 升级时，请查看[升级指南](/docs/migration)。

## 引入 crate

把 [quaui](https://crates.io/crates/quaui) 加入项目。按需选用 `quaui-desktop` 创建 winit 窗口、`quaui-display` 检测刷新率、`quaui-vector` 绘制 SVG 和 Canvas。

```toml
[dependencies]
quaui = "0.2"
```

如果宿主需要调用 `quaui::shader_pipeline::compile` 在 `wgpu::Device` 上编译 WGSL 图层着色器，可以打开可选的 `wgpu` feature：

```toml
[dependencies]
quaui = { version = "0.2", features = ["wgpu"] }
```

## 组合一个暂停菜单

导入 `quaui::prelude::*` 会引入所有元素构造器、单位、颜色、`Styled` / `Transformable` trait 以及 `Actions`、`Surface` 等核心类型：

```rust
use quaui::prelude::*;

fn pause_menu() -> Result<Surface, LayoutError> {
    column()
        .size(240, 132)
        .border_box()
        .p(16)
        .gap(8)
        .bg(rgb(0x1f1921))
        .rounded(14)
        .child(text("Paused").text_lg().font_bold().text_color(white()))
        .child(
            button("Continue")
                .id("resume")
                .size(160, 44)
                .rounded(10)
                .bg(rgb(0xa34161))
                .text_color(white())
                .text_center()
                .on_click("resume"),
        )
        .compile()
}
```

直接传入的数字（`i32`、`u32`、`f32`、`f64`）都是逻辑像素；`relative(0.5)` 表示 50%，`auto()` 对应 CSS 的 `auto`，共享常量里也可以用 `px(16.0)` 显式标注。元素默认使用 `content-box`，加上 `.border_box()` 后，内边距（`p`）和边框（`border`）会计入 `.size(240, 132)` 之内。修饰符沿用 GPUI 和 Tailwind 的习惯命名，如 `w`、`h`、`size_full`、`p`/`px`/`py`/`pt`、`m`/`mx`/`my`/`mt`、`flex_col`、`items_center`、`justify_between`、`flex_1`、`absolute`、`top`、`bg`、`text_color`、`text_lg`、`font_bold` 和 `rounded`。

`.child(...)` 接受任意 `Element` 或字符串（`&str` 与 `String` 会自动转为 `text(...)`）；`.children(...)` 按迭代器顺序追加多个子元素。编译时，`compile()` 按根元素自身指定尺寸布局，未设像素尺寸的轴向按内容收缩；如果要在给定逻辑视口内布局，或者让根元素使用 `w_full()` / `relative(...)`，则调用 `compile_in(width, height)`。

## 节点 ID 与列表 Key

每个编译后的节点都有一个 ID。调用 `.id("resume")` 可显式指定稳定标识；凡是需要宿主在多次更新之间保留状态的元素（焦点、光标、滚动位置、媒体播放器或长期回调绑定），都应当提供稳定的显式 `id`。渲染列表项时使用 `.key(item.id)`，例如 `button(slot.name).key(slot.index)` 会命名为 `Button:<index>`。

未设置 `id` 与 `key` 的元素会自动按 `Kind:N`（如 `Button:1`、`Column:2`）编号，子元素先于父元素分配编号，与 TSX 编译器一致。同一次编译的界面树中不要出现重复 ID，原生绘制与查询只会保留文档顺序中的第一个节点，忽略后续重名节点及其子树。

## 条件修饰与组合样式类

用 `.when` 和 `.when_some` 可以在链式表达式中直接按条件追加修饰或子元素：

```rust
let save_btn = button("Save")
    .id("save")
    .size(140, 44)
    .bg(rgb(0xa34161))
    .text_color(white())
    .when(!can_save, |b| b.disabled(true).opacity(0.45))
    .when_some(shortcut_hint, |b, hint| b.label(format!("Save ({hint})")));
```

需要复用一组布局、绘制与伪状态修饰时，用 `class(|e| ...)` 构造一个 `Class`（内部以 `Arc` 包装，可廉价克隆），并用 `.with(...)` 派生变体：

```rust
use quaui::prelude::*;

let primary = class(|e| {
    e.size(160, 44)
        .rounded(10)
        .bg(rgb(0xa34161))
        .text_color(white())
        .font_semibold()
        .text_center()
        .hover(|s| s.bg(rgb(0x85344f)).scale(1.02))
        .active(|s| s.bg(rgb(0x69223a)).scale(0.98))
        .focus_visible(|s| s.bg(rgb(0x573361)))
});

let danger = primary.with(|e| e.bg(rgb(0xb42318)).hover(|s| s.bg(rgb(0x912018))));

let save = button("Save").id("save").class(&primary);
let quit = button("Quit").id("quit").class(&danger).w(120);
```

`.class(&c)` 与其他修饰方法按调用顺序依次生效，写在 `.class` 之后的修饰会覆盖类中的对应属性；`.class(...)` 也直接接受 `fn primary(e: Element) -> Element` 这样的普通函数。`.hover`、`.active`、`.focus` 和 `.focus_visible` 闭包接收 `StateStyle`，支持所有 `Styled` 绘制方法及 `translate`、`scale`、`scale_xy`、`origin` 变换，只需写出与基础态不同的字段。

颜色可以用 `rgb(0xa34161)`、`rgba(0xa3416180)`、`white()`、`black()`、`transparent()` 或任意 CSS 颜色字符串，对 `Color` 调用 `.alpha(0.5)` 可调整透明度。`.font_family(...)` 接受单个字体名或切片/数组形式的回退列表，如 `["Nunito", "PingFang SC", "Arial"]`。

## 过渡与动画

过渡在元素样式变化时运行，例如悬停。动画在元素出现时就开始播放 `keyframes`：

```rust
use quaui::prelude::*;

let pulse = keyframes("pulse").at(50, |k| k.opacity(0.4).scale(1.1));
let spin = keyframes("spin").to(|k| k.rotate(360));

let badge = text("Live")
    .animate(Animation::new(&pulse, 1200).easing(Easing::EaseOut).repeat())
    .hover(|s| s.animation_paused(true));

let busy = image("busy.png")
    .size(24, 24)
    .animate(Animation::new(&spin, 800).easing(Easing::Steps(8, StepPosition::End)).repeat());

let save = button("Save")
    .bg(rgb(0xa34161))
    .transition(TransitionProperty::BackgroundColor, 120, Easing::EaseOut)
    .transition_delayed(TransitionProperty::Scale, 200, Easing::CubicBezier([0.2, 0.0, 0.0, 1.0]), 40)
    .hover(|s| s.bg(rgb(0x85344f)).scale(1.02));
```

时间单位为毫秒。省略 `from` 或 `to` 关键帧时，使用元素原本的样子。关键帧只改变绘制与变换，不影响布局。原生宿主需要通过 [`quaui::motion`](/docs/hosts#过渡与动画) 播放两者。延迟、方向与填充方式见 [API 表格](/docs/api/rust#动画animatable)。

## 交互动作与回调绑定

对于纯 Rust 单进程界面，可以为当前屏幕创建一个 `Actions::new()`，通过 `.on_click_with` 等 `*_with` 方法绑定函数或闭包，并在宿主交付意图时调用 `actions.dispatch(&intent)`：

```rust
use quaui::prelude::*;

let mut actions = Actions::new();

let menu = column()
    .gap(8)
    .child(
        button("Continue")
            .id("resume")
            .size(160, 44)
            .on_click_with(&mut actions, || println!("Resuming game")),
    )
    .child(
        button("Slot 2")
            .key(2)
            .size(160, 44)
            .on_click_with(&mut actions, move || println!("Loading slot 2")),
    )
    .compile()?;

// 宿主命中控件后分发意图
// if !actions.dispatch(&intent) { /* 交由应用自定义处理 */ }
```

`actions.dispatch(&intent)` 匹配到已注册回调后会执行一次并返回 `true`，未匹配返回 `false`；重复绑定同名动作会替换旧回调。没有设置 `id` 的控件会自动分配 `action:N`，但在长期复用的 `Actions` 表上请设置稳定 `id`，移除控件时调用 `actions.unbind("resume")` 释放旧回调。

当多个控件共享同一处理器、需要跨边界传递或重放操作时，改用命名动作或 `action(...).param(...)` 附带 JSON 参数：

```rust
let save_slot = button("Save Slot 2")
    .key(2)
    .size(160, 44)
    .on_click(action("save").param("slot", 2).param("overwrite", true));

actions.bind("save", |intent| {
    let slot = intent.metadata.get("slot").and_then(|v| v.as_u64());
    println!("Saving slot: {slot:?}");
});
```

调用 `.disabled(true)` 会保留元素原本的布局空间，同时在编译期移除其点击、输入事件以及交互伪态。

## 文本中的混排样式与链接

`.span(...)` 用于续写 `text`、`rich_text`、`button` 或 `label` 中的句子，参数可以是普通字符串，也可以是带有自身样式的 `span(...)`。整句话作为一个段落换行：

```rust
use quaui::prelude::*;

let saved = text("已将 ")
    .id("saved")
    .text_size(16)
    .text_color(rgb(0x3b2a33))
    .span(span(format!("{count} 个文件")).font_bold())
    .span("保存到")
    .span(
        span("桌面")
            .on_click("open-folder")
            .text_color(rgb(0xa34161))
            .underline()
            .hover(|s| s.text_color(rgb(0x85344f))),
    )
    .span("。");
```

- `span` 可以设置字体、字号、颜色、背景、字间距、行高、装饰线和大小写，内边距等其他修饰会被忽略。未设置的属性继承自所在文本。
- 伪状态样式只改变颜色、背景和装饰线，因此悬停链接不会挤动周围文字。
- 带有 `.on_click(...)` 的 `span` 就是链接：它是一个 Tab 停靠点，角色为 `link`，按回车激活。`.role("button")` 使其行为与按钮一致。`button`、`file_picker` 和 `label` 本身已是一个整体点击目标，其中 `span` 的点击会被忽略。
- 如果链接前面的其他链接可能增减，请为它设置 `.id(...)` 或 `.key(...)`，以便保持焦点。

## 表单与常用控件

表单控件均为受控模式（应用拥有状态），默认不带任何平台原生外观（相当于 CSS `appearance: none`），所有视觉效果都由你的修饰链决定。

### 单行与多行文本输入

`text_field(value)` 为单行输入框，每次编辑触发 `on_change`，按回车触发 `on_submit`；`text_area(value)` 为多行文本域，回车插入换行并通过 `on_change` 上报编辑。最新字符串可以通过 `intent.value()` 读取。

```rust
let draft = text_field(state.draft.as_str())
    .id("draft")
    .size(280, 44)
    .border_box()
    .px(14)
    .border(1)
    .border_color(rgb(0xcdbcc4))
    .rounded(8)
    .placeholder("What needs to be done?")
    .max_length(120)
    .focus(|s| s.border_color(rgb(0xa34161)))
    .on_change("draft")
    .on_submit("add");
```

也可以直接用本地回调方法 `.on_change_with(&mut actions, |text: &str| { ... })` 与 `.on_submit_with(&mut actions, |text: &str| { ... })`，它们会自动绑定名为 `{id}:change` 和 `{id}:submit` 的回调。

`.input_type(...)` 说明 `text_field` 的用途，`.password()` 与 `.number()` 是其简写。`.read_only(true)` 让文本可以聚焦但不能编辑：

```rust
let pin = text_field(state.pin.as_str()).id("pin").password().max_length(6).on_change("pin");
let amount = text_field(state.amount.as_str())
    .id("amount")
    .number()
    .min(0)
    .max(10)
    .step(0.5)
    .on_change("amount");
let serial = text_field(state.serial.as_str()).id("serial").read_only(true);
```

- `.password()` 隐藏文本。
- `.number()` 只接受数字会用到的字符，上下方向键在 `.min` 与 `.max` 之间按步长增减，这些方法需在 `.number()` 之后调用。值仍是文本，因为输入过程中会出现 `-` 或 `1.`。用 `intent.number()` 读取，此时会返回 `None`；键入的值是否在范围内需自行检查。
- `InputType::Email`、`Search`、`Tel` 和 `Url` 只选择触屏键盘类型，不做校验。

### 密码显隐与文件选择

将 `revealed` 初始化为 false。收到 `toggle-password` 时切换这个状态，用同一个字段 ID 重新渲染。掩码仅改变显示，字段值和编辑意图中仍有原文，避免将它们写入日志。

```rust
let password = row()
    .child(text_field(&state.password).id("password").size(220, 36)
        .password().password_visible(state.revealed).on_change("edit-password"))
    .child(button(if state.revealed { "隐藏" } else { "显示" })
        .pressed(state.revealed).on_click("toggle-password"));

let attachment = file_picker("").id("attachments")
    .span(span("＋ ").font_bold()).span("选择文件")
    .size(156, 36).rounded(8).text_center()
    .bg(rgb(0xa34161)).text_color(white())
    .hover(|s| s.bg(rgb(0x85344f)))
    .accept(".pdf,image/png").multiple(true)
    .on_change("picked").on_cancel("cancel-files");
```

启用 `quaui-desktop` 的 `file-picker` 特性后，普通按钮也能直接打开系统文件选择器，无需创建 `file_picker` 控件。在 UI 线程处理 `button("导入文本").on_click("import-text")` 的动作时调用下面的代码。

```rust
let files = quaui_desktop::FilePickerOptions::default()
    .accept(".txt")
    .multiple(true)
    .pick_files(Some(&window));
if !files.is_empty() {
    app.set_attachments(files);
}
```

没有父窗口时可传入 `None`。取消选择会返回空列表。要复用已挂载的选择器，可在 Todo 示例宿主中将它设为 `.hidden()`，再从其他按钮按 ID 打开，详见[宿主指南](/docs/hosts)。

### 复选框、单选框、进度条与标签

`checkbox(checked)`、`radio(checked)`、`progress(value, max)` 和 `label(text)` 都是普通盒子。勾选折线、半选横线、单选圆点与进度条填充统一使用元素的 `text_color` 绘制在内容盒中，因此调整 `.p(...)` 就能直接改变标记大小。`.checked(|s| ...)` 在编译期根据当前选中状态合入对应样式，`.hover`、`.active` 和 `.focus_visible` 仍会继续叠加。

```rust
let check_style = class(|e| {
    e.size(22, 22)
        .border_box()
        .p(5)
        .border(2)
        .border_color(rgb(0xcdbcc4))
        .rounded(6)
        .bg(white())
        .text_color(white())
        .checked(|s| s.bg(rgb(0xa34161)).border_color(rgb(0xa34161)))
        .focus_visible(|s| s.border_color(rgb(0x573361)))
});

let remember = row()
    .size(240, 24)
    .gap(8)
    .items_center()
    .child(
        checkbox(state.remember)
            .id("remember")
            .class(&check_style)
            .on_change("remember"), // 或 .on_toggle_with(&mut actions, |checked| ...)
    )
    .child(label("Remember me").for_id("remember").h(24).line_height(24));
```

对 `checkbox` 调用 `.indeterminate(true)` 可显示居中横线，对 `progress` 调用 `.indeterminate(true)` 则清空确定进度填充。给同一组 `radio` 设置相同的 `.name("size")` 后，宿主支持用方向键在组内切换；`label("...").for_id("remember")` 点击后会激活对应复选框、单选框或按钮，或聚焦对应的文本输入框。

### 复合控件

`range(value, min..=max)` 是数值滑块，与 `<input type="range">` 相同。轨道和滑钮作为子元素绘制，并按当前值摆放：

```rust
let share = (state.volume / 100.0) as f32;

let volume = range(state.volume, 0..=100)
    .id("volume")
    .step(5)
    .size(200, 20)
    .on_change("volume") // 或 .on_number_with(&mut actions, |value: f64| ...)
    .on_commit("save-volume")
    .child(
        div()
            .id("slider-progress")
            .absolute()
            .left(0)
            .top(8)
            .size(200.0 * share, 4)
            .bg(rgb(0xa34161)),
    )
    .child(
        div()
            .id("slider-thumb")
            .absolute()
            .left(200.0 * share - 8.0)
            .top(2)
            .size(16, 16)
            .rounded(8)
            .bg(rgb(0xa34161)),
    );
```

滑动过程中每次变化触发 `on_change`，停下时触发 `on_commit`，保存或网络请求应放在 `on_commit`。两者都用 `intent.number()` 读取。指针处的值等于它在控件宽度上的比例，因此滑钮中心应放在同一比例处。步长默认为 1，`.step(0)` 允许任意值。

`slider`、`switch` 与 `select` 的选项可直接写成 `("标签", "动作名")` 或 `("标签", action("...").param(...))` 元组，并可使用 `.part(part_name, id)` 重命名子部件 ID。再次选择当前项不会发送意图：

```rust
let volume = slider(
    state.volume_idx,
    [
        ("Mute", action("set-volume").param("level", 0)),
        ("50%", action("set-volume").param("level", 50)),
        ("100%", action("set-volume").param("level", 100)),
    ],
)
.id("volume-slider")
.size(220, 32);

let dark_mode = switch(
    usize::from(state.dark),
    [("Off", "theme-light"), ("On", "theme-dark")],
)
.id("theme-switch")
.size(56, 28);
```

`select`、`switch` 和分档 `slider` 共用一种写法，例如 `select(state.quality_index, ["低", "高"]).on_change("set-quality")`。处理动作时用 `intent.selected_index()` 读取目标索引并更新状态。也可以给每个选项单独绑定动作。

可以直接写 `select(0, [("低", "low"), ("高", "high")]).id("quality").size(180, 36)`。未提供子元素时，编译器在给定尺寸内生成截断的当前选项和箭头，ID 为 `quality:select-value` 和 `quality:select-chevron`。自行提供子元素时，默认部件 ID 仍为 `select-value` 和 `select-chevron`。原生宿主使用 `SelectPopup` 处理键盘选择和可见行。

## 列表

普通列表允许每行高度不同。行内容可以是文字、带样式的文本片段或自定义布局。设置高度后即可滚动，视口和行可以分别设样式。

```rust
let files = list().id("files").h(180).label("Files")
    .child(list_item("Recent").h(28).pl(8))
    .child(list_item(button("Notes").id("notes").on_click("open")));
```

长列表每行等高时，可以使用 [`virtual_list`](/docs/layout-state#虚拟列表模式)，只构建可见行及相邻几行。

## 粘性表头与表格

`table` 让各行单元格按列对齐，列宽取所有行中最宽的单元格。`.grid_template_cols` 设置列宽：

```rust
scroll().id("files").h(320).child(
    table()
        .label("Files")
        .grid_template_cols([minmax(160, fr(1)), px(90.0).into()])
        .child(
            table_row()
                .header()
                .sticky()
                .top(0)
                .bg(rgb(0xfffaf2))
                .child(table_cell("Name").sort(Sort::Ascending).on_click("sort-name"))
                .child(table_cell("Size")),
        )
        .children(files.iter().map(|file| {
            table_row()
                .id(format!("file-{}", file.id))
                .on_click(action("open-file").param("id", file.id))
                .child(table_cell(&file.name))
                .child(table_cell(&file.size))
        })),
)
```

- 行覆盖表格的一整行，背景、边框与点击区域也是如此。行高是最小高度，行的内边距与边框不会让单元格内缩，内边距应设在单元格上。
- 单元格容纳文本或一个元素，元素的布局与 `div()` 中相同。`.col_span(n)` 让它跨越多列。
- 表格或行中的其他内容会被丢弃，表格之外的行也是如此。单元格不能跨行。
- 屏幕阅读器会得到 `table`、`row`、`cell` 角色，设置了 `.header()` 的行中则为 `columnheader`。显式设置的 `role` 会取代它们。

`.sticky()` 配合 `.top(0)` 等偏移，可用于 `scroll()` 内的任何元素。规则与 CSS 相同：

- 元素保留布局中的位置，并停在距 `scroll()` 内边距边缘指定距离处。给一列的单元格设置 `.left(0)`，该列就始终可见。
- 元素不会离开父元素，因此分组末尾会把该组的标题推出去。
- 若它与 `scroll()` 之间有裁剪内容的盒子（如 `overflow: hidden`），它就不会粘住。
- 未设置 `z_index` 时，它绘制在兄弟元素之上，并接收被它遮住区域的点击。请设置背景，否则下方的行会透出来。

表头高 40 像素时，给 `scroll()` 加上 `.scroll_pt(40)`，滚动到可见处的行就不会落在表头下面。

### 可调整的列宽

单元格上的 `.on_resize` 会在其右边缘添加一个手柄，用来改变所在列的宽度。意图携带从 0 开始的列号 `column()` 与新宽度 `drag_size()`，应用再把宽度传回 `.grid_template_cols`：

```rust
let files = table()
    .grid_template_cols([px(state.name_width as f32).into(), fr(1), px(90.0).into()])
    .child(
        table_row()
            .header()
            .child(
                table_cell("名称")
                    .on_resize("resize-column")
                    .resize(80..=400)
                    .resize_handle(|handle| handle.hover(|s| s.bg(rgb(0x3b82f6)))),
            )
            .child(table_cell("类型"))
            .child(table_cell("大小")),
    );
```

第一次拖动从屏幕上的宽度开始，因此 `auto()` 与 `fr(1)` 列同样适用。手柄宽 8 像素，未用 `.resize_handle` 设置样式时不绘制任何内容。设置了 `.col_span` 的单元格不会得到手柄。

只编译可见行的表格见[虚拟列表模式](/docs/layout-state#虚拟列表模式)。

## 文字测量与自定义字体

未显式指定宽或高的 `text`、`button` 与 `label` 会在编译期按内容测量尺寸。在 `column` 中，文字默认拉伸到列宽并换行，高度随行数增加；在 `row` 中，弹性项先按自然宽度排列，空间不足时收缩，但不窄于最长不可断行单词；`button` 默认保持单行测量，除非显式修改 `white_space`。

默认的 `compile()` 使用 `EstimatedText` 进行字体无关的确定性估算（宽东亚字符 `1em`、空格 `0.25em`、其余字符 `0.5em`，默认字号 `24px`、行高 `1.2em`），结果与 TSX 的 `estimateTextSize` 一致。宿主使用真实字体排版引擎（如 `cosmic-text`、`parley` 或 `swash`）时，可实现 `TextMeasure`（或直接传入闭包）并调用 `compile_with` / `compile_in_with`：

```rust
use quaui::prelude::*;

struct HostFonts { /* 宿主排版引擎 */ }

impl TextMeasure for HostFonts {
    fn measure(&mut self, text: &str, style: &Paint, max_width: Option<f64>) -> TextSize {
        // max_width == None      -> 自然最大宽度（max-content）
        // max_width == Some(0.0) -> 最窄换行宽度（min-content）
        // max_width == Some(w)   -> 按宽度 w 换行测量
        let (width, height) = self.shape_and_layout(text, style, max_width);
        TextSize { width, height }
    }
}

let surface = view.compile_in_with(1280.0, 720.0, &mut fonts)?;
```

测量结果会自动对齐到 `1/64` 逻辑像素，使 Rust（`f32` Taffy）和 TSX（`f64`）产生相同的布局结果。

## 键盘、指针与滚动事件

除了点击激活（`on_click`），任意元素都能监听底层输入事件：键盘按下 `.on_key_down`，指针事件 `.on_pointer_down` / `_up` / `_move` / `_enter` / `_leave`，滚轮 `.on_wheel`，右键菜单 `.on_context_menu`，双击 `.on_double_click`，以及滚动视口 `.on_scroll`，也可以通过 `.on(Event::KeyDown, intent)` 或本地回调 `.on_with(&mut actions, Event::KeyDown, |intent| ...)` 绑定。

```rust
let canvas = div()
    .id("canvas")
    .size(320, 200)
    .on_pointer_down("stroke")
    .on_pointer_move("ink")
    .on_key_down("shortcut");

let log = scroll()
    .id("log")
    .size(320, 160)
    .scroll_y(state.scroll_y)
    .on_scroll("log-scrolled")
    .children(state.lines.iter().map(|line| text(line.as_str())));

let editor = column()
    .id("editor")
    .on_with(&mut actions, Event::KeyDown, |intent| {
        if intent.key() == Some("s") && intent.modifiers().ctrl {
            save();
        }
    });
```

通过 `Intent` 的类型化方法即可读取标准事件元数据：

| 方法 | 返回类型 | 含义 |
| --- | --- | --- |
| `intent.key()` | `Option<&str>` | 逻辑按键名（对应 DOM `KeyboardEvent.key`，如 `"Enter"`、`"s"`） |
| `intent.key_code()` | `Option<&str>` | 物理键码（如 `"KeyS"`、`"ArrowDown"`） |
| `intent.modifiers()` | `KeyModifiers` | 修饰键标志：`shift`、`ctrl`、`alt`、`meta` |
| `intent.pointer()` | `Option<(f64, f64)>` | 相对元素边框盒左上角的逻辑像素坐标 `(x, y)` |
| `intent.stage_point()` | `Option<(f64, f64)>` | 同一位置的舞台坐标 |
| `intent.button()` | `Option<i64>` | `0` 主按键，`1` 中键，`2` 右键，`-1` 为键盘触发的右键菜单 |
| `intent.wheel_delta()` | `Option<(f64, f64)>` | `.on_wheel` 事件中滚轮转动的距离（逻辑像素） |
| `intent.scroll_offset()` | `Option<(f64, f64)>` | 滚动视口当前偏移 `(scrollX, scrollY)` |
| `intent.focus_visible()` | `Option<bool>` | `.on_focus` 事件是否显示焦点环 |
| `intent.value()` | `Option<&str>` | 文本框编辑或提交后的字符串 |

按键事件会路由给当前拥有焦点且绑定了 `KeyDown` 的最内层元素，宿主会自动使这类元素获得焦点。

- **`.on_wheel`**：由指针下最内层使用滚轮的节点接收：仍能朝该方向滚动的 `scroll()`，或绑定了 `.on_wheel` 的元素。因此缩放地图中的列表会先滚动到尽头。
- **`.on_context_menu`** 由右键、手指停留半秒或菜单键触发。由键盘触发时 `button()` 为 `-1`，位置为焦点元素的中心。按下右键不会发送 `on_click`。
- **`.on_double_click`** 在同一元素上两次快速点击的第二个 `on_click` 之后发送。

用 `stage_point()` 把菜单放在指针处：

```rust
let (x, y) = intent.stage_point().unwrap_or_default();
let menu = stack().modal(true).on_key_down("menu-key").child(
    column().role("menu").at(x, y).child(
        button("删除")
            .role("menuitem")
            .auto_focus(true)
            .on_click(action("delete-task").param("id", 3)),
    ),
);
```

## 拖放

绑定了 `.on_drag_start`、`.on_drag` 或 `.on_drag_end` 的元素可以拖动，绑定了 `.on_drop` 的元素是放置目标：

```rust
let task = row()
    .id("task-3")
    .drag(Drag::new().data("3"))
    .on_drag_start("lift")
    .on_drag("carry")
    .on_drag_end("put-down")
    .child("写报告");

let done = column()
    .id("done")
    .on_drag_enter("over")
    .on_drag_leave("out")
    .on_drop("move-to-done")
    .child("已完成");
```

| 事件 | 接收者 | 指针数据之外的读取方法 |
| --- | --- | --- |
| `on_drag_start`、`on_drag` | 被拖动的元素 | `drag_distance()`：自按下起的距离，以元素自身的像素计 |
| `on_drag_end` | 被拖动的元素，在目标的 `on_drop` 之后 | `drag_distance()`、`drag_cancelled()` |
| `on_drag_enter`、`on_drag_leave`、`on_drop` | 指针下最内层的目标 | `drag_source()`：被拖动元素的 ID；`drag_data()`：它的 `Drag::data` |

- 按下后移动超过 4 像素（手指为 10 像素）即成为拖动，此后不再发送 `on_click`。`Drag::new().axis_x()` 或 `.axis_y()` 只允许一个方向。
- 被拖动的元素会收到每一次移动，包括在自身盒子之外的移动。拖动时显示的内容由应用绘制，例如在 `stage_point()` 处放一份副本。
- 按 Escape 或窗口失去焦点时，目标收到 `on_drag_leave`，被拖动的元素收到 `drag_cancelled()` 为真的 `on_drag_end`。
- 拖动按元素的 ID 延续，因此可以边拖动边重新排序。元素消失时拖动直接结束，不发送 `on_drag_end`。
- 手指按在可拖动的元素上会拖动而不是滚动。对于用触摸滚动的列表，请只让每行内的小手柄可拖动。
- 键盘只能改变尺寸。请为排序提供其他方式，例如菜单项。

### 分隔条

`Drag::size` 把距离换算成限定范围内的尺寸，用 `drag_size()` 读取：

```rust
let splitter = div()
    .w(6)
    .label("侧栏宽度")
    .cursor(Cursor::ColResize)
    .drag(Drag::new().size(240).limits(160..=480))
    .on_drag("resize-sidebar");
```

它可以获得焦点：方向键每次改变 10，Home 与 End 跳到两端。在浏览器中，屏幕阅读器会得到带有数值的 `separator`。取消拖动时会再次发送起始尺寸。

## 焦点与对话框

把当前打开的弹层放在根 Stack 中，排在页面之后。传入当前舞台的逻辑像素尺寸。应用保存字段值，收到保存或取消意图后移除弹层。

```rust
let stage = (width, height);
let settings = dialog("settings", stage, (320, 160), "cancel")
    .label("设置")
    .backdrop(|b| b.bg("#00000055"))
    .panel(|p| p.p(16).bg(white()).rounded(12))
    .container(column().gap(8))
    .header(text("设置").h(28))
    .close_button(button("×").label("关闭").absolute().right(0).top(0).size(28, 28))
    .child(text_field(name).id("name").size(260, 36)
        .auto_focus(true).on_change("edit").on_submit("save"))
    .footer(button("保存").size(96, 36).on_click("save"));

let tools = drawer("tools", stage, DrawerSide::Right, 280, "cancel");
let menu = popup("menu", stage, anchor, (180, 120), "cancel");
```

这三个组件的面板和遮罩默认透明。可选的内部容器保留已有子节点，随后依次放入页头、关闭按钮、正文和页脚。关闭按钮未指定点击动作时自动复用关闭意图。若要在标题行内自由排版，也可直接在页头里放入带有自定义动作的按钮。

对话框居中，抽屉沿指定边缘铺满。弹窗使用 `surface.client_rect(id)` 得到的锚点矩形，优先向下展开，下方放不下且上方空间更大时向上翻转。面板限制在舞台内并裁剪溢出内容，长表单可在内部放置 `scroll()`。用 `.panel(…)` / `.backdrop(…)` 设置面板和遮罩。弹层默认层级为 1，页面中有更高层级的内容时可通过 `.into_element().z_index(…)` 调整。

三者都将 Tab 和 Shift+Tab 限制在弹层内，跳过隐藏和禁用控件，关闭时将焦点交还给仍可用的打开者。只读输入框仍可聚焦，同名单选组只占一个 Tab 停靠点，组内使用方向键切换。点击面板空白处保留弹层，点击外侧请求关闭。

需要自定义布局时，也可以直接组合这些基础元素。

容器设置 `.modal(true)` 后，显示期间键盘焦点会留在容器内，关闭时焦点回到原先的元素。设置 `.auto_focus(true)` 的元素会在首次显示时获得焦点：

```rust
let confirm = stack()
    .id("confirm")
    .modal(true)
    .role("alertdialog")
    .label("删除存档？")
    .on_key_down("confirm-key")
    .child(backdrop().on_click("cancel"))
    .child(
        panel()
            .child(text("确定删除这个存档？"))
            .child(button("取消").auto_focus(true).on_click("cancel"))
            .child(button("删除").on_click("delete")),
    );
```

- 把 `.modal(true)` 设在包含 `backdrop()` 的元素上，这样按下遮罩仍能关闭对话框。
- 容器内没有元素设置 `.auto_focus(true)` 时，由容器自身持有焦点，不显示焦点环。
- Escape 默认派发最后一个可见、可用且绑定关闭动作的直属遮罩的意图。从焦点到弹层根节点之间的 `.on_key_down` 绑定优先处理。按键不会继续传给弹层外的绑定。
- `.on_focus` 与 `.on_blur` 只报告该元素自身的焦点变化，不包括子元素。除文本框外，由指针按下获得焦点时 `intent.focus_visible()` 为 `Some(false)`。元素在持有焦点时被移除或禁用，不会发送失焦事件。

`.role` 接受 [ARIA 角色](https://developer.mozilla.org/docs/Web/Accessibility/ARIA/Reference/Roles)，DOM 后端会将其写入元素。`.expanded`、`.selected` 与 `.level` 提供菜单、标签页、选项和标题所需的状态。表单控件保留自身的角色。

## 直接访问 `Element.layout` 与 `Element.node`

需要配置链式修饰符之外的 Taffy 能力（例如命名网格线）或底层节点字段（如 `PackageProvenance`）时，可以直接访问 `element.layout: taffy::Style`（类型来自 `quaui::author::taffy`）与 `element.node: UiSurfaceNodeProjection`。

## 运行仓库示例

在 QuaUI 仓库根目录运行按钮示例（会打印首页 DOM 预览消费的界面树 JSON），或启动原生 wgpu 待办清单应用：

```sh
cargo run --locked --manifest-path native/Cargo.toml --example continue_button
cargo run --release --manifest-path examples/todo/native/Cargo.toml
```

接下来可以继续阅读 [布局与绘制](/docs/layout)、[宿主接入](/docs/hosts) 或 [Rust API 参考](/docs/api/rust)。
