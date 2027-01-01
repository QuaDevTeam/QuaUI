---
title: "Host integration"
description: "Integrating compiled surfaces with browser DOM, custom scene graphs, or native Rust NativePaintHost painters."
order: 5
image: "/brand/quaui.png"
---

Compiling a view produces a resolved surface tree with final coordinates and stacking order. A host maps that tree onto a target backend and feeds scroll offsets, text edits, and input events back into the application.

QuaUI ships three integration paths: the browser DOM backend (`@quajs/quaui/web`), a generic scene-graph painter (`@quajs/quaui/scene`), and the native Rust paint protocol (`quaui::renderer`).

## Browser DOM backend

`@quajs/quaui/web` reconciles a compiled surface into real DOM nodes. When sibling order changes, it prefers `moveBefore` so focused inputs, text selections, and native scroll state stay intact. For `<Embed>` slots, pass a static `embeds` map or `resolveEmbed(embed, context)` resolver (looked up by `src -> id -> type` and returning an `HTMLElement`, `DomEmbedHandle`, or mount callback), and call `dom.setEmbed(key, binding)` / `dom.clearEmbeds()` at runtime to swap bound content in place without rebuilding the UI tree.

```ts
import { createDomSurface } from "@quajs/quaui/web";

const dom = createDomSurface({
  container,
  actions,
  onIntent: (intent) => handleIntent(intent),
  onError: (err) => console.error(err),
  acquireAsset: (image, provenance, revision, onChange) => {
    const lease = openPackageAsset(image, provenance, revision);
    lease.url.then(onChange, (error) => onChange(undefined, error));
    return { dispose: () => lease.release() };
  },
});

dom.update(surface.root);
```

Form controls map to native HTML elements styled with `appearance: none`, except `<select>`, which keeps the browser's arrow and list. Checkboxes and radios paint marks from the shared `nativeUiSurfaceIndicator` geometry, and radio `name` attributes are scoped per mounted container.

| Method | Purpose |
| --- | --- |
| `update(root)` | Diff and reconcile the mounted surface tree by node `id`, updating styles, props, and asset leases |
| `scrollToEdge(nodeId, edge)` | Scroll a container node to `'start'` or `'end'` |
| `focus(nodeId)` / `blur()` | Focus a node, or take focus out of the surface. `focus` returns `false` when the node cannot take focus now |
| `refreshAssets()` | Re-resolve package-backed media URLs referenced by the current tree |
| `setCanvas(nodeId, canvas \| draw)` | Repaint a `Canvas` node's 2D vector commands in place and bump `revision` with zero DOM reconciliation or style writes |
| `setPixelRatio(ratio?)` | Redraw `Canvas` bitmaps at a new density. Without a ratio they follow the window's DPR |
| `canvasHitTest(nodeId, x, y)` | Hit-test a stage point against a `Canvas` node's shapes and return the topmost matching `hitId` |
| `setShaders(nodeId, shaders)` / `updateShader(nodeId, index, fn)` | Mutate a node's shader list, params, or float `data` in place and notify the optional `onShadersChange` callback |
| `setEmbed(key, binding)` | Bind, swap, or unbind DOM content on a `<Embed>` slot in place without recompiling the tree |
| `clearEmbeds()` | Clear all runtime `<Embed>` bindings registered on this surface |
| `dispose()` | Unmount DOM nodes and release asset leases and observers |

`acquireAsset` leases a package asset for as long as a node uses it. Report its URL, or an error, through `onChange`, and release it in `dispose`.

Each surface handles drags within itself. To let a drag end in another surface, such as an overlay with its own `createDomSurface`, create one `createDomPointer()` and pass it to all of them as `pointer`.

The backend calls `preventDefault()` on input that an `onWheel`, `onContextMenu` or drag used, so page code can check `event.defaultPrevented` before it reacts. iOS Safari does not report a long press as a context menu, so `onContextMenu` stays silent for touch there.

An open modal's container has a `data-qui-modal` attribute, and enabled controls have `data-qui-control`, so page code such as gamepad navigation can find both without relying on ARIA roles.

### Container size and pixel density

`observeDomViewport(container, callback)` reports the initial content box, changes to its size, and changes to its window's DPR. Compile layout with the fractional CSS pixel values in `width` and `height`. The browser rasterizes DOM text and controls at display density. Observe each split pane, iframe or window's own mount and call the returned disposer when unmounting.

For a responsive authoring tree, pass the measurement to `compileQuiTsxProjection(view, { viewport: { width, height } })`. The Rust equivalent is `view.compile_in(width, height)`. Percentages on the root resolve against those logical dimensions.

`Canvas` nodes are bitmaps, so a mounted surface needs to hear about density changes. `update(root)` reads the window's DPR again. Between updates, call `setPixelRatio`. When a transform outside the container scales the surface, such as a stage fitted to its window, multiply that scale in. The initial value can be passed as the `pixelRatio` option.

```ts
const stop = observeDomViewport(container, ({ devicePixelRatio }) => dom.setPixelRatio(devicePixelRatio * stageScale));
```

Canvas hosts can size their canvas in CSS and allocate its backing store using the integral physical dimensions. The observer reads `devicePixelContentBoxSize` when available and otherwise rounds CSS size times DPR.

```ts
import { observeDomViewport } from "@quajs/quaui/web";

// CSS sets the canvas to 100% of the container's content width and height.
const stop = observeDomViewport(container, ({ width, height, physicalWidth, physicalHeight }) => {
  if (!width || !height || !physicalWidth || !physicalHeight) return;
  if (canvas.width !== physicalWidth) canvas.width = physicalWidth;
  if (canvas.height !== physicalHeight) canvas.height = physicalHeight;
  ctx.setTransform(physicalWidth / width, 0, 0, physicalHeight / height, 0, 0);
  paint(ctx, width, height);
});
```

## Scene-graph backend

Canvas, WebGL, Skia, or custom engine node graphs can consume `@quajs/quaui/scene`. `renderSceneSurface` walks the tree once, resolving stacking contexts, clip stacks, and neutral ancestor lifting before delegating primitives to `SceneSurfaceHost`:

```ts
import { renderSceneSurface, type SceneSurfaceHost } from "@quajs/quaui/scene";

renderSceneSurface(surface.root!, stageRoot, {
  nodes: host,
  resolveImage,
  presentMedia,
  presentEmbed,
  stateFor,
  scrollOffset,
  onNode,
});
```

`SceneSurfaceHost` expects six primitives: `createNode`, `setNodeTransform`, `setNodeBoxStyle`, `setNodeText`, `setNodeIndicator`, and `setNodeSprite`, plus optional `setNodeCanvas(handle, canvas, contentBounds)` for `Canvas` vector draw lists and `presentEmbed(embed, node, handle, provenance)` for `<Embed>` slots. `setNodeTransform` receives `scaleX`, `scaleY` and `rotation`, in clockwise degrees about the node's top-left corner. They apply to the node together with its contents and children. Everything else set on the node is in untransformed units. A repeating background arrives as `setNodeSprite(handle, image, { mode: 'tiled', tile: { width, height } })`.

A scene host receives a CSS `filter` in two parts:

- **Color**: boxes, text, marks and `Canvas` draw lists arrive with their colors already filtered, including by the filters of ancestors. An image gets up to eight color matrices as `filter.color` in `setNodeSprite`. Apply them to every pixel in order and clamp to `0..1` after each one. `presentMedia` gets the same matrices as its last argument.
- **Blur**: `blur` in `setNodeTransform` is the standard deviation, in the node's units, of a Gaussian blur over the node drawn with its children. A host that can't blur may ignore it.

Each color is filtered on its own and the blur comes last. Where a filter pushes colors out of range, as in `blur(8px) saturate(3)`, overlapping translucent parts can differ slightly from a browser. A host with its own painter can read every step in the order written from `nativeUiFilterSteps(style)` in `@quajs/quaui/runtime`.

For local updates without walking the whole scene, pair `paintSceneNode` and `sceneMediaBox` with `PreparedSurface` from `@quajs/quaui/runtime`.

A `Text` with [mixed styles](/docs/en/tsx#mixed-styles-and-links-in-text) arrives as one `Span` node for each run on a line, inside the text's own node. `setNodeText` receives `wrap: false` for them, because their lines are already broken, `verticalAlign: 'center'` and `fontStyle` as well as `fontWeight`. Pass `measureText` so those lines fit your fonts. `runStateFor(node, run)` supplies the state of a link, and `onText(node, handle, text)` hands over a `SceneText`, with the `layout` or `handles` for finding a link under the pointer and `repaint` for its hover and focus styles.

## Native Rust paint protocol

Native Rust hosts implement `quaui::renderer::NativePaintHost` and invoke `surface.paint(&mut host)` or `paint_surface(root, Offset::default(), &mut host)`:

```rust
use quaui::{
    renderer::{NativePaintHost, PaintNode},
    UiSurfaceNodeRect as Rect,
};

struct DrawList(Vec<(usize, String)>);

impl NativePaintHost for DrawList {
    type Clip = Rect;
    type Mark = ();

    fn clip(&self, bounds: Rect) -> Rect {
        bounds
    }

    fn paint(&mut self, entry: &PaintNode<'_, Rect>) {
        if entry.paints_box() {
            self.0.push((entry.span.start, entry.node.id.clone()));
        }
    }
}
```

The host receives one callback per visited node. Use `entry.span.start` as the paint rank and `entry.span.last` as the last rank in its subtree. Read paint properties from `entry.node`, apply ancestor `entry.clips`, and resolve assets with `entry.provenance`. The following coordinates are in stage space.

- `entry.bounds()` is the border box to paint.
- `entry.node.style.magnified(entry.magnification())` has borders, radii, shadows and font sizes multiplied by every enclosing `scale`. Break lines at the unscaled width and enlarge the glyphs, so that text wraps the same at any scale.
- `entry.content_offset().rect(entry.node.content_box())` places text, media and `<Embed>` slots.
- `resolve_rotate_deg(&entry.node.style)` is the clockwise rotation. Turn the node with its descendants about the center of `entry.bounds()`, which already accounts for `transform-origin`. The results above are before rotation.

For an instanced renderer, stable-sort primitives by `entry.span.start` and pass `(key, ink, primitive)` tuples to `quaui::renderer::batch_draws`. Include the pipeline, textures, scissor and other fixed draw state in the key. Measure clipped `Ink` in a common space, including antialiasing, glyph overhang and transforms. Use `Ink::UNBOUNDED` for unknown coverage and `Ink::EMPTY` for skipped work.

Each output pair contains a key and an ordered list of instances. The planner can move an instance past disjoint draws and keeps overlapping pixels in paint order. Start a new list at a render pass boundary or when a command samples earlier output, as with backdrop blur. Count draws where the host encodes them, including any separate window composite.

`quaui::paint::resolve_filter(style)` lists the CSS filter as blurs and color matrices. Apply them in order to the node together with its descendants. `quaui::paint::media_box` places images: a background without `background-size` keeps its natural size and repeats, as in CSS.

Native hosts bind `<Embed>` slots via decoupled slot-to-content keys (`slot_id -> content_key` pointing to external GPU textures or managed render targets) using a composite pipeline separate from static `Image` decoding, and plan shader variants and offscreen post-processing dynamically from resolved CSS (skipping offscreen passes when `filter`, `box-shadow`, `backdrop-filter`, and multi-draw `opacity < 1` are absent).

For interactive surfaces with scrolling containers, live `Canvas` charts, or streaming `LayerShader` data buffers, wrap the surface in `PreparedSurface` (`PreparedSurface::new` or `PreparedSurface::with_ink`) to update in place without re-running layout or rebuilding the paint plan:

```rust
let mut prepared = PreparedSurface::new(surface);
prepared.set_scroll_offset("list", 0.0, state.scroll_y);
prepared.update_canvas("chart", |c| {
    c.polyline(state.points.clone(), CanvasStroke::new("#38bdf8", 2.0));
});
prepared.update_shader("scope", 0, |s| {
    s.progress = state.phase;
    s.data = state.samples.clone();
});

// Visit only entries near the viewport and overflow clip regions for GPU rendering
prepared.paint_visible(viewport, &mut gpu_host);

// Visit the full surface when building tab order or accessibility trees
prepared.paint(&mut a11y_collector);
```

### Sticky boxes

The painters above move `position: sticky` boxes, and so do `node_at` and `client_rect`. A host that places or hit-tests nodes itself adds `quaui::sticky_shift(node, view)`, or `nativeUiStickyShift(node, view)` from `@quajs/quaui/runtime`, to the position of the node and its subtree:

- `view` is `quaui::scrolled_view(scroll)`, or `nativeUiScrolledView(scroll)`, of the nearest `Scroll`.
- Inside a node that moved, subtract its shift from `view`.
- A sticky box takes the pointer even without an action, so that a click on a header doesn't reach the row under it.

### Mixed text

A node with `runs` has parts that differ in style. `text` still holds the whole sentence, so a host that ignores `runs` shows it in one style. To draw the parts, let QuaUI break the lines with your fonts and paint each fragment:

```rust
use quaui::text::TextMeasure;

fn paint_text(node: &Node, fonts: &mut Fonts, canvas: &mut Canvas) {
    let Some(layout) = node.text_layout(fonts) else {
        return; // One style: draw `node.painted_text()`.
    };
    for part in &layout.fragments {
        let style = node.runs[part.run].painted_style(&node.style, None);
        // On one line, `part.height` tall, from the top left corner.
        canvas.draw_line(&part.text, &style, part.x, part.top, part.height);
    }
}
```

- `fonts` is the `TextMeasure` you compile with. Override its `baseline(style, line_height)` to report where your font puts the baseline in a line of that height, so that different sizes line up. The default suits a font that reaches 0.8 em above the baseline and 0.2 em below. A closure cannot override it.
- Use `text_layout_in(style, bounds, fonts)` for a node that is hovered, moving or drawn at another size.
- `layout.run_at(x, y)` finds the run under the pointer. A run with an `intent` is a link: use its `id` for hover, press and [focus](#focus), and send the intent on a click or Enter. `surface.run(id)` returns the run and its text. Pass the link's state to `painted_style`, from `quaui::motion::run_interaction_state`.
- A focused link without a focus style needs a ring from the host, as any other element does.

TypeScript hosts have the same functions: `nativeUiNodeTextLayout`, `nativeUiRunAt`, `nativeUiRunStyle` and `nativeUiSurfaceRun` in `@quajs/quaui/runtime`. Lines break where Chromium breaks them for the text the fixtures cover. Hosts that draw fragments do not reorder right-to-left text or join letters across a span's edge.

## Transitions and animations

The browser runs `transition` and `animation` for the DOM backend. Hosts that paint surfaces themselves run both with `quaui::motion::Motion` in Rust or `SurfaceMotion` in TypeScript. Both compute the same frames, and the test suite compares those frames with Chromium's own. Interruptions and mid-way reversals follow CSS.

The host owns the clock. Call `update` when it commits a surface or when hover, press or focus changes, paint what `frame` returns, and request another frame while the motion is active:

```rust
use quaui::motion::{Interaction, Motion};

impl NativePaintHost for Host {
    // clip, Clip and Mark as above

    fn motion(&self) -> Option<(&Motion, f64)> {
        Some((&self.motion, self.now))
    }

    fn paint(&mut self, entry: &PaintNode<'_, Rect>) {
        let frame = self.motion.frame(entry.node, self.now);
        let style = frame.style.magnified(entry.magnification());
        self.draw.push(entry.bounds(), &style, frame.opacity, entry.clips);
    }
}

// After a new surface, or when the interaction changes
host.motion.update(&surface, now, |node| Interaction {
    hovered: hovered.as_deref() == Some(node.id.as_str()),
    ..Interaction::default()
});

// Every frame
host.now = now;
surface.paint(&mut host);
if host.motion.is_active(now) {
    window.request_redraw();
}
```

Return the motion and clock from `NativePaintHost::motion` so the default `painted_box`, descendant clips and stacking order use the same frame. For example, a parent fading below full opacity isolates its raised children until the fade ends. While `motion.in_transition(now)` is true, call `paint` because a box can still be visible outside the new layout. Otherwise `paint_visible` is enough: it always includes the nodes whose animations move them.

Scene hosts pass the motion and the current time to `renderSceneSurface`:

```ts
import { SurfaceMotion } from "@quajs/quaui/runtime";

const motion = new SurfaceMotion();
motion.update(surface.root, performance.now(), (node) => ({ hovered: node.id === hoveredId }));

async function draw(now: number) {
  await renderSceneSurface(surface.root!, stageRoot, { nodes: host, motion, now });
  if (motion.isActive(now)) requestAnimationFrame(draw);
}
```

A retained scene can repaint only the nodes `motion.running(now)` lists, passing `motion.frame(node, now)` as the last argument of `paintSceneNode`. New, hidden and replaced nodes appear in their final state. Call `reset()` when a change should not animate, such as after a resize. It also restarts animations.

An animation starts at the first `update` in which a visible node lists its name. `is_active` stays true while an animation runs or waits for its delay, and turns false when every animation is paused or finished, so an idle screen needs no frames. What a finished or paused animation still shows comes from `frame`, so keep painting through the motion.

## Focus

The browser owns focus for the DOM backend. Hosts that paint surfaces themselves use `quaui::focus::Focus` in Rust or `SurfaceFocus` in TypeScript, which apply the same rules for `autoFocus`, `modal`, Tab order and radio groups. Report input to the session and dispatch the `onFocus` and `onBlur` intents it returns:

```rust
use quaui::focus::{Focus, Step};

// After committing a surface: lifecycle intents, then focus intents
let mut intents = next.lifecycle_intents(&self.surface);
self.surface = next;
let changes = self.focus.commit(&self.surface);
intents.extend(changes.into_iter().map(|change| change.intent));

// Pointer press, then Tab
let changes = self.focus.press(self.surface.node_at(x, y).map(|node| node.id.as_str()));
let changes = self.focus.step(if shift { Step::Previous } else { Step::Next });

// Any other key
self.focus.set_keyboard(true);
if let Some((_, intent)) = self.focus.key_binding() {
    let intent = intent.clone().with_key(key, code, modifiers, repeat);
}
```

```ts
import { nativeUiNodeAt, SurfaceFocus, type SurfaceNodeIntent } from "@quajs/quaui/runtime";

const focus = new SurfaceFocus();
const send = (changes: SurfaceNodeIntent[]) => changes.forEach(({ intent }) => dispatch(intent));

send(focus.commit(surface.root)); // after rendering a surface
send(focus.press(nativeUiNodeAt(surface, x, y)?.id)); // pointer press
send(focus.step(event.shiftKey ? -1 : 1)); // Tab
```

- The links in a text are stops of their own, after the text. `current` is then the link's ID. For a press, look for a link under the pointer before the node.
- Let the IME, open select list or active drag consume Escape first. For a remaining Escape, dispatch the intent returned by `focus.dismiss()` once. Rust returns the backdrop ID and borrowed intent, TS returns `{ id, intent }`. If a key binding inside the active modal owns the key, dispatch it through the usual key path. The DOM backend and the native Todo host do this automatically.
- Use `pointer_target` or `nativeUiPointerTarget` for clicks. Empty panel space blocks the backdrop. For a label, `press` focuses the associated control. Activate buttons and toggles on release, leaving text fields, ranges and selects focused.
- Paint `:focus` on the node `current` names, and `:focus-visible` while `focusVisible` is true.
- `focusable()` lists every node that can take focus now. A controller can apply its own spatial order to that list and pass the result to `focus(id)`. `order()` lists Tab stops, with one radio per group.
- When a host shows several surfaces at once, commit them together with `commitAll([{ prefix, root }])` (`commit_all` in Rust). One session then keeps focus inside the front dialog and returns it to the surface behind. Every ID in the session starts with its surface's prefix.
- Leave focus alone when the window loses it, as browsers do. Call `release()` when focus moves to something else in the window.

## Wheel, menus, and drags

A host that paints surfaces itself passes the pointer to `quaui::pointer::Pointer`, or `SurfacePointer` in TypeScript. The session recognizes double-clicks, context menus, long presses and drags, finds drop targets, and returns the intents to dispatch:

```rust
use quaui::pointer::{Pointer, PointerInput, WheelInput};

self.pointer.commit(&self.surface); // after each surface, like focus

// Press, move and release at a stage point, with the time in milliseconds
let mut changes = self.pointer.press(&self.surface, PointerInput::new(x, y, now).button(button));
changes.extend(self.pointer.move_to(&self.surface, PointerInput::new(x, y, now)));
let click = !self.pointer.claimed(0); // ask before the release
changes.extend(self.pointer.release(&self.surface, PointerInput::new(x, y, now)));

// Wheel: move this viewport, or send the intents
let turned = self.pointer.wheel(&self.surface, WheelInput { x, y, delta_x, delta_y, modifiers });

// Keys go here before the focused control. `Some` means the key is used up.
if let Some(changes) = self.pointer.key(&self.surface, self.focus.current(), key, modifiers) {}
```

```ts
import { nativeUiPointerHost, SurfacePointer } from "@quajs/quaui/runtime";

const pointer = new SurfacePointer();
const host = nativeUiPointerHost(surface.root ? [{ prefix: "", root: surface.root }] : []); // for each surface
pointer.commit(surface.root);

send(pointer.press(host, { x, y, time: performance.now(), button: 0 }));
send(pointer.move(host, { x, y, time: performance.now() }));
const click = !pointer.claimed(); // ask before the release
send(pointer.release(host, { x, y, time: performance.now() }));

const turned = pointer.wheel(host, { x, y, deltaX, deltaY });
const used = pointer.key(host, focus.current, "Escape");
```

- The host still sends clicks, hover and `onPointer…` events, and drives sliders and selects itself. Send `onClick` for the primary button only, and only when `claimed` is false. `claimed` is true once a press became a drag or a menu.
- `wheel` returns the `Scroll` to move as `scroll`, or the `onWheel` intents.
- For touch, give each finger its own `pointer` with `touch: true` (`.touch(id)` in Rust). While `deadline` is set, call `tick` at that time for the long press. Before scrolling by touch, ask `captures(dx, dy)`: when it is false the finger scrolls, and you call `cancel`.
- Call `cancel` when the system takes the pointer or the window loses focus.
- `cursor(host, x, y)` gives the authored pointer shape at a point. While a drag lasts, `dragging` names its node, which should stay `:active` without changing hover on others.
- For several surfaces, pass them to `commitAll` in stacking order and give `nativeUiPointerHost` the same list. A drag can then end in another surface. In Rust, a slice of `(prefix, &Surface)` is the host.
- A host with its own hit test implements `SurfacePointerHost`, or the Rust trait `PointerHost`.

## Controls, indicators, and input dispatch

Self-painted hosts (both scene-graph and native Rust) follow a single contract for form state and input metadata:

- Text fields and labels: call `entry.node.painted_text()` to get `Some((text, is_placeholder))` and emit edits or submissions with `control.text_field_intent(submit, &edited_text)`.
- Indicators and label forwarding: call `quaui::paint::indicator(entry.node, bounds, active_style)` for checkbox ticks and radio dots, emit activations of a checkbox, radio or switch via `control.toggle_intent()`, support arrow-key navigation across radio groups, and forward clicks on a `Label` with `label_for` to its target control.
- Event enrichment and dispatch: attach keyboard, pointer, and scroll payloads to intents with `intent.with_key`, `intent.with_pointer`, `intent.with_stage_point`, and `intent.with_scroll`, then route through `actions.dispatch(&intent)`.
- Sliders, drop-downs and text rules: `quaui::controls` in Rust and the `nativeUi…` functions, `RangeDrag` and `SelectPopup` in `@quajs/quaui/runtime` say what input does to each control. They return the intents to send and never change the application's state.

```rust
use quaui::controls::{RangeDrag, SelectKey, SelectPopup};

// Pointer on a slider: `at` is its place along the control, from 0 to 1.
let mut drag = RangeDrag::new(&control)?;
let moved = drag.move_to(&control, at); // on press and on each move
let rested = drag.end(&control); // on release, or when the system takes the pointer

// Drop-down: open on click, Enter or an arrow key, and draw `layout` over everything else.
let mut popup = SelectPopup::default();
popup.toggle("quality", Some(&control));
let boxes = popup.layout(anchor, window, row_height);
if let Some(SelectKey::Handled(intent)) = popup.key("ArrowDown") {
    // Send `intent` if there is one, and repaint.
}

// Text: positions count `char`s. `None` means the field refused the edit.
if let Some((text, caret)) = control.insert_text(&text, start, end, typed) {
    let intent = control.text_field_intent(false, &text);
}
```

- Pass the control from the current surface each time, because its value changes while the user drags.
- After each surface, call `popup.commit(...)` with the open select's control, or `None` when it is gone, hidden or disabled. Close the popup when the window loses focus or the user presses elsewhere, and do not pass that press on.
- Paint a field from `painted_text()`, which already masks a password. Map its caret with `control.field_text(...)`, since each `char` shows as one mark.
- Send a slider's keys through `control.range_key_intents(key)` and a number field's arrow keys through `control.step_number(text, up)`.

For a complete wgpu host example, see [examples/todo/native](https://github.com/QuaDevTeam/QuaUI/tree/main/examples/todo/native) or explore runtime integration in [QuaEngine](https://quaengine.com).

### File selection

In a browser, open the chooser directly in a user click or key handler. For a one-time selection, import `pickFiles` from `@quajs/quaui/web` and call `await pickFiles({ accept: ".txt", multiple: true })`. Cancelling returns an empty array. Call the function before awaiting other work so the browser still recognizes user activation.

To keep a selection on a mounted control, activate the `FilePicker` directly or use another button to open a hidden picker.

```tsx
const attachments = (
  <Row>
    <Button onClick="browse">Add attachments</Button>
    <FilePicker id="docs" style={{ display: 'none' }} accept=".txt" multiple
      onChange="picked" onCancel="cancel" />
  </Row>
)

const surface = createDomSurface({
  container: stage,
  actions: {
    browse() { surface.openFilePicker('docs') },
    picked() { attach(surface.files('docs')) },
    cancel() { showStatus('Cancelled') },
  },
})
surface.update(compileQuiTsxProjection(attachments).root)
```

Use `display: 'none'` to remove the picker from layout or `show={false}` to reserve its space. Neither adds a Tab stop. You can style the trigger and the selection summary. The operating system controls the chooser window.

`openFilePicker` returns whether the request started. Focus stays on the trigger. The picker must be connected, enabled and in the active page or modal. The selection survives cancellation and is released on unmount. The host ignores stale results if the picker becomes unavailable or a newer request takes over.

On desktop, enable the `file-picker` feature of `quaui-desktop`. Call `quaui_desktop::FilePickerOptions::default().accept(".txt").pick_files(None)` directly on the UI thread. Pass `Some(&window)` when there is a parent window. For a button carrying `Control::File`, use its configuration on activation. Both calls wait for the chooser to close.

Any Rust host can look up a picker for another button using `Surface::file_picker(&self, id: &str, scope: Option<&str>) -> Option<&UiSurfaceControlProjection>`. Commit the current surface to `Focus` first, then pass `focus.scope()`. The lookup rejects missing, disabled, out-of-scope and non-file controls.

```rust
if let Some(control) = surface.file_picker("docs", focus.scope()) {
    let paths = quaui_desktop::pick_files(control, Some(&window));
    let intent = control.file_intent(&paths);
    if !paths.is_empty() {
        app.set_attachments(paths);
    }
    if let Some(intent) = intent {
        app.dispatch(intent);
    }
}
```

The native Todo example connects the system chooser through `Host::set_file_picker`. Call `host.open_file_picker("docs")` to open an enabled picker in the active scope by ID, including one marked `.hidden()` or `.invisible()`. Focus stays on the trigger. The method returns `true` whenever the chooser ran, including cancellation.

For example, mount both `button("Add attachments").on_click("browse")` and `file_picker("").id("docs").hidden().on_change("picked").on_cancel("cancel")`. In the example’s `impl App`, map the button action to the picker.

```rust
fn file_picker_for(&self, intent: &Intent) -> Option<&str> {
    (intent.action.as_deref() == Some("browse")).then_some("docs")
}
```

Other buttons continue through `App::update`. On selection, `App::files_selected` receives the control ID, full paths and optional change intent. On cancellation, only the bound cancel intent goes to `App::update`.

Use `nativeUiFileIntent(control, names)` in a custom TypeScript host. Both helpers send `change` with `metadata.count` and the first file’s `metadata.name`. An empty list sends `cancel` if bound. Keep paths, handles and data local. Treat `accept` as a filter hint and check the actual content before processing it.

## Desktop and headless targets

The `desktop/` crate (`quaui-desktop`) attaches to the application's winit 0.30 event loop on macOS, Windows and Linux. Enable its optional `gpu` feature for a wgpu 30 swapchain, rounded-client compositor and offscreen readback. The core `native/` crate can compile and paint a surface with no desktop dependencies.

```rust
use quaui_desktop::{create_window, WindowOptions, WindowSize};

let options = WindowOptions {
    title: "Inspector".into(),
    transparent: true,
    corner_radius: 18.0,
    ..WindowOptions::floating(WindowSize::new(360.0, 240.0))
};
// Inside ApplicationHandler::resumed, or in response to an application action.
let window = create_window(Some(event_loop), &options)?.unwrap();
let presenter = quaui_desktop::gpu::WindowSurface::new(event_loop, window, &options).await?;
```

Pass the complete client to `presenter.present(...)`. Paint premultiplied color into the supplied view and clear with `target.clear`. The compositor applies the radius after all drawing, including text and media. A transparent window shows the desktop through pixels the authored surface leaves translucent.

Call `presenter.resize(size)` on `Resized(size)` and `presenter.scale_factor_changed()` on `ScaleFactorChanged`. Winit can apply the new client size after the scale event returns. Read `presenter.viewport()` on the next input or redraw to get the backing size, scale and logical size from one snapshot. Relayout on logical size changes and convert input using that window's scale. A zero-sized drawable retains state and pauses presentation. The next drawable frame configures the GPU target at its actual physical dimensions.

Apply `target.scale` once to glyphs, borders, clips and corner radii. Rasterize glyphs at their physical font size. A one-logical-pixel border covers two physical pixels at 2× and uses antialiased edge coverage at fractional densities. An offscreen host can construct the same snapshot with `WindowViewport::from_logical(size, scale)`. The Todo example accepts `--headless out.png --scale 1.5` and defaults to 2×. The GPU's texture and readback buffer limits determine the maximum output size.

TSX applications can pass the same JSON to a desktop host. The runtime also exposes `floatingWindow(size)` and `resolveWindowOptions(options)`. For example, this entire file can be passed to the native Todo app with `--windows windows.json`:

```json
[
  {
    "title": "Editor",
    "sizeBasis": "outer",
    "size": { "width": 800, "height": 600 },
    "minSize": { "width": 480, "height": 320 },
    "maxSize": { "width": 1440, "height": 960 }
  },
  {
    "title": "Palette",
    "size": { "width": 400, "height": 520 },
    "decorations": false, "transparent": true, "cornerRadius": 18,
    "alwaysOnTop": true, "resizable": false, "minimizable": false, "maximizable": false
  }
]
```

Use `update_window(window, current, next)` to apply changed title, bounds, position, decorations, stacking level and controls. Keep the new options after `Applied`. Switching to or from headless mode, changing transparency or changing the corner radius returns `Recreate` so the host can prepare a replacement before releasing the old target. Use `window_command` for authored drag/resize regions and minimize, maximize or close buttons. Honor `closable` for an OS close request as well.

### Fullscreen and variable refresh

Set `mode: "fullscreen"` to open a borderless window on the current monitor. Rust uses `WindowMode::Fullscreen`. Apply a changed mode with `update_window` to keep the same window and input state.

The GPU presenter chooses the mode automatically for each opaque game window. On Windows DX12 it uses Immediate when the current monitor is in borderless fullscreen, the installed AMD or NVIDIA driver reports gaming VRR enabled for that output, DXGI allows tearing, and the swapchain supports Immediate. Fixed, unknown and cloned outputs use FIFO. Moving the window or leaving fullscreen invalidates the previous choice. Windows driver queries run off the rendering thread.

On macOS, enable Variable or Adaptive for the external display in System Settings. Metal keeps display synchronization and the host can pace frames using the `NSScreen` refresh range. Linux uses synchronized presentation and the compositor's refresh policy. The host owns animation timing and any FPS limit. `presenter.presentation_timing()` reports the sampled display information and selected swapchain mode. Measuring panel scanout requires display or driver telemetry.

| Target | Presentation behavior |
| --- | --- |
| Windows | Transparent clients use a DX12 DirectComposition visual. If the visual is unavailable, borderless clients can present premultiplied pixels through a Win32 layered window. winit applies native system-button flags. |
| macOS | Metal presents premultiplied client pixels to Core Animation. QuaUI accounts for the alpha mode advertised by wgpu 30. [wgpu Metal correction](https://github.com/gfx-rs/wgpu/pull/9922) |
| Linux X11 | The window manager receives size, level and Motif function hints. Per-pixel transparency requires an ARGB visual and a compositor. Software adapters present transparent frames through an ARGB image transfer. |
| Linux Wayland | The compositor places top-level windows and controls stacking and system buttons. The app can enforce its own title-bar actions and close policy. Global coordinates and the always-on-top hint have no effect on a standard xdg-toplevel. |
| Headless | Select `mode: "headless"` before constructing an event loop. `create_window(None, &options)` returns `None`. Paint with a `NativePaintHost` or use `gpu::OffscreenTarget` with a display-free GPU instance. |

An explicit client radius requires an undecorated desktop window. The GPU mask controls visible pixels. The desktop compositor controls the native input region. Sizes and positions use logical pixels. The initial size must lie within the configured bounds. `sizeBasis: "client"` sizes the content. Use `"outer"` to include native decorations in the initial, minimum and maximum sizes. Call `refresh_frame_limits` after DPI or decoration changes. A compositor can report only the client rectangle or enforce its own minimum.

## Multiple windows and component lifetime

Give each target a `WindowRegistry` entry holding its surface, resources and transient input state. A standalone floating panel needs just one entry. Rust `post(from, to, payload)` and TypeScript `post(from, to, payload)` enqueue messages for a live recipient. Drain its FIFO with `take_messages` / `takeMessages` and wake its event loop or request a redraw after posting. Rust `iter()` and TypeScript `entries()` enumerate recipients when the application needs to broadcast. Closing a recipient discards its pending messages. Reopening allocates a fresh address. A host bridging processes or separate JS runtimes maps its own persistent window IDs to these process-local endpoints.

`onMount`, `onUpdate` and `onUnmount` take action names or parameterized intents. Rust uses `.on_mount`, `.on_update` and `.on_unmount`. The surface root uses the same hooks as any child. Keep IDs stable within a window. A retained ID and component/control kind updates when its resolved subtree changes. Reordering preserves identity. Hiding a retained node keeps it mounted. Replacing its kind unmounts the old component before mounting the new one. Removals run child first and commits run parent first. Each intent includes `metadata.nodeId` and `metadata.phase`.

The DOM host delivers hooks after reconciliation and on disposal. For a scene target, pass one persistent `new SurfaceLifecycle(dispatch)` from `@quajs/quaui/runtime` as the `lifecycle` option of `renderSceneSurface`. Call `commit(undefined)` when clearing that target or `dispose()` when closing it. The session snapshots observed trees, including hosts that edit a projection in place. A Rust host computes `next.lifecycle_intents(&previous)`, installs `next`, then delivers the returned intents through its application actions. Compare with an empty surface on initial mount and final teardown. Animation frames that reuse a committed tree only paint.

### QuaEngine integration

QuaEngine's Web stage can refresh its existing logical layout on the owning window's resolution media query. Native frames derive their logical extent from the drawable divided by DPR. Use that same drawable for the swapchain, and the stage's `physical_scale` (including the game's layout scale) for font rasterization. A fixed-resolution game stage can retain its camera and safe-area policy across a display change.

QuaEngine consumes `packages/quaui` as a Git submodule. Update that pin together with the consuming adapters. The Web adapter already forwards QuaUI intents through the engine pipeline. Give each `createQuiWebOverlayHost` or `createQuiWebSurface` a host-owned `windowId` when sharing a pipeline, and address `native-ui/scroll` and `native-ui/focus` requests by that ID and `elementId`. Each window owns its DOM mount and asset leases.

For the scene adapter, retain a lifecycle instance per window and overlay `elementId` across rebuilds. For the native app, route winit `WindowId` to the corresponding presentation target, use the window's stage and focus for hit testing, and commit each changed overlay once. QuaEngine's native renderer uses wgpu 29. It can use `quaui-desktop` without the `gpu` feature for window creation and continue presenting its own GPU frames. Use the same final alpha and corner treatment in that renderer before enabling these modes. Embedded Unity, Godot and Cocos views can continue painting into host-supplied targets. The engine pipeline owns cross-window game actions and QPK provenance.
