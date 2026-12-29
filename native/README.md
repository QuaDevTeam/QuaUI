# QuaUI

Build a UI in Rust and lay it out with Taffy. A host can paint the resulting surface directly or exchange it with the [TSX runtime](https://www.npmjs.com/package/@quajs/quaui). Coordinates are logical pixels.

```sh
cargo add quaui
```

```rust
use quaui::prelude::*;

fn main() -> Result<(), LayoutError> {
    let surface = row()
        .gap(8)
        .child(button("Resume").size(96, 44).on_click("resume"))
        .child(button("Exit").size(96, 44).on_click("exit"))
        .compile()?;
    assert_eq!(surface.root.unwrap().children[1].bounds.x, 104.0);
    Ok(())
}
```

Implement `quaui::renderer::NativePaintHost` to draw the surface. Enable the `wgpu` feature for the optional WGSL layer pipeline. Windowing, display modes and vector drawing live in `quaui-desktop`, `quaui-display` and `quaui-vector`.

[Authoring guide](https://ui.quaengine.com/docs/en/rust/) · [Host integration](https://ui.quaengine.com/docs/en/hosts/) · [Todo example](https://github.com/QuaDevTeam/QuaUI/tree/main/examples/todo/native)
