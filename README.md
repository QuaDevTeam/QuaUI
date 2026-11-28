# QuaUI

QuaUI is a cross-platform UI renderer. Write TSX with a CSS subset called QSS, or build the same UI entirely in Rust. Both produce a typed surface in logical units. The selected backend receives the same geometry, paint properties, controls, media and hit targets from either author.

## A TSX surface

Configure TypeScript with `"jsx": "react-jsx"` and `"jsxImportSource": "@quajs/quaui"`. A browser application can mount a surface into an existing stage element.

```tsx
/** @jsxImportSource @quajs/quaui */
import { Button, ui } from '@quajs/quaui'
import { analyzeQssSource, compileQuiTsxProjection } from '@quajs/quaui/runtime'
import { createDomSurface } from '@quajs/quaui/web'

export function mountConfirm(stage: HTMLElement, accept: () => void) {
  const qss = analyzeQssSource('Button.primary { width: 160px; height: 48px; color: #123456; }')
  const tree = <Button id="accept" class="primary" onClick={ui.confirm('accept')}>Accept</Button>
  const surface = createDomSurface({
    container: stage,
    onIntent(intent) {
      if (intent.action === 'confirm' && intent.metadata?.arg0 === 'accept')
        accept()
    },
  })
  surface.update(compileQuiTsxProjection(tree, { qss }).root)
  return surface.dispose
}
```

Use a positioned stage element as the containing block. Call `update` with the next resolved root when application state changes. Call `dispose` when unmounting. The host can supply image URL leases through `acquireImage`.

## A pure Rust surface

The `quaui` crate is under `native/`. A native application can depend on it by path or Git. Compile the element tree when layout inputs change, then hand the typed root directly to the native host.

```rust
use quaui::author::{taffy::{self, prelude::*}, Element};
use quaui::{Surface, UiIntentProjection, UiSurfaceNodeKind};

fn confirm() -> Result<Surface, taffy::TaffyError> {
    let mut button = Element::new("accept", UiSurfaceNodeKind::Button);
    button.layout.size = Size { width: length(160.0_f32), height: length(48.0_f32) };
    let intent = UiIntentProjection::new("confirm").with_metadata("arg0", "accept".into());
    button.node = button.node.with_text("Accept").with_intent(intent);
    button.node.style.color = Some("#123456".into());
    button.compile(160.0, 48.0)
}
```

A Rust backend implements `quaui::renderer::NativePaintHost` and passes a root to `quaui::renderer::paint_surface`. QuaUI supplies each box, its stage offset, ancestor clips, package metadata and stack rank. The host supplies its graphics primitives and input delivery. The QuaEngine wgpu backend consumes this API. A native application with resolved rectangles can construct a `Surface` directly. Serde is available when a backend needs a transport format.

## Media

Use `<img>` (also `<image>`), `<audio>`, and `<video>` or the `Image`, `Audio`, and `Video` components. The Rust equivalents are `UiSurfaceImageProjection` and `UiSurfaceMedia`. Specify a source, a stable node ID and the desired playback state. Audio and video share autoplay, loop, mute, volume and playback rate. Images and video support object fit and position. The host supplies codecs and audio output.

```tsx
<Panel>
  <img id="portrait" src="media/portrait.png" width={80} height={80} alt="Portrait" />
  <video id="preview" src="media/preview.mp4" width={320} height={180} objectFit="contain" autoplay muted loop />
  <audio id="ambient" src="media/ambient.wav" autoplay volume={0.4} />
</Panel>
```

The DOM backend leases asset URLs through its host or uses safe relative URLs. Scene backends resolve opaque assets through `resolveImage` and bind players through `presentMedia`. Playback identity follows the mounted node across updates. Applications own state, asset transport and the meaning of emitted intents.

## Box geometry and paint order

QSS sizes use the content box by default. `box-sizing: border-box` includes padding and border. Explicit absolute positioning resolves against the parent padding box. A hidden box retains its flex slot. Set `display: none` in QSS or `Display::None` in Rust to remove it from flow. The stage-space `x` and `y` authoring props remain available for pre-positioned artwork. The resolved tree carries border-box rectangles. Native paint and picking share a stable CSS stack order. An explicit zero creates a context, a neutral parent allows stacked descendants to participate in the surrounding context, and negative descendants paint above their context's background. See the [box sizing specification](https://www.w3.org/TR/css-sizing-3/#box-sizing) and [CSS painting order](https://www.w3.org/TR/CSS22/zindex.html).

## Other entry points

| Entry | Purpose |
| --- | --- |
| `@quajs/quaui/scene` | Render into a scene graph with host-provided node, paint, and resource operations. The host owns the created nodes and their teardown. |
| `@quajs/quaui/compiler` | Validate, format, and inspect QSS, collect surface requirements, or compile SCSS with the optional `sass-embedded` peer. |
| `native/Cargo.toml` | Author native UI, traverse paints, compute stacking and clips, and exchange surface JSON when needed. |

The supported CSS properties and values are defined in [the QSS registry](src/compiler/registry/qss.ts) and exercised by [the acceptance suite](test/qss-acceptance.test.ts). See [AGENTS.md](AGENTS.md) for the project's goals and extension guidelines.

## Development

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm exec playwright install chromium
pnpm test:chromium
cargo test --locked --manifest-path native/Cargo.toml
```

The [TSX fixture](test/fixtures/authoring.tsx) and [Rust fixture](native/examples/support/parity.rs) must produce the same typed tree. The Chromium test uses a separately laid-out HTML reference, samples pixels and hit targets, and exercises real image, audio and video elements.

### WGSL layer effects

A TSX element accepts `shaders={[{ wgsl, progress, params }]}`. Rust accepts the same inputs through `UiSurfaceNodeProjection::with_shader(LayerShader { .. })`. Each effect creates a stacking context and receives the element and its descendants as one texture. Effects run in declaration order. A host enabling the Rust `wgpu` feature can use `shader_pipeline::compile` on its existing device, attachment format and sample count.

```wgsl
fn effect(uv: vec2<f32>) -> vec4<f32> {
    let pixel = sampleLayer(uv);
    let gray = dot(pixel.rgb, vec3<f32>(0.2126, 0.7152, 0.0722));
    return vec4<f32>(mix(pixel.rgb, vec3<f32>(gray), progress), pixel.a);
}
```

Coordinates run from zero at the top left to one at the bottom right of the element. Input and output use premultiplied RGBA. The host supplies normalized `progress` and four numeric `params` and blends the result over the parent. A host can compile `ShaderKind::LayerWithRoundedClips(n)` and append two four-float vectors for each ancestor overflow shape to the regular uniform buffer. Supply the physical rectangle followed by the four CSS-adjusted corner radii in clockwise order from the top left. This clips colors generated outside a rounded ancestor on the GPU. WGSL execution requires a wgpu host. The DOM and scene adapters currently paint the ordinary element.
