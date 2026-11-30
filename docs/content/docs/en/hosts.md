---
title: "Host integration"
description: "Connect the DOM, a scene graph or a native paint host to application input and resource lifetimes."
image: "/brand/quaui.png"
order: 5
---

## DOM

Mount with `createDomSurface({ container, actions: { advance }, acquireAsset })` to connect the `advance` action to the application function. Supply `onIntent` to receive other actions and custom events. Repeated calls to `update(root)` on that instance reuse DOM elements and players by node ID. An asset provider returns a lease with `dispose()`. Safe relative URLs also work directly. Form tags render real `<input>`, `<textarea>` and progress elements with `appearance: none`, so the authored style is the whole look while the browser keeps keyboard and form semantics. Call `dispose()` when unmounting. [Complete TSX example](/docs/en/tsx)

## Scene graph

Call `renderSceneSurface(root, parent, options)` from `@quajs/quaui/scene`. Implement creation, placement and painting in `options.nodes` and connect host resources with `resolveImage` and `presentMedia`. The host tears down its nodes and leases and routes clicks to the projected intents. `setNodeText` receives a text field's value, or its placeholder with `placeholder: true` while the field is empty. `setNodeIndicator` receives a checkbox's check or dash, a radio's dot or a progress fill in node coordinates.

## Native paint

This minimal host records node IDs and paint ranks. It lets you inspect a layout before connecting a graphics device.

```rust
use quaui::prelude::*;
use quaui::renderer::{NativePaintHost, PaintNode};
use quaui::UiSurfaceNodeRect;

#[derive(Default)]
struct DrawList(Vec<(usize, String)>);

impl NativePaintHost for DrawList {
    type Clip = UiSurfaceNodeRect;
    type Mark = ();

    fn clip(&self, bounds: UiSurfaceNodeRect) -> Self::Clip { bounds }

    fn paint(&mut self, entry: &PaintNode<'_, Self::Clip>) {
        self.0.push((entry.span.start, entry.node.id.clone()));
    }
}

fn main() -> Result<(), LayoutError> {
    let surface = button("Continue").id("next").size(152, 48).compile()?;
    let mut host = DrawList::default();
    surface.paint(&mut host);
    host.0.sort_by_key(|(rank, _)| *rank);
    assert_eq!(host.0[0].1, "next");
    Ok(())
}
```

A drawing backend reads paint properties from `entry.node`, obtains offset bounds with `entry.offset.rect(entry.node.bounds)`, applies ancestor `entry.clips` and resolves resources with `entry.provenance`. The `finish` callback can composite a subtree when it closes. Call `quaui::renderer::paint_surface` directly for a nonzero starting offset.

A host that repaints one surface many times, for hover, focus or scrolling, wraps it once in `quaui::renderer::PreparedSurface`. It resolves paint order a single time and keeps it while `set_scroll_offset(id, x, y)` moves a viewport. `paint(&mut host)` reports every node. `paint_visible(viewport, &mut host)` skips subtrees that cannot reach the viewport or escape their clipping ancestors and keeps the same ranks, so a frame costs about as much as what is on screen. Text that nothing clips may overflow its box as in CSS, so its default extent is generous. A host that measures text can pass exact extents with `PreparedSurface::with_ink`. Collect focus order from `paint`, because `paint_visible` leaves out offscreen nodes.

A text field's control holds the application's `value`. The host owns focus, the caret, selection and IME composition. Paint `entry.node.painted_text()`, which returns the placeholder and `true` while the field is empty, and draw the placeholder in a muted color. After an edit, deliver `control.text_field_intent(false, &text)`. On Enter, deliver `control.text_field_intent(true, &text)`. When a new surface carries a different value, such as an empty field after a submit, adopt it. Scroll positions also belong to the host: keep each viewport's offset by node ID and set `scroll_offset_y` before painting and picking. The todo example's [window host](https://github.com/QuaDevTeam/QuaUI/tree/main/examples/todo/native) does both with wgpu.

Checkboxes, radios and progress bars paint a mark over their box. `quaui::paint::indicator(node, bounds, style)` returns the check, dash, dot or fill in stage coordinates with the geometry the DOM and scene backends use. Draw it in the style's `color`. On activation, deliver `control.toggle_intent()`, which carries the requested `checked` state. Radios sharing a `name` move with arrow keys. A node with `label_for` forwards activation to that node, or focuses it when it is a text entry. In TypeScript, `nativeUiSurfaceIndicator` from `@quajs/quaui/runtime` returns the same geometry.

When input hits a control, call `actions.dispatch(intent)` with its intent. A return value of `false` lets the application handle that event itself. The application owns state and supplies the next surface. QuaEngine's wgpu renderer is one such native consumer. [QuaEngine documentation](https://quaengine.com)
