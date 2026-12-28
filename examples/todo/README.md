# QuaUI todo

A complete todo list built only on QuaUI. It is authored twice, once in TSX for the browser and once in Rust for a native window. Both versions describe the same surface: the same boxes, paint, interaction states and intents.

| | TSX | Rust |
| --- | --- | --- |
| State and actions | [web/src/model.ts](web/src/model.ts) | [native/src/lib.rs](native/src/lib.rs) `Todos::update` |
| View | [web/src/view.tsx](web/src/view.tsx) | [native/src/lib.rs](native/src/lib.rs) `Todos::view` |
| Host | DOM backend, [web/src/app.ts](web/src/app.ts) | wgpu window, [native/src/main.rs](native/src/main.rs) |

The app adds tasks from a `TextField` (Enter or the Add button), toggles them with a round `Checkbox` whose title is its `Label`, deletes them, filters by state, orders them with a `Select` or by dragging, completes or reopens all tasks, and clears completed ones. A right-click or long press on a task opens a menu that also moves it up or down, so reordering works without a pointer. A `Progress` bar shows how many are done, and a long list scrolls inside its card. Every control's look is authored in the view; none uses a platform widget. The browser version saves to `localStorage`.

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

Pass these options after Cargo's `--` separator.

| Option | Result |
| --- | --- |
| `--multi-window` | Open the main window and a transparent, rounded palette. Adding, toggling and filtering tasks in either window updates its peers. |
| `--floating` | Open the palette on its own. Drag the top margin to move it. |
| `--windows windows.json` | Open an array of window configurations. Set `mode: "fullscreen"` on a game window for borderless fullscreen. Each entry has its own presentation and input state. See the [configuration example](../../docs/content/docs/en/hosts.md). |
| `--floating --headless palette.png` | Render the demo at 2× including alpha and rounded corners. This works without a display server. |
| `--headless todo.png --scale 1.25` | Render a 480 × 640 logical stage to a 600 × 800 PNG. A window uses the density of its current display. |

Use Ctrl+N or Cmd+N to open another window, Ctrl+W or Cmd+W to close the active window, and Ctrl+M or Cmd+M to minimize when enabled. Closing the final window ends the app. Frameless resizable windows can be resized from the outer six logical pixels. A Wayland compositor chooses window placement and stacking.

`QUAUI_TODO_SCREENSHOT=out.png` also selects offscreen output. Set `QUAUI_TODO_SCREENSHOT_FOCUS=<node id>` to show keyboard focus. The native example shapes text using installed fonts. Headless output reports UI draw calls, quad and glyph counts, and the separate window composite. A rounded or transparent window adds one composite draw.

The layout fits a 240 × 256 logical stage and uses tighter spacing on short or narrow windows. The browser observes the mounted card, so resizing just its container updates the view.

The offscreen tests require a wgpu adapter and fonts. CI uses Mesa software Vulkan with DejaVu and Noto Color Emoji. The tests check CSS border samples, group opacity, overlapping glyphs, sharpness and fractional resizing. They compare batched frames byte for byte with drawing one item at a time. The default demo has a budget of three UI draws. A grid of 96 decorated labels also takes three draws at 1×, 1.25× and 2×, with the final stripes above the text.

```sh
cargo test --locked --manifest-path examples/todo/native/Cargo.toml --bin quaui-todo -- --ignored --nocapture
```

The host applies opacity once to overlapping content. It fades disjoint primitives directly and can fold a fade into the colors over a uniform opaque background. Other groups use an offscreen attachment per active nesting depth. Disjoint groups can share an attachment and a composite draw. The UI count includes these draws. Window compositing is reported separately.

When the window exposes an unchanged scene, the renderer replays the prepared draw ranges and glyph buffers into the current target. A different display list, physical size or scale triggers fresh preparation. The renderer keeps only a weak reference to the list, so replacing a scene releases its shaped text.

This example supports solid borders and rectangular overflow clips. It leaves dashed strokes, rotated boxes, shadows, gradients, images, clipboard, selection, undo, multi-line text editing and horizontal scrolling to more complete hosts.

## How the two versions stay identical

[web/src/session.ts](web/src/session.ts) lists the intents a host would report during a short session, including typing, Enter, filters, toggles and resizing down to the minimum stage. The TSX test writes the resulting frames to [fixtures/session.json](fixtures/session.json). The Rust test replays the same intents through `Todos::update` and requires an equal surface at every snapshot. It reports the first differing field when they diverge.

```sh
pnpm --dir examples/todo/web test               # model, DOM round trip and the fixture
cargo test --no-default-features --manifest-path examples/todo/native/Cargo.toml
pnpm --dir examples/todo/web build && pnpm --dir examples/todo/web test:smoke   # Chromium
```

After an intentional change to the view, update both versions, run `pnpm --dir examples/todo/web fixture` and then the Rust test.

Every box in the view has a definite size and flow uses only `row`/`Row` and `column`/`Column`, so the Rust layout (Taffy) and the TSX compiler resolve the same geometry. Content inside the `scroll`/`Scroll` viewport is positioned absolutely.
