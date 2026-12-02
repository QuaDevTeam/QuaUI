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
| Output and limit | Returns premultiplied RGBA `vec4<f32>`; source limited to `65536` bytes |

Attach shaders in TSX via the `shaders` prop or in Rust via `.shader(LayerShader { ... })`:

```tsx
<Panel
  id="foil-card"
  shaders={[{ wgsl, progress: 0.75, params: [1.0, 0.0, 0.0, 0.0] }]}
/>
```

```rust
let card = panel()
    .id("foil-card")
    .shader(LayerShader {
        wgsl: wgsl.into(),
        progress: 0.75,
        params: [1.0, 0.0, 0.0, 0.0],
    });
```

Any node with `shaders` automatically forms its own stacking context so offscreen capture respects sibling occlusion and alpha compositing. Multiple shaders run sequentially in array order. DOM and scene backends ignore the `shaders` field.

Native wgpu hosts compile shaders with `quaui::shader_pipeline::compile`:

```rust
let compiled = quaui::shader_pipeline::compile(
    &device,
    &bind_group_layout,
    surface_format,
    sample_count,
    ShaderKind::Layer,
    &shader.wgsl,
)
.await?;
```

`ShaderKind` supports `Layer`, `LayerWithRoundedClips(count)` (rounded clip stacks on offscreen layers), and `Transition` (`fn transition(uv: vec2<f32>) -> vec4<f32>`, providing `sampleFrom`, `sampleTo`, and `@binding(2)`).

See [Surface contract reference](/docs/en/api/surface-contract) and [Rust API reference](/docs/en/api/rust) for full field definitions.
