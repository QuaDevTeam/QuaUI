---
title: "Surface & Event Contract"
navTitle: "Surface Contract"
description: "The shared Rust and TypeScript Surface schema, control descriptors, input event metadata keys, package provenance, and WGSL shader bindings."
image: "/brand/quaui.png"
order: 4
---

Whether authored in pure Rust or compiled from TSX and QSS, every QuaUI view resolves to the same typed, JSON-serializable (`camelCase`) surface tree. This page defines the wire schema and host contracts shared between `quaui` and `@quajs/quaui`.

This page covers `@quajs/quaui` 0.3 and the Rust crates 0.2. To upgrade, see the [migration guide](/docs/en/migration).

## `Surface` / `NativeUiSurfaceProjection`

```json
{
  "root": {
    "id": "next",
    "kind": "Button",
    "visible": true,
    "bounds": { "x": 0, "y": 0, "width": 144, "height": 44 },
    "text": "Continue →",
    "intent": { "event": "ui/intent", "action": "advance" },
    "style": { "backgroundColor": "#a34161", "color": "#ffffff" }
  }
}
```

`root` is optional. An empty surface omits `root` and emits no host paint calls.

## Node schema (`UiSurfaceNodeProjection`)

| JSON / TS field | Rust field | Type | Defaults & omission rules |
| --- | --- | --- | --- |
| `id` | `id` | `string` | Required; unique within the surface |
| `kind` | `kind` | `UiSurfaceNodeKind` | Defaults to `"Box"`; 27 native kinds (`Slider`, `Switch`, `Select` project to `"Box"`) |
| `visible` | `visible` | `boolean` | Defaults to `true` |
| `clipChildren` | `clip_children` | `boolean` | Defaults to `false`; `Scroll` and `SafeArea` always clip |
| `bounds` | `bounds` | `{ x, y, width, height }` | Painted border box, after `scale` and before rotation, in the parent's layout units. These are stage logical pixels unless an ancestor is scaled or turned |
| `sticky` | `sticky` | `{ top?, right?, bottom?, left?, within }?` | Set by `position: sticky`: distances from the edges of the nearest `Scroll`, and the area the box may move in, in the coordinates of `bounds`. `bounds` is its place in the layout |
| `zIndex` | `z_index` | `number` (`i32`) | Defaults to `0`. A sticky node without one gets `1` |
| `stackingContext` | `stacking_context` | `boolean` | Defaults to `false`; `true` for explicit `z-index: 0` or transforms |
| `lifecycle` | `lifecycle` | `{ mount?, update?, unmount? }` | Optional intent bindings, omitted on older surfaces. |
| `opacity` | `opacity` | `number` (`f32`) | Defaults to `1.0`; effective opacity is `node.opacity * style.opacity` |
| `scrollOffsetX` / `scrollOffsetY` | `scroll_offset_x` / `scroll_offset_y` | `number` (`f64`) | Defaults to `0.0` |
| `text` | `text` | `string?` | Text payload; empty strings are omitted |
| `runs` | `runs` | `UiSurfaceTextRunProjection[]` | The parts of `text` when they differ in style or are links; omitted otherwise. Joined together they are `text` |
| `image` | `image` | `{ assetType, assetName }?` | Image request; `assetType` defaults to `"images"` |
| `imageLoading` | `image_loading` | `ImageLoading?` | Foreground loading hint: `"lazy"` or `"eager"` (default) |
| `audio` | `audio` | `UiSurfaceMedia?` | Audio playback request |
| `video` | `video` | `UiSurfaceMedia?` | Video playback request (with optional `objectFit`) |
| `intent` | `intent` | `UiIntentProjection?` | Activation / click intent |
| `events` | `events` | `UiSurfaceEventsProjection?` | Keyboard, pointer, wheel, drag, scroll, and focus intent slots |
| `drag` | `drag` | `{ axis?: 'x' \| 'y', data?, size?: { value, min?, max? } }?` | How the node is dragged. Omitted when only its drag events are set |
| `pointerEventsNone` | `pointer_events_none` | `boolean` | Defaults to `false`. When true, skip this node for pointer hits. Its children retain independent targets |
| `autoFocus` | `auto_focus` | `boolean` | Defaults to `false`; take focus when the node is first shown |
| `modal` | `modal` | `boolean` | Defaults to `false`; keep focus inside this container while it is shown |
| `labelFor` | `label_for` | `string?` | Target node ID for `<Label for>` |
| `control` | `control` | `UiSurfaceControlProjection?` | Form or composite control descriptor |
| `canvas` | `canvas` | `UiSurfaceCanvasProjection?` | 2D vector draw list, `viewBox`, and cache `revision` for `Canvas` nodes |
| `embed` | `embed` | `UiSurfaceEmbedProjection?` | External target and props payload for `Embed` nodes |
| `role` | `role` | `string?` | ARIA role, or a `ui-*` hint for the host. The DOM backend outputs only known ARIA roles |
| `accessibility` | `accessibility` | `{ label?, pressed?, expanded?, selected?, level?, sort?, rowCount?, rowIndex?, posInSet?, setSize?, colSpan?, disabled? }?` | Accessibility properties. `sort`, `rowCount`, `rowIndex` and `colSpan` describe tables |
| `style` | `style` | `UiSurfaceResolvedStyle` | Resolved base paint style |
| `stateStyles` | `state_styles` | `Record<'hover' \| 'active' \| 'focus' \| 'focus-visible', { bounds, style, animations? }>` | Sparse pseudo-state overrides merged with base styles and transformed bounds |
| `transitions` | `transitions` | `UiSurfaceTransitionProjection[]` | State transition definitions |
| `animations` | `animations` | `UiSurfaceAnimationProjection[]` | [Animations](#animations) that run while the node is visible |
| `shaders` | `shaders` | `LayerShader[]` | Subtree WGSL layer shader list |
| `provenance` | `provenance` | `PackageProvenance` | Asset package provenance; inherited from ancestors when empty |
| `children` | `children` | `UiSurfaceNodeProjection[]` | Child nodes in document order |

### Text runs (`UiSurfaceTextRunProjection`)

| JSON / TS field | Type | Defaults & omission rules |
| --- | --- | --- |
| `text` | `string` | Required; the runs joined together equal the node's `text` |
| `style` | `UiSurfaceTextRunStyle?` | What the span sets: `backgroundColor`, `color`, `fontFamily`, `fontSize`, `fontStyle`, `fontWeight`, `letterSpacing`, `lineHeight`, `textDecoration`, `textTransform`. The rest comes from the node |
| `id` | `string?` | On links and named spans; unique among the surface's nodes and runs |
| `intent` | `UiIntentProjection?` | Makes the run a link |
| `role` | `string?` | Omitted for `link` |
| `accessibility` | `{ label?, disabled? }?` | Accessibility properties |
| `stateStyles` | `Record<PseudoState, UiSurfaceTextRunStyle>` | `backgroundColor`, `color` and `textDecoration` only, laid over `style` |

### Node helper methods

| Rust method | Return type | Notes |
| --- | --- | --- |
| `layout_box()` | `UiSurfaceNodeRect` | Border box before `scale`, with the same top-left corner |
| `padding_box()` | `UiSurfaceNodeRect` | Layout box inset by border widths (`0` when `border_style == None`) |
| `content_box()` | `UiSurfaceNodeRect` | Padding box inset by `style.padding` |
| `style.padding_box(rect)` / `style.content_box(rect)` | `UiSurfaceNodeRect` | The same insets for any border box, such as a transition frame or a `magnified` paint on the stage |
| `painted_text()` | `Option<(&str, bool)>` | Text to draw plus a boolean indicating whether it is an empty field's `placeholder` |

### Transform and filter styles

```json
{
  "bounds": { "x": 25, "y": 15, "width": 150, "height": 90 },
  "style": {
    "scale": { "x": 1.5, "y": 1.5 },
    "transformOrigin": { "x": 0, "y": 0 },
    "filter": [
      { "name": "grayscale", "value": 1 },
      { "name": "blur", "value": 2 }
    ]
  }
}
```

| Style field | Meaning |
| --- | --- |
| `scale` | Magnifies the node's border, padding, text, images and descendants, which stay in unscaled units from the top-left corner of `bounds`. Omitted at `1`. `scale: 0` is stored as a tiny positive number |
| `transformOrigin` | The point `scale` and `rotateDeg` apply about, as fractions of the box. `bounds` already accounts for it; animations need it. Omitted at the center |
| `rotateDeg` | Clockwise degrees about the center of `bounds`, applied to the node with its descendants |
| `filter` | At most eight functions in the order they apply, with `blur` in logical pixels, `hue-rotate` in degrees and the rest as factors. `[]` is `none` |

A state style that undoes a base transform says so with `scale: { "x": 1, "y": 1 }`, `transformOrigin: { "x": 0.5, "y": 0.5 }` or `rotateDeg: 0`.

### Animations

```json
{
  "animations": [{
    "name": "pulse",
    "durationMs": 1200,
    "easing": "ease-out",
    "iterations": "infinite",
    "keyframes": [
      { "offset": 0.5, "translate": { "x": [12, 0, 0], "y": [0, 0, -0.5] }, "style": { "opacity": 0.4 } }
    ]
  }],
  "stateStyles": {
    "hover": { "bounds": { "x": 0, "y": 0, "width": 80, "height": 20 }, "style": {}, "animations": [] }
  }
}
```

| Field | Meaning |
| --- | --- |
| `name` | Identifies the animation in the node's list. It starts when the name appears and continues while the name stays |
| `durationMs` / `delayMs` | Milliseconds. `delayMs` may be negative and is omitted at `0` |
| `easing` | The timing function between keyframes that do not set their own |
| `iterations` | A number or `"infinite"`, omitted at `1` |
| `direction` | `reverse`, `alternate` or `alternate-reverse`; omitted for `normal` |
| `fill` | `forwards`, `backwards` or `both`; omitted for `none` |
| `paused` | `true` while paused, otherwise omitted |
| `keyframes[].offset` | From `0` to `1`, in order. A property without a keyframe at either end starts or ends at the node's own value |
| `keyframes[].translate` | How far the box moves from `bounds`. Each axis is `[pixels, share of width, share of height]` |
| `keyframes[].style` | The paint the keyframe sets. Resets are explicit, such as `filter: []` or `rotateDeg: 0` |

A state's `animations` replace the node's list while the state applies. An omitted list leaves it unchanged and `[]` stops it. A node whose animations change its opacity, transform or filters always has `stackingContext: true`.

Transition and animation timing functions are `linear`, `ease`, `ease-in`, `ease-out`, `ease-in-out`, `cubic-bezier(x1, y1, x2, y2)` and `steps(n)`, `steps(n, start)`, `steps(n, jump-none)` or `steps(n, jump-both)`.

## Control descriptors (`UiSurfaceControlProjection`)

Discriminated by `"kind"` (`camelCase`):

| `kind` | Fields | Host intent contract |
| --- | --- | --- |
| `"file"` | `accept?`, `multiple?`, `change?`, `cancel?` | Send `change` with `metadata.count` and the first file’s `metadata.name`, or `cancel` on cancellation. Keep files and paths in the host |
| `"textField"` | `value`, `placeholder?`, `type?`, `readOnly?`, `min?`, `max?`, `step?`, `maxLength?`, `multiline?`, `change?`, `submit?` | Deliver `change` on edits and `submit` on Enter (single-line, outside IME composition), with `metadata.value: string` |
| `"checkbox"` | `checked`, `indeterminate?`, `change?` | Deliver `change` on activation with `metadata.checked: !checked` |
| `"radio"` | `checked`, `name?`, `change?` | Deliver `change` with `metadata.checked: true` when selecting an unchecked radio; no-op when already checked |
| `"progress"` | `value?`, `max` | Display-only (`max` defaults to `1.0`); omitted `value` means indeterminate |
| `"range"` | `options`, `parts: { progress, thumb, thumbHalo?, value }`, `selectedIndex` | Deliver `options[i].intent` when step `i` is selected |
| `"range"` + `scale` | `scale: { value, min, max, step }`, `parts`, `change?`, `commit?`, `options: []`, `selectedIndex: 0` | Deliver `change` for each value while it moves and `commit` once it rests, with `metadata.value: number` |
| `"switch"` | `options` (2 items), `parts: { track, thumb, value }`, `selectedIndex` | Deliver the opposite option's `intent` on toggle (`1` = on) |
| `"select"` | `options`, `parts: { value, chevron }`, `selectedIndex` | Deliver `options[i].intent` when option `i` is selected. The current option sends nothing |

`List` compiles to `Scroll` and `ListItem` to `Text` or `Box`. A virtual row’s `accessibility.posInSet` is one-based and `setSize` counts all items. With a shared `onChange`, the compiler adds the zero-based `metadata.selectedIndex` to each option’s `intent`. Dispatch that intent once.

A text field's `type` is `password`, `number`, `email`, `search`, `tel` or `url`, and is omitted for plain text. `min`, `max` and `step` are only written for `number`. In a `scale`, allowed values are whole steps from `min`, and a `step` of `0` allows every value.

Sliders snap to decimal steps. A pointer exactly halfway between two allowed values selects the higher one. `End` selects the last step at or below `max`. If consecutive steps round to the same double, arrow keys on sliders and number fields move to the next distinct value. Browsers can round a native slider’s `.value`, so read the result from the intent’s `metadata.value`.

`maxLength` is an unsigned 32-bit integer. Both backends count Unicode scalar values during editing. The DOM `maxlength` attribute alone does not represent that limit. A progress bar with a missing or non-finite value is indeterminate.

## Intent and event metadata

```json
{
  "event": "ui/intent",
  "action": "save",
  "choiceId": null,
  "metadata": { "slot": 2 }
}
```

Native bridges reserve `action`, `choiceId`, and `elementId`, so avoid reusing those three keys inside `metadata`.

| Source | Node slot | Metadata keys written by hosts |
| --- | --- | --- |
| Text field edit / submit | `control.change` / `control.submit` | `value: string` |
| Numeric slider | `control.change` / `control.commit` | `value: number` |
| Checkbox / radio toggle | `control.change` | `checked: boolean` |
| Key press | `events.keyDown` | `key: string`, `code: string`, `shift: boolean`, `ctrl: boolean`, `alt: boolean`, `meta: boolean`, `repeat: boolean` |
| Pointer input | `events.pointerDown` / `Up` / `Move` / `Enter` / `Leave` | `x: number`, `y: number` (logical px from the node's border box corner, before `scale` and rotation), `stageX: number`, `stageY: number`, `button: number` (`0` = primary) |
| Wheel | `events.wheel` | The pointer keys, `deltaX: number`, `deltaY: number` (logical px), and the modifier keys |
| Context menu / double-click | `events.contextMenu` / `events.doubleClick` | The pointer keys; `button` is `-1` for a menu opened from the keyboard |
| Drag | `events.dragStart` / `drag` / `dragEnd` | The pointer keys, `dx: number`, `dy: number`; `size: number` with `drag.size`; `cancelled: boolean` on `dragEnd` |
| Drop target | `events.dragEnter` / `dragLeave` / `drop` | The pointer keys, `source: string`, and `data: string` when the source has it |
| Viewport scroll | `events.scroll` | `scrollX: number`, `scrollY: number` |
| Focus gained | `events.focus` | `focusVisible: boolean` |
| Focus lost | `events.blur` | None |
| `ui.*` navigation helpers | `intent` | `arg0: string` (navigation target) |

## Media and package provenance

### `UiSurfaceMedia`

```json
{
  "assetType": "video",
  "assetName": "media/intro.mp4",
  "autoplay": true,
  "looped": true,
  "muted": true,
  "volume": 0.5,
  "playbackRate": 1.5,
  "objectFit": "contain"
}
```

`volume` must stay within `0.0..=1.0`, and `playbackRate` within `(0, 16]` (omitted by the TSX compiler when `1`).

### `PackageProvenance`

```json
{
  "contentPackageId": "story-core",
  "requiredRuntimePackages": ["ui-theme-sakura"]
}
```

Valid package IDs (`is_safe_native_package_id`) contain only ASCII alphanumerics plus `.`, `-`, `_`, start and end with an ASCII alphanumeric, and contain no `..`, `/`, `\`, `?`, `#`, or control characters.

## WGSL shader bindings

```json
{
  "wgsl": "fn effect(uv: vec2<f32>) -> vec4<f32> { return vec4(sampleData(uv.x)); }",
  "progress": 0.5,
  "params": [1.0, 0.0, 0.0, 0.0],
  "data": [0.2, 0.5, 0.9]
}
```

`data` is an optional float array (up to `65536` finite `f32` values, omitted when empty). Pipelines compiled by `quaui::shader_pipeline::compile` use the following bindings and blend state:

| Binding / field | Layout & behavior |
| --- | --- |
| `@group(0) @binding(0)` | `toTexture: texture_2d<f32>`, isolated premultiplied RGBA input layer |
| `@group(0) @binding(1)` | `uniforms: TransitionUniforms` with `timing: vec4<f32>` (`timing.x` = clamped `progress`, `timing.y` = logical data length for `LayerWithData*`), `params: vec4<f32>`, and `viewport: vec4<f32>` (physical `[x, y, width, height]`) |
| `clips` extension | Added for `ShaderKind::LayerWithRoundedClips(N)` and `LayerWithDataAndRoundedClips(N)`: `clips: array<vec4<f32>, 2 * N>` (even = physical bounds `[x, y, w, h]`; odd = corner radii `[TL, TR, BR, BL]`) |
| `@group(0) @binding(2)` | `LayerWithData*` binds `var<storage, read> quaData: array<f32>` (exposing `dataLen()`, `readData(i)`, `sampleData(t)`, packed with `pack_data_buffer_bytes`); `Transition` binds `fromTexture: texture_2d<f32>` |
| Blend state | All `Layer*` variants use `PREMULTIPLIED_ALPHA_BLENDING`; `Transition` writes directly without blending |
