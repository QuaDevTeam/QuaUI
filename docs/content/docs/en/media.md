---
title: "Media and layer effects"
description: "Image, video, and audio declarations, lazy loading, safe asset paths, and WGSL layer shader contracts."
order: 4
image: "/brand/quaui.png"
---

QuaUI separates media declaration from media decoding. A surface records the asset reference, box fitting (`objectFit`, `objectPosition`), and playback options; texture caches, audio mixing, and player lifetimes remain owned by the host.

## Images, video, and audio

In TSX, declare media with `Image`, `Video`, and `Audio` (or their lowercase HTML equivalents `<img>` / `<image>`, `<video>`, and `<audio>`):

```tsx
<Panel id="media">
  <Image
    id="cover"
    src="media/cover.png"
    width={80}
    height={80}
    alt="Album cover"
    objectFit="cover"
    objectPosition="center"
  />
  <Video
    id="intro-clip"
    src="media/intro.mp4"
    width={320}
    height={180}
    objectFit="contain"
    autoplay
    loop
    muted
    playbackRate={1.0}
  />
  <Audio id="voice" src="media/voice.wav" autoplay volume={0.5} />
</Panel>
```

In Rust, construct the same nodes using `image`, `video`, `audio`, and `UiSurfaceMedia`:

```rust
let mut clip_media = UiSurfaceMedia::new("video", "media/intro.mp4");
clip_media.autoplay = true;
clip_media.looped = true;
clip_media.muted = true;
clip_media.object_fit = Some(ObjectFit::Contain);

let mut voice_media = UiSurfaceMedia::new("audio", "media/voice.wav");
voice_media.autoplay = true;
voice_media.volume = Some(0.5);

let root = col().id("media").children([
    image("media/cover.png")
        .id("cover")
        .size(80, 80)
        .label("Album cover")
        .object_fit(ObjectFit::Cover),
    video(clip_media).id("intro-clip").size(320, 180),
    audio(voice_media).id("voice"),
]);
```

## SVG vector images

SVG assets reuse the existing `Image` component (and CSS `background-image: asset("...")`) by referencing `.svg` or `.svgz` files—no redundant component is required, and `objectFit`, `objectPosition`, `loading="lazy"`, `alt`, and package provenance all apply unchanged:

```tsx
<Image src="icons/badge.svg" width={80} height={40} objectFit="contain" alt="Vector badge" />
```

```rust
let icon = image("icons/badge.svg")
    .size(80, 40)
    .object_fit(ObjectFit::Contain)
    .label("Vector badge");
```

- **DOM backend**: renders natively through `<img>` or CSS `background-image` at display density.
- **Scene graph backend**: detect SVG assets via `isSvgAssetReference(asset.assetName)` and fit them with `sceneMediaBox`.
- **Native Rust (`wgpu 30`)**: detect SVG references with `entry.image.is_svg()` (or content sniffing via `quaui_vector::is_svg_asset`) and delegate to the optional `vector/` (`quaui-vector`) crate built on `wgpu 30` and `vello 0.12` / `vello_svg 0.12`. `VectorRenderer` combines an L1 pre-encoded scene cache, a byte-budgeted L2 static GPU texture cache (straight-alpha `Rgba8Unorm`, matching decoded raster images), L3 live batched rendering, unified `Canvas` vector rendering, and per-frame `VectorFrameStats` telemetry.

Use a stable, package-specific key for each asset and call `invalidate_asset` when its bytes change. SVG textures reuse the same crop after translation. A change of crop, tile placement or output size requires a new texture. For `Canvas`, increase `revision` when the draw list changes. The GPU cache also checks logical and physical dimensions. A zero revision bypasses the texture cache. Track `gpu_renders` separately from the draw calls that composite the textures.

## Lazy gallery images

Long image galleries can mark off-screen thumbnails with `loading="lazy"` (`.loading(ImageLoading::Lazy)` in Rust) so hosts skip decoding until a frame approaches the viewport. The default is `eager`:

```tsx
<Image
  src="gallery/page-02.png"
  width={160}
  height={90}
  alt="Page two preview"
  loading="lazy"
/>
```

Each backend triggers lazy loading at its own boundary:

| Backend | Trigger and host contract | Scope |
| --- | --- | --- |
| DOM (`@quajs/quaui/web`) | Plain URLs delegate to browser `loading="lazy"`; package assets observe visibility via `IntersectionObserver`, call `acquireAsset` near the viewport and keep the lease once acquired, or load eagerly when `IntersectionObserver` is unavailable | Per-image lease |
| Scene graph (`@quajs/quaui/scene`) | With `viewport` supplied, `resolveImage` is only called within 256 logical pixels of the viewport edge; re-render on scroll or resize to promote new images | Stage and clipped scrollports |
| Native Rust (`quaui::renderer`) | Implement `NativePaintHost::viewport()` and draw via `PreparedSurface::paint_visible`; entries within 256 logical pixels of the viewport or scroll containers are visited and decoded | Current visible pass |

The host keeps full control over texture caching and reuse; `loading="lazy"` only defers when the decode request starts.

## Asset provenance and path safety

Media nodes split references into `assetType` and `assetName` (`"images"`, `"audio"`, and `"video"` by default), along with optional `PackageProvenance` (`contentPackageId` and `requiredRuntimePackages`) identifying the source package.

Asset paths must be clean relative paths: no leading `/`, no `..`, no backslashes `\`, no URL schemes, and no control characters. Validation runs through `isSafePackageAssetName`, `isSafeNativeAssetType`, and `@quajs/quaui/asset-references` on the TypeScript side, and `is_safe_native_package_id` in Rust.

Assign a stable `id` to video and audio nodes. Across surface updates, hosts key player instances by node `id` so playback position survives diffing while updated flags take effect on the existing player:

- The DOM backend calls `acquireAsset` for package-owned media and retains leases across renders.
- The scene graph backend resolves textures and playback state through `resolveImage` and `presentMedia`.
- Native Rust hosts inspect `entry.image`, `entry.node.audio`, `entry.node.video`, and `entry.provenance` directly during paint.

## 2D vector canvas (`Canvas`)

For bar charts, line/area plots, pie/donut slices, radar charts, candlesticks, or custom visualizations, use the first-class `Canvas` node to emit a serializable 2D vector draw list (`UiSurfaceDrawCommand`). It supports rounded rects, circles, ellipses, dashed lines, polylines/polygons, pie wedges and donut arcs, quadratic/cubic Bezier paths, vector text, linear/radial/conic gradients, state-stack transforms (`save`/`restore`/`transform`/`opacity`), clips (`clipRect`/`clipPath`), and optional per-shape `hitId` tags for cross-backend hit testing.

```tsx
import { Canvas, Text, canvasLinearGradient } from '@quajs/quaui'

<Canvas
  id="revenue"
  width={320}
  height={160}
  viewBox={{ x: 0, y: 0, width: 160, height: 80 }}
  draw={(c) => {
    c.fillRect(10, 20, 24, 50, canvasLinearGradient(10, 20, 10, 70, [
      { color: '#38bdf8', position: 0 },
      { color: '#0284c7', position: 1 },
    ])).hit('jan')
    c.polyline([[22, 42], [72, 24], [122, 36]], { paint: '#f59e0b', width: 2, cap: 'round', join: 'round' })
    c.arc(130, 34, 18, -90, 90, { innerRadius: 8, fill: '#22c55e' }).hit('share')
  }}
>
  <Text id="tip" x={12} y={6} width={96} height={18}>Q1 Revenue</Text>
</Canvas>
```

Rust builds the identical draw list with `canvas().draw(|c| ...)` and `CanvasBuilder`:

```rust
let chart = canvas()
    .id("revenue")
    .size(320, 160)
    .view_box(0.0, 0.0, 160.0, 80.0)
    .draw(|c| {
        c.fill_rect(10.0, 20.0, 24.0, 50.0, "#38bdf8").hit("jan");
        c.polyline(
            vec![[22.0, 42.0], [72.0, 24.0], [122.0, 36.0]],
            CanvasStroke::new("#f59e0b", 2.0).cap(LineCap::Round).join(LineJoin::Round),
        );
    });
```

Vector commands draw and clip inside `content_box()`, while overlaid children (such as tooltips or axis badges) render above the canvas using normal QuaUI layout and CSS `overflow`. The DOM backend mounts a DPR-scaled HTML `<canvas>`, scene hosts receive draw lists through `setNodeCanvas`, and native Rust hosts read `entry.node.canvas` (including cache token `revision`) in `NativePaintHost::paint` with shared pure-math helpers in `quaui::canvas::{hit_test, canvas_bounds, flatten_path}`.

The DOM canvas bitmap follows the device pixel ratio and the resolved scale and rotation of its ancestors and itself. Pass any scale applied outside the surface's container through [`setPixelRatio`](/docs/en/hosts#container-size-and-pixel-density). The two axes can have different sampling rates. Zoom adds resolution up to 8192 pixels per axis, preserving a larger unscaled DPR size. Hidden canvases defer drawing until visible. Reusing an unchanged drawing and bitmap size skips the redraw.

## Embed on-screen content

`Embed` (TSX `<Embed>` / `defineQuiEmbed`, Rust `embed().id("viewport").embed_src("render-target:main").size(320, 180)`) declares a host-bound slot for arbitrary on-screen content. Both `type` and `src` are optional, allowing callers to bind or swap different DOM elements, scene nodes, or native GPU textures onto the same `<Embed>` slot without rebuilding the UI tree:

```tsx
import { Embed, defineQuiEmbed } from '@quajs/quaui'

const LiveViewport = defineQuiEmbed<{ preset?: string }>('custom/live-viewport')

<Panel id="stage-hud">
  <Embed
    id="viewport"
    src="render-target:main"
    width={320}
    height={180}
    objectFit="contain"
    style={{ borderRadius: 12, opacity: 0.95 }}
  />
  <LiveViewport id="secondary" preset="warm" width={240} height={135} />
</Panel>
```

Across scene and native renderers, `<Embed>` participates as a first-class layout box for QSS sizing, positioning, `border`, `border-radius`, child/sibling stacking (`z-index`), `filter`, `box-shadow`, `opacity`, and `LayerShader` composition. Native GPU backends bind embeds through a dedicated pipeline separate from static `Image` decoding and bypass redundant offscreen post-processing whenever the resolved CSS omits filters, shadows, gradients, or multi-draw opacity.

## WGSL layer shaders

When built-in borders, rounded clips, and gradients are not enough, attach custom WGSL fragment shaders to run post-processing on an offscreen layer through the shared optional wgpu pipeline:

```wgsl
fn effect(uv: vec2<f32>) -> vec4<f32> {
    let color = sampleLayer(uv);
    let fade = mix(color.rgb, vec3<f32>(0.2, 0.6, 1.0), progress * 0.4);
    return vec4<f32>(fade * params.x, color.a);
}
```

| Binding or limit | Type and behavior |
| --- | --- |
| `uv` | `vec2<f32>`, normalized local coordinate within the node box (`0.0..=1.0`) |
| `sampleLayer(uv)` | Samples premultiplied RGBA from the rendered layer texture |
| `progress` | `f32`, clamped automatically to `0.0..=1.0` |
| `params` | `vec4<f32>`, four arbitrary author floats |
| `data` / `quaData` | Optional read-only float array (up to `65536` `f32` values) bound at `@group(0) @binding(2)` for `ShaderKind::LayerWithData*`, with WGSL helpers `dataLen()`, `readData(i)`, and linearly interpolated `sampleData(t)` |
| Output and limit | Returns premultiplied RGBA `vec4<f32>`; source limited to `65536` bytes |

Attach shaders in TSX via the `shaders` prop or in Rust via `.shader(LayerShader::new(...))`:

```tsx
<Panel
  id="foil-card"
  shaders={[{ wgsl, progress: 0.75, params: [1.0, 0.0, 0.0, 0.0], data: [0.2, 0.6, 0.9] }]}
/>
```

```rust
let card = panel()
    .id("foil-card")
    .shader(
        LayerShader::new(wgsl)
            .with_progress(0.75)
            .with_params([1.0, 0.0, 0.0, 0.0])
            .with_data(vec![0.2, 0.6, 0.9]),
    );
```

Any node with `shaders` automatically forms its own stacking context so offscreen capture respects sibling occlusion and alpha compositing. Multiple shaders run sequentially in array order. DOM and scene backends ignore the `shaders` field.

Native wgpu hosts compile and bind shaders with `quaui::shader_pipeline::compile`, `create_bind_group_layout`, and `pack_data_buffer_bytes`:

```rust
let layout = quaui::shader_pipeline::create_bind_group_layout(&device, ShaderKind::LayerWithData);
let compiled = quaui::shader_pipeline::compile(
    &device,
    &layout,
    surface_format,
    sample_count,
    ShaderKind::LayerWithData,
    &shader.wgsl,
)
.await?;
let data_bytes = quaui::shader_pipeline::pack_data_buffer_bytes(&shader.data)?;
```

`ShaderKind` supports `Layer`, `LayerWithRoundedClips(count)`, `LayerWithData` (read-only float storage buffer at `@binding(2)`), `LayerWithDataAndRoundedClips(count)`, and `Transition` (`fn transition(uv: vec2<f32>) -> vec4<f32>`, providing `sampleFrom`, `sampleTo`, and `@binding(2)`).

See [Surface contract reference](/docs/en/api/surface-contract) and [Rust API reference](/docs/en/api/rust) for full field definitions.
