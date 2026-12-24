---
title: "API Reference"
navTitle: "API Reference"
description: "Public API reference for the Rust quaui crate, @quajs/quaui TypeScript entry points, QSS properties, and the shared surface contract."
image: "/brand/quaui.png"
order: 8
---

This section documents the public types, function signatures, defaults, and host contracts for the Rust `quaui` crate and the `@quajs/quaui` npm package.

```rust
use quaui::prelude::*;
```

```tsx
import { Column, Button, action, type UiStyle } from '@quajs/quaui'
import { compileQuiTsxProjection } from '@quajs/quaui/runtime'
```

## Reference pages

| Page | Contents |
| --- | --- |
| [Rust API](/docs/en/api/rust) | `quaui::prelude`, `author` constructors, `Element`, `Styled`, `Transformable`, intents, queries, text measurement, and rendering |
| [TypeScript / TSX API](/docs/en/api/tsx) | `@quajs/quaui` components, intent helpers, `/runtime`, `/compiler`, `/web`, `/scene`, and `/asset-references` |
| [QSS Properties](/docs/en/api/qss) | Selectors, pseudo-states, supported CSS properties, `UiStyle` keys, and SCSS compilation |
| [Surface Contract](/docs/en/api/surface-contract) | Shared `Surface` JSON/typed fields, control descriptors, event metadata keys, provenance, and WGSL bindings |
| [Rust & TSX Reference](/docs/en/reference) | Side-by-side lookup pairing Rust builder methods with TSX props and QSS declarations |

## Rust modules

| Module / feature | Exports |
| --- | --- |
| `quaui::prelude` | Constructors, `Element`, `Styled`, `Transformable`, `Class`, `Color`, units, `Actions`, `Surface`, `Event`, `Intent`, `TextMeasure` |
| `quaui::author` | Low-level builder module; re-exports `taffy` and `LayoutError` |
| `quaui::text` | `TextMeasure` trait, `EstimatedText`, `estimate`, and typography constants |
| `quaui::query` | `ScrollMetrics`, `ScrollAlign`, `LayoutChange`, `LayoutChangeKind`, and `Surface` query methods |
| `quaui::renderer` | `NativePaintHost`, `PaintNode`, `Offset`, `paint_surface`, `PreparedSurface`, `Ink`, `default_ink` |
| `quaui::paint` | Form mark geometry (`indicator` / `Indicator`) and safe style resolvers (`resolve_*`) |
| `quaui::controls` | What input does to sliders, drop-downs and text fields, for hosts that draw them (`RangeDrag`, `SelectPopup`) |
| `quaui::pointer` | Double-clicks, context menus, the wheel and drags, for hosts that paint surfaces themselves (`Pointer`) |
| `quaui::stacking` | CSS paint ranks and subtree spans (`PaintOrder`, `PaintSpan`) |
| `quaui::shader_pipeline` | `ShaderKind` and async `compile` (requires the `wgpu` feature) |

## TypeScript entry points

| Entry point | Environment | Exports |
| --- | --- | --- |
| `@quajs/quaui` | Any TS / JS | All 27 UI components, `Fragment`, `action` / `makeIntent` / `ui` / `isQuiIntent`, component props, and `UiStyle` |
| `@quajs/quaui/jsx-runtime` | Compiler auto-import | Resolved via `"jsxImportSource": "@quajs/quaui"` in `tsconfig.json` (also `jsx-dev-runtime`) |
| `@quajs/quaui/runtime` | Browser / Node / embedded JS | Platform-neutral TSX compiler, QSS parser/validator, surface queries, text estimation, form control rules, and indicator geometry |
| `@quajs/quaui/compiler` | Node / build tools / IDEs | Superset of `/runtime` adding optional `sass-embedded` (`compileQssScss`), requirement collectors, and registries |
| `@quajs/quaui/web` | Browser | DOM reconciler `createDomSurface`, shared drags `createDomPointer`, and browser font measurer `createDomTextMeasure` |
| `@quajs/quaui/scene` | Any JS / TS scene engine | Scene-graph renderer `renderSceneSurface`, `paintSceneNode`, `sceneMediaBox`, and host interfaces |
| `@quajs/quaui/asset-references` | Any TS / JS | Package asset path and forbidden executable extension guards |
