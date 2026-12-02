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

<p align="center"><a href="https://ui.quaengine.com/en/">Live example</a> · <a href="https://ui.quaengine.com/docs/en/rust/">Rust guide</a> · <a href="https://ui.quaengine.com/docs/en/tsx/">TSX guide</a> · <a href="https://ui.quaengine.com/docs/en/api/">API Reference</a> · <a href="README.zh-CN.md">简体中文</a></p>

## Write a menu in Rust

```rust
use quaui::prelude::*;

fn menu(actions: &mut Actions<'_>, resume: fn()) -> Result<Surface, LayoutError> {
    let resume = button("Continue")
        .id("resume")
        .size(160, 44).bg(rgb(0xa34161)).text_color(white())
        .hover(|s| s.bg(rgb(0x85344f)))
        .focus_visible(|s| s.bg(rgb(0x573361)))
        .on_click_with(actions, resume);

    column().size(240, 100).gap(8)
        .child(text("Paused").size(240, 24))
        .child(resume)
        .compile()
}
```

Create one `Actions::new()` for the screen. The native host draws with `surface.paint(&mut host)` and calls `actions.dispatch(intent)` on input to run the supplied `resume` function. Multiple buttons can share `.on_click("resume")`. To reuse a style, group its modifiers with `let primary = class(|e| ...)` and apply `.class(&primary)`. [Rust guide](https://ui.quaengine.com/docs/en/rust/)

## Write the same menu in TSX

```tsx
import { Button, Column, Text } from '@quajs/quaui'
import { compileQuiTsxProjection } from '@quajs/quaui/runtime'
import { createDomSurface } from '@quajs/quaui/web'

function mountMenu(stage: HTMLElement, resume: () => void) {
  const menu = <Column style={{ width: 240, height: 100, gap: 8 }}>
    <Text width={240} height={24}>Paused</Text>
    <Button id="resume" onClick="resume" style={{
      width: 160, height: 44, backgroundColor: '#a34161', color: '#ffffff',
      ':hover': { backgroundColor: '#85344f' },
      ':focus-visible': { backgroundColor: '#573361' },
    }}>Continue</Button>
  </Column>
  const dom = createDomSurface({ container: stage, actions: { resume } })
  dom.update(compileQuiTsxProjection(menu).root)
  return dom.dispose
}
```

Numeric lengths in `style` use logical pixels. Each interaction state lists only what changes. Extract a reusable object with `const primary = { … } satisfies UiStyle`, or share selector rules in QSS. The TSX guide covers installation, mounting and actions with parameters. [TSX guide](https://ui.quaengine.com/docs/en/tsx/)

## Choose a backend

| Host | Entry | Integration |
| --- | --- | --- |
| Browser | `@quajs/quaui/web` | Reconcile real DOM controls, dispatch intents and lease asset URLs. |
| Scene graph | `@quajs/quaui/scene` | Map logical boxes, images and players onto host-owned scene nodes. |
| Native | `quaui::renderer` | Implement `NativePaintHost` for drawing, clipping and input picking. QuaEngine uses this path with wgpu. |

Both authors can describe text, controls, images, audio, video, `<Embed>` host-bound slots (TSX `Embed` / `defineQuiEmbed`, Rust `embed`, with live slot-to-content and GPU texture rebinding across DOM, scene, and wgpu hosts) and layer effects. Media decoding belongs to the host. A supporting wgpu host can dynamically plan rendering pipelines from resolved CSS and apply offscreen post-processing or WGSL shaders only when needed. See [media and effects](https://ui.quaengine.com/docs/en/media/) and [host integration](https://ui.quaengine.com/docs/en/hosts/).

QSS follows a [documented CSS subset](https://ui.quaengine.com/docs/en/layout/). The [property registry](src/compiler/registry/qss.ts) and [acceptance cases](test/qss-acceptance.test.ts) list supported syntax. `@quajs/quaui/compiler` also offers formatting, diagnostics and optional build-time Sass.

## Run a complete app

[examples/todo](examples/todo) is a todo list written twice with the same layout: in TSX for the browser and in Rust for a native wgpu window. It covers text entry, filters, a scrolling list and toggle buttons. Its tests replay one session through both versions and require identical surfaces.

```sh
pnpm --dir examples/todo/web install --frozen-lockfile && pnpm --dir examples/todo/web dev
cargo run --release --manifest-path examples/todo/native/Cargo.toml
```

## Develop and verify

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm exec playwright install chromium
pnpm test:chromium
cargo test --locked --manifest-path native/Cargo.toml
```

The [Rust fixture](native/examples/support/parity.rs) and [TSX fixture](test/fixtures/authoring.tsx) exercise identical geometry, stacking and media. The Chromium suite compares output against independently authored HTML and CSS. See the [docs workspace](docs/README.md) for site development and the [Apache 2.0 license](LICENSE) for licensing.
