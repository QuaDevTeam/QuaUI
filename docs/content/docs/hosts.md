---
title: "宿主接入"
description: "选择 DOM、场景图或原生绘制入口，将输入意图和资源生命周期接回应用。"
image: "/brand/quaui.png"
order: 5
---

## DOM

`createDomSurface({ container, actions: { advance }, acquireAsset })` 创建一次挂载，把名为 `advance` 的按钮动作交给应用函数。其他动作和自定义事件可由 `onIntent` 接收。对同一实例调用 `update(root)` 会按节点 ID 复用 DOM 元素和媒体。资源提供者返回具有 `dispose()` 的租约；相对资源路径也可直接使用。离开页面时调用 `dispose()`。[完整 TSX 示例](/docs/tsx)

## 场景图

从 `@quajs/quaui/scene` 调用 `renderSceneSurface(root, parent, options)`。`options.nodes` 实现创建、放置和绘制节点的宿主操作。`resolveImage`、`presentMedia` 等回调接入宿主资源。宿主负责清理创建的节点与租约，并将点击路由到投影中的意图。

## 原生绘制

下面的最小宿主记录节点 ID 和绘制层级，便于在接入 GPU 前检查布局。

```rust
use quaui::prelude::*;
use quaui::renderer::{NativePaintHost, PaintNode};
use quaui::UiSurfaceNodeRect;

#[derive(Default)]
struct DrawList(Vec<(usize, String)>);

impl NativePaintHost for DrawList {
    type Clip = UiSurfaceNodeRect;
    type Mark = ();

    fn clip(&self, bounds: UiSurfaceNodeRect) -> Self::Clip { bounds }

    fn paint(&mut self, entry: &PaintNode<'_, Self::Clip>) {
        self.0.push((entry.span.start, entry.node.id.clone()));
    }
}

fn main() -> Result<(), LayoutError> {
    let surface = button("next", "Continue").size(152.0, 48.0).compile(152.0, 48.0)?;
    let mut host = DrawList::default();
    surface.paint(&mut host);
    host.0.sort_by_key(|(rank, _)| *rank);
    assert_eq!(host.0[0].1, "next");
    Ok(())
}
```

实际后端从 `entry.node` 读取绘制属性，用 `entry.offset.rect(entry.node.bounds)` 取得带宿主偏移的边界，应用 `entry.clips` 祖先裁剪并传递 `entry.provenance` 进行资源查找。`finish` 回调可在子树关闭时合成图层。需要非零起始偏移时，直接调用 `quaui::renderer::paint_surface`。

原生输入宿主命中控件后，将它的意图交给 `actions.dispatch(intent)`。若返回 `false`，应用可以自行处理这个事件。主应用持有状态并决定下一次更新的内容。QuaEngine 的 wgpu 渲染器是一个原生使用方。[QuaEngine 文档](https://quaengine.com)
