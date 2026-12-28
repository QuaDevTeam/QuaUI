# QuaUI benchmarks and parity checks

This directory compares QuaUI's frame cost with [GPUI](https://crates.io/crates/gpui) 0.3.0 on equivalent scenes. It also checks that the TSX and Rust versions of each scene compile to the same surface.

| File | Purpose |
| --- | --- |
| [src/scenes.rs](src/scenes.rs), [web/scenes.tsx](web/scenes.tsx) | The benchmark scenes in Rust and in TSX |
| [src/gpui_scenes.rs](src/gpui_scenes.rs) | The same boxes, paint, text, hover styles and click handlers in GPUI |
| [src/host.rs](src/host.rs) | A CPU frame host modeled on `examples/todo`'s wgpu `Scene::build` |
| [tests/parity.rs](tests/parity.rs) | Requires the Rust scenes to equal the TSX fixtures |
| [web/probes.tsx](web/probes.tsx), [tests/probes.rs](tests/probes.rs) | One-feature layouts compared between TSX and Rust, with known gaps listed |
| [tests/culling.rs](tests/culling.rs) | Requires culled frames to draw exactly what full frames draw on screen |
| [src/virtual_list.rs](src/virtual_list.rs), [web/virtual-list.tsx](web/virtual-list.tsx), [tests/virtual_list.rs](tests/virtual_list.rs) | A virtual list written by an application from layout queries and scroll intents, identical in both languages |

## Run

```sh
cargo run --release --manifest-path bench/Cargo.toml --bin compare            # add -- --quick for a short run
cargo test --release --manifest-path bench/Cargo.toml                         # parity, probes and culling
pnpm run build && pnpm exec vitest run --config bench/vitest.config.ts        # TSX fixtures
UPDATE_BENCH_FIXTURES=1 pnpm exec vitest run --config bench/vitest.config.ts  # after changing a scene or the TSX compiler
QUAUI_BENCH=1 pnpm exec vitest run --config bench/vitest.config.ts            # TSX compile timings
QUAUI_DOM_BENCH=1 pnpm exec vitest run --config bench/vitest.config.ts bench/web/dom.test.ts --disableConsoleIntercept
QUAUI_SCENE_BENCH=1 pnpm exec vitest run --config bench/vitest.config.ts bench/web/scene.test.ts --disableConsoleIntercept
```

`compare --json <file>` writes to the specified path. `QUAUI_BENCH=1` writes TSX results to `bench/results/web.json`, including the list with stylesheet selectors and interaction states. On macOS, Cargo accepts `--features gpui/runtime_shaders` for the headless comparison when the offline Metal shader compiler is unavailable.

The Chromium benchmark mounts a 200-row list (1,006 nodes), changes one title's text and color, then changes the text color of every node. It repeats the sequence with a distinct background color on every node. Timing includes DOM reconciliation and synchronous layout. Snapshot creation, GPU presentation and teardown are outside the interval. Run `pnpm run build` and `pnpm exec playwright install chromium` first.

The Scene benchmark renders a compiled 1,000-row list to a JavaScript host that counts drawing operations. It also times the paint-order calculation separately.

## What is measured

Both frameworks run one thread on the CPU. Timing stops before GPU submission. GPUI's test platform runs its full frame: render the views, run Taffy layout, prepaint, then paint into a sorted `Scene`. It skips only the Metal draw and uses a no-op text system. The QuaUI host does the CPU work of a wgpu host. It resolves hover variants, parses paint, intersects clips, and records quads, unshaped text runs, hit targets and scrollers, then sorts them by paint rank. Neither side shapes glyphs. QuaUI uses Taffy 0.9 and GPUI uses Taffy 0.16.

- **Full rebuild frame**: the frame after application state changes. QuaUI authors, compiles (Taffy), prepares and paints. GPUI re-renders the whole window, as it does every frame.
- **Scroll and hover frames**: QuaUI changes the host-owned scroll offset or hovered id and repaints the retained surface through `PreparedSurface::paint_visible`. GPUI redraws the window.
- **GPUI div** puts every row in an `overflow_y_scroll` div, like QuaUI's `Scroll`. **GPUI uniform** uses `uniform_list`, which builds only the visible rows.

## Results

The original comparison at `3c220e6` with GPUI 0.2.2 used an Apple M5 Max and a release build. Values are medians in µs.

| Case | QuaUI | GPUI div | GPUI uniform_list |
| --- | ---: | ---: | ---: |
| List, 1k rows: scroll frame | **4.9** | 9,814 | 165 |
| List, 1k rows: hover frame | **4.6** | 9,774 ¹ | 154 ¹ |
| List, 1k rows: full rebuild | 5,968 | 9,774 | **154** |
| List, 10k rows: scroll frame | **26** | 117,446 | 165 |
| List, 10k rows: full rebuild | 75,847 | 120,240 | **154** |
| Virtual list, 1M rows: rebuild after a state change | **98** | — | 154 |
| Virtual list, 1M rows: scroll frame ² | **121** | — | 165 |
| Dashboard, 1,000 cards: hover frame | **5.8** | 17,902 ¹ | — |
| Dashboard, 1,000 cards: full rebuild | **12,646** | 17,902 | — |

¹ GPUI redraws the window for any change, so its hover frame costs the same as a full rebuild.

² The whole round trip: the host's scroll intent, the application's update, compiling the rows near the viewport, preparing and painting. The 10k-row list gives the same numbers.

TSX compilation of the same scenes in Node takes 39 ms for the 1k list, 403 ms for the 10k list and 64 ms for the dashboard.

### Reading the numbers

- Scrolling and hovering are where retained surfaces pay off. `PreparedSurface` resolves paint order once and skips subtrees outside the viewport. A scroll frame then costs about as much as what is on screen. It is 6× to 34× faster than GPUI's virtualized list and three to four orders of magnitude faster than a plain GPUI scroll div. Without preparation, the same scroll frames took 696 µs and 11.4 ms for 1k and 10k rows.
- After a state change, a surface that authors every row lays out every node, as GPUI does with a plain div. QuaUI is 1.2× to 1.6× faster there. GPUI's `uniform_list` builds only visible rows. QuaUI does not ship a list component; it provides layout queries (`scroll_metrics`, `client_rect`, `node_at`, `scroll_into_view`, `layout_changes`) and scroll intents, from which an application writes its own. The virtual list here does that, and it beats `uniform_list` at any length, a million rows included.
- In the original comparison, building the Rust element tree took 20–35 ms of the 10k-row rebuild. Each chained modifier took an `Element` by value. At that revision, `Element` occupied 3.5 KB and GPUI's `Div` occupied 792 bytes.
- TSX compilation is 5–6× slower than Rust's compile. Profiles show subtree copies in `withBounds`, repeated validation of identical inline declarations, and garbage collection.

## Parity

The list, dashboard and virtual-list scenes compile to identical surfaces in TSX and Rust. All 30 layout probes match. They cover flex grow and shrink with min/max sizes, justification, alignment and stretch, content sizing, wrapping, percentages, grid tracks, auto margins, block flow with collapsing margins, stacking, absolute insets, scroll flow and measured text. The test fails when a probe stops matching, so any new gap shows up at once. Layout queries give identical answers in both languages: `test/query.test.tsx` records them in `test/fixtures/query.json`, and `native/tests/query.rs` must reproduce them.
