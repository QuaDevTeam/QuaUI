# quaui-vector

Render SVG images and QuaUI Canvas draw lists with Vello on a host-owned wgpu 30 device.

```sh
cargo add quaui-vector
```

```rust
use quaui_vector::{ParsedSvg, SvgLoadOptions};

let svg = ParsedSvg::from_str(
    r#"<svg xmlns="http://www.w3.org/2000/svg" width="20" height="12"/>"#,
    &SvgLoadOptions::default(),
).unwrap();
assert_eq!(svg.intrinsic_size(), (20.0, 12.0));
```

Use `VectorRenderer` for GPU rendering or append the parsed image to a Vello scene. The host resolves asset bytes and owns the device and presentation loop.

[QuaUI media guide](https://ui.quaengine.com/docs/en/media/)
