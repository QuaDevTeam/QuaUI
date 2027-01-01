---
title: "Rust API Reference"
navTitle: "Rust API"
description: "Public API reference for the quaui Rust crate: prelude exports, element constructors, units and colors, Element and Styled modifiers, intents, queries, text measurement, and native rendering."
image: "/brand/quaui.png"
order: 1
---

The `quaui` crate provides pure-Rust UI builders, Taffy layout compilation, synchronous surface queries, and native paint traversal. Start typical UI modules with `use quaui::prelude::*;`.

This page covers the Rust crates 0.2. To upgrade from 0.1, see the [migration guide](/docs/en/migration).

## `quaui::prelude` exports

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

## Element constructors (`quaui::author`)

### Layout and structural containers

| Constructor | `Kind` | Default layout & notes |
| --- | --- | --- |
| `div()` | `Box` | `Display::Block`; general block container |
| `panel()` | `Panel` | `Display::Block`; panel container (`pointer-events: auto` in DOM) |
| `row()` | `Row` | `Display::Flex` + `FlexDirection::Row` |
| `column()` | `Column` | `Display::Flex` + `FlexDirection::Column` |
| `grid()` | `Grid` | `Display::Grid`; pair with `grid_cols` / `grid_template_cols` |
| `stack()` | `Stack` | `Display::Grid`; overlays in-flow children in one grid cell |
| `scroll()` | `Scroll` | `Display::Block` + `Overflow::Scroll`; clips to padding box |
| `list()` | `Scroll` | An unstyled viewport with the `list` role |
| `list_item(content)` | `Text` / `Box` | A string or an element with the `listitem` role |
| `virtual_list(id, window, render_item)` | `Scroll` | `ListWindow::new(count, item_height, height, scroll_y).overscan(2)`. `range()` returns the zero-based indices to render. The closure can return text, a number, an element or a `list_item` with its own ID and action |
| `table()` | `Grid` | A grid of rows. Set columns with `grid_template_cols` or `grid_cols` |
| `table_row()` | `Row` | A row; `.header()` makes its cells column headers. A height is a minimum |
| `table_cell(content)` | `Text` / `Box` | Text, or an element as in a `div()` |
| `layer()` | `Layer` | `Display::Block`; always establishes a stacking context |
| `safe_area()` | `SafeArea` | `Display::Block`; clips descendants to padding box |
| `spacer()` | `Spacer` | Unpainted spacing; skips subtree paint and hit testing |
| `divider()` | `Divider` | Visual separator styled like any box |
| `backdrop()` | `Backdrop` | Overlay backdrop; bind dismiss via `.on_click(...)` |

### Modal overlays (`Overlay`)

These constructors return an `Overlay` that implements `IntoElement`. Mount it as a sibling after the page, outside scroll containers. Pass the logical stage size `stage = (width, height)`, a unique `id` and a close action `dismiss: impl Into<Intent>`. Panel dimensions are capped at the stage size.

| Constructor | Placement and size |
| --- | --- |
| `dialog(id, stage, (width, height), dismiss)` | Centers the dialog on the stage |
| `drawer(id, stage, side, size, dismiss)` | `DrawerSide::Left` / `Right` use the given width and full stage height. `DrawerSide::Top` / `Bottom` use the given height and full stage width |
| `popup(id, stage, anchor, (width, height), dismiss)` | Pass a `UiSurfaceNodeRect` in stage coordinates, for example from `Surface::client_rect`. The panel aligns with the anchor’s left edge and opens below it. If it does not fit and there is more room above, it flips up. The final position is clamped to the stage. Use a zero-size anchor for a context menu |

The full-stage `Stack` has the given ID, `role("dialog")`, `modal(true)` and `z_index(1)`. Adjust its stacking level with `.into_element().z_index(3)`. Its direct children are `{id}-backdrop` and `{id}-panel`. Both are transparent by default. The panel clips its contents and intercepts clicks even in empty space.

| Chainable `Overlay` method | Effect |
| --- | --- |
| `.label(name)` | Sets the accessible name of the outer container |
| `.layer(f)` | Apply the same closure form as `.panel(f)` to style the outer `Stack` and attach events and accessibility props |
| `.container(element)` | Use an `Element` such as `column().size_full()` to lay out content inside the panel. By default the panel contains the slots directly |
| `.header(child)` / `.footer(child)` | Supply an `impl IntoElement` before or after the body |
| `.close_button(child)` | Supply an `impl IntoElement` such as `button("×").label("Close")` or an icon. Its `.on_click(…)` takes precedence over the backdrop’s dismiss action |
| `.child(child)` / `.children(items)` | Append an `impl IntoElement` to the body. Set `.auto_focus(true)` on the initial control |
| `.panel(f)` / `.backdrop(f)` | Customize the panel or backdrop with `f: impl FnOnce(Element) -> Element` |

The container keeps its own children, then receives the header, close button, body and footer in that order, regardless of builder call order. Omitted slots add no nodes.

Backdrop clicks and unhandled Escape use `dismiss` by default. Override both with `.backdrop(|b| b.on_click("outside"))`. The close button uses its own action or the original `dismiss`.

### Text, buttons, and media

| Constructor | `Kind` | Parameters & notes |
| --- | --- | --- |
| `text(value)` | `Text` | Accepts `impl Into<String>`; measured when unsized |
| `rich_text(value)` | `RichText` | Accepts `impl Into<String>`; no intrinsic content size |
| `span(value)` | `Text` | Part of a sentence with its own style, added with `.span(...)`. With `.on_click(...)` it is a link |
| `label(content)` | `Label` | Accepts `impl IntoContent`; pair with `.for_id(target)` |
| `button(content)` | `Button` | Accepts `impl IntoContent`; single-line measurement unless `white_space` overrides |
| `image(asset)` | `Image` | Accepts `impl Into<String>`; defaults to `asset_type = "images"` |
| `audio(source)` | `Audio` | Accepts an asset string or `UiSurfaceMedia` (`impl MediaSource`) |
| `video(source)` | `Video` | Accepts an asset string or `UiSurfaceMedia` (`impl MediaSource`) |

`button`, `label`, `file_picker`, `table_cell` and `list_item` accept `impl IntoContent`. Pass text, a number or an element directly, as in `button(image("save.png")).label("Save")`. A decorative `panel()` passes clicks to the enclosing activation target. `IntoCell` remains an alias for existing implementations.

### Form and composite controls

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

| Control | `Kind` / `Control` | Behavior & default part IDs |
| --- | --- | --- |
| `file_picker` | `Button` / `Control::File` | A file chooser button with an authored caption or icon |
| `text_field` | `TextField` / `Control::TextField { multiline: false, .. }` | Controlled single-line text input |
| `text_area` | `TextArea` / `Control::TextField { multiline: true, .. }` | Controlled multi-line text entry |
| `checkbox` | `Checkbox` / `Control::Checkbox` | Supports `.indeterminate(bool)` and `.checked(\|s\| ...)` |
| `radio` | `Radio` / `Control::Radio` | Supports `.name(group)` and `.checked(\|s\| ...)` |
| `progress` | `Progress` / `Control::Progress` | Non-positive/non-finite `max` defaults to `1.0`; `.indeterminate(true)` clears `value` |
| `range` | `Box` (named `Slider`) / `Control::Range { scale: Some(..), .. }` | Slider over numbers; supports `.step(f64)`, `.on_change` and `.on_commit`. Part IDs as `slider` |
| `slider` | `Box` (named `Slider`) / `Control::Range` | Part IDs: `slider-progress`, `slider-thumb`, `slider-value` |
| `switch` | `Box` (named `Switch`) / `Control::Switch` | Option `1` is on; part IDs: `switch-track`, `switch-thumb`, `switch-value` |
| `select` | `Box` (named `Select`) / `Control::Select` | A select without children displays the selected label and a `▾` arrow |

Give the `select` room in the layout. The compiler generates two `Text` parts after sizing, with default IDs `{id}:select-value` and `{id}:select-chevron`. They do not contribute to intrinsic size. Rename them with `.part("value", id)` and `.part("chevron", id)`. Supplying children disables generation of both parts. With custom children, the default part IDs are `select-value` and `select-chevron`.

`ControlOption` (`UiSurfaceControlOptionProjection`) implements `From<(L, I)>`, accepting tuples such as `("Low", "volume-low")` or `("Low", action("volume").param("level", 0))`.

For `select`, `switch` and `slider`, pass plain labels and one `.on_change(...)`, as in `select(0, ["S", "L"]).on_change("pick")`. Read the zero-based `Option<usize>` with `intent.selected_index()`. Omit `.on_change(...)` when binding each option separately.

### Password visibility

`text_field(value).password().password_visible(show)` masks the password by default. Keep `show` in application state and toggle it with a button of your own. When `show` is true the field compiles as plain text. Other input types ignore this modifier. The surface and input intents still contain the original value even when masked. Keep both out of logs.

### File picker

`file_picker("Choose").accept(".png,image/jpeg").multiple(true).on_change("picked").on_cancel("cancel")` creates a button with a `UiSurfaceControlProjection::File` control. For an icon button, use `file_picker(image("attach.png")).label("Choose file")`.

| Method | Behavior |
| --- | --- |
| `.accept(types: impl AsRef<str>)` | Comma-separated hints such as `.png`, `image/jpeg` or `image/*`. Check selected files in the application |
| `.multiple(enabled: bool)` | Allow several files. Defaults to a single file |
| `.on_change(intent)` / `.on_cancel(intent)` | Bind selection and cancellation separately. Each accepts `impl Into<Intent>` |

Enable the optional `file-picker` feature of `quaui-desktop` to open the system chooser directly on the UI thread. This works without a control or surface.

```rust
use quaui_desktop::FilePickerOptions;

let paths = FilePickerOptions::default()
    .accept(".txt")
    .multiple(true)
    .pick_files(Some(&window));
```

`FilePickerOptions::default()` allows one file of any type. The builders `.accept(types: impl AsRef<str>)` and `.multiple(enabled: bool)` work like their control counterparts. The method `.pick_files(&self, parent: Option<&winit::window::Window>)` waits for the dialog to close and returns a `Vec<PathBuf>`, empty on cancellation. Pass `None` if there is no parent window.

Look up a mounted picker by ID with `Surface::file_picker(&self, id: &str, scope: Option<&str>) -> Option<&UiSurfaceControlProjection>`. Pass the current surface’s `focus.scope()`. The method returns only enabled `File` controls in that scope, including those marked `.hidden()` or `.invisible()`. It leaves focus unchanged.

On activation, call `quaui_desktop::pick_files(control, Some(&window))` to use the control’s filters and selection mode. See the Todo example in [Host integration](/docs/en/hosts).

`control.file_intent(&paths)` returns `Option<Intent>`. Dispatch the intent when present. The method accepts `&[impl AsRef<std::path::Path>]`. A selection adds `metadata.count` and `metadata.name` (the first file’s base name) to the change intent. An empty slice selects the cancel intent. An unbound outcome returns `None`. Keep full paths in the host and retain the previous selection on cancellation.

## Units, grid tracks, and colors

| Symbol | Definition / signature | Notes |
| --- | --- | --- |
| `px` | `fn px(value: f32) -> Pixels` | Logical pixel wrapper (`i32`/`u32`/`f32`/`f64` also convert directly) |
| `relative` | `fn relative(fraction: f32) -> DefiniteLength` | Fraction of containing block (`relative(0.5)` = `50%`) |
| `auto` | `fn auto() -> Auto` | CSS `auto` for sizes, insets, and margins |
| `Pixels` / `DefiniteLength` / `Length` / `Margin` / `Auto` | Length type family | Enforces px-only (`gap`), px/percent (`padding`), and px/percent/`auto` (sizes/insets/`margin`) |
| `fr` | `fn fr(weight: impl Into<f64>) -> GridTrack` | Flexible grid track (`fr(1)` = `1fr`) |
| `minmax` | `fn minmax(min: impl Into<MinGridTrack>, max: impl Into<GridTrack>) -> GridTrack` | Bounded track `minmax(min, max)` |
| `min_content` / `max_content` | `fn() -> MinContent` / `MaxContent` | Track keywords convertible to `GridTrack` and `MinGridTrack` |
| `Color` | `struct Color { pub r: u8, pub g: u8, pub b: u8, pub a: u8 }` | Straight-alpha sRGB color; implements `Display` and `Into<String>` |
| `rgb` / `rgba` | `fn rgb(hex: u32) -> Color` / `fn rgba(hex: u32) -> Color` | `rgb(0xa34161)` → `#a34161`; `rgba(0xa3416180)` → `#a3416180` |
| `white` / `black` / `transparent` | `fn() -> Color` | `#ffffff`, `#000000`, `#00000000` |
| `Color::alpha` | `fn alpha(self, alpha: f32) -> Self` | Replaces alpha channel in `0.0..=1.0` |

## `Element` struct and modifiers

```rust
pub struct Element {
    pub node: UiSurfaceNodeProjection,
    pub layout: taffy::Style,
    pub children: Vec<Element>,
}
```

### Identity, composition, and reusable classes

| Method / function | Signature | Notes |
| --- | --- | --- |
| `Element::new` | `fn new(kind: UiSurfaceNodeKind) -> Self` | Creates an unnamed element of the given kind |
| `.id` | `fn id(self, id: impl Into<String>) -> Self` | Assigns a unique stable node ID |
| `.key` | `fn key(self, key: impl Display) -> Self` | Sets ID to `"{Kind}:{key}"` (preserves `Slider`/`Switch`/`Select` prefix) |
| `.child` | `fn child(self, child: impl IntoElement) -> Self` | Appends a child element, or converts `&str`/`String` to `text(...)` |
| `.children` | `fn children<I>(self, children: I) -> Self` | Appends elements or strings from an iterator |
| `.class` | `fn class(self, class: impl ApplyClass) -> Self` | Applies `Class`, `&Class`, or `FnOnce(Element) -> Element` |
| `.when` | `fn when(self, cond: bool, apply: impl FnOnce(Self) -> Self) -> Self` | Applies `apply` when `cond` is true |
| `.when_some` | `fn when_some<T>(self, val: Option<T>, apply: impl FnOnce(Self, T) -> Self) -> Self` | Applies `apply` when `val` is `Some` |
| `class` / `Class::with` | `fn class(apply) -> Class` / `fn with(&self, apply) -> Class` | Bundles modifiers in an `Arc`-backed `Class` and derives variants |

### Compilation

```rust
impl Element {
    pub fn compile(self) -> Result<Surface, LayoutError>
    pub fn compile_in(self, width: impl Into<f64>, height: impl Into<f64>) -> Result<Surface, LayoutError>
    pub fn compile_with(self, text: &mut impl TextMeasure) -> Result<Surface, LayoutError>
    pub fn compile_in_with(self, width: impl Into<f64>, height: impl Into<f64>, text: &mut impl TextMeasure) -> Result<Surface, LayoutError>
}
```

| Method | Sizing behavior | Text measurer |
| --- | --- | --- |
| `.compile` | Lays out root at its own pixel size; unsized axes shrink to content | `EstimatedText` |
| `.compile_in` | Lays out inside the given logical viewport; unsized root fills viewport width | `EstimatedText` |
| `.compile_with` | Same as `compile` | Custom `&mut impl TextMeasure` |
| `.compile_in_with` | Same as `compile_in` | Custom `&mut impl TextMeasure` |

### Box model, flex, and grid layout

| Group | Methods | Notes |
| --- | --- | --- |
| Sizing & aspect | `.w(Length)` / `.h(Length)` / `.size(w, h)` / `.w_full()` / `.h_full()` / `.size_full()` | `*_full` sets `relative(1.0)` |
| Constraints & box sizing | `.min_w(Length)` / `.min_h(Length)` / `.max_w(Length)` / `.max_h(Length)` / `.aspect_ratio(f64)` / `.border_box()` | Size bounds, preferred aspect ratio, and `BoxSizing::BorderBox` |
| Padding | `.p(DefiniteLength)` / `.px` / `.py` / `.pt` / `.pr` / `.pb` / `.pl` | Accepts logical pixels or `relative(f)` of parent width |
| Margin | `.m(Length)` / `.mx` / `.my` / `.mt` / `.mr` / `.mb` / `.ml` | Accepts pixels, negative values, `relative(f)`, and `auto()` |
| Border & gaps | `.border(f64)` / `.gap(Pixels)` / `.gap_x(Pixels)` / `.gap_y(Pixels)` | `.border` sets both layout border width and solid paint style |
| Display & direction | `.block()` / `.flex()` / `.grid_display()` / `.flex_row()` / `.flex_col()` / `.flex_row_reverse()` / `.flex_col_reverse()` | Switches container display and flex main axis |
| Wrap & flex items | `.flex_nowrap()` / `.flex_wrap()` / `.flex_wrap_reverse()` / `.flex_1()` / `.flex_grow()` / `.grow(f64)` / `.shrink(f64)` / `.flex_auto()` / `.flex_none()` / `.flex_shrink_0()` / `.flex_basis(Length)` | Wrapping and flex space distribution |
| Alignment | `.items_{start,center,end,stretch}` / `.self_*` / `.justify_{start,center,end,between,around,evenly}` / `.content_{start,center,end,between,around,evenly,stretch}` / `.justify_items_*` / `.justify_self_*` | Cross-axis, main-axis, multi-line, and grid cell alignment |
| Grid tracks | `.grid_cols(u16)` / `.grid_rows(u16)` / `.grid_template_cols(iter)` / `.grid_template_rows(iter)` / `.col_track(GridTrack)` / `.row_track(GridTrack)` / `.grid_auto_cols(GridTrack)` / `.grid_auto_rows(GridTrack)` | Equal-width or custom track definitions |
| Grid flow & spans | `.grid_flow_{row,col,row_dense,col_dense}` / `.col_span(u16)` / `.row_span(u16)` / `.col_start(i16)` / `.col_end(i16)` / `.row_start(i16)` / `.row_end(i16)` / `.grid_col(i16, i16)` / `.grid_row(i16, i16)` | Auto-placement flow and explicit line/span placement |

### Positioning, clipping, states, and shaders

| Group | Methods | Notes |
| --- | --- | --- |
| Positioning & insets | `.relative()` / `.absolute()` / `.fixed()` / `.sticky()` / `.at(x, y)` / `.top(Length)` / `.right(Length)` / `.bottom(Length)` / `.left(Length)` / `.inset(Length)` | `.at(x, y)` is shorthand for `.fixed().left(x).top(y)`. `.sticky()` sticks at its insets inside a `scroll()` |
| Visibility & clipping | `.hidden()` / `.invisible()` / `.overflow_hidden()` / `.z_index(i32)` / `.scroll_x(f64)` / `.scroll_y(f64)` / `.scroll_p(f64)` / `.scroll_{px,py,pt,pr,pb,pl}(f64)` / `.pointer_events_none()` | `.hidden()` sets `display: none`; `.z_index(0)` creates a stacking context. `.scroll_p` is the space a `scroll()` keeps free when it brings an element into view |
| Pseudo-states | `.hover(f)` / `.active(f)` / `.focus(f)` / `.focus_visible(f)` | `f: impl FnOnce(StateStyle) -> StateStyle`; sparse paint/transform overrides. `active` keeps `hover` styles and `focus_visible` keeps `focus` styles |
| Checked state | `.checked(impl FnOnce(Paint) -> Paint)` | Applied at compile time when a checkbox or radio is checked |
| Transitions | `.transition(prop, duration_ms, easing)` / `.transition_delayed(prop, duration_ms, easing, delay_ms)` | Milliseconds. A negative delay starts part-way. A later call for the same property replaces an earlier one. Native hosts run them with [`quaui::motion`](/docs/en/hosts#transitions-and-animations) |
| Animations | `.animate(Animation)` / `.animate_none()` / `.animation_paused(bool)` | From `Animatable`, on `Element` and `StateStyle`. See [Animations](#animations-animatable) |
| Shaders | `.shader(LayerShader)` | Attaches a WGSL layer pass and sets `stacking_context = true` |
| Semantics | `.role(s)` / `.label(s)` / `.pressed(bool)` / `.expanded(bool)` / `.selected(bool)` / `.level(u32)` / `.sort(Sort)` / `.row_count(u32)` / `.row_index(u32)` / `.pos_in_set(u32)` / `.set_size(u32)` / `.disabled(bool)` | Writes `node.role` and `node.accessibility` |

### Controls and event bindings

| Group | Methods | Notes |
| --- | --- | --- |
| Text entry | `.placeholder(s)` / `.max_length(u32)` / `.read_only(bool)` | Applies to `text_field` and `text_area` |
| Text field type | `.input_type(InputType)` / `.password()` / `.number()` | Applies to `text_field` |
| Password visibility | `.password_visible(bool)` | Reveals a single-line password while true |
| File picker | `.accept(types)` / `.multiple(bool)` / `.on_change(intent)` / `.on_cancel(intent)` | Configure chooser hints and bind selection or cancellation |
| Number limits | `.min(f64)` / `.max(f64)` / `.step(f64)` | Arrow-key limits of a `.number()` field, called after it. `.step` also applies to `range` |
| Control metadata | `.indeterminate(bool)` / `.name(group)` / `.for_id(target)` / `.part(name, id)` / `.loading(ImageLoading)` | Indeterminate state, radio groups, label target, composite part IDs, image loading |
| Intents | `.on_click(intent)` / `.on_change(intent)` / `.on_submit(intent)` / `.on_commit(intent)` | Binds an action string or `Intent` |
| Local callbacks | `.on_click_with(&mut actions, \|\| ...)` / `.on_change_with(&mut actions, \|&str\| ...)` / `.on_submit_with(&mut actions, \|&str\| ...)` / `.on_toggle_with(&mut actions, \|bool\| ...)` / `.on_number_with(&mut actions, \|f64\| ...)` | Registers closures in `Actions`. Use `.on_change_with` for text. For choices, use `.on_change(actions.bind(...))` and read `intent.selected_index()` |
| Input events | `.on(Event, intent)` / `.on_with(&mut actions, Event, \|&Intent\| ...)` / `.on_key_down(intent)` / `.on_pointer_{down,up,move,enter,leave}(intent)` / `.on_scroll(intent)` / `.on_focus(intent)` / `.on_blur(intent)` | Binds keyboard, pointer, scroll, and focus intents |
| Wheel, menus and double-click | `.on_wheel(intent)` / `.on_context_menu(intent)` / `.on_double_click(intent)` | See [events](/docs/en/rust#keyboard-pointer-and-scroll-events) |
| Drag and drop | `.drag(Drag)` / `.on_drag_start(intent)` / `.on_drag(intent)` / `.on_drag_end(intent)` / `.on_drag_enter(intent)` / `.on_drag_leave(intent)` / `.on_drop(intent)` | `Drag::new()` with `.data(s)` / `.axis_x()` / `.axis_y()` / `.size(f64)` / `.limits(range)`. See [Drag and drop](/docs/en/rust#drag-and-drop) |
| Column resizing | `.on_resize(intent)` / `.resize(range)` / `.resize_handle(\|handle\| ...)` | Applies to `table_cell` |
| Focus control | `.auto_focus(bool)` / `.modal(bool)` | Takes focus when first shown; keeps focus inside a container while it is shown. See [Focus and dialogs](/docs/en/rust#focus-and-dialogs) |

## `Styled` and `Transformable`

`Styled` is implemented on `Element`, `StateStyle`, `Keyframe`, and `Paint` (`UiSurfaceResolvedStyle`). `Transformable` is implemented on `Element`, `StateStyle` and `Keyframe`.

### Backgrounds, borders, and shadows (`Styled`)

| Method | Signature / parameters | Notes |
| --- | --- | --- |
| `.bg` / `.text_color` / `.opacity` | `bg(impl Into<String>)` / `text_color(...)` / `opacity(f32)` | Background fill, foreground/indicator color, and `0.0..=1.0` opacity |
| `.bg_image` / `.bg_gradient` | `bg_image(impl Into<UiSurfaceImageProjection>)` / `bg_gradient(UiSurfaceGradientProjection)` | Mutually exclusive background image or gradient |
| `.bg_size` / `.bg_position` / `.bg_repeat` | `bg_size(ObjectFit)` / `bg_position(x, y)` / `bg_repeat(BackgroundRepeat)` | Background image fitting, normalized origin, and tiling |
| `.border_color` / `.border_{t,r,b,l}_color` | `impl Into<String>` | Uniform or per-side border color |
| `.border_solid` / `.border_dashed` / `.border_none` | `fn(self) -> Self` | Border stroke style |
| `.rounded` / `.rounded_{tl,tr,br,bl}` | `impl Into<f64>` | Uniform or per-corner logical pixel radii |
| `.border_image` | `UiSurfaceBorderImageProjection` | Nine-slice border image |
| `.shadow` / `.shadow_spread` / `.shadow_inset` | `shadow(x, y, blur, color)` / `shadow_spread(f64)` / `shadow_inset()` | Outer or inset box shadow |
| `.text_shadow` | `text_shadow(x, y, blur, color)` | Blurred text shadow |

### Typography and filters (`Styled`)

| Method | Parameters / values | Notes |
| --- | --- | --- |
| `.font_family` | `impl Into<FontFamilyProjection>` | Single family string or fallback slice/array |
| `.font_weight` / `.font_{medium,semibold,bold}` | `u16` or `500` / `600` / `700` | Font weight |
| `.italic` / `.not_italic` | `fn(self) -> Self` | Font style |
| `.text_size` / `.text_{xs,sm,base,lg,xl,2xl,3xl}` | `f64` or `12` / `14` / `16` / `18` / `20` / `24` / `30` | Logical pixel font size |
| `.line_height` / `.letter_spacing` | `impl Into<f64>` | Logical pixel line height and tracking |
| `.text_{left,center,right,justify}` | `fn(self) -> Self` | Horizontal alignment |
| `.underline` / `.line_through` / `.no_underline` | `fn(self) -> Self` | Text decoration |
| `.uppercase` / `.lowercase` / `.capitalize` / `.normal_case` | `fn(self) -> Self` | Text casing transform |
| `.whitespace_{normal,nowrap,pre,pre_wrap,pre_line}` | `fn(self) -> Self` | Whitespace and line-wrapping policy |
| `.truncate` / `.text_ellipsis` / `.text_clip` | `fn(self) -> Self` | `.truncate()` combines `Ellipsis` and `Nowrap` |
| `.filter_none` / `.blur` / `.brightness` / `.saturate` / `.contrast` / `.grayscale` / `.sepia` / `.hue_rotate` / `.invert` | `blur` clamped to `0..=256`; others clamped to `0..=8` (`hue_rotate` wraps mod `360`) | Chained calls append to the filter and apply in that order, at most eight |
| `.backdrop_blur` | `backdrop_blur(impl Into<f64>)` | Backdrop blur radius in logical pixels |
| `.object_fit` / `.object_position` | `ObjectFit` / `(x, y)` | Media fitting for `Image` and `Video` |
| `.rotate` | `rotate(impl Into<f64>)` | Clockwise degrees about the transform origin, with descendants (on `Element`, sets `stacking_context = true`) |

### Transforms (`Transformable`)

| Method | Parameters | Notes |
| --- | --- | --- |
| `.translate` | `translate(x: impl Into<Translate>, y: impl Into<Translate>)` | Accepts logical pixels or `relative(f)` fractions of the node box |
| `.scale` / `.scale_xy` | `scale(f64)` / `scale_xy(x: f64, y: f64)` | Scales the box, its text and its descendants about the transform origin |
| `.transform` | `transform(f: impl FnOnce(TransformList) -> TransformList)` | CSS `transform`: `translate`, `rotate`, `scale` and `scale_xy` applied in the order called, after the properties above. Return `t` unchanged in a state for `transform: none` |
| `.origin` | `origin(x: f64, y: f64)` | Normalized origin `(0.0..=1.0, 0.0..=1.0)`, defaults to `(0.5, 0.5)` |

### Animations (`Animatable`)

| Item | Methods | Notes |
| --- | --- | --- |
| `keyframes(name) -> Keyframes` | `.from(f)` / `.at(percent, f)` / `.to(f)` | `f: impl FnOnce(Keyframe) -> Keyframe`. Calls for the same percentage add up. Cheap to clone and share |
| `Keyframe` | `Styled` and `Transformable` modifiers, `.easing(Easing)` | Colors, opacity, radii, shadows, filters, letter spacing, positions and transforms. Other paint is ignored |
| `Animation::new(&keyframes, duration_ms)` | `.easing(Easing)` / `.delay(ms)` / `.repeat()` / `.times(n)` / `.reverse()` / `.alternate()` / `.alternate_reverse()` / `.fill(AnimationFill)` / `.paused(bool)` | Runs once with `Easing::Ease` by default |
| `Animatable` | `.animate(animation)` / `.animate_none()` / `.animation_paused(bool)` | `.animate` appends to the list. In a state, a list replaces the element's own, and `.animation_paused` keeps it and changes only whether it runs |
| `Easing` | `Linear`, `Ease`, `EaseIn`, `EaseOut`, `EaseInOut`, `CubicBezier([x1, y1, x2, y2])`, `Steps(n, StepPosition)` | `StepPosition` is `End`, `Start`, `None` or `Both` |

## Intents and action dispatch (`quaui::intent` / `quaui::surface`)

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

| Symbol / method | Signature | Notes |
| --- | --- | --- |
| `action` | `fn action(name: impl Into<String>) -> UiIntentProjection` | Builds a `ui/intent` action |
| `Intent::new` | `fn new(action: impl Into<String>) -> Self` | Equivalent to `action(name)` |
| `Intent::param` | `fn param(self, key: impl Into<String>, value: impl Into<Value>) -> Self` | Adds a JSON scalar parameter |
| `Intent::with_metadata` | `fn with_metadata(self, key: impl Into<String>, value: Value) -> Self` | Inserts an arbitrary `serde_json::Value` |
| `Intent::with_key` | `fn with_key(self, key: &str, code: &str, modifiers: KeyModifiers, repeat: bool) -> Self` | Host writer for keyboard event metadata |
| `Intent::with_pointer` | `fn with_pointer(self, x: f64, y: f64, button: u8) -> Self` | Host writer for pointer event metadata |
| `Intent::with_stage_point` | `fn with_stage_point(self, x: f64, y: f64) -> Self` | Host writer for the position on the stage |
| `Intent::with_scroll` | `fn with_scroll(self, x: f64, y: f64) -> Self` | Host writer for scroll offset metadata |
| `Intent::with_focus_visible` | `fn with_focus_visible(self, visible: bool) -> Self` | Host writer for focus event metadata. `Focus` already writes it |
| `Intent::value` | `fn value(&self) -> Option<&str>` | Reads `metadata["value"]` |
| `Intent::key` / `Intent::key_code` | `fn(&self) -> Option<&str>` | Reads `metadata["key"]` / `metadata["code"]` |
| `Intent::modifiers` | `fn modifiers(&self) -> KeyModifiers` | Reads modifier flags |
| `Intent::pointer` | `fn pointer(&self) -> Option<(f64, f64)>` | Reads `(x, y)` |
| `Intent::stage_point` | `fn stage_point(&self) -> Option<(f64, f64)>` | Reads `(stageX, stageY)` |
| `Intent::button` | `fn button(&self) -> Option<i64>` | Reads `metadata["button"]`; `-1` for a context menu from the keyboard |
| `Intent::wheel_delta` / `Intent::drag_distance` | `fn(&self) -> Option<(f64, f64)>` | Reads `(deltaX, deltaY)` / `(dx, dy)` |
| `Intent::drag_size` / `Intent::column` | `fn(&self) -> Option<f64>` / `fn(&self) -> Option<usize>` | Reads the new size, and the column of `.on_resize` |
| `Intent::drag_cancelled` | `fn drag_cancelled(&self) -> bool` | Whether `on_drag_end` ended without a drop |
| `Intent::drag_source` / `Intent::drag_data` | `fn(&self) -> Option<&str>` | The dragged element's id and `Drag::data`, on a drop target |
| `Intent::scroll_offset` | `fn scroll_offset(&self) -> Option<(f64, f64)>` | Reads `(scrollX, scrollY)` |
| `Intent::focus_visible` | `fn focus_visible(&self) -> Option<bool>` | Reads `metadata["focusVisible"]` |
| `Actions::new` | `fn new() -> Self` | Creates a screen action table |
| `Actions::bind` | `fn bind(&mut self, name: impl Into<String>, handler: impl FnMut(&Intent) + 'a) -> Intent` | Registers or replaces a handler and returns its intent |
| `Actions::unbind` | `fn unbind(&mut self, name: &str) -> bool` | Removes a handler by name |
| `Actions::dispatch` | `fn dispatch(&mut self, intent: &Intent) -> bool` | Runs the matching handler for `ui/intent` and returns `true` |

## Surface queries (`quaui::query` / `Surface`)

| Method / type | Signature | Notes |
| --- | --- | --- |
| `Surface::paint` | `fn paint(&self, host: &mut impl NativePaintHost)` | Traverses and paints from stage origin `(0, 0)` |
| `Surface::node` | `fn node(&self, id: &str) -> Option<&UiSurfaceNodeProjection>` | First node matching `id` in document order |
| `Surface::rect` | `fn rect(&self, id: &str) -> Option<UiSurfaceNodeRect>` | Unscrolled border box from layout |
| `Surface::client_rect` | `fn client_rect(&self, id: &str) -> Option<UiSurfaceNodeRect>` | Border box shifted by enclosing `Scroll` offsets |
| `Surface::set_scroll_offset` | `fn set_scroll_offset(&mut self, id: &str, x: f64, y: f64) -> bool` | Updates a `Scroll` node's offset for subsequent queries |
| `Surface::scroll_metrics` | `fn scroll_metrics(&self, id: &str) -> Option<ScrollMetrics>` | Returns `scroll_x`, `scroll_y`, `viewport`, `content_width`, `content_height`, `max_scroll_x`, `max_scroll_y` |
| `ScrollMetrics::of` | `fn of(node: &UiSurfaceNodeProjection) -> Option<Self>` | Computes metrics from a `Scroll` node already in hand |
| `Surface::scroll_into_view` | `fn scroll_into_view(&self, scroll: &str, target: &str, how: ScrollAlign) -> Option<(f64, f64)>` | Clamped target offset; `ScrollAlign`: `Nearest`, `Start`, `Center`, `End` |
| `Surface::scroll_at` | `fn scroll_at(&self, x: f64, y: f64) -> Option<&UiSurfaceNodeProjection>` | The topmost `scroll()` at a stage point, for a wheel or a drag. Boxes painted over it do not hide it |
| `Surface::local_point` | `fn local_point(&self, id: &str, x: f64, y: f64) -> Option<(f64, f64)>` | Where a stage point falls in a node, in logical pixels before every transform |
| `scrolled_view` | `fn scrolled_view(node: &UiSurfaceNodeProjection) -> UiSurfaceNodeRect` | The part of its content that a `Scroll` shows inside its padding, which is the `view` of a sticky node |
| `sticky_shift` | `fn sticky_shift(node: &UiSurfaceNodeProjection, view: Option<UiSurfaceNodeRect>) -> (f64, f64)` | How far a sticky node moves from its `bounds`. `view` is the `scrolled_view` of its viewport |
| `Surface::node_at` | `fn node_at(&self, x: f64, y: f64) -> Option<&UiSurfaceNodeProjection>` | Topmost visible node at `(x, y)` respecting clips and paint order |
| `Surface::pointer_target` | `fn pointer_target(&self, x: f64, y: f64, skip: impl Fn(&str) -> bool) -> Option<&UiSurfaceNodeProjection>` | Topmost node at `(x, y)` that takes pointer input, leaving out nodes that `skip` accepts |
| `Surface::layout_changes` | `fn layout_changes(&self, previous: &Surface) -> Vec<LayoutChange>` | Lists `Added`, `Removed`, `Resized`, and `Moved` diffs against `previous` |

## Focus session (`quaui::focus`)

Hosts that manage focus create a session with `Focus::new()`. See [Focus](/docs/en/hosts#focus) for integration. Methods that can move focus return `Vec<NodeIntent>`. Dispatch the `on_blur` and `on_focus` intents in the returned order, after the lifecycle intents of the same commit.

The frontmost visible modal limits where focus can go. Paint order decides which modal is in front within one surface. The session remembers focus separately for the page and each covered modal. When a scope returns to the front and the host still holds focus, the previous control regains focus if it stayed visible and focusable with the same ID and type. A newly shown, focusable `auto_focus` control takes priority.

| Method | Signature | Notes |
| --- | --- | --- |
| `commit` | `fn commit(&mut self, surface: &Surface) -> Vec<NodeIntent>` | Adopts a new surface: follows node IDs, opens and closes modals, applies `auto_focus` |
| `commit_all` | `fn commit_all(&mut self, surfaces: impl IntoIterator<Item = (impl AsRef<str>, &Node)>) -> Vec<NodeIntent>` | Adopts several surfaces shown together, in stacking order. Each prefix goes before its surface's node IDs |
| `focus` | `fn focus(&mut self, id: Option<&str>) -> Vec<NodeIntent>` | Focuses a node. `None` moves focus to the active modal container or clears it if no modal is open |
| `press` | `fn press(&mut self, id: Option<&str>) -> Vec<NodeIntent>` | Searches from the pressed node up for a focusable target. A label gives priority to its enabled control, including a read-only field |
| `step` / `step_through` | `fn step(&mut self, step: Step) -> Vec<NodeIntent>` / `fn step_through(&mut self, step: Step, accept: impl Fn(&str) -> bool) -> Vec<NodeIntent>` | Cycles within the scope with `Step::Next` (Tab) or `Step::Previous` (Shift+Tab). Use `accept` to filter stops |
| `focusable` | `fn focusable(&self) -> impl Iterator<Item = &str>` | Every node that can take focus now, for controller navigation |
| `order` | `fn order(&self, accept: impl Fn(&str) -> bool) -> Vec<&str>` | Tab stops. Each named radio group contributes the checked radio if reachable, otherwise its first reachable radio |
| `set_keyboard` | `fn set_keyboard(&mut self, keyboard: bool)` | Records whether the last input came from a key or controller, which decides `focus_visible` |
| `key_binding` | `fn key_binding(&self) -> Option<(&str, &Intent)>` | Finds the nearest `on_key_down` binding from `holder()` up to and including the current modal |
| `dismiss` | `fn dismiss(&self) -> Option<(&str, &Intent)>` | When focus is on or inside the modal and `key_binding()` is `None`, finds the last visible, enabled `Backdrop` with an intent among the modal’s direct children. Returns its ID and intent or `None` if no match |
| `release` | `fn release(&mut self) -> Vec<NodeIntent>` | Focus went to something outside these surfaces |
| `current` / `scope` / `holder` | `fn(&self) -> Option<&str>` | The focused node; the open modal; the node that receives keys, which is the modal while nothing in it has focus |
| `focus_visible` | `fn focus_visible(&self) -> bool` | Whether `:focus-visible` matches `current` |

`NodeIntent` has the public fields `id: String` and `intent: Intent`. Let the input method, active drag or open select handle Escape first. If the key remains unhandled, call `dismiss()` and dispatch any returned intent once. The query itself leaves the overlay open.

## Pointer session (`quaui::pointer`)

`Pointer` recognizes double-clicks, context menus, long presses and drags for hosts that paint surfaces themselves. [Wheel, menus, and drags](/docs/en/hosts#wheel-menus-and-drags) shows how to connect one. `host` is a `&Surface`, a slice of `(prefix, &Surface)`, or your own `PointerHost`.

| Method | Signature | Notes |
| --- | --- | --- |
| `commit` / `commit_all` | `fn commit(&mut self, surface: &Surface)` | Adopts new surfaces, as `Focus` does. A drag follows its node by id |
| `press` / `move_to` / `release` | `fn press(&mut self, host, input: PointerInput) -> Vec<NodeIntent>` | `PointerInput::new(x, y, time)` with `.button(u8)` or `.touch(id)`; time in milliseconds |
| `claimed` | `fn claimed(&self, pointer: u64) -> bool` | The press became a drag or a menu, so its release is no click |
| `cancel` | `fn cancel(&mut self, host) -> Vec<NodeIntent>` | Ends a drag without a drop |
| `deadline` / `tick` | `fn deadline(&self) -> Option<f64>` / `fn tick(&mut self, host, time: f64) -> Vec<NodeIntent>` | When to call `tick` for a long press |
| `captures` | `fn captures(&self, delta_x: f64, delta_y: f64) -> bool` | Whether moving a finger this way drags instead of scrolling |
| `wheel` | `fn wheel(&self, host, input: WheelInput) -> WheelOutcome` | The `scroll` to move, or the `intents` of `.on_wheel` |
| `key` | `fn key(&mut self, host, focused: Option<&str>, key: &str, modifiers: KeyModifiers) -> Option<Vec<NodeIntent>>` | Escape, the menu key, and the keys of a size. `None` when the key is not used |
| `cursor` | `fn cursor(&self, host, x: f64, y: f64) -> Cursor` | The authored pointer shape at a stage point |
| `dragging` | `fn dragging(&self) -> Option<&str>` | The node that is being dragged |

## Text measurement (`quaui::text`)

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

| Symbol | Definition / signature | Notes |
| --- | --- | --- |
| `DEFAULT_FONT_SIZE` | `pub const DEFAULT_FONT_SIZE: f64 = 24.0` | Default font size in logical pixels |
| `NORMAL_LINE_HEIGHT` | `pub const NORMAL_LINE_HEIGHT: f64 = 1.2` | Default `normal` line-height multiplier |
| `TextMeasure` | Implemented for `FnMut(&str, &Paint, Option<f64>) -> TextSize` | Custom font measurer; results snap to `1/64` px before layout |
| `EstimatedText` | `pub struct EstimatedText;` | Deterministic estimator matching TSX `estimateTextSize` |
| `estimate` | `pub fn estimate(text: &str, style: &Paint, max_width: Option<f64>) -> TextSize` | Pure function backing `EstimatedText` |
| `node.text_layout` / `text_layout_in` | `fn text_layout(&self, measure: &mut impl TextMeasure) -> Option<TextLayout>` | Lines of a node with `runs`, in the coordinates of its bounds. The second takes the painted style and bounds |
| `layout` | `pub fn layout(runs: &[UiSurfaceTextRunProjection], style: &Paint, width: Option<f64>, measure: &mut impl TextMeasure) -> TextLayout` | The same for runs without a node |
| `TextLayout` / `TextFragment` | `size`, `fragments` and `run_at(x, y)` / `run`, `text`, `x`, `width`, `top`, `height`, `baseline` | The part of each run on each line |
| `run.painted_style` | `fn painted_style(&self, text: &Paint, state: Option<UiSurfacePseudoStateProjection>) -> Paint` | The style to paint a run with |
| `surface.run` | `fn run(&self, id: &str) -> Option<(&Node, &UiSurfaceTextRunProjection)>` | Finds a link or named span and the text it is in |

## Native rendering and shader pipeline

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

| Symbol | Signature / fields | Notes |
| --- | --- | --- |
| `Offset` | `struct Offset { pub x: f64, pub y: f64, pub scale: UiSurfaceScaleProjection }`, `Offset::new(x, y)` | A layout space on the stage. `rect(rect)` maps a box to the stage and `local(x, y)` maps a stage point back |
| `PaintedBox` | `struct PaintedBox { pub bounds, pub scale }`, `new(bounds, style)`, `of(node)` | The box and scale to paint now. Return it from `NativePaintHost::painted_box` for a hovered or animating node |
| `PaintNode<'a, C>` | `node`, `image`, `offset`, `painted: PaintedBox`, `span: PaintSpan`, `clips: &'a [C]`, `provenance` | Passed to `paint` / `finish`; provides `paints_box()`, the stage rectangle `bounds()`, `magnification()` for `style.magnified(...)` and `content_offset()` for `padding_box()` / `content_box()` |
| `paint_surface` | `fn paint_surface<H: NativePaintHost>(root: &Node, offset: Offset, host: &mut H)` | Traverses the tree from `offset`, resolving paint order per call |
| `NativePaintHost::motion` | `fn motion(&self) -> Option<(&Motion, f64)>` | Returns the current motion and time in milliseconds for box geometry and paint ranks |
| `batch_draws` | `fn batch_draws<K: Eq, T>(commands: impl IntoIterator<Item = (K, Ink, T)>) -> Vec<(K, Vec<T>)>` | Groups compatible primitives in paint order, preserving overlap dependencies |
| `PreparedSurface` | `new`, `with_ink`, `surface`, `into_surface`, `scroll_offset`, `set_scroll_offset`, `canvas`, `canvas_revision`, `set_canvas`, `update_canvas`, `canvas_hit_test`, `shaders`, `set_shaders`, `update_shader`, `paint`, `paint_visible` | Precomputes paint ranks and subtree `Ink` bounds with in-place scroll, canvas, and shader updates |
| `Ink` / `default_ink` | `struct Ink { left, top, right, bottom }`, `EMPTY`, `UNBOUNDED`, `INK_MARGIN = 4.0` | Helpers: `rect`, `union`, `intersect`, `overlaps`, `outset` |

### `quaui::paint`, `quaui::stacking`, and `quaui::shader_pipeline`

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

| Module | Public symbols | Notes |
| --- | --- | --- |
| `quaui::paint` | `indicator(node, bounds, style) -> Option<Indicator>` | Computes stage-coordinate geometry for checkbox, radio, and progress marks |
| `quaui::paint` | `media_box(node, intrinsic_w, intrinsic_h, background) -> MediaBox` | Computes CSS `object-fit`/`object-position` and background placement for raster and SVG images (mirrors TS `sceneMediaBox`). `MediaBox` has `clip`, `rect`, `repeat_x`, `repeat_y` and `tiled_rect()` |
| `quaui::paint` | `resolve_filter(style) -> Vec<FilterStep>`, `FilterStep::{Blur, Color}`, `MAX_FILTER_FUNCTIONS` | The CSS filter as blurs and color matrices, in order (mirrors TS `nativeUiFilterSteps`) |
| `quaui::paint` | `CHECK_MARK_POINTS`, `MARK_STROKE`, `MAX_NATIVE_UI_STYLE_LOGICAL_VALUE` | Mark proportions and safe logical-value upper bound (`1_000_000.0`) |
| `quaui::paint` | `is_safe_native_ui_style_logical_value`, `resolve_border_radius`, `resolve_corner_radii`, `resolve_rotate_deg`, `resolve_border_width`, `resolve_font_size`, `resolve_letter_spacing`, `resolve_line_height`, `resolve_positive_number` | Safe style value resolvers that filter non-finite or out-of-range inputs |
| `quaui` (crate root) | `is_svg_asset_name(asset_name)`, `UiSurfaceImageProjection::is_svg(&self)` | Detects `.svg` / `.svgz` vector image references (ignoring `?query`/`#fragment`) |
| `quaui::paint` | `parse_color(value) -> Option<[f64; 4]>`, `format_color(rgba)` | Reads every color form a resolved style contains, as straight-alpha sRGB |
| `quaui::motion` | `Motion::{new, update, update_root, frame, running, is_active, in_transition, at_rest, reset}`, `Frame`, `Interaction`, `interaction_state(node, on)`, `ease(easing, x)` | Runs transitions and animations on the host's clock and picks the pseudo-state to paint |
| `quaui::controls` | `RangeDrag::{new, move_to, end, position}`, `SelectPopup::{toggle, commit, key, highlight, choose, close, layout, id, highlighted}`, `SelectKey`, `SelectPopupLayout`, `field_number(text)` | Slider drags and drop-down lists for hosts that draw controls |
| `quaui::controls` | `Control::{range_position, range_fraction, range_at, range_key, range_intent, range_key_intents}`, `Control::{is_editable, field_text, accepted_text, insert_text, delete_text, step_number}` | Methods on `UiSurfaceControlProjection` for slider values and text entry |
| `quaui::stacking` | `PaintSpan { pub start: usize, pub last: usize }`, `PaintOrder::new(root)`, `span(&self, id)` | CSS paint ranks and subtree spans |
| `quaui::canvas` | `CanvasTransform`, `flatten_path`, `canvas_bounds`, `hit_test`, `hit_test_local`, `normalized_arc_sweep_deg` | Pure-math 2D vector geometry, curve flattening, bounds, and hit testing (zero graphics deps) |
| `quaui::shader_pipeline` | `compile`, `build_wgsl_source`, `bind_group_layout_entries`, `create_bind_group_layout`, `pack_data_buffer_bytes`, `LayerShader` (at crate root) | Requires the `wgpu` feature (`wgpu 30`); compiles isolated layer (with optional `quaData` storage buffer) or transition WGSL pipelines |
| `quaui_vector` (optional `vector/` crate) | `VectorRenderer`, `ParsedSvg`, `SvgRenderRequest`, `VectorCacheConfig`, `VectorFrameStats`, `is_svg_asset`, `append_canvas_to_scene` | GPU SVG and `Canvas` rendering on `wgpu 30` + `vello 0.12` / `vello_svg 0.12` with L1/L2/L3 caching |
