---
title: "Rust 与 TSX 对照"
description: "每个 Rust 构造方法与对应的 TSX、QSS 写法，以及两者共同遵循的 CSS 规则。"
image: "/brand/quaui.png"
order: 7
---

Rust 与 TSX 描述同一种界面。下表每一行在两种语言中都编译出完全相同的界面，仓库中的夹具会逐行验证：`test/fixtures/{layout,intrinsic,rosetta,events}.tsx` 与 `native/tests`。Rust 的命名沿用 GPUI 与 Tailwind，TSX 与 QSS 使用 CSS 名称。

## 共同规则

- 布局遵循 Chromium 实现的 CSS。Rust 使用 Taffy，TSX 使用等价的引擎。
  - `Row`、`Column` 是弹性盒。
  - `Grid` 使用等宽轨道。
  - `Stack` 让子元素互相叠放。
  - 其余容器（包括 `Box`、`Panel` 和 `Scroll`）按 CSS 块级元素纵向排列子元素，纵向外边距会折叠。
- 尺寸：
  - 直接写的数字是逻辑像素。
  - 尺寸、偏移、最小与最大尺寸以及 flex-basis 可以使用百分比。
  - 内边距、间距和边框使用像素，外边距使用像素或 `auto`。
- 内容尺寸：没有宽度或高度的元素按内容确定尺寸，文本会被测量，参见 [Rust 测量](/docs/rust) 与 [TSX 测量](/docs/tsx)。
- 定位：
  - 不设定位方式时，`left` 与 `top` 在布局后偏移元素，不影响相邻元素。
  - `position: absolute` 在父元素的内边距盒中定位。
  - `position: fixed` 与 TSX 的 `x`、`y` 属性按舞台坐标放置元素，并使其脱离文档流。
- ID：没有 ID 的元素命名为 `Kind:N`，子元素先于父元素编号；`key` 得到 `Kind:key`。
- 变换在布局之后改变绘制盒，并建立层叠上下文。交互态保留自身未设置的变换部分。

## 元素

| Rust | TSX |
| --- | --- |
| `div()`, `panel()`, `layer()`, `safe_area()`, `spacer()`, `divider()` | `<Box>`, `<Panel>`, `<Layer>`, `<SafeArea>`, `<Spacer>`, `<Divider>` |
| `row()`, `column()`, `grid()`, `stack()`, `scroll()` | `<Row>`, `<Column>`, `<Grid>`, `<Stack>`, `<Scroll>` |
| `text(s)`, `rich_text(s)`, `label(s).for_id(id)` | `<Text>`, `<RichText>`, `<Label for>` |
| `button(s)`, `backdrop()` | `<Button>`, `<Backdrop>` |
| `image(a)`, `video(src)`, `audio(src)` | `<Image src>`, `<Video src>`, `<Audio src>` |
| `text_field(v)`, `text_area(v)`, `checkbox(c)`, `radio(c)`, `progress(v, max)` | `<TextField>`, `<TextArea>`, `<Checkbox>`, `<Radio>`, `<Progress>` |
| `slider(i, options)`, `switch(i, [off, on])`, `select(i, options)` | `<Slider>`, `<Switch>`, `<Select>` |
| `.id(s)`, `.key(k)`, `.role(r)`, `.label(s)` | `id`, `key`, `role`, `ariaLabel` |
| `.child(e)`, `.children(iter)` | JSX children |

## 布局

| Rust | TSX / QSS |
| --- | --- |
| `.w(n)`, `.h(n)`, `.size(w, h)`, `.w(relative(0.5))`, `.w_full()` | `width`, `height`, `width: '50%'`, `width: '100%'` |
| `.min_w`, `.max_w`, `.min_h`, `.max_h` | `minWidth`, `maxWidth`, `minHeight`, `maxHeight` |
| `.border_box()` | `boxSizing: 'border-box'` |
| `.p`, `.px`, `.py`, `.pt` / `.pr` / `.pb` / `.pl` | `padding`, `paddingLeft`, … |
| `.m`, `.mx(auto())`, `.mt` … | `margin`, `margin: '0 auto'`, `marginTop` … |
| `.gap`, `.gap_x`, `.gap_y` | `gap`, `columnGap`, `rowGap` |
| `.flex()`, `.flex_row()`, `.flex_col()`, `.flex_wrap()` | `<Row>` / `<Column>`, `flexWrap: 'wrap'` |
| `.flex_1()`, `.grow(n)`, `.shrink(n)`, `.flex_basis(n)`, `.flex_auto()`, `.flex_none()` | `flexGrow`, `flexShrink`, `flexBasis` |
| `.items_start` / `_center` / `_end` / `_stretch` | `alignItems` |
| `.self_start` / `_center` / `_end` / `_stretch` | `alignSelf` |
| `.justify_start` / `_center` / `_end` / `_between` / `_around` / `_evenly` | `justifyContent` |
| `.grid_cols(n)`, `.grid_rows(n)` | `columns={n}`、`rows={n}` 或 `gridTemplateColumns: 'repeat(n, 1fr)'` |
| `.left`, `.top`, `.right`, `.bottom`, `.inset` | `left`, `top`, `right`, `bottom`, `inset` |
| `.relative()`, `.absolute()`, `.fixed()`, `.at(x, y)` | `position`, `position: 'fixed'`, `x` / `y` props |
| `.hidden()`, `.invisible()`, `.overflow_hidden()` | `display: 'none'`, `visibility: 'hidden'` 或 `show={false}`, `overflow: 'hidden'` |
| `.z_index(n)` | `zIndex` |
| `.translate(x, y)`, `.scale(s)`, `.scale_xy(x, y)`, `.origin(x, y)`, `.rotate(deg)` | `translate`, `scale`, `transformOrigin`, `transform: 'rotate(…)'` |
| `compile()`, `compile_in(w, h)` | `compileQuiTsxProjection(tree)`, `{ viewport: { width, height } }` |

## 绘制

所有绘制修饰方法也能用在 `.hover`、`.active`、`.focus` 和 `.focus_visible` 中，对应 TSX 的伪状态。

| Rust | TSX / QSS |
| --- | --- |
| `.bg(c)`, `.bg_image(a)`, `.bg_gradient(g)`, `.bg_size(fit)`, `.bg_position(x, y)` | `backgroundColor`, `backgroundImage`, `backgroundSize`, `backgroundPosition` |
| `.text_color(c)`, `.opacity(a)` | `color`, `opacity` |
| `.border(w)`, `.border_solid()`, `.border_dashed()`, `.border_none()` | `borderWidth` + `borderStyle` |
| `.border_color(c)`, `.border_t_color(c)` … | `borderColor`, `borderTopColor` … |
| `.rounded(r)`, `.rounded_tl(r)` … | `borderRadius`, `borderTopLeftRadius` … |
| `.border_image(…)` | `borderImageSource`, `borderImageSlice`, … |
| `.shadow(x, y, blur, c)`, `.shadow_spread(s)`, `.shadow_inset()`, `.text_shadow(…)` | `boxShadow`, `textShadow` |
| `.blur(px)`, `.brightness`, `.saturate`, `.contrast`, `.grayscale`, `.sepia`, `.hue_rotate`, `.invert`, `.backdrop_blur(px)` | `filter`, `backdropFilter` |
| `.object_fit(fit)`, `.object_position(x, y)` | `objectFit`, `objectPosition` |
| `.font_family(f)`, `.font_weight(n)`, `.font_bold()`, `.italic()`, `.not_italic()` | `fontFamily`, `fontWeight`, `fontStyle` |
| `.text_size(n)`, `.text_xs()` … `.text_3xl()`, `.line_height(n)`, `.letter_spacing(n)` | `fontSize`, `lineHeight`, `letterSpacing` |
| `.text_left` / `_center` / `_right` / `_justify` | `textAlign` |
| `.underline()`, `.line_through()`, `.no_underline()` | `textDecoration` |
| `.uppercase()`, `.lowercase()`, `.capitalize()`, `.normal_case()` | `textTransform` |
| `.whitespace_normal` / `_nowrap` / `_pre` / `_pre_wrap` / `_pre_line`, `.truncate()`, `.text_ellipsis()`, `.text_clip()` | `whiteSpace`, `textOverflow` |
| `.transition(prop, ms, easing)` | `transition` |
| `.checked(\|s\| …)` | `':checked'` |

## 交互

| Rust | TSX |
| --- | --- |
| `.on_click(a)`, `.on_click_with(&mut actions, f)` | `onClick`（任意元素），传给 `createDomSurface` 的 `actions` |
| `.on_change(a)`, `.on_submit(a)`, `.on_change_with`, `.on_submit_with` | `onChange`, `onSubmit` |
| `.on_key_down(a)`, `.on_pointer_down` / `_up` / `_move` / `_enter` / `_leave`, `.on_scroll(a)` | `onKeyDown`, `onPointerDown`, …, `onScroll` |
| `.on_with(&mut actions, Event::KeyDown, f)` | `actions` 中的处理函数 |
| `.disabled(true)`, `.pressed(b)` | `disabled`, `ariaPressed` |
| `.pointer_events_none()` | `pointerEvents: 'none'` |
