---
title: "Pure Rust authoring"
description: "Build a menu with one prelude, compose children, attach actions and paint a typed surface."
image: "/brand/quaui.png"
order: 1
---

## Add the crate

Add QuaUI to the application's `Cargo.toml`. With a local checkout, use `quaui = { path = "../QuaUI/native" }`. The revision below pins the interface used by these examples.

```toml
[dependencies]
quaui = { git = "https://github.com/QuaDevTeam/QuaUI.git", rev = "b776a79ff7d8a0b387e0084aae98193a12bebfc6" }
```

## Compose a pause menu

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

`column` lays children out vertically and `gap` separates adjacent children. Plain numbers are logical pixels. `relative(0.5)` means 50% and `auto()` is CSS `auto`. With `border_box` the 240 × 132 menu includes its padding. The title has no size, so it is measured: the column stretches it to its width and gives it the height of its lines. `compile()` lays out the root at its own size. On an axis without a pixel size, the root shrinks to fit its content. To lay out in a stage or viewport, so the root can use `w_full` or `relative`, call `compile_in(width, height)`.

Modifier names follow GPUI and Tailwind: `w`, `h`, `size_full`, `p`, `px`, `mt`, `flex_col`, `items_center`, `justify_between`, `flex_1`, `absolute`, `top`, `bg`, `text_color`, `text_lg`, `font_bold` and `rounded`. `child` accepts an element or a string, which becomes a text element.

An element without an `id` is named `Kind:N` when compiled, numbered after its children exactly as the TSX compiler numbers elements without IDs. Give controls a stable `id` when hosts must keep focus, a media player or an action across updates. Use `key` for list items. `button(slot.name).key(slot.index)` is named `Button:<index>`.

## Group a style into a class

`class` groups modifiers, including `hover`, `active`, `focus` and `focus_visible` paint, into a value. Keep it in a theme, clone it and apply it with `.class(&primary)`. Pseudo-state closures accept the same paint modifiers, so a state changes only what differs.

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

Classes apply in order, like the rest of the chain. Modifiers after `.class` override it, and `with` builds a variant on top of an existing class. A class can capture runtime values such as theme colors. `.class` also accepts a function such as `fn primary(e: Element) -> Element`.

`.at(x, y)` places an element at stage coordinates, out of flow, like the TSX `x` / `y` props. `translate`, `scale` and `origin` work on elements and inside state closures: `.hover(|s| s.scale(1.05))`. The [Rust and TSX reference](/docs/en/reference) pairs every method with its TSX spelling.

Colors accept `rgb(0xa34161)`, `rgba(0xa3416180)`, `white()`, `black()`, `transparent()` or any CSS color string. `.alpha(0.5)` changes the opacity of a `Color`. `font_family` takes one name or a fallback list such as `["Nunito", "Arial"]`.

## Bind a function

`on_click_with` binds a function to the control's ID. It also accepts closures that capture local values.

```rust
fn resume_button(actions: &mut Actions<'_>, primary: &Class, resume: fn()) -> Element {
    button("Continue")
        .id("resume")
        .class(primary)
        .on_click_with(actions, resume)
}
```

Create an `Actions::new()` for the screen. When the input host delivers an intent, call `actions.dispatch(intent)`. A match calls the handler once and returns `true`. Rebinding a name replaces its handler. A control without an `id` receives `action:N` from the table, which is stable only when the screen rebuilds its table in the same order. In a long-lived table, give controls IDs and release a removed control's callback with `actions.unbind("resume")`.

Capture a local argument directly, for example `.on_click_with(&mut actions, move || save(slot))`. For an action used by several controls or delivered to another host, bind the same action name and include any parameters with it.

```rust
let save_slot = button("Save").key(2).on_click(action("save").param("slot", 2));
```

Register the handler once with `actions.bind("save", |intent| { /* read intent.metadata["slot"] */ })`. To disable and dim a button, use `.when(!can_save, |b| b.disabled(true).opacity(0.45))`. `.when_some(badge, |e, label| e.child(label))` applies a modifier only for `Some`. A disabled button keeps its layout and skips activation and interactive styles.

Once the host implements `NativePaintHost`, call `pause_menu()?.paint(&mut host)`. Recompile when content or available space changes and reuse the resulting `Surface` across frames. [Host integration](/docs/en/hosts)

## Accept text input

`text_field(value)` creates a single-line entry that shows text from application state. The host reports each edit as the `on_change` action and Enter as `on_submit`, adding the edited text, which `intent.value()` returns.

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

The `draft` handler stores `intent.value().unwrap_or_default()` and the next surface shows it. `on_change_with(&mut actions, |text| ...)` and `on_submit_with` bind callbacks named `{id}:change` and `{id}:submit`. A `scroll()` viewport stacks its children vertically, clips them and lets the host scroll them.

## Style form tags

`checkbox(checked)`, `radio(checked)`, `text_area(value)`, `progress(value, max)` and `label(text)` work like their HTML counterparts, with state from the application. Each is an ordinary box styled with the same modifiers. The check, the indeterminate dash, the radio dot and the progress fill are painted in `text_color` inside the content box, so padding sets their size. `.checked(|s| ...)` restyles the checked state, and `hover`, `active` and `focus_visible` still apply over it.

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

Activation sends the `on_change` action with the requested state as `checked`. `on_toggle_with(&mut actions, |checked| ...)` binds a callback instead. `.indeterminate(true)` shows a dash on a checkbox and removes a progress bar's fill. Radios with the same `.name("size")` form a group that arrow keys move through. `label(...).for_id(id)` activates the control or focuses a text entry. Native hosts paint the marks with `quaui::paint::indicator`.

## Size text to its content

Text, buttons and labels without a width or height are measured when the surface compiles. A column stretches text to its width and wraps it there. A row starts each item at its natural width and shrinks it no narrower than its longest word, as CSS flexbox does. Rows and columns without a size grow to fit their children. Buttons keep their label on one line unless `white_space` says otherwise.

Without fonts, `compile()` measures with `EstimatedText`. It gives exactly the metrics of the TSX compiler's estimate, so both versions of a view resolve the same boxes. A host that paints real fonts measures with them:

```rust
struct Fonts { /* the host's shaping engine */ }

impl TextMeasure for Fonts {
    fn measure(&mut self, text: &str, style: &Paint, max_width: Option<f64>) -> TextSize {
        // Shape `text` with the style's font, wrapping to `max_width` when present.
        let (width, height) = self.layout(text, style, max_width);
        TextSize { width, height }
    }
}

let surface = view.compile_with(&mut fonts)?;
```

`max_width` is `None` for the natural width and `Some(0.0)` for the narrowest wrapping. Results are snapped to 1/64 px. A closure `|text, style, max_width| TextSize { .. }` also works, and `compile_in_with(width, height, &mut fonts)` measures inside a stage.

## Handle keys, pointers and scrolling

`on_key_down`, `on_pointer_down`, `on_pointer_up`, `on_pointer_move`, `on_pointer_enter`, `on_pointer_leave` and `on_scroll` bind an action to each kind of input. The host adds the event to the intent.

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

Read the data with `intent.key()`, `intent.key_code()`, `intent.modifiers()`, `intent.pointer()` and `intent.scroll_offset()`. Pointer positions are logical pixels relative to the element. A key goes to the innermost focused element with a binding, and the host makes such an element focusable. `on_with(&mut actions, Event::PointerDown, |intent| ...)` binds a callback named `{id}:pointerDown`. A disabled element sends no input intents. Native hosts report input with `intent.with_key(..)`, `with_pointer(x, y, button)` and `with_scroll(x, y)`, so applications read the same data in every backend.

## Run the checked-in example

From the QuaUI repository root, run the example below. It writes the resolved button as JSON for this site's DOM preview. Native hosts can paint the Rust value directly.

```sh
cargo run --locked --manifest-path native/Cargo.toml --example continue_button
```

The [todo example](https://github.com/QuaDevTeam/QuaUI/tree/main/examples/todo) is a complete application written in both languages, and its tests check that they resolve the same surfaces. Its native window paints the Rust surface with wgpu and edits text through the host:

```sh
cargo run --release --manifest-path examples/todo/native/Cargo.toml
```

Compose subtrees using `div`, `row`, `column`, `grid` or `panel`. Use `child` for one element or string and `children` to append an array or iterator. Set `Element.layout` directly for advanced Taffy styles. Controls, interaction states, provenance and transitions remain available through `Element.node`. [Layout and paint](/docs/en/layout)
