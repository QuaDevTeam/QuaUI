---
title: "QuaUI handbook"
description: "Understand QuaUI's architecture, unidirectional data flow, and how to build cross-platform interfaces in Rust or TSX."
image: "/brand/quaui.png"
order: 0
---

QuaUI embeds in existing applications and game engines. Compose interfaces in pure Rust with chainable modifiers, or author them in TypeScript JSX (TSX) with typed inline styles and QSS stylesheets. Both paths resolve to the exact same `Surface` snapshot—carrying stable node IDs, logical-pixel bounds, resolved paint properties, accessibility metadata, interaction intents, and media requests—for a browser DOM, a scene graph, or a native Rust/wgpu host to render.

This page covers `@quajs/quaui` 0.3 and the Rust crates on `main`. In Rust, file pickers, lists and shared choice callbacks are unreleased. To upgrade, see the [migration guide](/docs/en/migration).

## Data flow

Application state stays in the app while transient UI state stays in the host:

```text
Application State
   │
   ▼  Rust prelude / TSX + QSS
Element Tree (Element / QuiNode)
   │
   ▼  compile() / compileQuiTsxProjection()   ← layout, text measurement, style resolution
Resolved Surface (Surface)
   │
   ▼  DOM / Scene Graph / NativePaintHost     ← paint, clipping, hit testing, focus & scroll
User Input ──▶ Intent ──▶ Update State ──▶ Submit Next Surface
```

The application constructs an element tree from its current state and calls `compile()` (Rust) or `compileQuiTsxProjection()` (TSX) to resolve logical-pixel bounds synchronously. The host paints that `Surface` in CSS stacking order while owning focus, carets, IME composition, scroll offsets, asset URL leases, and media players. User interactions arrive back as structured `Intent` values carrying an action name and event metadata; the application only recompiles when its state changes, while hover, focus, and scrolling reuse the existing surface.

## Choosing between Rust and TSX

Both paths share the same box model, controls, paint attributes, and input events, and cross-language fixtures require field-for-field parity on the output `Surface`. Choose whichever fits your stack:

| Aspect | Pure Rust (`quaui` crate) | TSX + QSS (`@quajs/quaui`) |
| --- | --- | --- |
| Runtime dependencies | Rust toolchain only; no JS runtime or JSON serialization | Node.js, browser, or embedded JavaScript runtime |
| Authoring style | GPUI/Tailwind-style chainable modifiers and `Class` values | JSX components, typed `UiStyle` objects, and QSS/SCSS stylesheets |
| Event handling | Local closures via `.on_click_with(&mut actions, f)` or named actions | Action strings and `action(name, params)` routed to `actions` or `onIntent` |
| Layout engine | Taffy | TypeScript layout engine aligned pixel-for-pixel with Taffy |
| Best fit | Native desktop/game engines (wgpu), zero-JS Rust apps | Web apps, scripted UIs, hot-reloadable or web-team workflows |

You can inspect and click the compiled Rust and TSX versions of the same button side by side on the homepage: [open the live example](/en).

## Reading guide

| Section | Topics |
| --- | --- |
| [Pure Rust authoring](/docs/en/rust) | Adding `quaui`, composing with `prelude`, grouping `Class` styles, binding callbacks or named actions, forms, and font measurement |
| [TSX and QSS authoring](/docs/en/tsx) | Setting up JSX, typing `UiStyle`, sharing QSS rules, mounting the DOM backend, and browser text measurement |
| [Layout and paint](/docs/en/layout) | Box sizing, container modes, intrinsic sizing, positioning, transforms, stacking contexts, and QSS scope |
| [Media and layer effects](/docs/en/media) | Declaring images, audio, and video with package provenance, plus WGSL subtree shaders |
| [Host integration](/docs/en/hosts) | Wiring the DOM backend, a scene graph, or a native `NativePaintHost` (including `PreparedSurface` culling) |
| [Layout and scroll state](/docs/en/layout-state) | Reading node bounds, scroll metrics, hit tests, and layout diffs synchronously, and writing virtual lists |
| [Rust and TSX reference](/docs/en/reference) | Side-by-side table pairing every Rust builder method with its TSX and QSS spelling |
| [API Reference](/docs/en/api) | Full specs for [Rust API](/docs/en/api/rust), [TSX API](/docs/en/api/tsx), [QSS Properties](/docs/en/api/qss), and [Surface Contract](/docs/en/api/surface-contract) |

The repository also includes [examples/todo](https://github.com/QuaDevTeam/QuaUI/tree/main/examples/todo), a todo app written twice with identical layout in TSX (browser DOM) and Rust (native wgpu window). Its test suite replays one recorded session through both versions to verify identical surfaces.
