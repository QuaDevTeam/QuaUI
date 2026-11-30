---
title: "宿主接入"
description: "选择 DOM、场景图或原生绘制入口，将输入意图和资源生命周期接回应用。"
image: "/brand/quaui.png"
order: 5
---

## DOM

`createDomSurface({ container, actions: { advance }, acquireAsset })` 创建一次挂载，把名为 `advance` 的按钮动作交给应用函数。其他动作和自定义事件可由 `onIntent` 接收。对同一实例调用 `update(root)` 会按节点 ID 复用 DOM 元素和媒体。资源提供者返回具有 `dispose()` 的租约；相对资源路径也可直接使用。表单标签渲染为设置了 `appearance: none` 的真实 `<input>`、`<textarea>` 和进度元素，外观完全由作者样式决定，键盘与表单语义仍来自浏览器。离开页面时调用 `dispose()`。[完整 TSX 示例](/docs/tsx)

## 场景图

从 `@quajs/quaui/scene` 调用 `renderSceneSurface(root, parent, options)`。`options.nodes` 实现创建、放置和绘制节点的宿主操作。`resolveImage`、`presentMedia` 等回调接入宿主资源。宿主负责清理创建的节点与租约，并将点击路由到投影中的意图。`setNodeText` 会收到输入框的文字；输入框为空时收到占位文字，并带有 `placeholder: true`。`setNodeIndicator` 以节点坐标收到复选框的勾选或横线、单选按钮的圆点以及进度填充。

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
    let surface = button("Continue").id("next").size(152, 48).compile()?;
    let mut host = DrawList::default();
    surface.paint(&mut host);
    host.0.sort_by_key(|(rank, _)| *rank);
    assert_eq!(host.0[0].1, "next");
    Ok(())
}
```

实际后端从 `entry.node` 读取绘制属性，用 `entry.offset.rect(entry.node.bounds)` 取得带宿主偏移的边界，应用 `entry.clips` 祖先裁剪并传递 `entry.provenance` 进行资源查找。`finish` 回调可在子树关闭时合成图层。需要非零起始偏移时，直接调用 `quaui::renderer::paint_surface`。

需要为悬停、焦点或滚动反复重绘同一界面树的宿主，可先用 `quaui::renderer::PreparedSurface` 包装一次。它只解析一次绘制顺序，`set_scroll_offset(id, x, y)` 移动视口时无需重新解析。`paint(&mut host)` 报告所有节点；`paint_visible(viewport, &mut host)` 跳过无法到达视口或被祖先裁剪掉的子树，并保持相同的层级序号，因此每帧的开销大致取决于屏幕上的内容。未被裁剪的文字可能像 CSS 一样溢出盒子，所以默认范围较宽；能测量文字的宿主可以用 `PreparedSurface::with_ink` 提供精确范围。焦点顺序应从 `paint` 收集，因为 `paint_visible` 不报告屏幕外的节点。

输入框控件保存应用提供的 `value`，焦点、光标、选区和输入法组字由宿主负责。绘制 `entry.node.painted_text()` 返回的文字；输入框为空时它返回占位文字和 `true`，请用较浅的颜色绘制。每次编辑后交付 `control.text_field_intent(false, &text)`，回车时交付 `control.text_field_intent(true, &text)`。新的界面树带来不同的值时（例如提交后清空），宿主应采用这个值。滚动位置同样属于宿主：按节点 ID 保存每个视口的偏移，在绘制和命中检测前写入 `scroll_offset_y`。待办示例的[窗口宿主](https://github.com/QuaDevTeam/QuaUI/tree/main/examples/todo/native)用 wgpu 实现了这两点。

复选框、单选按钮和进度条会在盒子上绘制标记。`quaui::paint::indicator(node, bounds, style)` 以舞台坐标返回勾选、横线、圆点或填充，几何与 DOM 和场景后端一致，请用样式的 `color` 绘制。激活时交付 `control.toggle_intent()`，其中带有请求的 `checked` 状态。`name` 相同的单选按钮用方向键切换。带有 `label_for` 的节点把激活转交给目标节点；目标是文字输入框时则聚焦它。TypeScript 中，`@quajs/quaui/runtime` 的 `nativeUiSurfaceIndicator` 返回相同的几何。

原生输入宿主命中控件后，将它的意图交给 `actions.dispatch(intent)`。若返回 `false`，应用可以自行处理这个事件。主应用持有状态并决定下一次更新的内容。QuaEngine 的 wgpu 渲染器是一个原生使用方。[QuaEngine 文档](https://quaengine.com)
