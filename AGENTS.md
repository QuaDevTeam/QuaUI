# QuaUI

QuaUI is a cross-platform UI renderer with two first-class authoring paths. Authors can compile TypeScript JSX (TSX) with QSS, a subset of W3C CSS, or construct a UI entirely in Rust. Both paths must express the same surface features and use the same rendering path on each backend. Broader CSS support, potentially the full standard, is a long-term goal.

## Scope

- Keep the TSX runtime, component props, CSS parsing and validation, selector matching, layout, and resolved surface contract in this repository. Keep browser APIs in the DOM backend. Prefer the constructors and chainable modifiers in `quaui::prelude` for Rust examples. They configure the same `author::Element`, Taffy layout and typed paint nodes available to advanced callers. Name new modifiers after their GPUI and Tailwind counterparts (`w`, `p`, `flex_col`, `items_center`, `text_color`), accept plain numbers as logical pixels, and put paint modifiers on the `Styled` trait so element and pseudo-state styles share them. Elements without an ID use the TSX `Kind:N` fallback naming. Native hosts implement `renderer::NativePaintHost` and can call `surface.paint(&mut host)`.
- For a local Rust callback, use `on_click_with(&mut actions, callback)` and dispatch the incoming intent through that screen’s `Actions`. For shared or parameterized actions use `on_click("name")` or `action("name").param(key, value)`. Group reusable modifiers with `class(|e| ...)` and apply them with `.class(&primary)` and specify only changed paint in `.hover`, `.active` or `.focus_visible`. TSX takes action names and typed inline QSS styles, including pseudo-state overrides.
- Form tags mirror HTML elements: `Checkbox`, `Radio`, `TextField`, `TextArea`, `Progress` and `Label` (Rust `checkbox`, `radio`, `text_field`, `text_area`, `progress`, `label`). The application owns their state. The author supplies their whole look as with CSS `appearance: none`, and `:checked` (Rust `.checked`) resolves when compiled. Hosts paint marks from the shared geometry in `quaui::paint::indicator` and `nativeUiSurfaceIndicator`, and report activation with `toggle_intent` or `text_field_intent`. What input does to sliders, selects and text entry lives once per language, in `native/src/controls.rs` and `src/compiler/shared/controls.ts`, and must stay identical: both replay `test/fixtures/control-rules.json`.
- The application supplies state and handles intents. Backends own transient resources such as DOM elements, focus, scroll positions, image leases, and native drawing handles. Package provenance travels with the surface so a host can resolve the correct asset.
- Keep game progression, persistence, asset transport, target selection, and engine event buses in the consuming application. Every public entry must build in a checkout of QuaUI alone.

## Authoring and rendering parity

- Represent every paint, accessibility, interaction, media and animation feature in the shared surface contract. Keep both its TypeScript and Rust representations in sync. Rust callers must be able to supply the typed tree directly without starting JavaScript or serializing a frame.
- Rust and TSX must express the same features with the same results. Layout follows CSS as Chromium implements it:
  - Row and Column are flexboxes, Grid has equal tracks, Stack overlays, and other containers flow as CSS blocks.
  - `position: fixed`, which the TSX `x` / `y` props and Rust `.at()` are shorthand for, places a box at stage coordinates.
  - Rust uses Taffy. The TSX engine in `src/compiler/projection/{flow,intrinsic}.ts` must match it.
  - Text, Button and Label without a size are measured by a host `TextMeasure` or `measureText`. The default estimate in `native/src/text.rs` and `src/compiler/projection/text-measure.ts` must stay identical.
  - A text with `Span`s compiles to `runs`. Their line breaking lives once per language, in `native/src/text_layout.rs` and `src/compiler/shared/text-layout.ts`, and must stay identical: both replay `test/fixtures/text-layout.json`, and `test/chromium/text.mjs` compares it with the browser. Hosts draw its fragments instead of breaking lines themselves.
  - Every new modifier, prop or layout rule needs a case in a cross-language fixture (`test/fixtures/{layout,intrinsic,rosetta,events,focus,sticky,pointer}.tsx` with its `native/tests` twin) and a row in the docs reference page (`docs/content/docs/{,en/}reference.md`).
  - Keyboard, pointer, scroll and focus input travels as `events` intents, whose metadata names are defined in `native/src/surface/events.rs`. Focus rules live once per language, in `native/src/focus.rs` and `src/compiler/shared/focus.ts`, and must stay identical. Hosts report input to that session instead of tracking focus themselves. Double-clicks, context menus, wheel targets and drags follow the same pattern in `native/src/pointer.rs` and `src/compiler/shared/pointer.ts`.
- Resolve authoring layout at compilation or when inputs change. Use the resulting tree in the backend's common paint, hit-test and resource paths. Evaluate frame time separately from authoring or deserialization time.
- Support images, audio and video with host-supplied asset resolution and stable player identity. Enforce lifetime and playback changes in each backend. Keep audio mixing policy, game soundtracks and narrative timing in the consuming application.
- Use independently authored HTML and CSS in Chromium as the reference for the supported box model, overflow and stacking. Test explicit zero, negative and positive stack levels, nested contexts, neutral ancestors, and paint versus hit order. Compare the native paint output as well as the resolved boxes.

## CSS coverage

The property registry in `src/compiler/registry/qss.ts` and the acceptance cases in `test/qss-acceptance.test.ts` describe the implemented subset. Follow CSS semantics for supported values and produce diagnostics for unsupported syntax. Record host-specific rendering limits where they apply.

Broader CSS coverage, potentially including the full standard, is a future direction. Expand coverage one feature at a time. Specify its accepted syntax and semantics, update validation and layout or paint, and exercise the affected backends. A parser accepting a declaration is only one part of supporting it.

## Working in this repository

- `src/jsx` supplies components, serializable intents, and the automatic production and development JSX runtimes.
- `src/compiler` owns QSS, optional build-time Sass, language tooling, projection, and logical layout. Keep the `/runtime` entry usable in browser and embedded JavaScript runtimes.
- `src/web` reconciles resolved surfaces with real DOM elements. `src/scene` paints the same surfaces through a host's drawing operations. `native` contains pure-Rust authoring, typed surface nodes, native paint traversal, stacking and paint geometry. `vector` (`quaui-vector`) provides optional `wgpu 30` GPU rendering for `.svg`/`.svgz` `Image` assets and `Canvas` draw lists via `vello`. `desktop` (`quaui-desktop`) and `display` (`quaui-display`) provide optional desktop windowing, VRR detection and `wgpu 30` presentation. A host supplies its drawing primitives.
- Run `pnpm install --frozen-lockfile`, `pnpm test`, `pnpm test:chromium`, `cargo test --locked --manifest-path native/Cargo.toml`, `cargo test --locked --manifest-path native/Cargo.toml --features wgpu`, and `cargo test --locked --manifest-path vector/Cargo.toml`. Install the test browser with `pnpm exec playwright install chromium`. When changing the surface wire format, check both languages and the consuming host. When changing package exports, test a consumer through the built entries.
- `examples/todo` is a complete app authored in both languages. Its TSX session writes `examples/todo/fixtures/session.json` and the Rust test replays it, so a view change needs both versions, `pnpm --dir examples/todo/web fixture`, then `cargo test --manifest-path examples/todo/native/Cargo.toml`. Run `pnpm --dir examples/todo/web test` and `test:smoke` after `build` for the browser.

Layer effects share the optional wgpu pipeline and the same serialized shader list for Rust and TSX. Keep animation clocks and presentation ownership in the integrating host. Exercise alpha, paint order and sibling isolation when extending effects.

The standalone bilingual svedocs site lives in `docs/`. Keep both locales, the README examples and the two live homepage examples aligned with the public API. The site compiles the real Rust and TSX examples before building. See `docs/README.md` for local validation and the dedicated Worker at `ui.quaengine.com`.
