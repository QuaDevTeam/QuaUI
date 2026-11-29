<h1 align="center">
  <a href="https://ui.quaengine.com/en/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="assets/brand/readme-dark.png">
      <img src="assets/brand/readme-light.png" width="100%" alt="QuaUI · Rust, TSX and QSS · a cherry-blossom origami crane">
    </picture>
  </a>
</h1>

<p align="center"><b>Cross-platform UI in pure Rust or TSX with QSS.</b><br>
Compose a typed surface in logical pixels and render it in the DOM, a scene graph or a native host.</p>

<p align="center"><a href="https://ui.quaengine.com/en/">Live example</a> · <a href="https://ui.quaengine.com/docs/en/rust/">Rust guide</a> · <a href="https://ui.quaengine.com/docs/en/tsx/">TSX guide</a> · <a href="README.zh-CN.md">简体中文</a></p>

## Write a menu in Rust

```rust
use quaui::prelude::*;

fn menu() -> Result<Surface, LayoutError> {
    column("menu")
        .size(240.0, 100.0)
        .gap(8.0)
        .child(text("title", "Paused").size(240.0, 24.0))
        .child(button("resume", "Continue").size(160.0, 44.0).on_click("resume"))
        .compile(240.0, 100.0)
}
```

The `quaui` crate lives in [native/](native). Its constructors, styles and intents come from one prelude. Pass a typed surface directly to `surface.paint(&mut host)`. The host draws the controls and handles `resume`. Recompile when content or layout inputs change.

## Or use TSX and QSS

```tsx
import { Button, Column, Text, makeIntent } from '@quajs/quaui'
import { analyzeQssSource, compileQuiTsxProjection } from '@quajs/quaui/runtime'

const tree = (
  <Column id="menu">
    <Text id="title">Paused</Text>
    <Button id="resume" onClick={makeIntent('ui/intent', 'resume')}>Continue</Button>
  </Column>
)
const qss = analyzeQssSource(`
  Column { width: 240px; height: 100px; gap: 8px; }
  Text { width: 240px; height: 24px; }
  Button { width: 160px; height: 44px; }
`)
const surface = compileQuiTsxProjection(tree, { qss })
```

Set TypeScript's `jsx` to `react-jsx` and `jsxImportSource` to `@quajs/quaui`. Mount `surface.root` with `createDomSurface` from `@quajs/quaui/web`, update it when state changes and dispose it when unmounting. The [TSX guide](https://ui.quaengine.com/docs/en/tsx/) includes installation and a complete browser example.

## Choose a backend

| Host | Entry | Integration |
| --- | --- | --- |
| Browser | `@quajs/quaui/web` | Reconcile real DOM controls, dispatch intents and lease asset URLs. |
| Scene graph | `@quajs/quaui/scene` | Map logical boxes, images and players onto host-owned scene nodes. |
| Native | `quaui::renderer` | Implement `NativePaintHost` for drawing, clipping and input picking. QuaEngine uses this path with wgpu. |

Both authors can describe text, controls, images, audio, video and layer effects. Media decoding belongs to the host. A supporting wgpu host can apply WGSL shaders to an isolated subtree. See [media and effects](https://ui.quaengine.com/docs/en/media/) and [host integration](https://ui.quaengine.com/docs/en/hosts/).

QSS follows a [documented CSS subset](https://ui.quaengine.com/docs/en/layout/). The [property registry](src/compiler/registry/qss.ts) and [acceptance cases](test/qss-acceptance.test.ts) list supported syntax. `@quajs/quaui/compiler` also offers formatting, diagnostics and optional build-time Sass.

## Develop and verify

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm exec playwright install chromium
pnpm test:chromium
cargo test --locked --manifest-path native/Cargo.toml
```

The [Rust fixture](native/examples/support/parity.rs) and [TSX fixture](test/fixtures/authoring.tsx) exercise identical geometry, stacking and media. The Chromium suite compares output against independently authored HTML and CSS. See the [docs workspace](docs/README.md) for site development and the [Apache 2.0 license](LICENSE) for licensing.
