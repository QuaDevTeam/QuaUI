---
title: "媒体与图层效果"
description: "图片、视频、音频声明，延后加载，资源路径安全校验与 WGSL 图层着色器契约。"
order: 4
image: "/brand/quaui.png"
---

QuaUI 将媒体声明与媒体解码拆开：surface 只描述资源引用、裁剪方式和播放选项，纹理缓存、音频混音和播放器生命周期交由宿主负责。

## 图片、视频与音频

TSX 使用 `Image`、`Video`、`Audio` 或小写原生标签 `<img>` / `<image>`、`<video>`、`<audio>` 声明媒体元素，常见布局和适配属性通过 `objectFit`、`objectPosition` 与播放控制属性传入：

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

Rust 端使用 `image`、`video`、`audio` 构建器与 `UiSurfaceMedia` 描述同一组属性：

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

## SVG 矢量图片

SVG 直接通过现有的 `Image`（以及 `background-image: asset("...")`）引用 `.svg` / `.svgz` 资源，不额外引入单独组件，自动沿用 `objectFit`、`objectPosition`、`loading="lazy"`、`alt` 与包来源校验：

```tsx
<Image src="icons/badge.svg" width={80} height={40} objectFit="contain" alt="Vector badge" />
```

```rust
let icon = image("icons/badge.svg")
    .size(80, 40)
    .object_fit(ObjectFit::Contain)
    .label("Vector badge");
```

- **DOM 后端**：由浏览器原生矢量引擎直接通过 `<img>` 或 CSS `background-image` 渲染，HiDPI 下无损锐利。
- **场景图后端**：通过 `isSvgAssetReference(asset.assetName)` 识别 SVG 资产并按 `sceneMediaBox` 对齐布局。
- **原生 Rust (`wgpu 30`)**：使用 `entry.image.is_svg()`（或 `quaui_vector::is_svg_asset` 内容嗅探）识别 SVG，并交给可选 crate `vector/`（`quaui-vector`，基于 `wgpu 30` 与 `vello 0.12` / `vello_svg 0.12`）执行 GPU 实时矢量渲染；同一 `VectorRenderer` 同时提供 L1 预编码解析缓存、受显存预算约束的 L2 静态纹理缓存（输出与解码位图一致的直通 alpha `Rgba8Unorm` 纹理）、L3 批量直出以及 `Canvas` 矢量画布渲染，并暴露 `VectorFrameStats` 便于观测与按需优化。

为每个资源设置包含包标识的稳定键。内容变化时调用 `invalidate_asset`。SVG 平移后可复用相同裁剪区域的纹理，裁剪内容、平铺位置或输出尺寸变化时会生成新纹理。`Canvas` 指令变化时要递增 `revision`。GPU 缓存还会核对逻辑尺寸与物理尺寸，版本号为零时跳过纹理缓存。请分别统计 `gpu_renders` 和合成纹理产生的 draw call。

## 延后加载画廊图片

大图库列表可以把屏幕外的缩略图标记为 `loading="lazy"`（Rust 为 `.loading(ImageLoading::Lazy)`），避免在初次编译或首帧渲染时解码暂时看不到的图片；默认值为 `eager`：

```tsx
<Image
  src="gallery/page-02.png"
  width={160}
  height={90}
  alt="第二页预览"
  loading="lazy"
/>
```

各后端对延后加载的处理边界不同：

| 后端 | 触发时机与宿主约定 | 作用域 |
| --- | --- | --- |
| DOM (`@quajs/quaui/web`) | 普通 URL 交给浏览器 `loading="lazy"`；资源包图片使用 `IntersectionObserver` 在进入视口附近时调用 `acquireAsset`，离开视口后保留租约，运行环境缺少 `IntersectionObserver` 时立即加载 | 逐节点图片租约 |
| 场景图 (`@quajs/quaui/scene`) | 传入 `viewport` 后，距离视口边缘 256 逻辑像素以内的图片才调用 `resolveImage`；滚动或窗口尺寸变化后需重新渲染触发加载 | Stage 与裁剪视口 |
| 原生 Rust (`quaui::renderer`) | 实现 `NativePaintHost::viewport()` 并通过 `PreparedSurface::paint_visible` 绘制时，围绕视口及溢出滚动容器向外扩展 256 逻辑像素裁出可见条目，未访问节点不触发解码 | 单次可见遍历 |

宿主仍保留完整的纹理缓存与复用控制权；`loading="lazy"` 只决定什么时候把解码请求发出去。

## 资源来源与路径安全

媒体节点的资源引用由 `assetType` 与 `assetName` 组成，`image`、`audio`、`video` 分别默认使用 `"images"`、`"audio"`、`"video"` 作为资源类型，并可附带描述来源包的 `PackageProvenance`（`contentPackageId` 与 `requiredRuntimePackages`）。

资源路径必须保持为干净的相对路径：不允许以 `/` 开头，也不得包含 `..`、反斜杠 `\`、URL scheme 或控制字符。TS 侧通过 `isSafePackageAssetName`、`isSafeNativeAssetType` 与 `@quajs/quaui/asset-references` 校验，Rust 侧对应 `is_safe_native_package_id`。

建议为视频和音频设置稳定的 `id`。跨帧更新 surface 时，宿主按节点 `id` 维持播放器实例与当前播放进度，只把变化后的播放状态应用到原有实例。各后端读取资源的入口如下：

- DOM 后端通过 `acquireAsset` 解析受包托管的媒体，由框架管理 DOM 租约。
- 场景图后端通过 `resolveImage` 与 `presentMedia` 将媒体绑定到宿主图形节点。
- 原生 Rust 后端在绘制回调中直接读取 `entry.image`、`entry.node.audio`、`entry.node.video` 和 `entry.provenance`。

## 2D 矢量画布（`Canvas`）

对于柱状图、折线图、饼图/环形图、雷达图、K 线或自定义数据可视化，可以使用一等 `Canvas` 节点声明可序列化的 2D 矢量绘制指令（`UiSurfaceDrawCommand`），支持圆角矩形、圆、椭圆、虚线线段、折线/多边形、扇形/环弧、二次/三次贝塞尔路径、矢量文本、线性/径向/锥形渐变、状态栈变换（`save`/`restore`/`transform`/`opacity`）与裁剪（`clipRect`/`clipPath`），并可为任意图元附带 `hitId` 进行跨端一致的命中测试。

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

Rust 端使用 `canvas().draw(|c| ...)` 与 `CanvasBuilder` 产出完全一致的绘制列表：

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

矢量指令绘制并裁剪在 `content_box()` 内；子节点（如悬浮 Tooltip、标题标签）按普通 QuaUI 节点叠加在画布上方。DOM 后端自动挂载按 DPR 缩放的 HTML `<canvas>`，场景图后端通过 `setNodeCanvas` 转发，原生 Rust 宿主在 `NativePaintHost::paint` 中读取 `entry.node.canvas`（含缓存版本号 `revision`），并可用 `quaui::canvas::{hit_test, canvas_bounds, flatten_path}` 复用纯数学几何与命中计算。

DOM 画布根据设备像素比、节点和祖先的缩放与旋转，分别计算两个方向需要的像素数。界面容器外层的缩放需通过 [`setPixelRatio`](/docs/hosts#容器尺寸与像素密度) 传入。放大时每个方向最多提升至 8192 像素，原本按设备像素比就超过此值的尺寸会保留。隐藏的画布在重新显示时绘制。绘制指令和画布尺寸不变时，重复更新会跳过重绘。

## 嵌入任意上屏内容

`Embed`（TSX `<Embed>` / `defineQuiEmbed`，Rust `embed().id("viewport").embed_src("render-target:main").size(320, 180)`）用于声明由宿主绑定的自定义上屏槽位。`type` 和 `src` 均为可选，因此同一 `<Embed>` 槽位可以在不重建界面树的情况下切换绑定不同的 DOM 元素、场景节点或原生 GPU 纹理：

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

在原生端与场景图端，`<Embed>` 作为一等布局盒子参与 QSS 尺寸、定位、`border`、`border-radius`、子元素遮罩与兄弟堆叠（`z-index`）、`filter`、`box-shadow`、`opacity` 以及 `LayerShader` 合成；底层原生渲染器会为其分配独立于静态 `Image` 解码的合成管线，并在 CSS 未启用滤镜、阴影、渐变或多绘制透明度时跳过冗余的离屏后处理。

## WGSL 图层着色器

当内置盒模型阴影、裁剪和渐变不够用时，可以给容器或图片节点附加一段 WGSL 片段着色器，在共享的 optional wgpu 管线上对离屏图层执行后处理：

```wgsl
fn effect(uv: vec2<f32>) -> vec4<f32> {
    let color = sampleLayer(uv);
    let fade = mix(color.rgb, vec3<f32>(0.2, 0.6, 1.0), progress * 0.4);
    return vec4<f32>(fade * params.x, color.a);
}
```

| 内建标识或约束 | 类型与语义 |
| --- | --- |
| `uv` | `vec2<f32>`，当前像素在节点局部盒中的归一化坐标（`0.0..=1.0`） |
| `sampleLayer(uv)` | 从前置图层纹理采样预乘 RGBA 颜色 |
| `progress` | `f32`，由作者传入的动画或混合进度，管线自动钳位至 `0.0..=1.0` |
| `params` | `vec4<f32>`，四个自定义浮点参数 |
| `data` / `quaData` | 可选只读浮点数组（上限 `65536` 个 `f32`），在 `ShaderKind::LayerWithData*` 中绑定至 `@group(0) @binding(2)`，并提供 `dataLen()`、`readData(i)` 与线性插值 `sampleData(t)` |
| 输出与上限 | 返回预乘 alpha RGBA `vec4<f32>`；单段 `wgsl` 源码上限 `65536` 字节 |

着色器在 TSX 中通过 `shaders` 属性附加，在 Rust 中通过 `.shader(LayerShader::new(...))` 链式添加：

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

附带 `shaders` 的节点会自动建立独立的堆叠上下文（stacking context），保证隔离采集与兄弟遮挡顺序一致；多段着色器按声明顺序串联执行。DOM 与场景图后端默认忽略 `shaders` 数组。

原生 wgpu 宿主通过 `quaui::shader_pipeline::compile`、`create_bind_group_layout` 与 `pack_data_buffer_bytes` 编译并绑定着色器模块：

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

`ShaderKind` 区分五种变体：`Layer`（单层标准效果）、`LayerWithRoundedClips(count)`（带圆角裁剪盒栈的离屏图层）、`LayerWithData`（附加只读浮点存储缓冲 `@binding(2)`）、`LayerWithDataAndRoundedClips(count)`（同时支持数据缓冲与圆角裁剪）以及 `Transition`（页面切换过渡，入口签名为 `fn transition(uv: vec2<f32>) -> vec4<f32>`，提供 `sampleFrom`、`sampleTo` 以及 `@binding(2)` 绑定）。

关于字体渲染管线与过渡着色器的完整契约定义，参阅 [表面契约参考](/docs/api/surface-contract) 与 [Rust API 参考](/docs/api/rust)。
