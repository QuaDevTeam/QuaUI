---
title: "Rust 与 TSX 对照"
description: "Rust quaui::prelude 构建器与 TSX / QSS 组件及样式修饰符的逐项语法对照表。"
order: 7
image: "/brand/quaui.png"
---

QuaUI 的两条编写路径编译到同一套 `UiSurface` 契约，同一组件或样式属性在 Rust 与 TSX 下会产生相同的布局盒与绘制指令。下表按类别列出常用对照写法；需要查看单语言完整参数签名的读者可分别查阅 [Rust API 参考](/docs/api/rust)、[TSX API 参考](/docs/api/tsx) 与 [QSS 参考](/docs/api/qss)。

所有 Rust 构建器、单位函数与 `Styled` trait 修饰符均从 `quaui::prelude::*` 重导出。

## 元素与表单控件

### 容器与文本

| 语义 | Rust (`quaui::prelude`) | TSX |
| --- | --- | --- |
| 块级容器 | `panel()` | `<Panel>` / `<Box>` |
| 横向弹性行 | `row()` | `<Row>` |
| 纵向弹性列 | `column()` | `<Column>` |
| 叠放层容器 | `stack()` | `<Stack>` |
| 禁用遮罩关闭或富文本链接 | `backdrop().disabled(true)` / `rich_text(s).disabled(true)` | `<Backdrop disabled />` / `<RichText disabled>…</RichText>` |
| 模态对话框 | `dialog(id, (w, h), (320, 180), "close")` | `<Dialog id={id} stage={stage} width={320} height={180} onDismiss="close" />` |
| 锚点弹窗 | `popup(id, (w, h), anchor, (200, 120), "close")` | `<Popup id={id} stage={stage} anchor={anchor} width={200} height={120} onDismiss="close" />` |
| 边缘抽屉 | `drawer(id, (w, h), DrawerSide::Right, 280, "close")` | `<Drawer id={id} stage={stage} side="right" size={280} onDismiss="close" />` |
| 面板与遮罩 | `.panel(…)` / `.backdrop(…)` | `class` / `style` / `backdropStyle` |
| 弹层层级 | `.into_element().z_index(3)` | `zIndex={3}` |
| 网格容器 | `grid()` | `<Grid>` |
| 滚动容器 | `scroll()` | `<Scroll>` |
| 列对齐的表格 | `table()` | `<Table>` |
| 表格行、表头行 | `table_row()` / `table_row().header()` | `<TableRow>` / `<TableRow header>` |
| 单元格 | `table_cell("Size")` / `table_cell(element)` | `<TableCell>Size</TableCell>` |
| 伸缩占位 | `spacer()` | `<Spacer>` |
| 文本 | `text("内容")` | `<Text>内容</Text>` |
| 句内混排样式 | `text("已保存 ").span(span("3 个文件").font_bold())` | `<Text>已保存 <Span style={{ fontWeight: 700 }}>3 个文件</Span></Text>` |
| 句内链接 | `span("桌面").on_click("open")` | `<Span onClick="open">桌面</Span>` |
| 按钮 | `button("保存")` | `<Button>保存</Button>` |

### 表单与媒体

| 语义 | Rust (`quaui::prelude`) | TSX |
| --- | --- | --- |
| 复选框 | `checkbox(checked)` | `<Checkbox checked={checked} />` |
| 单选框 | `radio(checked).name("group")` | `<Radio checked={checked} name="group" />` |
| 单行输入框 | `text_field(value)` | `<TextField value={value} />` |
| 密码输入框 | `text_field(value).password()` | `<TextField type="password" value={value} />` |
| 数字输入框 | `text_field(value).number().min(0).max(9).step(1)` | `<TextField type="number" min={0} max={9} step={1} value={value} />` |
| 键盘类型 | `.input_type(InputType::Email)` | `type="email"`（另有 `search`、`tel`、`url`） |
| 只读输入框 | `text_field(value).read_only(true)` | `<TextField readOnly value={value} />` |
| 多行输入框 | `text_area(value)` | `<TextArea value={value} />` |
| 进度条 | `progress(0.6, 1.0)` | `<Progress value={0.6} />` |
| 滑块 | `range(value, 0..=100).step(5).on_change("volume").on_commit("save")` | `<Slider value={value} min={0} max={100} step={5} onChange="volume" onCommit="save" />` |
| 分档滑块 | `slider(index, options)` | `<Slider selectedIndex={index} options={options} />` |
| 开关 | `switch(index, [off, on])` | `<Switch selectedIndex={index} options={[off, on]} />` |
| 下拉选择 | `select(index, options)` | `<Select selectedIndex={index} options={options} />` |
| 标签 | `label("标题").for_id("field")` | `<Label for="field">标题</Label>` |
| 图片 | `image("cover.png")` | `<Image src="cover.png" />` / `<img>` |
| 视频 | `video(media)` | `<Video src="clip.mp4" />` / `<video>` |
| 音频 | `audio(media)` | `<Audio src="voice.wav" />` / `<audio>` |
| 2D 矢量画布 | `canvas().draw(\|c\| ...)` / `.view_box(...)` | `<Canvas draw={c => ...} viewBox={...} />` |
| 嵌入槽位 | `embed().embed_type(...).embed_src(...)` | `<Embed type="..." src="..." />` |

表单控件默认采用无外观模式，不依赖宿主的原生控件皮肤；应用负责托管值，宿主从共享几何函数绘制指示器标记，详细交互契约见 [宿主接入](/docs/hosts)。

## 布局与几何

### 长度单位与轨道尺度

| 语义 | Rust | TSX / QSS |
| --- | --- | --- |
| 逻辑像素 | `120` 或 `px(120.0)` | `120` 或 `'120px'` |
| 百分比 | `relative(0.5)` | `'50%'` |
| 自动尺度 | `auto()` | `'auto'` |
| 网格弹性份数 | `fr(1.0)` | `'1fr'` |
| 轨道范围 | `minmax(min, max)` | `'minmax(min, max)'` |
| 内容最小尺度 | `min_content()` | `'min-content'` |
| 内容最大尺度 | `max_content()` | `'max-content'` |

### 盒模型、间距与弹性流

| 属性 | Rust | TSX / QSS |
| --- | --- | --- |
| 宽高 | `.w(v)` / `.h(v)` / `.size(w, h)` | `width` / `height` |
| 最小/最大宽高 | `.min_w(v)` / `.min_h(v)` / `.max_w(v)` / `.max_h(v)` | `minWidth` / `minHeight` / `maxWidth` / `maxHeight` |
| 内边距 | `.p(v)` / `.px(v)` / `.py(v)` / `.pt/pr/pb/pl(v)` | `padding` / `paddingTop/Right/Bottom/Left` |
| 外边距 | `.m(v)` / `.mx(v)` / `.my(v)` / `.mt/mr/mb/ml(v)` | `margin` / `marginTop/Right/Bottom/Left` |
| 方向与换行 | `.flex_row()` / `.flex_col()` / `.flex_wrap()` / `.flex_nowrap()` | `flexDirection` / `flexWrap` |
| 间距与对齐 | `.gap(v)` / `.items_center()` / `.justify_between()` / `.self_center()` | `gap` / `alignItems` / `justifyContent` / `alignSelf` |
| 弹性伸缩 | `.flex_1()` / `.grow(f)` / `.shrink(f)` / `.flex_basis(v)` | `flexGrow` / `flexShrink` / `flexBasis` |

### Grid 网格模板与元素定位

| 能力 | Rust | TSX / QSS |
| --- | --- | --- |
| 等宽列/行数量 | `.grid_cols(n)` / `.grid_rows(n)` | `columns={n}` / `rows={n}` |
| 完整轨道序列 | `.grid_template_cols(tracks)` / `.grid_template_rows(tracks)` | `gridTemplateColumns` / `gridTemplateRows` |
| 逐条追加轨道 | `.col_track(t)` / `.row_track(t)` | `gridTemplateColumns` / `gridTemplateRows` |
| 隐式自动轨道 | `.grid_auto_cols(t)` / `.grid_auto_rows(t)` | `gridAutoColumns` / `gridAutoRows` |
| 自动放置流向 | `.grid_flow_row()` / `.grid_flow_col()` / `.grid_flow_row_dense()` / `.grid_flow_col_dense()` | `gridAutoFlow` (`'row'` / `'column'` / `'row dense'` / `'column dense'`) |
| 跨格数量 | `.col_span(n)` / `.row_span(n)` | `gridColumn: 'span 2'` / `gridRow: 'span 2'` |
| 显式起止网格线 | `.col_start(n)` / `.col_end(n)` / `.row_start(n)` / `.row_end(n)` | `gridColumnStart` / `gridColumnEnd` / `gridRowStart` / `gridRowEnd` |
| 简写网格区间 | `.grid_col(start, end)` / `.grid_row(start, end)` | `gridColumn` / `gridRow` |
| 表格列 | `table().grid_template_cols(tracks)` / `.grid_cols(n)` | `<Table columns="minmax(160px, 1fr) 90px">` / `columns={n}` |
| 可调整的列宽 | `table_cell(...).on_resize("name").resize(80..=400).resize_handle(style)` | `<TableCell onResize="name" resize={{ min: 80, max: 400 }}>` / `.resize-handle` |
| 跨列单元格 | `table_cell(...).col_span(n)` | `<TableCell colSpan={n}>` |

### 坐标定位、层级与裁剪

| 属性 | Rust | TSX / QSS |
| --- | --- | --- |
| 舞台绝对定位 | `.at(x, y)` / `.fixed()` | `x={x}` `y={y}` / `position: 'fixed'` |
| 相对定位与偏移 | `.relative()` / `.top(v)` / `.right(v)` / `.bottom(v)` / `.left(v)` | `position: 'relative'` / `top` / `right` / `bottom` / `left` |
| 粘性定位 | `.sticky().top(0)` | `position: 'sticky'` / `top` |
| 层叠优先级 | `.z_index(n)` | `zIndex` |
| 滚动内边距 | `.scroll_p(n)` / `.scroll_{px,py,pt,pr,pb,pl}(n)` | `scrollPadding` / `scrollPaddingTop` |
| 指针形状 | `.cursor(Cursor::Grab)` / `.cursor_pointer()` | `cursor: 'grab'` |
| 溢出与裁剪 | `.overflow_hidden()` / `scroll()` | `overflow: 'hidden' \| 'clip'` / `<Scroll>` |

## 绘制、伪态与媒体

| 能力 | Rust | TSX / QSS |
| --- | --- | --- |
| 背景色与渐变 | `.bg(color)` / `.bg_gradient(g)` | `backgroundColor` / `backgroundImage: 'linear-gradient(...)'` |
| 边框与圆角 | `.border(w)` / `.border_color(c)` / `.rounded(r)` | `borderWidth` / `borderColor` / `borderRadius` |
| 字体与排版 | `.text_color(c)` / `.text_size(px)` / `.font_weight(w)` / `.font_family(f)` / `.line_height(v)` / `.text_left()` / `.text_center()` / `.text_right()` / `.text_justify()` / `.truncate()` | `color` / `fontSize` / `fontWeight` / `fontFamily` / `lineHeight` / `textAlign` / `textOverflow` |
| 透明度与阴影 | `.opacity(f)` / `.shadow(...)` | `opacity` / `boxShadow` |
| 几何变换 | `.translate(x, y)` / `.scale(s)` / `.scale_xy(x, y)` / `.rotate(deg)` / `.transform(f)` / `.origin(x, y)` | `translate` / `scale` / `rotate` / `transform` / `transformOrigin` |
| 按顺序生效的滤镜 | `.grayscale(1).sepia(1).blur(2)` | `filter: 'grayscale(1) sepia(1) blur(2px)'` |
| 背景图片 | `.bg_image(asset)`，配合 `.bg_size` / `.bg_position` / `.bg_repeat` | `backgroundImage: 'asset(...)'`，配合 `backgroundSize` / `backgroundPosition` / `backgroundRepeat` |
| WGSL 图层着色器 | `.shader(LayerShader::new(wgsl).with_data(...))` | `shaders={[{ wgsl, progress, params, data }]}` |
| 交互伪态 | `.hover(...)` / `.active(...)` / `.focus(...)` / `.focus_visible(...)` / `.checked(...)` / `.when(disabled, ...)` | `:hover` / `:active` / `:focus` / `:focus-visible` / `:checked` / `:disabled` |
| 过渡 | `.transition(prop, ms, easing)` / `.transition_delayed(prop, ms, easing, delay)` | `transition: 'opacity 120ms ease-out'` |
| 自绘宿主的过渡引擎 | `quaui::motion::Motion` | `SurfaceMotion` (`@quajs/quaui/runtime`) |
| 可反向的页面淡入淡出，时间单位为毫秒 | `quaui::page::{PageTransition, PageTransitionSpec}` | `@quajs/quaui/runtime` 的 `PageTransition`、`PageTransitionSpec` 和 DOM 表面的 `setPageOpacity(value)` |
| 复用样式组 | `class(\|e\| ...)` + `.class(&style)` | `class` 与 QSS 类选择器 |
| 媒体适配与懒加载 | `.object_fit(fit)` / `.object_position(x, y)` / `.loading(ImageLoading::Lazy)` | `objectFit` / `objectPosition` / `loading="lazy"` |

## 交互与查询

| 能力 | Rust | TSX / TypeScript |
| --- | --- | --- |
| 点击动作 | `.on_click("name")` / `.on_click_with(&mut actions, cb)` | `onClick="name"` |
| 组件挂载、更新、卸载 | `.on_mount(...)` / `.on_update(...)` / `.on_unmount(...)` | `onMount` / `onUpdate` / `onUnmount` |
| 输入变更与提交 | `.on_change("name")` / `.on_submit("name")` | `onChange="name"` / `onSubmit="name"` |
| 焦点事件 | `.on_focus("name")` / `.on_blur("name")` | `onFocus` / `onBlur` |
| 默认 Escape 意图 | `focus.dismiss()` → `Option<(&str, &Intent)>` | `focus.dismiss()` → `SurfaceNodeIntent` 或 `undefined` |
| 焦点控制 | `.auto_focus(b)` / `.modal(b)` | `autoFocus` / `modal` |
| 滚动与输入事件 | `.on_scroll("name")` / `.on_key_down(...)` / `.on_pointer_{down,up,move,enter,leave}(...)` | `onScroll` / `onKeyDown` / `onPointer{Down,Up,Move,Enter,Leave}` |
| 标识与初始滚动 | `.id(id)` / `.role(s)` / `.label(s)` / `.pressed(b)` / `.disabled(b)` / `.scroll_x(x).scroll_y(y)` | `id` / `role` / `ariaLabel` / `ariaPressed` / `disabled` / `scrollX` / `scrollY` |
| 无障碍状态 | `.expanded(b)` / `.selected(b)` / `.level(n)` | `ariaExpanded` / `ariaSelected` / `ariaLevel` |
| 表格语义 | `.sort(Sort::Ascending)` / `.row_count(n)` / `.row_index(n)` | `ariaSort="ascending"` / `ariaRowCount` / `ariaRowIndex` |
| 滚轮、右键菜单与双击 | `.on_wheel("name")` / `.on_context_menu("name")` / `.on_double_click("name")` | `onWheel` / `onContextMenu` / `onDoubleClick` |
| 拖动 | `.drag(Drag::new().data("3").axis_x())` / `.on_drag_start(...)` / `.on_drag(...)` / `.on_drag_end(...)` | `drag={{ data: '3', axis: 'x' }}` / `onDragStart` / `onDrag` / `onDragEnd` |
| 放置目标 | `.on_drop("name")` / `.on_drag_enter(...)` / `.on_drag_leave(...)` | `onDrop` / `onDragEnter` / `onDragLeave` |
| 分隔条 | `.drag(Drag::new().size(240).limits(160..=480))` | `drag={{ size: { value: 240, min: 160, max: 480 } }}` |
| 原生与场景图宿主的指针会话 | `quaui::pointer::Pointer` | `SurfacePointer`（`@quajs/quaui/runtime`） |
| 在多个 DOM 界面之间拖动 | — | `createDomPointer()`（`@quajs/quaui/web`） |
| 原生与场景图宿主的焦点会话 | `quaui::focus::Focus` | `SurfaceFocus`（`@quajs/quaui/runtime`） |
| 混排文本的分行与链接 | `node.text_layout(&mut measure)` / `layout.run_at(x, y)` / `surface.run(id)` | `nativeUiNodeTextLayout(node, measure)` / `nativeUiRunAt(layout, x, y)` / `nativeUiSurfaceRun(surface, id)` |
| 编译后几何与画布查询 | `surface.node(id)` / `rect(id)` / `client_rect(id)` / `scroll_metrics(id)` / `scroll_into_view(...)` / `node_at(x, y)` / `scroll_at(x, y)` / `pointer_target(x, y, skip)` / `local_point(id, x, y)` / `canvas_hit_test(id, x, y)` / `layout_changes(&prev)` | `nativeUiSurfaceNode(surface, id)` / `node.bounds` / `nativeUiClientRect` / `nativeUiScrollMetrics` / `nativeUiScrollIntoView` / `nativeUiNodeAt` / `nativeUiScrollAt` / `nativeUiPointerTarget` / `nativeUiLocalPoint` / `nativeUiSurfaceCanvasHitTest` / `nativeUiLayoutChanges` |
| 自定义宿主的粘性偏移 | `quaui::sticky_shift(node, Some(scrolled_view(scroll)))` | `nativeUiStickyShift(node, nativeUiScrolledView(scroll))` |
| 保留表面原地更新 | `PreparedSurface::set_scroll_offset` / `set_canvas` / `update_canvas` / `set_shaders` / `update_shader` | `PreparedSurface`（`@quajs/quaui/runtime`）与 DOM `setCanvas` / `setShaders` / `updateShader` |

每个新增的样式修饰符或布局规则都配有跨语言一致性测试夹具，源码位于仓库的 `test/fixtures/{layout,intrinsic,rosetta,events,focus,sticky,pointer}.tsx` 与对应 `native/tests/` 测试套件。两种语言还会重放 `test/fixtures/text-layout.json` 中的分行用例。

## 桌面窗口配置

| 能力 | Rust `WindowOptions` | TypeScript `WindowOptions` |
| --- | --- | --- |
| 有窗口或离屏目标 | `mode`、`title` | `mode`、`title` |
| 无边框全屏与自动刷新率适配 | `mode: WindowMode::Fullscreen` | `mode: "fullscreen"` |
| 尺寸、整窗或客户区范围、位置 | `size`、`size_basis`、`min_size`、`max_size`、`position` | `size`、`sizeBasis`、`minSize`、`maxSize`、`position` |
| 系统装饰、透明和圆角 | `decorations`、`transparent`、`corner_radius` | `decorations`、`transparent`、`cornerRadius` |
| 置顶及窗口操作 | `always_on_top`、`resizable`、`minimizable`、`maximizable`、`closable` | `alwaysOnTop`、`resizable`、`minimizable`、`maximizable`、`closable` |

| 宿主测量 | Rust 桌面 | TypeScript Web |
| --- | --- | --- |
| 逻辑尺寸、物理像素与显示倍率 | `WindowSurface::viewport()`、`WindowViewport::from_window(window)`、`WindowViewport::from_logical(size, scale)` | `observeDomViewport(container, callback)` 提供 `width`、`height`、`physicalWidth`、`physicalHeight` 和 `devicePixelRatio` |
