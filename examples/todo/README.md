# QuaUI todo

A complete todo list built only on QuaUI. It is authored twice, once in TSX for the browser and once in Rust for a native window. Both versions describe the same surface: the same boxes, paint, interaction states and intents.

| | TSX | Rust |
| --- | --- | --- |
| State and actions | [web/src/model.ts](web/src/model.ts) | [native/src/lib.rs](native/src/lib.rs) `Todos::update` |
| View | [web/src/view.tsx](web/src/view.tsx) | [native/src/lib.rs](native/src/lib.rs) `Todos::view` |
| Host | DOM backend, [web/src/app.ts](web/src/app.ts) | wgpu window, [native/src/main.rs](native/src/main.rs) |

The app adds tasks from a `TextField` (Enter or the Add button), toggles them with a round `Checkbox` whose title is its `Label`, deletes them, filters by state, completes or reopens all tasks, and clears completed ones. A `Progress` bar shows how many are done, and a long list scrolls inside its card. Every control's look is authored in the view; none uses a platform widget. The browser version saves to `localStorage`.

## Run in the browser

```sh
pnpm --dir examples/todo/web install --frozen-lockfile
pnpm --dir examples/todo/web dev
```

`dev` rebuilds the QuaUI package from this checkout first. The DOM backend renders real `<input>` and `<button>` elements, so the browser keeps the caret, IME composition, keyboard focus and native scrolling.

## Run the native window

```sh
cargo run --release --manifest-path examples/todo/native/Cargo.toml
```

The Rust app compiles a new `Surface` after each intent and the window host paints it with wgpu and glyphon. As the DOM does for the TSX version, the host owns focus, hover and pressed states, text editing with IME, the caret and scroll positions. It paints checkbox, radio and progress marks from `quaui::paint::indicator`, forwards label clicks, moves radio groups with arrow keys and cycles focus with Tab.

`QUAUI_TODO_SCREENSHOT=out.png` renders a demo frame at 2x without opening a window; add `QUAUI_TODO_SCREENSHOT_FOCUS=<node id>` to show keyboard focus.

The host is an example, not a general renderer. It has no clipboard, selection, undo, shadows, gradients, images, multi-line text editing or horizontal scrolling.

## How the two versions stay identical

[web/src/session.ts](web/src/session.ts) lists the intents a host would report during a short session, including typing, Enter, filters, toggles and two stage sizes. The TSX test writes the resulting frames to [fixtures/session.json](fixtures/session.json). The Rust test replays the same intents through `Todos::update` and requires an equal surface at every snapshot. It reports the first differing field when they diverge.

```sh
pnpm --dir examples/todo/web test               # model, DOM round trip and the fixture
cargo test --no-default-features --manifest-path examples/todo/native/Cargo.toml
pnpm --dir examples/todo/web build && pnpm --dir examples/todo/web test:smoke   # Chromium
```

After an intentional change to the view, update both versions, run `pnpm --dir examples/todo/web fixture` and then the Rust test.

Every box in the view has a definite size and flow uses only `row`/`Row` and `column`/`Column`, so the Rust layout (Taffy) and the TSX compiler resolve the same geometry. Content inside the `scroll`/`Scroll` viewport is positioned absolutely.
