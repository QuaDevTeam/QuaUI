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
  acquireAsset: (assetType, assetName, provenance) =>
    resolvePackageUrl(assetType, assetName, provenance),
});

dom.update(surface.root);
```

Form controls map to native HTML elements styled with `appearance: none`. Checkboxes and radios paint marks from the shared `nativeUiSurfaceIndicator` geometry, and radio `name` attributes are scoped per mounted container.

| Method | Purpose |
| --- | --- |
| `update(root)` | Diff and reconcile the mounted surface tree by node `id`, updating styles, props, and asset leases |
| `scrollToEdge(nodeId, edge)` | Scroll a container node to `'start'` or `'end'` |
| `refreshAssets()` | Re-resolve package-backed media URLs referenced by the current tree |
| `setEmbed(key, binding)` | Bind, swap, or unbind DOM content on a `<Embed>` slot in place without recompiling the tree |
| `clearEmbeds()` | Clear all runtime `<Embed>` bindings registered on this surface |
| `dispose()` | Unmount DOM nodes and release asset leases and observers |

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

`SceneSurfaceHost` expects six primitives: `createNode`, `setNodeTransform`, `setNodeBoxStyle`, `setNodeText`, `setNodeIndicator`, and `setNodeSprite`, and accepts an optional `presentEmbed(embed, node, handle, provenance)` callback for `<Embed>` slots. For local state updates without walking the whole scene, use `paintSceneNode` and `sceneMediaBox` to update individual nodes.

## Native Rust paint protocol

Native Rust hosts implement `quaui::renderer::NativePaintHost` and invoke `surface.paint(&mut host)` or `paint_surface(root, Offset { x: 0.0, y: 0.0 }, &mut host)`:

```rust
use quaui::{
    paint::PaintEntry,
    renderer::{NativePaintHost, PreparedSurface},
    surface::{Offset, UiSurfaceNodeRect},
};

struct DrawList(Vec<(usize, String)>);

impl NativePaintHost for DrawList {
    type Clip = UiSurfaceNodeRect;
    type Mark = ();

    fn begin_box(&mut self, entry: &PaintEntry<'_>) -> Self::Mark {
        self.0.push((entry.span.start, entry.node.id.clone()));
    }

    fn end_box(&mut self, _mark: Self::Mark, _entry: &PaintEntry<'_>) {}

    fn push_clip(&mut self, rect: UiSurfaceNodeRect, _corner_radius: f32) -> Self::Clip {
        rect
    }

    fn pop_clip(&mut self, _clip: Self::Clip) {}
}
```

Each draw call receives `entry.span.start` and `entry.span.last`, giving the flat traversal span covered by the current node and its subtree. A drawing backend reads paint properties from `entry.node`, computes offset bounds with `entry.offset.rect(entry.node.bounds)` (and content-box placement via `entry.node.content_box()` for `<Embed>` slots), applies ancestor `entry.clips`, and resolves resources with `entry.provenance`.

Native hosts bind `<Embed>` slots via decoupled slot-to-content keys (`slot_id -> content_key` pointing to external GPU textures or managed render targets) using a composite pipeline separate from static `Image` decoding, and plan shader variants and offscreen post-processing dynamically from resolved CSS (skipping offscreen passes when `filter`, `box-shadow`, `backdrop-filter`, and multi-draw `opacity < 1` are absent).

For interactive surfaces with scrolling containers or partial redraws, wrap the surface in `PreparedSurface` (using `PreparedSurface::new` or `PreparedSurface::with_ink`):

```rust
let mut prepared = PreparedSurface::new(&surface);
prepared.set_scroll_offset("list", 0.0, state.scroll_y);

// Visit only entries near the viewport and overflow clip regions for GPU rendering
prepared.paint_visible(viewport, &mut gpu_host);

// Visit the full surface when building tab order or accessibility trees
prepared.paint(&mut a11y_collector);
```

## Controls, indicators, and input dispatch

Self-painted hosts (both scene-graph and native Rust) follow a single contract for form state and input metadata:

- Text fields and labels: call `entry.node.painted_text()` to get `Some((text, is_placeholder))` and emit edits or submissions with `control.text_field_intent(submit, &edited_text)`.
- Indicators and label forwarding: call `quaui::paint::indicator(entry.node, bounds, active_style)` for checkbox ticks and radio dots, emit activations via `control.toggle_intent()`, support arrow-key navigation across radio groups, and forward clicks on a `Label` with `label_for` to its target control.
- Event enrichment and dispatch: attach keyboard, pointer, and scroll payloads to intents with `intent.with_key`, `intent.with_pointer`, and `intent.with_scroll`, then route through `actions.dispatch(&intent)`.

For a complete wgpu host example, see [examples/todo/native](https://github.com/QuaDevTeam/QuaUI/tree/main/examples/todo/native) or explore runtime integration in [QuaEngine](https://quaengine.com).
