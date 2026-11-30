---
title: "Rust and TSX reference"
description: "Every Rust builder call next to its TSX and QSS spelling, with the CSS rules both follow."
image: "/brand/quaui.png"
order: 7
---

Rust and TSX describe the same surfaces. Each row below compiles to an identical surface in both languages, and the repository's fixtures check every row: `test/fixtures/{layout,intrinsic,rosetta,events}.tsx` and `native/tests`. Rust names follow GPUI and Tailwind; TSX and QSS use CSS names.

## Shared rules

- Layout follows CSS as Chromium implements it. Rust uses Taffy and TSX uses an equivalent engine.
  - A `Row` or `Column` is a flexbox.
  - A `Grid` has equal tracks.
  - A `Stack` overlays its children.
  - Every other container, including `Box`, `Panel` and `Scroll`, stacks its children as CSS blocks, with collapsing vertical margins.
- Sizing:
  - Plain numbers are logical pixels.
  - Sizes, insets, min and max sizes and flex basis accept percentages.
  - Padding, gaps and borders take pixels. Margins take pixels or `auto`.
- Content sizing: an element without a width or height sizes to its content. Text is measured; see [Rust measurement](/docs/en/rust) and [TSX measurement](/docs/en/tsx).
- Positioning:
  - `left` and `top` without a position offset an element after layout, without moving its siblings.
  - `position: absolute` places it in the parent's padding box.
  - `position: fixed` and the TSX `x` / `y` props place it at stage coordinates, out of flow.
- IDs: an element without an ID is named `Kind:N`. Children are numbered before their parents, and a `key` gives `Kind:key`.
- Transforms change the painted box after layout and create a stacking context. Interaction states keep the transform parts they do not set.

## Elements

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

## Layout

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
| `.grid_cols(n)`, `.grid_rows(n)` | `columns={n}`, `rows={n}`, or `gridTemplateColumns: 'repeat(n, 1fr)'` |
| `.left`, `.top`, `.right`, `.bottom`, `.inset` | `left`, `top`, `right`, `bottom`, `inset` |
| `.relative()`, `.absolute()`, `.fixed()`, `.at(x, y)` | `position`, `position: 'fixed'`, `x` / `y` props |
| `.hidden()`, `.invisible()`, `.overflow_hidden()` | `display: 'none'`, `visibility: 'hidden'` or `show={false}`, `overflow: 'hidden'` |
| `.z_index(n)` | `zIndex` |
| `.translate(x, y)`, `.scale(s)`, `.scale_xy(x, y)`, `.origin(x, y)`, `.rotate(deg)` | `translate`, `scale`, `transformOrigin`, `transform: 'rotate(…)'` |
| `compile()`, `compile_in(w, h)` | `compileQuiTsxProjection(tree)`, `{ viewport: { width, height } }` |

## Paint

All paint modifiers also work in `.hover`, `.active`, `.focus` and `.focus_visible`, like the matching TSX pseudo-states.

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

## Interaction

| Rust | TSX |
| --- | --- |
| `.on_click(a)`, `.on_click_with(&mut actions, f)` | `onClick` (any element), `actions` passed to `createDomSurface` |
| `.on_change(a)`, `.on_submit(a)`, `.on_change_with`, `.on_submit_with` | `onChange`, `onSubmit` |
| `.on_key_down(a)`, `.on_pointer_down` / `_up` / `_move` / `_enter` / `_leave`, `.on_scroll(a)` | `onKeyDown`, `onPointerDown`, …, `onScroll` |
| `.on_with(&mut actions, Event::KeyDown, f)` | an `actions` handler |
| `.disabled(true)`, `.pressed(b)` | `disabled`, `ariaPressed` |
| `.pointer_events_none()` | `pointerEvents: 'none'` |
