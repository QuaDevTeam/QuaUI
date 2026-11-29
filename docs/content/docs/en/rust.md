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

`column` lays children out vertically and `gap` separates adjacent children. Sizes and padding use logical pixels. With `border_box` the 240 × 132 menu includes its padding. Reserve space for text, as `height(24.0)` does here, so hosts share the same line box. The arguments to `compile` describe available layout space.

## Bind a function and reuse a style

`on_click_with` binds a function to the control's ID. It also accepts closures that capture local values. This button shares a style function and changes one color on hover or keyboard focus.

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

Create an `Actions::new()` for the screen. When the input host delivers an intent, call `actions.dispatch(intent)`. A match calls the handler once and returns `true`. Give each control a unique ID in the tree and keep it stable across updates. Rebinding a name replaces its handler. In a long-lived table, release a removed control's callback with `actions.unbind("resume")`.

Capture a local argument directly, for example `.on_click_with(&mut actions, move || save(slot))`. For an action used by several controls or delivered to another host, bind the same action name and include any parameters with it.

```rust
let save_slot = button("slot-2", "Save").on_click(action("save").param("slot", 2));
```

Register the handler once with `actions.bind("save", |intent| { /* read intent.metadata["slot"] */ })`. To disable and dim a button, use `.when(!can_save, |b| b.disabled(true).opacity(0.45))`. A disabled button keeps its layout and skips activation and interactive styles.

Once the host implements `NativePaintHost`, call `pause_menu()?.paint(&mut host)`. Recompile when content or available space changes and reuse the resulting `Surface` across frames. [Host integration](/docs/en/hosts)

## Run the checked-in example

From the QuaUI repository root, run the example below. It writes the resolved button as JSON for this site's DOM preview. Native hosts can paint the Rust value directly.

```sh
cargo run --locked --manifest-path native/Cargo.toml --example continue_button
```

Compose subtrees using `row`, `column`, `grid` or `panel`. Use `child` for one element and `children` to append an array or iterator. Set `Element.layout` directly for advanced Taffy styles. Controls, interaction states, provenance and transitions remain available through `Element.node`. [Layout and paint](/docs/en/layout)
