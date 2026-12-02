---
title: "宿主接入"
description: "将编译后的 surface 接入浏览器 DOM、自定义场景图或原生 Rust NativePaintHost 绘制协议。"
order: 5
image: "/brand/quaui.png"
---

编译完成后得到一棵已经算好坐标和层序的 surface 树。宿主的职责是把这棵树映射到目标图形后端，并把滚动偏移、文本输入和交互意图回传给应用。

QuaUI 提供三条宿主接入路径：浏览器 DOM（`@quajs/quaui/web`）、自定义场景图（`@quajs/quaui/scene`）以及原生 Rust 绘制协议（`quaui::renderer`）。

## 浏览器 DOM 后端

`@quajs/quaui/web` 将 surface 协调到真实 DOM 节点中，并在重排兄弟节点时优先使用 `moveBefore`，从而保住输入框焦点、光标选区和内置滚动作态。对于 `<Embed>` 槽位，可传入静态 `embeds` 映射或动态 `resolveEmbed(embed, context)` 回调（按 `src -> id -> type` 顺序解析为 `HTMLElement`、`DomEmbedHandle` 或挂载函数），并在运行时通过 `dom.setEmbed(key, binding)` 与 `dom.clearEmbeds()` 在同一 `<Embed>` 节点上原地切换绑定内容而无需重建整棵 UI 树。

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

原生表单控件渲染为语义对应的 HTML 元素，默认剥离浏览器外观样式（`appearance: none`），其勾选框与单选框几何标记来自共享的 `nativeUiSurfaceIndicator`，单选框的 `name` 按挂载实例自动隔离。

| 方法 | 用途 |
| --- | --- |
| `update(root)` | 按节点 `id` 协调整棵 surface 树，复用已有元素并更新样式、属性与媒体租约 |
| `scrollToEdge(nodeId, edge)` | 将目标滚动容器滚至 `'start'` 或 `'end'` |
| `refreshAssets()` | 重新解析当前挂载树引用的受包托管图片和媒体资源 |
| `setEmbed(key, binding)` | 在指定 `<Embed>` 槽位原地切换或解绑 DOM 内容，无需重新编译 UI 树 |
| `clearEmbeds()` | 清空当前运行期注册的所有 `<Embed>` 绑定 |
| `dispose()` | 卸载 DOM 节点并释放持有的资源租约和观察器 |

## 场景图后端

Canvas、WebGL、Skia 或引擎内部节点树可以直接消费 `@quajs/quaui/scene`。`renderSceneSurface` 会在单次遍历中处理堆叠上下文、裁剪栈与祖先样式提升（neutral ancestor lifting），并把最终绘制指令交给 `SceneSurfaceHost`：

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

`SceneSurfaceHost` 要求宿主实现 6 个节点原语：`createNode`、`setNodeTransform`、`setNodeBoxStyle`、`setNodeText`、`setNodeIndicator` 和 `setNodeSprite`。`presentEmbed(embed, node, handle, provenance)` 可选回调将 `<Embed>` 槽位接入宿主渲染对象。局部状态改变时，可配合 `paintSceneNode` 与 `sceneMediaBox` 完成单节点重绘而无需重建整棵场景图。

## 原生 Rust 绘制协议

Rust 宿主只需实现 `quaui::renderer::NativePaintHost` trait，然后调用 `surface.paint(&mut host)` 或 `paint_surface(root, Offset { x: 0.0, y: 0.0 }, &mut host)`。下面是一个把绘制条目收集成列表的最小实现：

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

每次节点遍历都会提供完整的绘制入口信息，其中 `entry.span.start` 与 `entry.span.last` 标记了该节点子树在平面遍历中的区间范围。实际后端从 `entry.node` 读取绘制属性，用 `entry.offset.rect(entry.node.bounds)` 取得偏移边界（对于 `<Embed>` 槽位，使用 `entry.node.content_box()` 获取裁剪后的内容区矩形），应用 `entry.clips` 并传递 `entry.provenance` 查找资源。

对 `<Embed>` 节点而言，原生宿主通过独立的槽位映射（如 `slot_id -> content_key`）关联外部纹理或离屏 `RenderTarget`，以独立于 `Image` 的合成管线绘制；同时依据当前节点解析后的 CSS（例如仅当存在 `filter`、`box-shadow`、`backdrop-filter` 或多绘制 `opacity < 1` 时）动态决定是否分配离屏纹理与启用后处理着色器。

当界面包含高频滚动容器或只需要重绘视口附近区域时，使用 `PreparedSurface` 管理可见区域和持久化墨迹状态：

```rust
let mut prepared = PreparedSurface::new(&surface);
prepared.set_scroll_offset("list", 0.0, state.scroll_y);

// 只遍历视口与溢出裁切附近条目（用于 GPU 合批）
prepared.paint_visible(viewport, &mut gpu_host);

// 如需构建 Tab 焦点顺序或无障碍树，遍历完整文档树
prepared.paint(&mut a11y_collector);
```

## 表单控件、指示器与事件回传

在自绘宿主（场景图或原生 Rust）中，文本、勾选状态和交互事件需要遵循统一的表面契约，确保多端交互一致性：

- 文本与输入显示：通过 `entry.node.painted_text()` 获取 `Some((text, is_placeholder))` 来区分实际输入值与占位提示文本；提交或编辑文本时构造 `control.text_field_intent(submit, &edited_text)`。
- 指示器与标签关联：调用 `quaui::paint::indicator(entry.node, bounds, active_style)` 取得复选框对勾或单选框圆点的标准化多边形/圆形几何；激活时发送 `control.toggle_intent()`。单选框组需响应方向键切换，`label_for` 指向目标控件的 `Label` 被点击时应将焦点和激活事件转发给对应控件。
- 输入事件补全与分发：宿主把底层键盘、指针和滚轮坐标写入基础意图对象，通过 `intent.with_key(...)`、`intent.with_pointer(...)` 或 `intent.with_scroll(...)` 补充完整元数据，再交给 `actions.dispatch(&intent)` 分发到具体屏幕逻辑。

完整的 wgpu 原生接入实现可参考仓库中的 [examples/todo/native](https://github.com/QuaDevTeam/QuaUI/tree/main/examples/todo/native)，或结合 [QuaEngine](https://quaengine.com) 查看跨屏幕整合方式。
