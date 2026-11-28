# QuaUI

QuaUI is a cross-platform UI renderer. Authors describe a component tree in TypeScript JSX (TSX) and style it with QSS, a documented subset of W3C CSS. QuaUI resolves both into a serializable surface in logical coordinates that different hosts can draw and interact with. QuaEngine is one consumer. A standalone application can use the same public entries.

## Scope

- Keep the TSX runtime, component props, CSS parsing and validation, selector matching, layout, and resolved surface contract in this repository. Keep browser APIs in the DOM backend. Native hosts can implement the scene drawing interface or deserialize the surface with the Rust crate.
- The application supplies state and handles intents. Backends own transient resources such as DOM elements, focus, scroll positions, image leases, and native drawing handles. Package provenance travels with the surface so a host can resolve the correct asset.
- Keep game progression, persistence, asset transport, target selection, and engine event buses in the consuming application. Every public entry must build in a checkout of QuaUI alone.

## CSS coverage

The property registry in `src/compiler/registry/qss.ts` and the acceptance cases in `test/qss-acceptance.test.ts` describe the implemented subset. Follow CSS semantics for supported values and produce diagnostics for unsupported syntax. Record host-specific rendering limits where they apply.

Broader CSS coverage, potentially including the full standard, is a future direction. Expand coverage one feature at a time. Specify its accepted syntax and semantics, update validation and layout or paint, and exercise the affected backends. A parser accepting a declaration is only one part of supporting it.

## Working in this repository

- `src/jsx` supplies components, serializable intents, and the automatic production and development JSX runtimes.
- `src/compiler` owns QSS, optional build-time Sass, language tooling, projection, and logical layout. Keep the `/runtime` entry usable in browser and embedded JavaScript runtimes.
- `src/web` reconciles resolved surfaces with real DOM elements. `src/scene` paints the same surfaces through a host's drawing operations. `native` contains Rust surface types and paint calculations consumed by native renderers.
- Run `pnpm install --frozen-lockfile`, `pnpm test`, and `cargo test --locked --manifest-path native/Cargo.toml`. When changing the surface wire format, check both languages and the consuming host. When changing package exports, test a consumer through the built entries.
