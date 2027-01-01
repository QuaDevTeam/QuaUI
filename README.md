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

Install [`quaui`](https://crates.io/crates/quaui) with `cargo add quaui` for Rust or run `pnpm add @quajs/quaui` for TSX. Desktop hosts can add `quaui-desktop`, `quaui-display` and `quaui-vector` as needed.

This branch matches `@quajs/quaui` 0.3 and includes unreleased Rust APIs. See the [migration guide](docs/content/docs/en/migration.md) if you upgrade, use the published crates or maintain a custom host.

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

For forms over a page, use `dialog`, `drawer` or `popup` in Rust and `Dialog`, `Drawer` or `Popup` in TSX. They share backdrop dismissal, Tab navigation and focus restoration. See the [Rust examples](docs/content/docs/en/rust.md#focus-and-dialogs) and [TSX examples](docs/content/docs/en/tsx.md#focus-and-dialogs).

Panels and backdrops are transparent by default. Supply the container, header, close button and footer that fit your design. Use a controlled password field with your own reveal button, or style a `FilePicker` / `file_picker` to open the system chooser.

Any button can call `pickFiles()` from `@quajs/quaui/web` during a user gesture or `quaui_desktop::FilePickerOptions::default().pick_files(None)` on the UI thread with the `file-picker` feature. You can also [open a hidden picker by id](docs/content/docs/en/hosts.md#file-selection). The system owns the chooser window.

Use `List` and `ListItem` (`list` and `list_item`) for a scrollable list. [`VirtualList` and `virtual_list`](docs/content/docs/en/layout-state.md#virtual-list-patterns) render only the visible equal-height rows and a small buffer.

## Page transitions

Use `PageTransition.enter(now, durationMs)` or `PageTransition.exit(now, durationMs)` from `@quajs/quaui/runtime`. Rust hosts use `quaui::page::PageTransition` with the same millisecond clock. Sample `opacity(now)`, call `reverse` on interrupted navigation and remove outgoing paint when `done(now)` is true. Keep a common background mounted and disable input on outgoing pages. The Web surface's `setPageOpacity` preserves backdrop blur through transparent containers. A zero duration finishes immediately.

## Choose a backend

| Host | Entry | Integration |
| --- | --- | --- |
| Browser | `@quajs/quaui/web` | Reconcile real DOM controls, SVG/raster images, 2D vector `Canvas`, intents and asset URL leases. |
| Scene graph | `@quajs/quaui/scene` | Map logical boxes, images, `Canvas` drawings and players onto host-owned scene nodes. |
| Desktop or offscreen | `quaui-desktop` | Configure native windows, independent floating panels, window messages and optional `wgpu 30` presentation. |
| GPU vector (`SVG` & `Canvas`) | `quaui-vector` | Render `.svg`/`.svgz` `Image` assets and `Canvas` draw lists on `wgpu 30` (`vello`) with bounded L1/L2/L3 caches. |
| Native | `quaui::renderer` | Implement `NativePaintHost` for drawing, clipping and input picking. QuaEngine uses this path with wgpu. |

Both authors can describe text, controls, raster and SVG images (`Image` auto-detects `.svg`/`.svgz`), audio, video, 2D vector `Canvas` surfaces, `<Embed>` host-bound slots (TSX `Embed` / `defineQuiEmbed`, Rust `embed`, with live slot-to-content and GPU texture rebinding across DOM, scene, and wgpu hosts) and WGSL layer effects (including read-only float storage buffers via `LayerShader::data`). Media decoding belongs to the host. A supporting wgpu host can dynamically plan rendering pipelines from resolved CSS and apply offscreen post-processing or WGSL shaders only when needed. See [media and effects](https://ui.quaengine.com/docs/en/media/) and [host integration](https://ui.quaengine.com/docs/en/hosts/).

QSS follows a [documented CSS subset](https://ui.quaengine.com/docs/en/layout/). The [property registry](src/compiler/registry/qss.ts) and [acceptance cases](test/qss-acceptance.test.ts) list supported syntax. `@quajs/quaui/compiler` also offers formatting, diagnostics and optional build-time Sass.

## Run a complete app

[examples/todo](examples/todo) is a todo list written twice with the same layout: in TSX for the browser and in Rust for a native wgpu window. It covers text entry, filters, a scrolling list and toggle buttons. Its tests replay one session through both versions and require identical surfaces.

```sh
pnpm --dir examples/todo/web install --frozen-lockfile && pnpm --dir examples/todo/web dev
cargo run --release --manifest-path examples/todo/native/Cargo.toml
```

Add `-- --multi-window` to the Cargo command for a main window and a synchronized floating palette. Use `-- --floating` for the palette alone, or `-- --floating --headless palette.png` for an offscreen render. Use `mode: "fullscreen"` in a window configuration for borderless fullscreen and automatic VRR selection on supported outputs. Windows can use native decorations or authored chrome, per-pixel transparency, rounded corners, size bounds and system-button permissions. Rust and TSX views share mount, update and unmount intents. [Desktop hosts and lifecycle](docs/content/docs/en/hosts.md)

Layout and hit testing use logical pixels. Each window paints text and geometry at its current display density after resizing. The Web host exposes `observeDomViewport` for responsive mounts. Add `-- --headless todo.png --scale 1.5` to render the 480 × 640 example at 720 × 960 physical pixels.

## Repository layout

| Path | Role |
| --- | --- |
| `src/` | TypeScript JSX runtime, QSS/Sass compiler, logical layout, DOM (`web/`) and scene (`scene/`) backends (`@quajs/quaui`). |
| `test/` | Vitest parity/unit tests, cross-language fixtures (`test/fixtures/`), and Playwright Chromium suites (`test/chromium/`). |
| `native/` | Core pure-Rust crate `quaui` (authoring builders, Taffy layout, surface contract, `NativePaintHost`, optional `wgpu 30` shader pipeline). |
| `vector/` | Optional `quaui-vector` crate (`wgpu 30` + `vello` GPU renderer for `.svg`/`.svgz` `Image` assets and `Canvas` nodes). |
| `desktop/` | Optional `quaui-desktop` crate (`winit 0.30` windows, transparent rounded frames, optional `wgpu 30` presentation). |
| `display/` | Optional `quaui-display` crate (OS display refresh rate and fullscreen VRR capability detection). |
| `examples/todo/` | Complete Todo app written in both TSX (`web/`) and Rust (`native/`). |
| `docs/` | Bilingual svedocs documentation site (`ui.quaengine.com`). |
| `bench/` | Native and web layout/paint benchmark suites. |

## Develop and verify

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm exec playwright install chromium
pnpm test:chromium
cargo test --locked --manifest-path native/Cargo.toml
cargo test --locked --manifest-path native/Cargo.toml --features wgpu
cargo test --locked --manifest-path vector/Cargo.toml
cargo test --locked --manifest-path desktop/Cargo.toml --all-features
```

On a desktop with a running window manager, set `QUAUI_TEST_DISPLAY=1` for the desktop tests to exercise native window creation, live updates and independent close.

The [Rust fixture](native/examples/support/parity.rs) and [TSX fixture](test/fixtures/authoring.tsx) exercise identical geometry, stacking and media. The Chromium suite compares output against independently authored HTML and CSS. See the [docs workspace](docs/README.md) for site development and the [Apache 2.0 license](LICENSE) for licensing.
