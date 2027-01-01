---
title: "Rust API 参考"
navTitle: "Rust API"
description: "quaui Rust crate 公开接口参考：prelude、元素构造方法、长度与颜色、Element 与 Styled 修饰符、意图、查询、文字测量与原生渲染。"
image: "/brand/quaui.png"
order: 1
---

`quaui` crate 提供纯 Rust 界面构造、Taffy 布局编译、界面树查询以及原生渲染遍历。日常编写界面通常只需导入 `quaui::prelude::*`。

本页对应 Rust crate 0.2。从 0.1 升级时，请查看[升级指南](/docs/migration)。

## `quaui::prelude` 导出

```rust
pub use quaui::author::{
    audio, auto, black, button, checkbox, class, column, div, file_picker, fr, grid, image, label,
    max_content, min_content, minmax, panel, progress, px, radio, relative, rgb, rgba, row,
    scroll, span, text, text_area, text_field, transparent, video, white, Class, Color, Element,
    GridTrack, IntoContent, IntoElement, LayoutError, StateStyle, Styled, Transformable,
    keyframes, Animatable, Animation, Keyframe, Keyframes,
    backdrop, divider, layer, range, rich_text, safe_area, select, slider, spacer, stack, switch,
    list, list_item, virtual_list, ListWindow,
    table, table_cell, table_row, dialog, drawer, popup, DrawerSide, Overlay,
};
pub use quaui::text::{EstimatedText, TextLayout, TextMeasure, TextSize};
pub use quaui::{
    action, Actions, ImageLoading, KeyModifiers, Surface,
    UiIntentProjection as Intent,
    UiSurfaceAnimationFill as AnimationFill,
    UiSurfaceBackgroundRepeatProjection as BackgroundRepeat,
    UiSurfaceCursor as Cursor,
    UiSurfaceDragProjection as Drag,
    UiSurfaceEvent as Event,
    UiSurfaceObjectFitProjection as ObjectFit,
    UiSurfaceResolvedStyle as Paint,
    UiSurfaceSortProjection as Sort,
    UiSurfaceStepPosition as StepPosition,
    UiSurfaceTextFieldType as InputType,
    UiSurfaceTransitionEasingProjection as Easing,
    UiSurfaceTransitionPropertyProjection as TransitionProperty,
};
```

## 元素构造方法（`quaui::author`）

### 布局与结构容器

| 构造方法 | 产出 `Kind` | 默认布局与说明 |
| --- | --- | --- |
| `div()` | `Box` | `Display::Block`，通用块容器 |
| `panel()` | `Panel` | `Display::Block`，面板容器，DOM 后端默认接收指针事件 |
| `row()` | `Row` | `Display::Flex` + `FlexDirection::Row` |
| `column()` | `Column` | `Display::Flex` + `FlexDirection::Column` |
| `grid()` | `Grid` | `Display::Grid`，配合 `grid_cols` / `grid_template_cols` 使用 |
| `stack()` | `Stack` | `Display::Grid`，非绝对定位子元素叠放在同一网格单元 |
| `scroll()` | `Scroll` | `Display::Block` + `Overflow::Scroll`，自动裁剪至内边距盒 |
| `list()` | `Scroll` | 默认角色为 `list` 的无样式视口 |
| `list_item(content)` | `Text` / `Box` | 接受字符串或元素，默认角色为 `listitem` |
| `virtual_list(id, window, render_item)` | `Scroll` | `ListWindow::new(count, item_height, height, scroll_y).overscan(2)`。`range()` 返回从 0 开始的待渲染索引范围。闭包可返回文字、数字、元素或已有的 `list_item`。后者保留自己的 ID 和动作 |
| `table()` | `Grid` | 由行组成的网格，用 `grid_template_cols` 或 `grid_cols` 设置列 |
| `table_row()` | `Row` | 一行；`.header()` 使其单元格成为列标题。高度为最小高度 |
| `table_cell(content)` | `Text` / `Box` | 文本，或像 `div()` 一样容纳元素 |
| `layer()` | `Layer` | `Display::Block`，始终建立层叠上下文 |
| `safe_area()` | `SafeArea` | `Display::Block`，自动裁剪至内边距盒 |
| `spacer()` | `Spacer` | 无绘制空白占位，跳过子树绘制与命中 |
| `divider()` | `Divider` | 视觉分割线，按普通盒子设置尺寸与背景 |
| `backdrop()` | `Backdrop` | 遮罩层，使用 `.on_click(...)` 绑定关闭意图 |

### 模态弹层（`Overlay`）

以下构造函数返回实现了 `IntoElement` 的 `Overlay`。把它作为页面之后的兄弟节点放在滚动容器外。传入以逻辑像素计的舞台尺寸 `stage = (width, height)`、唯一的 `id` 和关闭动作 `dismiss: impl Into<Intent>`。面板尺寸会限制在舞台内。

| 构造函数 | 位置与尺寸 |
| --- | --- |
| `dialog(id, stage, (width, height), dismiss)` | 在舞台中央显示对话框 |
| `drawer(id, stage, side, size, dismiss)` | `DrawerSide::Left` / `Right` 采用指定宽度和舞台全高，`DrawerSide::Top` / `Bottom` 采用指定高度和舞台全宽 |
| `popup(id, stage, anchor, (width, height), dismiss)` | `anchor` 是舞台坐标下的 `UiSurfaceNodeRect`，可取自 `Surface::client_rect`。面板与锚点左边缘对齐，优先放在下方。下方放不下且上方空间更大时翻到上方，最后将位置限制在舞台内。宽高为零的锚点可用于右键菜单 |

外层是覆盖舞台的 `Stack`，使用传入的 ID、`role("dialog")`、`modal(true)` 和 `z_index(1)`。用 `.into_element().z_index(3)` 可以调整外层的层级。两个直接子节点是 `{id}-backdrop` 和 `{id}-panel`。遮罩与面板默认透明。面板会裁剪溢出内容，点击面板空白处也不会穿透到遮罩。

| `Overlay` 链式方法 | 作用 |
| --- | --- |
| `.label(name)` | 为外层容器设置无障碍名称 |
| `.layer(f)` | 使用与 `.panel(f)` 相同的闭包设置外层 `Stack` 的样式、事件与可访问性属性 |
| `.container(element)` | 用 `Element` 定制面板内的布局，例如 `column().size_full()`。默认由面板直接承载各个插槽 |
| `.header(child)` / `.footer(child)` | 在正文前后分别放置一个 `impl IntoElement` |
| `.close_button(child)` | 传入 `impl IntoElement`，例如 `button("×").label("关闭")` 或图标。显式的 `.on_click(…)` 优先于遮罩的关闭动作 |
| `.child(child)` / `.children(items)` | 向正文追加一个 `impl IntoElement`。可在初始控件上设置 `.auto_focus(true)` |
| `.panel(f)` / `.backdrop(f)` | 用 `f: impl FnOnce(Element) -> Element` 分别定制面板或遮罩 |

容器保留自身的子节点，之后依次排入页眉、关闭按钮、正文和页脚。排列顺序与构建方法的调用顺序无关，未指定的插槽不生成节点。

遮罩点击和未被处理的 Escape 默认使用 `dismiss`，可用 `.backdrop(|b| b.on_click("outside"))` 单独改写。关闭按钮优先使用自己的点击动作，否则沿用构造时的 `dismiss`。

### 文本、按钮与媒体

| 构造方法 | 产出 `Kind` | 参数与说明 |
| --- | --- | --- |
| `text(value)` | `Text` | 接受 `impl Into<String>`；未设尺寸时编译期测量 |
| `rich_text(value)` | `RichText` | 接受 `impl Into<String>`；无固有内容尺寸，需显式设宽高 |
| `span(value)` | `Text` | 句子中带有自身样式的一段，通过 `.span(...)` 加入；设置 `.on_click(...)` 后成为链接 |
| `label(content)` | `Label` | 接受 `impl IntoContent`；配合 `.for_id(target)` 关联控件 |
| `button(content)` | `Button` | 接受 `impl IntoContent`；未设 `white_space` 时按单行测量 |
| `image(asset)` | `Image` | 接受 `impl Into<String>`，默认 `asset_type = "images"` |
| `audio(source)` | `Audio` | 接受路径字符串或 `UiSurfaceMedia`（`impl MediaSource`） |
| `video(source)` | `Video` | 接受路径字符串或 `UiSurfaceMedia`（`impl MediaSource`） |

`button`、`label`、`file_picker`、`table_cell` 和 `list_item` 都接受 `impl IntoContent`。文字、数字和元素都能直接传入，例如 `button(image("save.png")).label("保存")`。装饰性的 `panel()` 不会拦截外层激活目标的点击。已有的 `IntoCell` 实现可以沿用原名。

### 表单与复合控件

```rust
pub fn file_picker(content: impl IntoContent) -> Element
pub fn text_field(value: impl Into<String>) -> Element
pub fn text_area(value: impl Into<String>) -> Element
pub fn checkbox(checked: bool) -> Element
pub fn radio(checked: bool) -> Element
pub fn progress(value: impl Into<f64>, max: impl Into<f64>) -> Element
pub fn range(value: impl Into<f64>, limits: RangeInclusive<impl Into<f64> + Copy>) -> Element
pub fn slider(selected_index: usize, options: impl IntoIterator<Item = impl Into<ControlOption>>) -> Element
pub fn switch(selected_index: usize, options: [impl Into<ControlOption>; 2]) -> Element
pub fn select(selected_index: usize, options: impl IntoIterator<Item = impl Into<ControlOption>>) -> Element
```

| 控件 | 产出 `Kind` / `Control` | 默认行为与部件 ID |
| --- | --- | --- |
| `file_picker` | `Button` / `Control::File` | 文件选择按钮，文字或图标由应用提供 |
| `text_field` | `TextField` / `Control::TextField { multiline: false, .. }` | 单行受控输入框 |
| `text_area` | `TextArea` / `Control::TextField { multiline: true, .. }` | 多行受控文本域 |
| `checkbox` | `Checkbox` / `Control::Checkbox` | 配合 `.indeterminate(bool)` 与 `.checked(\|s\| ...)` |
| `radio` | `Radio` / `Control::Radio` | 配合 `.name(group)` 分组与 `.checked(\|s\| ...)` |
| `progress` | `Progress` / `Control::Progress` | `max <= 0` 或非有限值时回退到 `1.0`；`.indeterminate(true)` 清空 `value` |
| `range` | `Box`（命名 `Slider`） / `Control::Range { scale: Some(..), .. }` | 数值滑块；支持 `.step(f64)`、`.on_change` 与 `.on_commit`，部件 ID 同 `slider` |
| `slider` | `Box`（命名 `Slider`） / `Control::Range` | 默认部件 ID：`slider-progress`、`slider-thumb`、`slider-value` |
| `switch` | `Box`（命名 `Switch`） / `Control::Switch` | 索引 `1` 为开启态；默认部件 ID：`switch-track`、`switch-thumb`、`switch-value` |
| `select` | `Box`（命名 `Select`） / `Control::Select` | 未指定内容时，自动绘制选中项文本和箭头 `▾` |

给 `select` 指定尺寸。编译器在布局后生成两个 `Text` 部件，默认 ID 为 `{id}:select-value` 和 `{id}:select-chevron`，不参与固有尺寸计算。可用 `.part("value", id)` 和 `.part("chevron", id)` 改名。自己提供子节点时，编译器不会补齐部件，默认查找的 ID 为 `select-value` 和 `select-chevron`。

`ControlOption`（`UiSurfaceControlOptionProjection`）实现了 `From<(L, I)>`，可直接写 `("Low", "volume-low")` 或 `("Low", action("volume").param("level", 0))`。

`select`、`switch` 和 `slider` 都支持字符串选项与统一的 `.on_change(...)`。例如 `select(0, ["S", "L"]).on_change("pick")`。用 `intent.selected_index()` 读取从 0 开始的 `Option<usize>`。若选择逐项绑定，请省略 `.on_change(...)`。

### 密码显隐

`text_field(value).password().password_visible(show)` 默认遮蔽密码。应用保存 `show` 状态，用自定义按钮切换。`show` 为 `true` 时编译为普通文本框，其他输入类型忽略此修饰符。即使密码已遮蔽，界面树和输入意图仍包含明文值，请勿将其写入日志。

### 文件选择器

`file_picker("选择文件").accept(".png,image/jpeg").multiple(true).on_change("picked").on_cancel("cancel")` 生成带 `UiSurfaceControlProjection::File` 控件的按钮。图标按钮可以直接写 `file_picker(image("attach.png")).label("选择文件")`。

| 方法 | 行为 |
| --- | --- |
| `.accept(types: impl AsRef<str>)` | 用逗号分隔扩展名或 MIME 类型提示，例如 `.png`、`image/jpeg` 或 `image/*`。应用仍需检查选中的文件 |
| `.multiple(enabled: bool)` | 允许多选，默认仅选一个文件 |
| `.on_change(intent)` / `.on_cancel(intent)` | 分别绑定选择与取消动作，均接受 `impl Into<Intent>` |

启用 `quaui-desktop` 的可选特性 `file-picker` 后，可以直接在 UI 线程打开系统文件选择器，无需创建控件。

```rust
use quaui_desktop::FilePickerOptions;

let paths = FilePickerOptions::default()
    .accept(".txt")
    .multiple(true)
    .pick_files(Some(&window));
```

`FilePickerOptions::default()` 默认单选且不限文件类型。`.accept(types: impl AsRef<str>)` 和 `.multiple(enabled: bool)` 与控件同义。`.pick_files(&self, parent: Option<&winit::window::Window>)` 等待对话框关闭，返回 `Vec<PathBuf>`，取消时为空。没有父窗口时传入 `None`。

已有 `file_picker` 控件时，使用 `Surface::file_picker(&self, id: &str, scope: Option<&str>) -> Option<&UiSurfaceControlProjection>` 按 ID 查找。传入当前界面的 `focus.scope()`。该方法仅返回当前作用域内未禁用的 `File` 控件，包括以 `.hidden()` 或 `.invisible()` 隐藏的控件。查找不会移动焦点。

激活时调用 `quaui_desktop::pick_files(control, Some(&window))` 即可沿用控件的筛选和多选设置。参见[宿主接入](/docs/hosts)中的 Todo 示例。

调用 `control.file_intent(&paths)`，在返回的 `Option<Intent>` 有值时派发意图。该方法接受 `&[impl AsRef<std::path::Path>]`。选中文件时，变更意图的 `metadata.count` 是文件数，`metadata.name` 是首个文件的名称，不含目录。传入空切片会取取消意图，未绑定对应动作时返回 `None`。完整路径由宿主保管，取消时保留上次选择。

## 长度、网格轨道与颜色

| 符号 | 定义 / 签名 | 说明 |
| --- | --- | --- |
| `px` | `fn px(value: f32) -> Pixels` | 逻辑像素包装值（`i32`/`u32`/`f32`/`f64` 也可直接传入） |
| `relative` | `fn relative(fraction: f32) -> DefiniteLength` | 相对包含块比例，`relative(0.5)` 为 `50%` |
| `auto` | `fn auto() -> Auto` | CSS `auto`，用于尺寸、偏移量与外边距 |
| `Pixels` / `DefiniteLength` / `Length` / `Margin` / `Auto` | 长度类型族 | 区分仅像素（`gap`）、像素或百分比（`padding`）、含 `auto`（尺寸/偏移/`margin`） |
| `fr` | `fn fr(weight: impl Into<f64>) -> GridTrack` | 弹性网格轨道比例，如 `fr(1)` 对应 `1fr` |
| `minmax` | `fn minmax(min: impl Into<MinGridTrack>, max: impl Into<GridTrack>) -> GridTrack` | 有界网格轨道，对应 `minmax(min, max)` |
| `min_content` / `max_content` | `fn() -> MinContent` / `MaxContent` | CSS 轨道关键字，用于 `GridTrack` 与 `MinGridTrack` |
| `Color` | `struct Color { pub r: u8, pub g: u8, pub b: u8, pub a: u8 }` | sRGB 直通 Alpha 颜色；实现 `Display` 与 `Into<String>` |
| `rgb` / `rgba` | `fn rgb(hex: u32) -> Color` / `fn rgba(hex: u32) -> Color` | `rgb(0xa34161)` → `#a34161`；`rgba(0xa3416180)` → `#a3416180` |
| `white` / `black` / `transparent` | `fn() -> Color` | `#ffffff`、`#000000`、`#00000000` |
| `Color::alpha` | `fn alpha(self, alpha: f32) -> Self` | 按 `0.0..=1.0` 替换 Alpha 通道 |

## `Element` 结构体与修饰符

```rust
pub struct Element {
    pub node: UiSurfaceNodeProjection,
    pub layout: taffy::Style,
    pub children: Vec<Element>,
}
```

### 标识、树组合与样式类

| 方法 / 函数 | 签名 | 说明 |
| --- | --- | --- |
| `Element::new` | `fn new(kind: UiSurfaceNodeKind) -> Self` | 按节点类型创建无 ID 元素 |
| `.id` | `fn id(self, id: impl Into<String>) -> Self` | 设置唯一稳定节点 ID |
| `.key` | `fn key(self, key: impl Display) -> Self` | 命名为 `"{Kind}:{key}"`（保留 `Slider`/`Switch`/`Select` 前缀） |
| `.child` | `fn child(self, child: impl IntoElement) -> Self` | 追加单个子元素，或把 `&str`/`String` 自动转为 `text(...)` |
| `.children` | `fn children<I>(self, children: I) -> Self` | 按迭代顺序批量追加子元素 |
| `.class` | `fn class(self, class: impl ApplyClass) -> Self` | 应用 `Class`、`&Class` 或 `FnOnce(Element) -> Element` |
| `.when` | `fn when(self, cond: bool, apply: impl FnOnce(Self) -> Self) -> Self` | 条件为真时应用闭包 |
| `.when_some` | `fn when_some<T>(self, val: Option<T>, apply: impl FnOnce(Self, T) -> Self) -> Self` | `Some(v)` 时应用闭包 |
| `class` / `Class::with` | `fn class(apply) -> Class` / `fn with(&self, apply) -> Class` | 将常用修饰封装为 `Arc` 共享类并派生变体 |

### 编译入口

```rust
impl Element {
    pub fn compile(self) -> Result<Surface, LayoutError>
    pub fn compile_in(self, width: impl Into<f64>, height: impl Into<f64>) -> Result<Surface, LayoutError>
    pub fn compile_with(self, text: &mut impl TextMeasure) -> Result<Surface, LayoutError>
    pub fn compile_in_with(self, width: impl Into<f64>, height: impl Into<f64>, text: &mut impl TextMeasure) -> Result<Surface, LayoutError>
}
```

| 方法 | 视口与根尺寸行为 | 文字测量器 |
| --- | --- | --- |
| `.compile` | 按根元素自身像素尺寸布局；未设像素尺寸的轴按内容收缩 | `EstimatedText` |
| `.compile_in` | 在给定逻辑视口内布局；未设宽时根元素填满视口宽度，百分比相对视口解析 | `EstimatedText` |
| `.compile_with` | 同 `compile` | 自定义 `&mut impl TextMeasure` |
| `.compile_in_with` | 同 `compile_in` | 自定义 `&mut impl TextMeasure` |

### 盒模型、弹性与网格布局

| 类别 | 方法签名 | 说明 |
| --- | --- | --- |
| 尺寸与宽高比 | `.w(Length)` / `.h(Length)` / `.size(w, h)` / `.w_full()` / `.h_full()` / `.size_full()` | 设置宽高；`*_full` 为 `relative(1.0)` |
| 尺寸限制与盒模型 | `.min_w(Length)` / `.min_h(Length)` / `.max_w(Length)` / `.max_h(Length)` / `.aspect_ratio(f64)` / `.border_box()` | 最小/最大约束、宽高比与 `BoxSizing::BorderBox` |
| 内边距 | `.p(DefiniteLength)` / `.px` / `.py` / `.pt` / `.pr` / `.pb` / `.pl` | 支持像素或 `relative(f)`（相对于包含块宽度） |
| 外边距 | `.m(Length)` / `.mx` / `.my` / `.mt` / `.mr` / `.mb` / `.ml` | 支持像素、负值、`relative(f)` 与 `auto()` |
| 边框与间距 | `.border(f64)` / `.gap(Pixels)` / `.gap_x(Pixels)` / `.gap_y(Pixels)` | `.border` 同步设置四边布局宽度与实线绘制 |
| 显示与方向 | `.block()` / `.flex()` / `.grid_display()` / `.flex_row()` / `.flex_col()` / `.flex_row_reverse()` / `.flex_col_reverse()` | 切换布局算法与弹性主轴方向 |
| 换行与伸缩 | `.flex_nowrap()` / `.flex_wrap()` / `.flex_wrap_reverse()` / `.flex_1()` / `.flex_grow()` / `.grow(f64)` / `.shrink(f64)` / `.flex_auto()` / `.flex_none()` / `.flex_shrink_0()` / `.flex_basis(Length)` | 弹性行折叠与空间分配 |
| 交叉与主轴对齐 | `.items_{start,center,end,stretch}` / `.self_*` / `.justify_{start,center,end,between,around,evenly}` / `.content_{start,center,end,between,around,evenly,stretch}` / `.justify_items_*` / `.justify_self_*` | Flex 与 Grid 对齐控制 |
| 网格轨道 | `.grid_cols(u16)` / `.grid_rows(u16)` / `.grid_template_cols(iter)` / `.grid_template_rows(iter)` / `.col_track(GridTrack)` / `.row_track(GridTrack)` / `.grid_auto_cols(GridTrack)` / `.grid_auto_rows(GridTrack)` | 等分或混合轨道定义 |
| 网格放置与跨格 | `.grid_flow_{row,col,row_dense,col_dense}` / `.col_span(u16)` / `.row_span(u16)` / `.col_start(i16)` / `.col_end(i16)` / `.row_start(i16)` / `.row_end(i16)` / `.grid_col(i16, i16)` / `.grid_row(i16, i16)` | 网格自动放置流与线号/跨度定位 |

### 定位、状态、着色器与语义

| 类别 | 方法签名 | 说明 |
| --- | --- | --- |
| 定位与偏移 | `.relative()` / `.absolute()` / `.fixed()` / `.sticky()` / `.at(x, y)` / `.top(Length)` / `.right(Length)` / `.bottom(Length)` / `.left(Length)` / `.inset(Length)` | `.at(x, y)` 为 `.fixed().left(x).top(y)` 的简写；`.sticky()` 按偏移粘在 `scroll()` 边缘 |
| 可见、裁剪与层叠 | `.hidden()` / `.invisible()` / `.overflow_hidden()` / `.z_index(i32)` / `.scroll_x(f64)` / `.scroll_y(f64)` / `.scroll_p(f64)` / `.scroll_{px,py,pt,pr,pb,pl}(f64)` / `.pointer_events_none()` | `.hidden()` 为 `display: none`；`.z_index(0)` 显式建立层叠上下文；`.scroll_p` 为 `scroll()` 把元素滚动到可见处时空出的距离 |
| 交互伪状态 | `.hover(f)` / `.active(f)` / `.focus(f)` / `.focus_visible(f)` | `f: impl FnOnce(StateStyle) -> StateStyle`，增量配置绘制与变换。`active` 保留 `hover` 样式，`focus_visible` 保留 `focus` 样式 |
| 静态选中态 | `.checked(impl FnOnce(Paint) -> Paint)` | 编译期按 `checked` 状态合入复选/单选框绘制 |
| 状态过渡 | `.transition(prop, duration_ms, easing)` / `.transition_delayed(prop, duration_ms, easing, delay_ms)` | 单位为毫秒。负延迟从中途开始。同一属性以后一次调用为准。原生宿主通过 [`quaui::motion`](/docs/hosts#过渡与动画) 执行 |
| 动画 | `.animate(Animation)` / `.animate_none()` / `.animation_paused(bool)` | 来自 `Animatable`，可用于 `Element` 与 `StateStyle`，见[动画](#动画animatable) |
| 图层着色器 | `.shader(LayerShader)` | 附加 WGSL 后处理并自动设 `stacking_context = true` |
| 语义与无障碍 | `.role(s)` / `.label(s)` / `.pressed(bool)` / `.expanded(bool)` / `.selected(bool)` / `.level(u32)` / `.sort(Sort)` / `.row_count(u32)` / `.row_index(u32)` / `.pos_in_set(u32)` / `.set_size(u32)` / `.disabled(bool)` | 写入 `node.role` 与 `node.accessibility` |

### 表单属性与事件绑定

| 类别 | 方法签名 | 说明 |
| --- | --- | --- |
| 文本框属性 | `.placeholder(s)` / `.max_length(u32)` / `.read_only(bool)` | 仅作用于 `text_field` / `text_area` |
| 输入框类型 | `.input_type(InputType)` / `.password()` / `.number()` | 仅作用于 `text_field` |
| 密码显隐 | `.password_visible(bool)` | 为 `true` 时显示单行密码框的明文 |
| 文件选择器 | `.accept(types)` / `.multiple(bool)` / `.on_change(intent)` / `.on_cancel(intent)` | 设置筛选提示并绑定选择与取消动作 |
| 数字范围 | `.min(f64)` / `.max(f64)` / `.step(f64)` | `.number()` 输入框方向键的范围与步长，需在其后调用；`.step` 也作用于 `range` |
| 控件属性 | `.indeterminate(bool)` / `.name(group)` / `.for_id(target)` / `.part(name, id)` / `.loading(ImageLoading)` | 半选/不确定态、单选分组、标签关联、复合部件 ID 与图片加载策略 |
| 激活与变更 | `.on_click(intent)` / `.on_change(intent)` / `.on_submit(intent)` / `.on_commit(intent)` | 绑定命名动作或 `Intent` |
| 本地回调 | `.on_click_with(&mut actions, \|\| ...)` / `.on_change_with(&mut actions, \|&str\| ...)` / `.on_submit_with(&mut actions, \|&str\| ...)` / `.on_toggle_with(&mut actions, \|bool\| ...)` / `.on_number_with(&mut actions, \|f64\| ...)` | 在 `Actions` 表上注册闭包回调。`.on_change_with` 用于文本，选项控件用 `.on_change(actions.bind(...))` 并读取 `intent.selected_index()` |
| 底层输入事件 | `.on(Event, intent)` / `.on_with(&mut actions, Event, \|&Intent\| ...)` / `.on_key_down(intent)` / `.on_pointer_{down,up,move,enter,leave}(intent)` / `.on_scroll(intent)` / `.on_focus(intent)` / `.on_blur(intent)` | 绑定键盘、指针、滚动与焦点事件 |
| 滚轮、菜单与双击 | `.on_wheel(intent)` / `.on_context_menu(intent)` / `.on_double_click(intent)` | 见[事件](/docs/rust#键盘指针与滚动事件) |
| 拖放 | `.drag(Drag)` / `.on_drag_start(intent)` / `.on_drag(intent)` / `.on_drag_end(intent)` / `.on_drag_enter(intent)` / `.on_drag_leave(intent)` / `.on_drop(intent)` | `Drag::new()` 可接 `.data(s)` / `.axis_x()` / `.axis_y()` / `.size(f64)` / `.limits(range)`，见[拖放](/docs/rust#拖放) |
| 列宽调整 | `.on_resize(intent)` / `.resize(range)` / `.resize_handle(\|handle\| ...)` | 仅作用于 `table_cell` |
| 焦点控制 | `.auto_focus(bool)` / `.modal(bool)` | 首次显示时获得焦点；容器显示期间把焦点限制在内部。见[焦点与对话框](/docs/rust#焦点与对话框) |

## `Styled` 与 `Transformable`

`Styled` 同时实现于 `Element`、`StateStyle`、`Keyframe` 和 `Paint`（`UiSurfaceResolvedStyle`）；`Transformable` 实现于 `Element`、`StateStyle` 与 `Keyframe`。

### 背景、边框与阴影（`Styled`）

| 方法 | 参数 / 签名 | 说明 |
| --- | --- | --- |
| `.bg` / `.text_color` / `.opacity` | `bg(impl Into<String>)` / `text_color(...)` / `opacity(f32)` | 背景色、文字/表单标记前景色、`0.0..=1.0` 不透明度 |
| `.bg_image` / `.bg_gradient` | `bg_image(impl Into<UiSurfaceImageProjection>)` / `bg_gradient(UiSurfaceGradientProjection)` | 背景图或渐变（两者互斥设置） |
| `.bg_size` / `.bg_position` / `.bg_repeat` | `bg_size(ObjectFit)` / `bg_position(x, y)` / `bg_repeat(BackgroundRepeat)` | 背景图适配、归一化位置与平铺方式 |
| `.border_color` / `.border_{t,r,b,l}_color` | `impl Into<String>` | 四边统一或单边边框颜色 |
| `.border_solid` / `.border_dashed` / `.border_none` | `fn(self) -> Self` | 边框线型 |
| `.rounded` / `.rounded_{tl,tr,br,bl}` | `impl Into<f64>` | 统一或四角独立逻辑像素圆角 |
| `.border_image` | `UiSurfaceBorderImageProjection` | 九宫格边框图 |
| `.shadow` / `.shadow_spread` / `.shadow_inset` | `shadow(x, y, blur, color)` / `shadow_spread(f64)` / `shadow_inset()` | 盒阴影与扩展半径、内阴影 |
| `.text_shadow` | `text_shadow(x, y, blur, color)` | 文字阴影 |

### 排版与滤镜（`Styled`）

| 方法 | 参数 / 取值 | 说明 |
| --- | --- | --- |
| `.font_family` | `impl Into<FontFamilyProjection>` | 单字体名或字符串数组/向量回退列表 |
| `.font_weight` / `.font_{medium,semibold,bold}` | `u16` 或 `500` / `600` / `700` | 字重 |
| `.italic` / `.not_italic` | `fn(self) -> Self` | 斜体开关 |
| `.text_size` / `.text_{xs,sm,base,lg,xl,2xl,3xl}` | `f64` 或 `12` / `14` / `16` / `18` / `20` / `24` / `30` | 逻辑像素字号 |
| `.line_height` / `.letter_spacing` | `impl Into<f64>` | 逻辑像素行高与字距 |
| `.text_{left,center,right,justify}` | `fn(self) -> Self` | 水平对齐 |
| `.underline` / `.line_through` / `.no_underline` | `fn(self) -> Self` | 文本装饰线 |
| `.uppercase` / `.lowercase` / `.capitalize` / `.normal_case` | `fn(self) -> Self` | 英文大小写转换 |
| `.whitespace_{normal,nowrap,pre,pre_wrap,pre_line}` | `fn(self) -> Self` | 空白折叠与换行策略 |
| `.truncate` / `.text_ellipsis` / `.text_clip` | `fn(self) -> Self` | `.truncate()` 组合 `Ellipsis` 与 `Nowrap` |
| `.filter_none` / `.blur` / `.brightness` / `.saturate` / `.contrast` / `.grayscale` / `.sepia` / `.hue_rotate` / `.invert` | `blur` 钳制 `0..=256`，其余系数钳制 `0..=8`（`hue_rotate` 按 `360` 取模） | 多次调用依次追加，按调用顺序生效，最多八个 |
| `.backdrop_blur` | `backdrop_blur(impl Into<f64>)` | 背景毛玻璃模糊半径 |
| `.object_fit` / `.object_position` | `ObjectFit` / `(x, y)` | `Image` 与 `Video` 内容适配 |
| `.rotate` | `rotate(impl Into<f64>)` | 围绕变换原点顺时针旋转的角度，后代一同旋转（在 `Element` 上自动设 `stacking_context = true`） |

### 变换（`Transformable`）

| 方法 | 参数类型 | 说明 |
| --- | --- | --- |
| `.translate` | `translate(x: impl Into<Translate>, y: impl Into<Translate>)` | 接受逻辑像素数字或 `relative(f)` 自身比例 |
| `.scale` / `.scale_xy` | `scale(f64)` / `scale_xy(x: f64, y: f64)` | 围绕变换原点缩放盒子、文字与后代 |
| `.transform` | `transform(f: impl FnOnce(TransformList) -> TransformList)` | CSS `transform`：在上述属性之后，按调用顺序应用 `translate`、`rotate`、`scale`、`scale_xy`；在伪态中原样返回 `t` 即 `transform: none` |
| `.origin` | `origin(x: f64, y: f64)` | 归一化原点 `(0.0..=1.0, 0.0..=1.0)`，默认 `(0.5, 0.5)` |

### 动画（`Animatable`）

| 项 | 方法 | 说明 |
| --- | --- | --- |
| `keyframes(name) -> Keyframes` | `.from(f)` / `.at(percent, f)` / `.to(f)` | `f: impl FnOnce(Keyframe) -> Keyframe`。同一百分比的多次调用会合并。可廉价克隆和共享 |
| `Keyframe` | `Styled` 与 `Transformable` 的方法、`.easing(Easing)` | 支持颜色、透明度、圆角、阴影、滤镜、字距、定位与变换，忽略其他绘制样式 |
| `Animation::new(&keyframes, duration_ms)` | `.easing(Easing)` / `.delay(ms)` / `.repeat()` / `.times(n)` / `.reverse()` / `.alternate()` / `.alternate_reverse()` / `.fill(AnimationFill)` / `.paused(bool)` | 默认以 `Easing::Ease` 播放一次 |
| `Animatable` | `.animate(animation)` / `.animate_none()` / `.animation_paused(bool)` | `.animate` 追加到列表。状态中的列表会替换元素自身的列表，`.animation_paused` 则保留列表，只改变是否播放 |
| `Easing` | `Linear`、`Ease`、`EaseIn`、`EaseOut`、`EaseInOut`、`CubicBezier([x1, y1, x2, y2])`、`Steps(n, StepPosition)` | `StepPosition` 为 `End`、`Start`、`None` 或 `Both` |

## 意图与动作表（`quaui::intent` / `quaui::surface`）

```rust
pub struct KeyModifiers {
    pub shift: bool,
    pub ctrl: bool,
    pub alt: bool,
    pub meta: bool,
}

pub enum UiSurfaceEvent {
    KeyDown, PointerDown, PointerUp, PointerMove, PointerEnter, PointerLeave, Scroll,
    Focus, Blur,
    Wheel, ContextMenu, DoubleClick,
    DragStart, Drag, DragEnd, DragEnter, DragLeave, Drop,
}
```

| 符号 / 方法 | 签名 | 说明 |
| --- | --- | --- |
| `action` | `fn action(name: impl Into<String>) -> UiIntentProjection` | 创建 `event: "ui/intent"` 的命名动作 |
| `Intent::new` | `fn new(action: impl Into<String>) -> Self` | 等价 `action(name)` |
| `Intent::param` | `fn param(self, key: impl Into<String>, value: impl Into<Value>) -> Self` | 写入 JSON 标量参数 |
| `Intent::with_metadata` | `fn with_metadata(self, key: impl Into<String>, value: Value) -> Self` | 写入任意 `serde_json::Value` |
| `Intent::with_key` | `fn with_key(self, key: &str, code: &str, modifiers: KeyModifiers, repeat: bool) -> Self` | 宿主写入键盘事件元数据 |
| `Intent::with_pointer` | `fn with_pointer(self, x: f64, y: f64, button: u8) -> Self` | 宿主写入指针坐标与按键 |
| `Intent::with_stage_point` | `fn with_stage_point(self, x: f64, y: f64) -> Self` | 宿主写入舞台坐标 |
| `Intent::with_scroll` | `fn with_scroll(self, x: f64, y: f64) -> Self` | 宿主写入滚动偏移 |
| `Intent::with_focus_visible` | `fn with_focus_visible(self, visible: bool) -> Self` | 宿主写入焦点事件元数据，`Focus` 会自动写入 |
| `Intent::value` | `fn value(&self) -> Option<&str>` | 读取 `metadata["value"]` |
| `Intent::key` / `Intent::key_code` | `fn(&self) -> Option<&str>` | 读取 `metadata["key"]` / `metadata["code"]` |
| `Intent::modifiers` | `fn modifiers(&self) -> KeyModifiers` | 读取修饰键布尔标志 |
| `Intent::pointer` | `fn pointer(&self) -> Option<(f64, f64)>` | 读取 `(x, y)` |
| `Intent::stage_point` | `fn stage_point(&self) -> Option<(f64, f64)>` | 读取 `(stageX, stageY)` |
| `Intent::button` | `fn button(&self) -> Option<i64>` | 读取 `metadata["button"]`，键盘触发的右键菜单为 `-1` |
| `Intent::wheel_delta` / `Intent::drag_distance` | `fn(&self) -> Option<(f64, f64)>` | 读取 `(deltaX, deltaY)` / `(dx, dy)` |
| `Intent::drag_size` / `Intent::column` | `fn(&self) -> Option<f64>` / `fn(&self) -> Option<usize>` | 读取新尺寸，以及 `.on_resize` 的列号 |
| `Intent::drag_cancelled` | `fn drag_cancelled(&self) -> bool` | `on_drag_end` 是否因取消而结束 |
| `Intent::drag_source` / `Intent::drag_data` | `fn(&self) -> Option<&str>` | 放置目标收到的被拖动元素 ID 与 `Drag::data` |
| `Intent::scroll_offset` | `fn scroll_offset(&self) -> Option<(f64, f64)>` | 读取 `(scrollX, scrollY)` |
| `Intent::focus_visible` | `fn focus_visible(&self) -> Option<bool>` | 读取 `metadata["focusVisible"]` |
| `Actions::new` | `fn new() -> Self` | 创建动作回调表 |
| `Actions::bind` | `fn bind(&mut self, name: impl Into<String>, handler: impl FnMut(&Intent) + 'a) -> Intent` | 注册或覆盖回调并返回绑定意图 |
| `Actions::unbind` | `fn unbind(&mut self, name: &str) -> bool` | 释放已注册回调 |
| `Actions::dispatch` | `fn dispatch(&mut self, intent: &Intent) -> bool` | 分发 `ui/intent`，命中执行一次并返回 `true` |

## 界面树查询（`quaui::query` / `Surface`）

| 方法 / 类型 | 签名 | 说明 |
| --- | --- | --- |
| `Surface::paint` | `fn paint(&self, host: &mut impl NativePaintHost)` | 从舞台原点 `(0, 0)` 遍历并绘制 |
| `Surface::node` | `fn node(&self, id: &str) -> Option<&UiSurfaceNodeProjection>` | 文档顺序查找首个匹配节点 |
| `Surface::rect` | `fn rect(&self, id: &str) -> Option<UiSurfaceNodeRect>` | 布局边框盒（不受滚动偏移影响） |
| `Surface::client_rect` | `fn client_rect(&self, id: &str) -> Option<UiSurfaceNodeRect>` | 扣除祖先 `Scroll` 偏移后的舞台坐标盒 |
| `Surface::set_scroll_offset` | `fn set_scroll_offset(&mut self, id: &str, x: f64, y: f64) -> bool` | 同步 `Scroll` 节点的本地偏移，供后续查询使用 |
| `Surface::scroll_metrics` | `fn scroll_metrics(&self, id: &str) -> Option<ScrollMetrics>` | 返回 `scroll_x`、`scroll_y`、`viewport`、`content_width`、`content_height`、`max_scroll_x`、`max_scroll_y` |
| `ScrollMetrics::of` | `fn of(node: &UiSurfaceNodeProjection) -> Option<Self>` | 直接从已有 `Scroll` 节点计算滚动指标 |
| `Surface::scroll_into_view` | `fn scroll_into_view(&self, scroll: &str, target: &str, how: ScrollAlign) -> Option<(f64, f64)>` | 计算钳制后的目标偏移；`ScrollAlign` 支持 `Nearest`、`Start`、`Center`、`End` |
| `Surface::scroll_at` | `fn scroll_at(&self, x: f64, y: f64) -> Option<&UiSurfaceNodeProjection>` | 舞台坐标处最上层的 `scroll()`，用于滚轮与拖动；绘制在它上方的盒子不会遮住它 |
| `Surface::local_point` | `fn local_point(&self, id: &str, x: f64, y: f64) -> Option<(f64, f64)>` | 舞台坐标落在节点内的位置，为应用所有变换之前的逻辑像素 |
| `scrolled_view` | `fn scrolled_view(node: &UiSurfaceNodeProjection) -> UiSurfaceNodeRect` | `Scroll` 在内边距以内显示的那部分内容，即粘性节点的 `view` |
| `sticky_shift` | `fn sticky_shift(node: &UiSurfaceNodeProjection, view: Option<UiSurfaceNodeRect>) -> (f64, f64)` | 粘性节点相对 `bounds` 的位移。`view` 为视口的 `scrolled_view` |
| `Surface::node_at` | `fn node_at(&self, x: f64, y: f64) -> Option<&UiSurfaceNodeProjection>` | 按层叠顺序与裁剪规则返回点 `(x, y)` 命中的最顶层可见节点 |
| `Surface::pointer_target` | `fn pointer_target(&self, x: f64, y: f64, skip: impl Fn(&str) -> bool) -> Option<&UiSurfaceNodeProjection>` | 点 `(x, y)` 处接收指针输入的最顶层节点，排除 `skip` 接受的节点 |
| `Surface::layout_changes` | `fn layout_changes(&self, previous: &Surface) -> Vec<LayoutChange>` | 返回 `Added`、`Removed`、`Resized`、`Moved` 变化列表 |

## 焦点会话（`quaui::focus`）

自行管理焦点的宿主用 `Focus::new()` 创建会话，接入方式见[焦点](/docs/hosts#焦点)。会移动焦点的方法返回 `Vec<NodeIntent>`。在同次提交的生命周期意图之后，按返回顺序派发 `on_blur` 和 `on_focus` 意图。

最前面的可见模态容器限定焦点范围。同一界面按绘制顺序决定前后。会话分别记住页面和各层模态容器的焦点。恢复到某一层时，如果宿主仍持有焦点，且原控件持续可见、可聚焦、ID 和类型未变，会恢复到原控件。新显示且可聚焦的 `auto_focus` 控件优先。

| 方法 | 签名 | 说明 |
| --- | --- | --- |
| `commit` | `fn commit(&mut self, surface: &Surface) -> Vec<NodeIntent>` | 接收新界面：按节点 ID 延续焦点，打开或关闭模态容器，应用 `auto_focus` |
| `commit_all` | `fn commit_all(&mut self, surfaces: impl IntoIterator<Item = (impl AsRef<str>, &Node)>) -> Vec<NodeIntent>` | 按层叠顺序接收同时显示的多个界面，每个前缀会加在该界面的节点 ID 之前 |
| `focus` | `fn focus(&mut self, id: Option<&str>) -> Vec<NodeIntent>` | 聚焦指定节点。`None` 将焦点交给当前模态容器，无模态容器时清除焦点 |
| `press` | `fn press(&mut self, id: Option<&str>) -> Vec<NodeIntent>` | 从按下位置向上查找可聚焦节点。按下标签时优先聚焦其关联的可用控件，包括只读文本框 |
| `step` / `step_through` | `fn step(&mut self, step: Step) -> Vec<NodeIntent>` / `fn step_through(&mut self, step: Step, accept: impl Fn(&str) -> bool) -> Vec<NodeIntent>` | 用 `Step::Next`（Tab）或 `Step::Previous`（Shift+Tab）在当前范围内循环，`accept` 可排除部分停靠点 |
| `focusable` | `fn focusable(&self) -> impl Iterator<Item = &str>` | 当前可获得焦点的全部节点，供手柄导航使用 |
| `order` | `fn order(&self, accept: impl Fn(&str) -> bool) -> Vec<&str>` | Tab 停靠点。同名单选组只保留可达的选中项，否则取首个可达项 |
| `set_keyboard` | `fn set_keyboard(&mut self, keyboard: bool)` | 记录最近一次输入是否来自键盘或手柄，决定 `focus_visible` |
| `key_binding` | `fn key_binding(&self) -> Option<(&str, &Intent)>` | 从 `holder()` 向上查找最近的 `on_key_down` 绑定，查到当前模态容器自身为止 |
| `dismiss` | `fn dismiss(&self) -> Option<(&str, &Intent)>` | 焦点在当前模态容器或其内部，且 `key_binding()` 为 `None` 时，取该容器最后一个可见、可用且绑定了意图的 `Backdrop` 直接子节点。返回该节点的 ID 和意图，无匹配时返回 `None` |
| `release` | `fn release(&mut self) -> Vec<NodeIntent>` | 焦点移到了这些界面之外 |
| `current` / `scope` / `holder` | `fn(&self) -> Option<&str>` | 获得焦点的节点；打开的模态容器；接收按键的节点（模态容器内无焦点时为容器自身） |
| `focus_visible` | `fn focus_visible(&self) -> bool` | `current` 是否匹配 `:focus-visible` |

`NodeIntent` 的公开字段为 `id: String` 与 `intent: Intent`。先让输入法、拖动或展开的下拉列表处理 Escape。如果按键仍未被消费，宿主可调用 `dismiss()` 并派发一次返回的意图。查询本身不会关闭弹层。

## 指针会话（`quaui::pointer`）

`Pointer` 为自绘宿主识别双击、右键菜单、长按与拖动，接入方式见[滚轮、菜单与拖动](/docs/hosts#滚轮菜单与拖动)。`host` 可以是 `&Surface`、`(prefix, &Surface)` 的切片，或自行实现的 `PointerHost`。

| 方法 | 签名 | 说明 |
| --- | --- | --- |
| `commit` / `commit_all` | `fn commit(&mut self, surface: &Surface)` | 与 `Focus` 相同，接收新界面。拖动按节点 ID 延续 |
| `press` / `move_to` / `release` | `fn press(&mut self, host, input: PointerInput) -> Vec<NodeIntent>` | `PointerInput::new(x, y, time)`，可接 `.button(u8)` 或 `.touch(id)`；时间以毫秒计 |
| `claimed` | `fn claimed(&self, pointer: u64) -> bool` | 按下已成为拖动或菜单，松开时不算点击 |
| `cancel` | `fn cancel(&mut self, host) -> Vec<NodeIntent>` | 结束拖动而不放置 |
| `deadline` / `tick` | `fn deadline(&self) -> Option<f64>` / `fn tick(&mut self, host, time: f64) -> Vec<NodeIntent>` | 应在何时调用 `tick` 以处理长按 |
| `captures` | `fn captures(&self, delta_x: f64, delta_y: f64) -> bool` | 手指朝该方向移动时是否拖动而非滚动 |
| `wheel` | `fn wheel(&self, host, input: WheelInput) -> WheelOutcome` | 要移动的 `scroll`，或 `.on_wheel` 的 `intents` |
| `key` | `fn key(&mut self, host, focused: Option<&str>, key: &str, modifiers: KeyModifiers) -> Option<Vec<NodeIntent>>` | 处理 Escape、菜单键与改变尺寸的按键；未使用按键时返回 `None` |
| `cursor` | `fn cursor(&self, host, x: f64, y: f64) -> Cursor` | 舞台坐标处设置的指针形状 |
| `dragging` | `fn dragging(&self) -> Option<&str>` | 正在拖动的节点 |

## 文字测量（`quaui::text`）

```rust
pub struct TextSize {
    pub width: f64,
    pub height: f64,
}

pub trait TextMeasure {
    fn measure(&mut self, text: &str, style: &Paint, max_width: Option<f64>) -> TextSize;
    fn baseline(&mut self, style: &Paint, line_height: f64) -> f64 { /* 0.8 em above */ }
    fn measure_runs(&mut self, runs: &[UiSurfaceTextRunProjection], style: &Paint, max_width: Option<f64>) -> TextSize { /* layout(..).size */ }
}
```

| 符号 | 定义 / 签名 | 说明 |
| --- | --- | --- |
| `DEFAULT_FONT_SIZE` | `pub const DEFAULT_FONT_SIZE: f64 = 24.0` | 未指定字号时的默认逻辑像素字号 |
| `NORMAL_LINE_HEIGHT` | `pub const NORMAL_LINE_HEIGHT: f64 = 1.2` | `line-height: normal` 相对字号的倍率 |
| `TextMeasure` | 已为 `FnMut(&str, &Paint, Option<f64>) -> TextSize` 自动实现 | 自定义字体测量接口，结果在布局前对齐到 `1/64` 逻辑像素 |
| `EstimatedText` | `pub struct EstimatedText;` | 默认字体无关估算器（与 TSX `estimateTextSize` 一致） |
| `estimate` | `pub fn estimate(text: &str, style: &Paint, max_width: Option<f64>) -> TextSize` | `EstimatedText` 背后的纯函数 |
| `node.text_layout` / `text_layout_in` | `fn text_layout(&self, measure: &mut impl TextMeasure) -> Option<TextLayout>` | 带 `runs` 节点的各行片段，坐标与节点 `bounds` 一致；后者接受实际绘制的样式与边界 |
| `layout` | `pub fn layout(runs: &[UiSurfaceTextRunProjection], style: &Paint, width: Option<f64>, measure: &mut impl TextMeasure) -> TextLayout` | 不经节点直接为片段断行 |
| `TextLayout` / `TextFragment` | `size`、`fragments` 与 `run_at(x, y)` / `run`、`text`、`x`、`width`、`top`、`height`、`baseline` | 每个片段在各行上的部分 |
| `run.painted_style` | `fn painted_style(&self, text: &Paint, state: Option<UiSurfacePseudoStateProjection>) -> Paint` | 绘制片段所用的样式 |
| `surface.run` | `fn run(&self, id: &str) -> Option<(&Node, &UiSurfaceTextRunProjection)>` | 查找链接或具名片段及其所在文本 |

## 原生渲染与着色器管线

### `quaui::renderer`

```rust
pub trait NativePaintHost {
    type Clip;
    type Mark;

    fn viewport(&self) -> Option<UiSurfaceNodeRect> { None }
    fn accepts(&self, _node: &UiSurfaceNodeProjection, _offset: Offset) -> bool { true }
    fn clip(&self, bounds: UiSurfaceNodeRect) -> Self::Clip;
    fn motion(&self) -> Option<(&quaui::motion::Motion, f64)> { None }
    fn painted_box(&self, node: &UiSurfaceNodeProjection) -> PaintedBox {
        self.motion().map_or_else(|| PaintedBox::of(node), |(motion, now)| {
            motion.frame(node, now).painted_box()
        })
    }
    fn paint(&mut self, entry: &PaintNode<'_, Self::Clip>) -> Self::Mark;
    fn finish(&mut self, _entry: &PaintNode<'_, Self::Clip>, _mark: Self::Mark) {}
}
```

| 符号 | 签名 / 字段 | 说明 |
| --- | --- | --- |
| `Offset` | `struct Offset { pub x: f64, pub y: f64, pub scale: UiSurfaceScaleProjection }`、`Offset::new(x, y)` | 布局坐标系在舞台上的位置。`rect(rect)` 把矩形映射到舞台，`local(x, y)` 把舞台坐标映射回来 |
| `PaintedBox` | `struct PaintedBox { pub bounds, pub scale }`、`new(bounds, style)`、`of(node)` | 当前要绘制的盒子与缩放。节点处于悬停或过渡中时，由 `NativePaintHost::painted_box` 返回 |
| `PaintNode<'a, C>` | `node`、`image`、`offset`、`painted: PaintedBox`、`span: PaintSpan`、`clips: &'a [C]`、`provenance` | 传给 `NativePaintHost::paint` / `finish`；提供 `paints_box()`、舞台矩形 `bounds()`、用于 `style.magnified(...)` 的 `magnification()`，以及用于 `padding_box()` / `content_box()` 的 `content_offset()` |
| `paint_surface` | `fn paint_surface<H: NativePaintHost>(root: &Node, offset: Offset, host: &mut H)` | 带起始偏移遍历整棵树（每次调用重新计算层叠顺序） |
| `NativePaintHost::motion` | `fn motion(&self) -> Option<(&Motion, f64)>` | 返回当前动画状态与毫秒时钟，供绘制几何和层叠排序共同使用 |
| `batch_draws` | `fn batch_draws<K: Eq, T>(commands: impl IntoIterator<Item = (K, Ink, T)>) -> Vec<(K, Vec<T>)>` | 将按绘制顺序提供的图元合批，保留重叠区域的先后顺序 |
| `PreparedSurface` | `new`、`with_ink`、`surface`、`into_surface`、`scroll_offset`、`set_scroll_offset`、`canvas`、`canvas_revision`、`set_canvas`、`update_canvas`、`canvas_hit_test`、`shaders`、`set_shaders`、`update_shader`、`paint`、`paint_visible` | 预处理层叠序号与子树边界 `Ink`，支持滚动、画布与着色器免重排原地更新 |
| `Ink` / `default_ink` | `struct Ink { left, top, right, bottom }`、常量 `EMPTY` / `UNBOUNDED` / `INK_MARGIN = 4.0` | 方法：`rect`、`union`、`intersect`、`overlaps`、`outset` |

### `quaui::paint`、`quaui::stacking` 与 `quaui::shader_pipeline`

```rust
pub enum Indicator {
    Check { points: [(f64, f64); 3], stroke_width: f64 },
    Dash(UiSurfaceNodeRect),
    Dot(UiSurfaceNodeRect),
    Fill { rect: UiSurfaceNodeRect, radius: f64 },
}

pub enum ShaderKind {
    Layer,
    LayerWithRoundedClips(u32),
    LayerWithData,
    LayerWithDataAndRoundedClips(u32),
    Transition,
}
```

| 模块 | 公开符号 | 说明 |
| --- | --- | --- |
| `quaui::paint` | `indicator(node, bounds, style) -> Option<Indicator>` | 计算复选框、单选框与进度条标记在舞台坐标下的几何 |
| `quaui::paint` | `media_box(node, intrinsic_w, intrinsic_h, background) -> MediaBox` | 按 CSS `object-fit`/`object-position` 与背景规则计算位图及 SVG 的裁剪与绘制区域（与 TS `sceneMediaBox` 对等）。`MediaBox` 包含 `clip`、`rect`、`repeat_x`、`repeat_y` 与 `tiled_rect()` |
| `quaui::paint` | `resolve_filter(style) -> Vec<FilterStep>`、`FilterStep::{Blur, Color}`、`MAX_FILTER_FUNCTIONS` | 按顺序给出 CSS 滤镜对应的模糊与颜色矩阵（与 TS `nativeUiFilterSteps` 对等） |
| `quaui::paint` | `CHECK_MARK_POINTS`、`MARK_STROKE`、`MAX_NATIVE_UI_STYLE_LOGICAL_VALUE` | 标记比例常量与安全逻辑值上限（`1_000_000.0`） |
| `quaui::paint` | `is_safe_native_ui_style_logical_value`、`resolve_border_radius`、`resolve_corner_radii`、`resolve_rotate_deg`、`resolve_border_width`、`resolve_font_size`、`resolve_letter_spacing`、`resolve_line_height`、`resolve_positive_number` | 过滤非有限或越界值的样式数值解析器 |
| `quaui`（根模块） | `is_svg_asset_name(asset_name)`、`UiSurfaceImageProjection::is_svg(&self)` | 识别 `.svg` / `.svgz` 矢量图片引用（忽略 `?query`/`#fragment`） |
| `quaui::paint` | `parse_color(value) -> Option<[f64; 4]>`、`format_color(rgba)` | 解析已解析样式中出现的所有颜色写法，返回非预乘 sRGB |
| `quaui::motion` | `Motion::{new, update, update_root, frame, running, is_active, in_transition, at_rest, reset}`、`Frame`、`Interaction`、`interaction_state(node, on)`、`ease(easing, x)` | 按宿主时钟执行过渡与动画，并选出要绘制的伪状态 |
| `quaui::controls` | `RangeDrag::{new, move_to, end, position}`、`SelectPopup::{toggle, commit, key, highlight, choose, close, layout, id, highlighted}`、`SelectKey`、`SelectPopupLayout`、`field_number(text)` | 供自绘宿主处理滑块拖动与下拉列表 |
| `quaui::controls` | `Control::{range_position, range_fraction, range_at, range_key, range_intent, range_key_intents}`、`Control::{is_editable, field_text, accepted_text, insert_text, delete_text, step_number}` | `UiSurfaceControlProjection` 上处理滑块取值与文本输入的方法 |
| `quaui::stacking` | `PaintSpan { pub start: usize, pub last: usize }`、`PaintOrder::new(root)`、`span(&self, id)` | 全树 CSS 层叠排序与子树区间 |
| `quaui::canvas` | `CanvasTransform`、`flatten_path`、`canvas_bounds`、`hit_test`、`hit_test_local`、`normalized_arc_sweep_deg` | 纯数学 2D 矢量几何、曲线细分、包围盒与命中测试（零图形库依赖） |
| `quaui::shader_pipeline` | `compile`、`build_wgsl_source`、`bind_group_layout_entries`、`create_bind_group_layout`、`pack_data_buffer_bytes`、`LayerShader`（位于根模块） | 需启用 `wgpu` feature（对齐 `wgpu 30`）；编译离屏图层（含可选 `quaData` 存储缓冲）或转场 WGSL 管线 |
| `quaui_vector`（`vector/` 可选 crate） | `VectorRenderer`、`ParsedSvg`、`SvgRenderRequest`、`VectorCacheConfig`、`VectorFrameStats`、`is_svg_asset`、`append_canvas_to_scene` | 基于 `wgpu 30` + `vello 0.12` / `vello_svg 0.12` 的 GPU SVG 与 `Canvas` 统一矢量渲染及 L1/L2/L3 分级缓存 |
