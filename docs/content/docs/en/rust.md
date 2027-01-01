---
title: "Pure Rust authoring"
description: "Add the quaui crate, build layouts with the prelude, reuse Class styles, bind actions, author form controls, measure fonts, and handle input events."
image: "/brand/quaui.png"
order: 1
---

The pure Rust path requires no JavaScript runtime and no JSON serialization. Compiling an element tree produces a strongly typed `Surface` that a native host (such as a wgpu renderer) can traverse and paint directly. For full method signatures and modifier lists, see the [Rust API Reference](/docs/en/api/rust) and the [Rust and TSX reference](/docs/en/reference).

This page covers the Rust crates 0.2. To upgrade from 0.1, see the [migration guide](/docs/en/migration).

## Add the crate

Add [quaui](https://crates.io/crates/quaui) to your project. Use `quaui-desktop` for winit windows, `quaui-display` for refresh detection or `quaui-vector` for SVG and Canvas rendering.

```toml
[dependencies]
quaui = "0.2"
```

If your host compiles WGSL layer shaders on a `wgpu::Device` using `quaui::shader_pipeline::compile`, enable the optional `wgpu` feature:

```toml
[dependencies]
quaui = { version = "0.2", features = ["wgpu"] }
```

## Compose a pause menu

Importing `quaui::prelude::*` brings all element constructors, units, colors, the `Styled` and `Transformable` traits, `Actions`, and `Surface` into scope:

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

Plain numbers (`i32`, `u32`, `f32`, `f64`) represent logical pixels. Use `relative(0.5)` for `50%`, `auto()` for CSS `auto`, and `px(16.0)` when you want to label logical pixels explicitly in shared constants. Boxes default to CSS `content-box`; calling `.border_box()` includes padding (`p`) and borders (`border`) inside `.size(240, 132)`. Modifier names follow GPUI and Tailwind conventions (`w`, `h`, `size_full`, `p`/`px`/`py`/`pt`, `m`/`mx`/`my`/`mt`, `flex_col`, `items_center`, `justify_between`, `flex_1`, `absolute`, `top`, `bg`, `text_color`, `text_lg`, `font_bold`, `rounded`).

`.child(...)` accepts any `Element` or string (`&str` and `String` convert to `text(...)`); `.children(...)` appends items from an iterator. Calling `compile()` lays out the root at its own pixel size and shrinks any unsized axis to content. When laying out inside a stage viewport—or using `w_full()` and `relative(...)` on the root—call `compile_in(width, height)`.

## Node IDs and list keys

Every compiled node has an ID. Call `.id("resume")` on any control whose state the host must retain across updates (focus, carets, scroll positions, media players, or long-lived callbacks), and use `.key(item.id)` on list items—for instance, `button(slot.name).key(slot.index)` produces `Button:<index>`, matching JSX `key`.

Unnamed elements receive `Kind:N` (such as `Button:1`, `Column:2`), with children numbered before their parents just like the TSX compiler. Keep explicit IDs unique within a surface; native painting and surface queries keep the first node in document order and skip duplicate IDs and their subtrees.

## Conditional chains and reusable `Class` styles

Use `.when` and `.when_some` to branch inline without breaking a builder chain:

```rust
let save_btn = button("Save")
    .id("save")
    .size(140, 44)
    .bg(rgb(0xa34161))
    .text_color(white())
    .when(!can_save, |b| b.disabled(true).opacity(0.45))
    .when_some(shortcut_hint, |b, hint| b.label(format!("Save ({hint})")));
```

`class(|e| ...)` groups layout, paint, and pseudo-state modifiers into a cheaply cloneable `Class` (backed by `Arc`) that you can store in theme structs and specialize with `.with(...)`:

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

`.class(&c)` applies in chain order, so modifiers placed after `.class` override earlier ones; `.class(...)` also accepts plain functions like `fn primary(e: Element) -> Element`. `.hover`, `.active`, `.focus`, and `.focus_visible` receive a `StateStyle` supporting all `Styled` paint modifiers plus `translate`, `scale`, `scale_xy`, and `origin`. Specify only what changes; unset fields inherit from the base style.

For colors, use `rgb(0xa34161)`, `rgba(0xa3416180)`, `white()`, `black()`, `transparent()`, or any CSS color string, and call `.alpha(0.5)` on a `Color` to adjust its alpha channel. `.font_family(...)` takes either a single family string or a fallback array/slice such as `["Nunito", "Arial"]`.

## Transitions and animations

A transition runs when an element's style changes, such as on hover. An animation plays `keyframes` as soon as the element appears:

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

Times are in milliseconds. A missing `from` or `to` keyframe uses what the element shows anyway. Keyframes change paint and transforms, never the layout. Native hosts need [`quaui::motion`](/docs/en/hosts#transitions-and-animations) to play either. See the [API table](/docs/en/api/rust#animations-animatable) for delays, direction and fill.

## Actions and callbacks

In a pure Rust screen, create one `Actions::new()`, attach closures with `*_with` methods, and call `actions.dispatch(&intent)` when the host delivers input:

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

// When the host reports an intent:
// if !actions.dispatch(&intent) { /* handle unmatched intents */ }
```

`actions.dispatch(&intent)` invokes the matching callback once and returns `true`, or `false` if unbound; rebinding a name replaces the previous handler. Unnamed controls receive `action:N` from the table, so give controls stable IDs on a long-lived `Actions` table and call `actions.unbind("resume")` when removing a control.

When multiple controls share one handler or intents cross boundaries, use named actions or `action(...).param(...)`:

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

Calling `.disabled(true)` keeps the element's layout space while stripping activation intents, input events, and interactive pseudo-states at compile time.

## Mixed styles and links in text

`.span(...)` continues the sentence of a `text`, `rich_text`, `button` or `label`. It takes a plain string or a `span(...)` with its own style, and the whole sentence wraps as one paragraph:

```rust
use quaui::prelude::*;

let saved = text("Saved ")
    .id("saved")
    .text_size(16)
    .text_color(rgb(0x3b2a33))
    .span(span(format!("{count} files")).font_bold())
    .span(" to ")
    .span(
        span("Desktop")
            .on_click("open-folder")
            .text_color(rgb(0xa34161))
            .underline()
            .hover(|s| s.text_color(rgb(0x85344f))),
    )
    .span(".");
```

- A span can set its font, size, color, background, letter spacing, line height, decoration and case. Its other modifiers, such as padding, are ignored. It inherits what it does not set.
- State styles change only the color, background and decoration, so hovering a link never moves the text around it.
- A span with `.on_click(...)` is a link: a Tab stop with the `link` role that Enter activates. `.role("button")` makes it act like a button. A `button`, `file_picker` or `label` is already one target, so the clicks of spans inside it are dropped.
- Give a link an `.id(...)` or a `.key(...)` when the links before it can change, so it keeps focus.

## Form and composite controls

All form controls are controlled by application state and have no built-in platform chrome (matching CSS `appearance: none`), so your modifiers supply their entire look.

### Text entry (`text_field` / `text_area`)

`text_field(value)` renders a single-line input reporting edits on `on_change` and Enter on `on_submit`; `text_area(value)` renders a multi-line input where Enter inserts a newline and edits report via `on_change`. Read the edited string via `intent.value()`.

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

You can also bind local callbacks directly with `.on_change_with(&mut actions, |text: &str| { ... })` and `.on_submit_with(&mut actions, |text: &str| { ... })`, which register `{id}:change` and `{id}:submit`.

`.input_type(...)` says what a `text_field` is for, with `.password()` and `.number()` as shorthands. `.read_only(true)` keeps its text focusable but not editable:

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

- `.password()` hides the text.
- `.number()` accepts only the characters of a number, and the up and down arrow keys step it between `.min` and `.max`. Call those after `.number()`. The value stays text, because `-` and `1.` are valid while typing. Read it with `intent.number()`, which is `None` for those, and check typed values against your limits.
- `InputType::Email`, `Search`, `Tel` and `Url` choose a touch keyboard. They do not validate.

### Password visibility and file selection

Initialize `revealed` to false. In `toggle-password`, invert it and render the same field ID. The mask only changes what is drawn. The value and edit intents contain the original string, so keep them out of logs.

```rust
let password = row()
    .child(text_field(&state.password).id("password").size(220, 36)
        .password().password_visible(state.revealed).on_change("edit-password"))
    .child(button(if state.revealed { "Hide" } else { "Show" })
        .pressed(state.revealed).on_click("toggle-password"));

let attachment = file_picker("").id("attachments")
    .span(span("+ ").font_bold()).span("Choose files")
    .size(156, 36).rounded(8).text_center()
    .bg(rgb(0xa34161)).text_color(white())
    .hover(|s| s.bg(rgb(0x85344f)))
    .accept(".pdf,image/png").multiple(true)
    .on_change("picked").on_cancel("cancel-files");
```

Enable the `file-picker` feature of `quaui-desktop` to open the system chooser from a regular button without creating a `file_picker` control. Run this on the UI thread when handling the action from `button("Import text").on_click("import-text")`.

```rust
let files = quaui_desktop::FilePickerOptions::default()
    .accept(".txt")
    .multiple(true)
    .pick_files(Some(&window));
if !files.is_empty() {
    app.set_attachments(files);
}
```

Pass `None` if there is no parent window. Cancelling returns an empty vector. To reuse a mounted picker in the Todo example host, mark it `.hidden()` and open it by ID from another button. See the [host guide](/docs/en/hosts).

### Checkboxes, radios, progress bars, and labels

`checkbox(checked)`, `radio(checked)`, `progress(value, max)`, and `label(text)` behave like ordinary boxes. Check marks, indeterminate dashes, radio dots, and progress fills are painted in `text_color` inside the content box, so `.p(...)` controls their size. `.checked(|s| ...)` merges checked-state paint at compile time while `.hover`, `.active`, and `.focus_visible` layer on top.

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
            .on_change("remember"), // or .on_toggle_with(&mut actions, |checked| ...)
    )
    .child(label("Remember me").for_id("remember").h(24).line_height(24));
```

Call `.indeterminate(true)` on a `checkbox` to draw a dash or on `progress` to omit the determinate fill. Radios sharing `.name("size")` form a group navigable with arrow keys, and `label("...").for_id("remember")` activates its target control or focuses a text entry.

### Composite controls

`range(value, min..=max)` is a slider over numbers, like `<input type="range">`. Draw the track and thumb as children and place them from the current value:

```rust
let share = (state.volume / 100.0) as f32;

let volume = range(state.volume, 0..=100)
    .id("volume")
    .step(5)
    .size(200, 20)
    .on_change("volume") // or .on_number_with(&mut actions, |value: f64| ...)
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

`on_change` reports each value while the thumb moves and `on_commit` reports the one it rests at, so save or send over the network from `on_commit`. Read either with `intent.number()`. The value under the pointer is its share of the control's width, so center the thumb at that share. The step defaults to 1, and `.step(0)` allows every value.

`slider`, `switch`, and `select` accept `("Label", "action")` or `("Label", action("...").param(...))` option tuples, and `.part(part_name, id)` renames their sub-part IDs. Choosing the current option again sends nothing:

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

`select`, `switch` and stepped `slider` accept plain labels with a shared action, as in `select(state.quality_index, ["Low", "High"]).on_change("set-quality")`. Read `intent.selected_index()` and update application state. You can also bind actions individually.

Give `select(0, [("Low", "low"), ("High", "high")]).id("quality").size(180, 36)` a size. Without children it draws the current label and arrow as clipped text parts named `quality:select-value` and `quality:select-chevron`. With authored children the default part IDs remain `select-value` and `select-chevron`. A native host uses `SelectPopup` for keyboard selection and visible rows.

## Lists

Use a list for rows of different heights. Its items can hold text, spans or a custom layout. Set a height to scroll, and style the viewport and items independently.

```rust
let files = list().id("files").h(180).label("Files")
    .child(list_item("Recent").h(28).pl(8))
    .child(list_item(button("Notes").id("notes").on_click("open")));
```

For long lists of equal-height rows, [`virtual_list`](/docs/en/layout-state#virtual-list-patterns) builds just the visible rows and a few neighbors.

## Sticky headers and tables

`table` lines up its cells in columns that fit the widest cell of any row. `.grid_template_cols` sets their widths:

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

- A row covers its whole line of the table, so its background, border and click do too. Its height is a minimum, and its padding and border do not inset the cells. Put padding on the cells.
- A cell holds text or one element, which is laid out as in a `div()`. `.col_span(n)` makes it cover several columns.
- Anything else in a table or row is dropped, and so is a row outside a table. A cell cannot cover several rows.
- Screen readers get the roles `table`, `row`, `cell` and, in a `.header()` row, `columnheader`. An authored `role` replaces them.

`.sticky()` with an inset such as `.top(0)` works on any element inside a `scroll()`. As in CSS:

- It keeps its place in the layout and stops at that distance from the `scroll()`'s padding. `.left(0)` on the cells of a column keeps the column in view.
- It never leaves its parent, so the end of a section pushes the section's header out.
- A box between it and the `scroll()` that clips its content, such as one with `overflow: hidden`, stops it from sticking.
- Without a `z_index` it is painted above its siblings, and it takes clicks meant for what it covers. Give it a background, or the rows show through.

Add `.scroll_pt(40)` to the `scroll()` when its header is 40 pixels high, so that a row brought into view does not end up beneath it.

### Resizable columns

`.on_resize` on a cell adds a handle at its right edge that changes the width of its column. The intent has the `column()`, counted from 0, and its new `drag_size()`. Pass the width back in `.grid_template_cols`:

```rust
let files = table()
    .grid_template_cols([px(state.name_width as f32).into(), fr(1), px(90.0).into()])
    .child(
        table_row()
            .header()
            .child(
                table_cell("Name")
                    .on_resize("resize-column")
                    .resize(80..=400)
                    .resize_handle(|handle| handle.hover(|s| s.bg(rgb(0x3b82f6)))),
            )
            .child(table_cell("Kind"))
            .child(table_cell("Size")),
    );
```

The first drag starts at the width on screen, so `auto()` and `fr(1)` columns work too. The handle is 8 pixels wide and paints nothing unless `.resize_handle` styles it. A cell with `.col_span` gets no handle.

[Virtual list patterns](/docs/en/layout-state#virtual-list-patterns) shows a table that compiles only its visible rows.

## Text measurement and custom fonts

`text`, `button`, and `label` elements without an explicit width or height are measured during compilation. Inside a `column`, text stretches to the column width and wraps vertically; inside a `row`, flex items start at their natural width and shrink no narrower than their longest unbreakable word; `button` stays on a single line unless `white_space` overrides it.

By default, `compile()` uses `EstimatedText` for deterministic, font-independent metrics (`1 em` for wide CJK characters, `0.25 em` for spaces, `0.5 em` for other characters, `24 px` default font size, `1.2 em` default line height), matching TSX `estimateTextSize` bit-for-bit. When painting real fonts (`cosmic-text`, `parley`, `swash`, etc.), implement `TextMeasure` (or pass a closure) and compile with `compile_with` or `compile_in_with`:

```rust
use quaui::prelude::*;

struct HostFonts { /* host shaping engine */ }

impl TextMeasure for HostFonts {
    fn measure(&mut self, text: &str, style: &Paint, max_width: Option<f64>) -> TextSize {
        // max_width == None      -> natural max-content size
        // max_width == Some(0.0) -> narrowest min-content wrapping width
        // max_width == Some(w)   -> wrap lines to width w
        let (width, height) = self.shape_and_layout(text, style, max_width);
        TextSize { width, height }
    }
}

let surface = view.compile_in_with(1280.0, 720.0, &mut fonts)?;
```

Measured dimensions snap to `1/64` logical pixel so the Rust (`f32` Taffy) and TSX (`f64`) engines produce matching layouts.

## Keyboard, pointer, and scroll events

Beyond click activation (`on_click`), any element can listen for `.on_key_down`, `.on_pointer_down` / `_up` / `_move` / `_enter` / `_leave`, `.on_wheel`, `.on_context_menu`, `.on_double_click`, and `.on_scroll`, as well as generic `.on(Event::KeyDown, intent)` or `.on_with(&mut actions, Event::KeyDown, |intent| ...)`:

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

Read event metadata through typed `Intent` accessors:

| Accessor | Return type | Value |
| --- | --- | --- |
| `intent.key()` | `Option<&str>` | Logical key value (DOM `KeyboardEvent.key`, e.g. `"Enter"`, `"s"`) |
| `intent.key_code()` | `Option<&str>` | Physical key code (e.g. `"KeyS"`, `"ArrowDown"`) |
| `intent.modifiers()` | `KeyModifiers` | Flags: `shift`, `ctrl`, `alt`, `meta` |
| `intent.pointer()` | `Option<(f64, f64)>` | Logical `(x, y)` relative to the node's border box |
| `intent.stage_point()` | `Option<(f64, f64)>` | The same position on the stage |
| `intent.button()` | `Option<i64>` | `0` primary, `1` middle, `2` right, `-1` a context menu from the keyboard |
| `intent.wheel_delta()` | `Option<(f64, f64)>` | How far the wheel of an `.on_wheel` event turned, in logical pixels |
| `intent.scroll_offset()` | `Option<(f64, f64)>` | Current scroll viewport offsets `(scrollX, scrollY)` |
| `intent.focus_visible()` | `Option<bool>` | Whether an `.on_focus` event shows a focus ring |
| `intent.value()` | `Option<&str>` | Edited or submitted string from a text field |

Key events route to the innermost focused element with a `KeyDown` binding, and hosts automatically make such elements focusable.

- **`.on_wheel`**: the innermost node under the pointer that uses the wheel takes it: a `scroll()` that can still move that way, or an element with `.on_wheel`. A list inside a zooming map scrolls to its end first.
- **`.on_context_menu`** comes from the right button, a finger that rests for half a second, or the menu key. From the keyboard, `button()` is `-1` and the position is the middle of the focused element. A right press never sends `on_click`.
- **`.on_double_click`** follows the second `on_click` of two quick clicks on one element.

`stage_point()` places a menu at the pointer:

```rust
let (x, y) = intent.stage_point().unwrap_or_default();
let menu = stack().modal(true).on_key_down("menu-key").child(
    column().role("menu").at(x, y).child(
        button("Delete")
            .role("menuitem")
            .auto_focus(true)
            .on_click(action("delete-task").param("id", 3)),
    ),
);
```

## Drag and drop

An element with `.on_drag_start`, `.on_drag` or `.on_drag_end` can be dragged, and an element with `.on_drop` is a target:

```rust
let task = row()
    .id("task-3")
    .drag(Drag::new().data("3"))
    .on_drag_start("lift")
    .on_drag("carry")
    .on_drag_end("put-down")
    .child("Write the report");

let done = column()
    .id("done")
    .on_drag_enter("over")
    .on_drag_leave("out")
    .on_drop("move-to-done")
    .child("Done");
```

| Event | Sent to | Accessors besides the pointer's |
| --- | --- | --- |
| `on_drag_start`, `on_drag` | The dragged element | `drag_distance()` since the press, in the element's own pixels |
| `on_drag_end` | The dragged element, after the target's `on_drop` | `drag_distance()`, `drag_cancelled()` |
| `on_drag_enter`, `on_drag_leave`, `on_drop` | The innermost target under the pointer | `drag_source()`: the dragged element's id; `drag_data()`: its `Drag::data` |

- A press becomes a drag after 4 pixels, or 10 for a finger, and sends no `on_click` then. `Drag::new().axis_x()` or `.axis_y()` allows one direction only.
- The dragged element receives every move, also outside its box. Your application draws what is carried, for example a copy at `stage_point()`.
- Escape, or losing the window, sends `on_drag_leave` to the target and an `on_drag_end` whose `drag_cancelled()` is true.
- Reordering during a drag works, because the drag follows the element's id. If the element disappears, the drag ends without `on_drag_end`.
- A finger on a draggable element drags instead of scrolling. In a list that scrolls by touch, make a small handle inside each row draggable.
- Only sizes can be changed from the keyboard. Offer another way to reorder, such as menu items.

### Splitters

`Drag::size` turns the distance into a size within limits, which `drag_size()` reads:

```rust
let splitter = div()
    .w(6)
    .label("Sidebar width")
    .cursor(Cursor::ColResize)
    .drag(Drag::new().size(240).limits(160..=480))
    .on_drag("resize-sidebar");
```

It can take focus: arrow keys change the size by 10, and Home and End go to the limits. Screen readers get a `separator` with its value in the browser. A cancelled drag sends the starting size again.

## Focus and dialogs

Mount the active overlay after the page in the root stack. Pass the current stage size in logical pixels. The app owns the field value and removes the layer when it receives a save or cancel intent.

```rust
let stage = (width, height);
let settings = dialog("settings", stage, (320, 160), "cancel")
    .label("Settings")
    .backdrop(|b| b.bg("#00000055"))
    .panel(|p| p.p(16).bg(white()).rounded(12))
    .container(column().gap(8))
    .header(text("Settings").h(28))
    .close_button(button("×").label("Close").absolute().right(0).top(0).size(28, 28))
    .child(text_field(name).id("name").size(260, 36)
        .auto_focus(true).on_change("edit").on_submit("save"))
    .footer(button("Save").size(96, 36).on_click("save"));

let tools = drawer("tools", stage, DrawerSide::Right, 280, "cancel");
let menu = popup("menu", stage, anchor, (180, 120), "cancel");
```

All three components start with a transparent panel and backdrop. The optional container keeps its existing children, followed by the header, close button, body and footer. A close button without a click handler uses the dismissal action. You can also place a button with its own action anywhere in the header.

A dialog is centered. A drawer spans its edge. A popup uses the anchor rectangle from `surface.client_rect(id)`, opens below it and flips above when that side has more room and the popup would overflow. The panel stays within the stage and clips excess content. Use `scroll()` for long forms. Customize panel and backdrop with `.panel(…)` / `.backdrop(…)`. The layer defaults to stack level 1. Use `.into_element().z_index(…)` to place it above higher page content.

All three trap Tab and Shift+Tab, skip hidden and disabled controls, and restore focus to the opener when available. A read-only field stays focusable. A radio group has one Tab stop and uses arrow keys within the group. Clicking blank panel space keeps the layer open. Clicking outside it requests dismissal.

For a custom layout, compose the same primitives directly.

`.modal(true)` keeps keyboard focus inside a container while it is shown, and gives it back to whatever had it when the container closes. `.auto_focus(true)` takes focus when an element is first shown:

```rust
let confirm = stack()
    .id("confirm")
    .modal(true)
    .role("alertdialog")
    .label("Delete save?")
    .on_key_down("confirm-key")
    .child(backdrop().on_click("cancel"))
    .child(
        panel()
            .child(text("Delete this save?"))
            .child(button("Cancel").auto_focus(true).on_click("cancel"))
            .child(button("Delete").on_click("delete")),
    );
```

- Put `.modal(true)` on the element that contains the `backdrop()`, so that a press on the backdrop can still dismiss the dialog.
- When no element inside has `.auto_focus(true)`, the container itself holds focus, without a focus ring.
- Escape uses the last visible, enabled direct backdrop with a dismissal action. An `.on_key_down` handler between focus and the modal takes precedence. Bindings outside the modal do not receive its keys.
- `.on_focus` and `.on_blur` report focus on that exact element, not on its children. `intent.focus_visible()` is `Some(false)` after a pointer press on anything but a text field. An element that is removed or disabled while focused sends no blur.

`.role` takes an [ARIA role](https://developer.mozilla.org/docs/Web/Accessibility/ARIA/Reference/Roles), which the DOM backend writes to the element. `.expanded`, `.selected` and `.level` add the state that menus, tabs, options and headings need. Form controls keep their own role.

## Direct access to `Element.layout` and `Element.node`

When you need Taffy features outside the builder methods (such as named grid lines) or direct surface metadata (such as `PackageProvenance`), `Element` exposes `element.layout: taffy::Style` (types re-exported from `quaui::author::taffy`) and `element.node: UiSurfaceNodeProjection`.

## Running the repository examples

Run the button example from the QuaUI root (which prints the resolved JSON used by this site's homepage preview) or launch the native wgpu todo app:

```sh
cargo run --locked --manifest-path native/Cargo.toml --example continue_button
cargo run --release --manifest-path examples/todo/native/Cargo.toml
```

Continue to [Layout and paint](/docs/en/layout), [Host integration](/docs/en/hosts), or the [Rust API Reference](/docs/en/api/rust).
