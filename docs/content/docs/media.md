---
title: "媒体与图层效果"
description: "提供图片、音视频和 WGSL 图层，在宿主里维持资源与播放器的生命周期。"
image: "/brand/quaui.png"
order: 4
---

## 图片、音频与视频

下面的 JSX 片段使用 `@quajs/quaui` 的 `Panel`。`Image`、`Audio`、`Video` 组件也能声明媒体。Rust 可以从 `image("cover", "media/cover.png").size(80.0, 80.0).label("Cover")` 开始，或使用 `audio`、`video`。

```tsx
<Panel id="media">
  <img id="cover" src="media/cover.png" width={80} height={80} alt="Cover" />
  <video id="clip" src="media/intro.mp4" width={320} height={180} objectFit="contain" muted autoplay />
  <audio id="voice" src="media/voice.wav" volume={0.5} />
</Panel>
```

媒体节点携带资源类型、资源名与包来源。DOM 可向宿主申请 URL 租约，场景图可经 `resolveImage` 查图、经 `presentMedia` 绑定播放器。用稳定节点 ID 关联前后两次更新，同一段视频可以延续播放。删除节点时释放资源。自动播放、循环、静音、音量和倍速通过 `UiSurfaceMedia` 表达，实际解码与声音输出由宿主提供。

## 为子树应用 WGSL

TSX 元素的 `shaders` 数组与 Rust 的 `Element::shader(LayerShader { .. })` 描述同一组效果。每层按声明顺序接收元素及其后代的合成纹理。以下函数按 `progress` 将画面过渡到灰度。

```wgsl
fn effect(uv: vec2<f32>) -> vec4<f32> {
    let pixel = sampleLayer(uv);
    let gray = dot(pixel.rgb, vec3<f32>(0.2126, 0.7152, 0.0722));
    return vec4<f32>(mix(pixel.rgb, vec3<f32>(gray), progress), pixel.a);
}
```

`uv` 从左上角的零变化到右下角的一。输入和输出使用预乘 Alpha。宿主提供 `progress` 和四个数值参数 `params`，负责时钟与合成。启用 Rust crate 的 `wgpu` feature 后可用 `shader_pipeline::compile` 在宿主设备上创建管线。DOM 与场景图后端显示普通元素，WGSL 效果需要支持它的 wgpu 宿主。
