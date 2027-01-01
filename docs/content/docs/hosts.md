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
  acquireAsset: (image, provenance, revision, onChange) => {
    const lease = openPackageAsset(image, provenance, revision);
    lease.url.then(onChange, (error) => onChange(undefined, error));
    return { dispose: () => lease.release() };
  },
});

dom.update(surface.root);
```

原生表单控件渲染为语义对应的 HTML 元素，默认剥离浏览器外观样式（`appearance: none`），只有 `<select>` 保留浏览器的箭头和列表；其勾选框与单选框几何标记来自共享的 `nativeUiSurfaceIndicator`，单选框的 `name` 按挂载实例自动隔离。

| 方法 | 用途 |
| --- | --- |
| `update(root)` | 按节点 `id` 协调整棵 surface 树，复用已有元素并更新样式、属性与媒体租约 |
| `scrollToEdge(nodeId, edge)` | 将目标滚动容器滚至 `'start'` 或 `'end'` |
| `focus(nodeId)` / `blur()` | 聚焦指定节点，或让焦点离开该界面；节点当前无法获得焦点时 `focus` 返回 `false` |
| `refreshAssets()` | 重新解析当前挂载树引用的受包托管图片和媒体资源 |
| `setCanvas(nodeId, canvas \| draw)` | 在 `Canvas` 节点上原地重绘 2D 矢量指令并递增 `revision`，免去整树 DOM 协调与样式写入 |
| `setPixelRatio(ratio?)` | 按新的像素密度重绘 `Canvas` 位图；不传值时跟随窗口的 DPR |
| `canvasHitTest(nodeId, x, y)` | 按舞台坐标对指定 `Canvas` 节点执行矢量图元命中测试，返回最顶层 `hitId` |
| `setShaders(nodeId, shaders)` / `updateShader(nodeId, index, fn)` | 原地更新节点着色器列表或参数/数据缓冲，并触发可选 `onShadersChange` 回调 |
| `setEmbed(key, binding)` | 在指定 `<Embed>` 槽位原地切换或解绑 DOM 内容，无需重新编译 UI 树 |
| `clearEmbeds()` | 清空当前运行期注册的所有 `<Embed>` 绑定 |
| `dispose()` | 卸载 DOM 节点并释放持有的资源租约和观察器 |

`acquireAsset` 在节点使用包资源期间持有一份租约。通过 `onChange` 报告 URL 或错误，并在 `dispose` 中释放。

每个界面默认只处理自身内部的拖动。若要让拖动在另一个界面中结束（例如另有 `createDomSurface` 的浮层），请创建一个 `createDomPointer()`，并作为 `pointer` 传给所有界面。

`onWheel`、`onContextMenu` 或拖动用掉的输入会被调用 `preventDefault()`，页面代码可先检查 `event.defaultPrevented` 再作反应。iOS Safari 不会把长按报告为右键菜单，因此触摸在该平台上不会触发 `onContextMenu`。

打开的模态容器带有 `data-qui-modal` 属性，可用的控件带有 `data-qui-control` 属性。手柄导航等页面代码可以据此查找，不必依赖 ARIA 角色。

### 容器尺寸与像素密度

`observeDomViewport(container, callback)` 在首次测量、容器内容区尺寸变化或所在窗口的 DPR 变化后回调。用 `width` 和 `height` 两个 CSS 像素值编译布局，保留小数。DOM 文字和控件由浏览器按显示器密度绘制。拆分面板、iframe 和独立窗口都应观察各自的挂载容器。卸载时调用返回的清理函数。

响应式布局可把测量值传入 `compileQuiTsxProjection(view, { viewport: { width, height } })`。Rust 使用 `view.compile_in(width, height)`。根节点的百分比以这组逻辑尺寸为基准。

`Canvas` 节点是位图，像素密度变化时需要通知已挂载的界面。`update(root)` 会重新读取窗口的 DPR，两次更新之间可调用 `setPixelRatio`。如果容器外层还有缩放变换（例如适配窗口的舞台），请把该缩放率一并乘入。初始值可通过 `pixelRatio` 选项传入。

```ts
const stop = observeDomViewport(container, ({ devicePixelRatio }) => dom.setPixelRatio(devicePixelRatio * stageScale));
```

使用 Canvas 的宿主可以让 CSS 控制显示大小，按回调报告的整数物理尺寸设置画布。浏览器提供 `devicePixelContentBoxSize` 时使用它，其余情况按 CSS 尺寸乘以 DPR 取整。

```ts
import { observeDomViewport } from "@quajs/quaui/web";

// canvas 的 CSS 宽高均为容器内容区的 100%。
const stop = observeDomViewport(container, ({ width, height, physicalWidth, physicalHeight }) => {
  if (!width || !height || !physicalWidth || !physicalHeight) return;
  if (canvas.width !== physicalWidth) canvas.width = physicalWidth;
  if (canvas.height !== physicalHeight) canvas.height = physicalHeight;
  ctx.setTransform(physicalWidth / width, 0, 0, physicalHeight / height, 0, 0);
  paint(ctx, width, height);
});
```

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

`SceneSurfaceHost` 要求宿主实现 6 个节点原语：`createNode`、`setNodeTransform`、`setNodeBoxStyle`、`setNodeText`、`setNodeIndicator` 和 `setNodeSprite`，并支持可选的 `setNodeCanvas(handle, canvas, contentBounds)`（绘制 `Canvas` 矢量指令）与 `presentEmbed(embed, node, handle, provenance)` 回调。`setNodeTransform` 会收到 `scaleX`、`scaleY`，以及围绕节点左上角顺时针旋转的角度 `rotation`，两者连同内容与子节点一起生效；节点上设置的其他数值均为变换前的单位。重复平铺的背景以 `setNodeSprite(handle, image, { mode: 'tiled', tile: { width, height } })` 传入。

CSS `filter` 分两部分交给场景宿主：

- **颜色**：盒子、文字、标记与 `Canvas` 指令的颜色传入时已应用滤镜，包括祖先节点的滤镜。图片则通过 `setNodeSprite` 的 `filter.color` 收到最多八个颜色矩阵，请按顺序作用于每个像素，并在每个矩阵之后截断到 `0..1`。`presentMedia` 的最后一个参数是同样的矩阵。
- **模糊**：`setNodeTransform` 的 `blur` 是高斯模糊的标准差，以节点单位表示，作用于节点及其子节点的整体。不支持模糊的宿主可以忽略它。

颜色逐个应用滤镜，模糊最后执行。若滤镜使颜色超出范围而被截断（如 `blur(8px) saturate(3)`），相互重叠的半透明部分会与浏览器略有差异。自行绘制的宿主可以用 `@quajs/quaui/runtime` 的 `nativeUiFilterSteps(style)` 按书写顺序取得每一步。

局部状态改变时，可配合 `paintSceneNode`、`sceneMediaBox` 与 `@quajs/quaui/runtime` 的 `PreparedSurface` 完成单节点原地更新而无需重建整棵场景图。

带有[混排样式](/docs/tsx#文本中的混排样式与链接)的 `Text` 会在文本自身的节点内，为每一行上的每个片段创建一个 `Span` 节点。这些行已经断好，因此 `setNodeText` 会收到 `wrap: false` 与 `verticalAlign: 'center'`，同时还有 `fontWeight` 与 `fontStyle`。请传入 `measureText`，使断行符合宿主字体。`runStateFor(node, run)` 提供链接的状态，`onText(node, handle, text)` 交出一个 `SceneText`：用其中的 `layout` 或 `handles` 查找指针下的链接，用 `repaint` 绘制悬停与焦点样式。

## 原生 Rust 绘制协议

Rust 宿主只需实现 `quaui::renderer::NativePaintHost` trait，然后调用 `surface.paint(&mut host)` 或 `paint_surface(root, Offset::default(), &mut host)`。下面是一个把绘制条目收集成列表的最小实现：

```rust
use quaui::{
    renderer::{NativePaintHost, PaintNode},
    UiSurfaceNodeRect as Rect,
};

struct DrawList(Vec<(usize, String)>);

impl NativePaintHost for DrawList {
    type Clip = Rect;
    type Mark = ();

    fn clip(&self, bounds: Rect) -> Rect {
        bounds
    }

    fn paint(&mut self, entry: &PaintNode<'_, Rect>) {
        if entry.paints_box() {
            self.0.push((entry.span.start, entry.node.id.clone()));
        }
    }
}
```

宿主每访问一个节点就收到一次回调。`entry.span.start` 是绘制顺序，`entry.span.last` 是子树中最后一个绘制序号。从 `entry.node` 读取样式，应用祖先的 `entry.clips`，并用 `entry.provenance` 查找资源。以下几何量使用舞台坐标。

- `entry.bounds()` 是要绘制的边框盒。
- `entry.node.style.magnified(entry.magnification())` 中的边框、圆角、阴影与字号已乘上各层 `scale`。请按缩放前的宽度换行，再放大字形，这样文字在任何缩放下换行都一致。
- `entry.content_offset().rect(entry.node.content_box())` 用于放置文字、媒体与 `<Embed>` 槽位。
- `resolve_rotate_deg(&entry.node.style)` 是顺时针角度。请将节点连同后代围绕 `entry.bounds()` 的中心旋转；`transform-origin` 已计入 `bounds`。以上结果均为旋转前的坐标。

使用实例化渲染时，按 `entry.span.start` 稳定排序，将 `(key, ink, primitive)` 交给 `quaui::renderer::batch_draws`。键要包含管线、纹理、剪裁矩形以及其他无法在实例间改变的绘制状态。在同一坐标系内计算裁剪后的 `Ink`，计入抗锯齿、超出排版框的字形和变换。范围未知时用 `Ink::UNBOUNDED`，确定无需绘制时用 `Ink::EMPTY`。

每个输出项包含一个键和按顺序排列的实例。只有互不重叠的绘制才允许调换顺序。切换渲染通道或执行背景模糊等需要采样先前结果的操作时，请分开合批。在实际编码绘制命令时统计 draw call，窗口合成单独计数。

`quaui::paint::resolve_filter(style)` 按顺序列出 CSS 滤镜对应的模糊与颜色矩阵，请依次应用到节点及其后代。`quaui::paint::media_box` 负责图片定位：与 CSS 一致，未设置 `background-size` 的背景保持原始尺寸并重复平铺。

对 `<Embed>` 节点而言，原生宿主通过独立的槽位映射（如 `slot_id -> content_key`）关联外部纹理或离屏 `RenderTarget`，以独立于 `Image` 的合成管线绘制；同时依据当前节点解析后的 CSS（例如仅当存在 `filter`、`box-shadow`、`backdrop-filter` 或多绘制 `opacity < 1` 时）动态决定是否分配离屏纹理与启用后处理着色器。

当界面包含高频滚动容器、实时刷新的 `Canvas` 图表或动态更新的 `LayerShader` 数据缓冲时，使用 `PreparedSurface` 在不重新布局或重建 `PaintPlan` 的前提下执行原地更新与可见区域裁剪：

```rust
let mut prepared = PreparedSurface::new(surface);
prepared.set_scroll_offset("list", 0.0, state.scroll_y);
prepared.update_canvas("chart", |c| {
    c.polyline(state.points.clone(), CanvasStroke::new("#38bdf8", 2.0));
});
prepared.update_shader("scope", 0, |s| {
    s.progress = state.phase;
    s.data = state.samples.clone();
});

// 只遍历视口与溢出裁切附近条目（用于 GPU 合批）
prepared.paint_visible(viewport, &mut gpu_host);

// 如需构建 Tab 焦点顺序或无障碍树，遍历完整文档树
prepared.paint(&mut a11y_collector);
```

### 粘性元素

以上绘制函数以及 `node_at`、`client_rect` 都会移动 `position: sticky` 的盒子。自行放置节点或做命中测试的宿主，需要把 `quaui::sticky_shift(node, view)`（或 `@quajs/quaui/runtime` 的 `nativeUiStickyShift(node, view)`）加到节点及其子树的位置上：

- `view` 是对最近的 `Scroll` 调用 `quaui::scrolled_view(scroll)` 或 `nativeUiScrolledView(scroll)` 的结果。
- 在已移动的节点内部，要从 `view` 中减去它的位移。
- 粘性盒子即使没有动作也会接收指针，因此点击表头不会触发下方的行。

### 混排文本

带有 `runs` 的节点包含多段不同样式的文字。`text` 仍保存完整的句子，忽略 `runs` 的宿主会以单一样式显示它。要绘制各个片段，可让 QuaUI 按宿主字体断行，再逐个绘制：

```rust
use quaui::text::TextMeasure;

fn paint_text(node: &Node, fonts: &mut Fonts, canvas: &mut Canvas) {
    let Some(layout) = node.text_layout(fonts) else {
        return; // 只有一种样式：绘制 `node.painted_text()`。
    };
    for part in &layout.fragments {
        let style = node.runs[part.run].painted_style(&node.style, None);
        // 单行绘制，行高为 `part.height`，从左上角开始。
        canvas.draw_line(&part.text, &style, part.x, part.top, part.height);
    }
}
```

- `fonts` 就是编译时使用的 `TextMeasure`。重写它的 `baseline(style, line_height)`，返回字体在该行高下的基线位置，不同字号才能对齐。默认值适用于基线以上 0.8em、以下 0.2em 的字体。闭包无法重写该方法。
- 节点处于悬停、过渡中或以其他尺寸绘制时，使用 `text_layout_in(style, bounds, fonts)`。
- `layout.run_at(x, y)` 查找指针下的片段。带有 `intent` 的片段是链接：用它的 `id` 处理悬停、按下与[焦点](#焦点)，并在点击或按回车时发送意图。`surface.run(id)` 返回该片段及其所在文本。用 `quaui::motion::run_interaction_state` 得到链接状态，再传给 `painted_style`。
- 链接获得焦点而没有焦点样式时，与其他元素一样，需由宿主绘制焦点环。

TypeScript 宿主可使用 `@quajs/quaui/runtime` 中的同名功能：`nativeUiNodeTextLayout`、`nativeUiRunAt`、`nativeUiRunStyle` 与 `nativeUiSurfaceRun`。对于测试夹具覆盖的文本，断行位置与 Chromium 一致。自行绘制片段的宿主不会重排从右到左的文字，也不会跨片段边缘连字。

## 过渡与动画

DOM 后端的 `transition` 与 `animation` 由浏览器执行。自绘宿主在 Rust 中使用 `quaui::motion::Motion`，在 TypeScript 中使用 `SurfaceMotion`。两者逐帧结果一致，测试会将其与 Chromium 自身的结果对比。中断和中途折返遵循 CSS 规则。

时钟由宿主掌管。提交新界面，或悬停、按下、焦点变化时调用 `update`，绘制 `frame` 返回的结果，并在过渡进行期间继续请求下一帧：

```rust
use quaui::motion::{Interaction, Motion};

impl NativePaintHost for Host {
    // clip, Clip and Mark as above

    fn motion(&self) -> Option<(&Motion, f64)> {
        Some((&self.motion, self.now))
    }

    fn paint(&mut self, entry: &PaintNode<'_, Rect>) {
        let frame = self.motion.frame(entry.node, self.now);
        let style = frame.style.magnified(entry.magnification());
        self.draw.push(entry.bounds(), &style, frame.opacity, entry.clips);
    }
}

// 提交新界面或交互状态变化后
host.motion.update(&surface, now, |node| Interaction {
    hovered: hovered.as_deref() == Some(node.id.as_str()),
    ..Interaction::default()
});

// 每一帧
host.now = now;
surface.paint(&mut host);
if host.motion.is_active(now) {
    window.request_redraw();
}
```

通过 `NativePaintHost::motion` 返回动画状态和时钟，默认的 `painted_box`、后代裁剪和层叠顺序就会使用同一帧的数据。例如，父节点的透明度低于 1 时会限制子节点的层叠范围，恢复不透明后才解除。`motion.in_transition(now)` 为真时请用 `paint`，因为节点仍可能显示在新布局之外。其他时候用 `paint_visible` 即可，它总会包含因动画而移动的节点。

场景图宿主把过渡引擎和当前时间传给 `renderSceneSurface`：

```ts
import { SurfaceMotion } from "@quajs/quaui/runtime";

const motion = new SurfaceMotion();
motion.update(surface.root, performance.now(), (node) => ({ hovered: node.id === hoveredId }));

async function draw(now: number) {
  await renderSceneSurface(surface.root!, stageRoot, { nodes: host, motion, now });
  if (motion.isActive(now)) requestAnimationFrame(draw);
}
```

保留式场景只需重绘 `motion.running(now)` 列出的节点，并把 `motion.frame(node, now)` 作为 `paintSceneNode` 的最后一个参数。新增、隐藏或被替换的节点直接以最终状态出现。如果某次变化不应产生动画（例如调整窗口大小），请调用 `reset()`，它也会让动画重新开始。

可见节点首次在 `update` 中列出某个动画的名称时，该动画开始播放。动画正在播放或等待延迟时，`is_active` 保持为真；全部暂停或结束后变为假，静止的界面无需继续请求帧。已结束或暂停的动画仍可能影响画面，这部分结果来自 `frame`，因此请始终通过 `Motion` 绘制。

## 焦点

DOM 后端的焦点由浏览器管理。自行绘制界面的宿主在 Rust 中使用 `quaui::focus::Focus`，在 TypeScript 中使用 `SurfaceFocus`，两者对 `autoFocus`、`modal`、Tab 顺序和单选组采用相同的规则。宿主把输入报告给会话，并派发它返回的 `onFocus` 与 `onBlur` 意图：

```rust
use quaui::focus::{Focus, Step};

// 提交新界面后：先派发生命周期意图，再派发焦点意图
let mut intents = next.lifecycle_intents(&self.surface);
self.surface = next;
let changes = self.focus.commit(&self.surface);
intents.extend(changes.into_iter().map(|change| change.intent));

// 指针按下与 Tab
let changes = self.focus.press(self.surface.node_at(x, y).map(|node| node.id.as_str()));
let changes = self.focus.step(if shift { Step::Previous } else { Step::Next });

// 其他按键
self.focus.set_keyboard(true);
if let Some((_, intent)) = self.focus.key_binding() {
    let intent = intent.clone().with_key(key, code, modifiers, repeat);
}
```

```ts
import { nativeUiNodeAt, SurfaceFocus, type SurfaceNodeIntent } from "@quajs/quaui/runtime";

const focus = new SurfaceFocus();
const send = (changes: SurfaceNodeIntent[]) => changes.forEach(({ intent }) => dispatch(intent));

send(focus.commit(surface.root)); // 渲染新界面之后
send(focus.press(nativeUiNodeAt(surface, x, y)?.id)); // 指针按下
send(focus.step(event.shiftKey ? -1 : 1)); // Tab
```

- 文本中的链接各自是一个停靠点，排在所在文本之后，此时 `current` 为链接的 ID。处理指针按下时，先查找指针下的链接，再查找节点。
- 按下 Escape 时，先让输入法、展开的下拉列表或正在进行的拖动处理。若按键尚未被消费，调用 `focus.dismiss()`，将返回的意图派发一次。Rust 返回遮罩 ID 和意图引用，TS 返回 `{ id, intent }`。如果当前弹层内已有键盘绑定，则照常派发键盘意图。DOM 后端和原生 Todo 宿主已接入该流程。
- 点击命中使用 `pointer_target` 或 `nativeUiPointerTarget`，面板空白处也能挡住下方的遮罩。按下标签时 `press` 会聚焦对应控件。松开时激活按钮或切换类控件，文本框、滑块和下拉选择框只获得焦点。
- 在 `current` 指向的节点上绘制 `:focus`，`focusVisible` 为真时绘制 `:focus-visible`。
- `focusable()` 列出当前可获得焦点的全部节点。手柄可在这个列表上应用自己的空间顺序，再把结果传给 `focus(id)`。`order()` 列出 Tab 停靠点，每个单选组只有一个。
- 宿主同时显示多个界面时，用 `commitAll([{ prefix, root }])`（Rust 为 `commit_all`）一起提交。这样同一个会话会把焦点留在最前面的对话框内，关闭后再还给后面的界面。会话中的每个 ID 都以所属界面的前缀开头。
- 窗口失去焦点时保持会话不变，与浏览器一致。焦点移到窗口内其他内容时调用 `release()`。

## 滚轮、菜单与拖动

自绘宿主把指针输入交给 `quaui::pointer::Pointer`，TypeScript 为 `SurfacePointer`。会话识别双击、右键菜单、长按与拖动，查找放置目标，并返回要派发的意图：

```rust
use quaui::pointer::{Pointer, PointerInput, WheelInput};

self.pointer.commit(&self.surface); // 每次提交界面之后，与焦点相同

// 在舞台坐标处按下、移动与松开，时间以毫秒计
let mut changes = self.pointer.press(&self.surface, PointerInput::new(x, y, now).button(button));
changes.extend(self.pointer.move_to(&self.surface, PointerInput::new(x, y, now)));
let click = !self.pointer.claimed(0); // 在松开之前询问
changes.extend(self.pointer.release(&self.surface, PointerInput::new(x, y, now)));

// 滚轮：移动返回的视口，或发送意图
let turned = self.pointer.wheel(&self.surface, WheelInput { x, y, delta_x, delta_y, modifiers });

// 按键先交给会话，再交给焦点控件。返回 `Some` 表示按键已被使用。
if let Some(changes) = self.pointer.key(&self.surface, self.focus.current(), key, modifiers) {}
```

```ts
import { nativeUiPointerHost, SurfacePointer } from "@quajs/quaui/runtime";

const pointer = new SurfacePointer();
const host = nativeUiPointerHost(surface.root ? [{ prefix: "", root: surface.root }] : []); // 每个界面一次
pointer.commit(surface.root);

send(pointer.press(host, { x, y, time: performance.now(), button: 0 }));
send(pointer.move(host, { x, y, time: performance.now() }));
const click = !pointer.claimed(); // 在松开之前询问
send(pointer.release(host, { x, y, time: performance.now() }));

const turned = pointer.wheel(host, { x, y, deltaX, deltaY });
const used = pointer.key(host, focus.current, "Escape");
```

- 点击、悬停与 `onPointer…` 事件仍由宿主发送，滑块与下拉框也由宿主处理。只有主按键且 `claimed` 为假时才发送 `onClick`。按下成为拖动或打开菜单后，`claimed` 为真。
- `wheel` 用 `scroll` 返回要移动的 `Scroll`，或返回 `onWheel` 的意图。
- 触摸时，每根手指使用各自的 `pointer` 并设置 `touch: true`（Rust 为 `.touch(id)`）。`deadline` 有值时，在该时刻调用 `tick` 以处理长按。触摸滚动之前先询问 `captures(dx, dy)`：为假时由手指滚动，并调用 `cancel`。
- 系统收回指针或窗口失去焦点时调用 `cancel`。
- `cursor(host, x, y)` 给出某处设置的指针形状。拖动期间，`dragging` 为被拖动的节点，它应保持 `:active`，其他节点的悬停状态不变。
- 有多个界面时，按层叠顺序传给 `commitAll`，并把同一列表传给 `nativeUiPointerHost`，拖动便可在另一个界面中结束。Rust 中 `(prefix, &Surface)` 的切片即为宿主。
- 使用自有命中测试的宿主实现 `SurfacePointerHost`，Rust 为 `PointerHost` trait。

## 表单控件、指示器与事件回传

在自绘宿主（场景图或原生 Rust）中，文本、勾选状态和交互事件需要遵循统一的表面契约，确保多端交互一致性：

- 文本与输入显示：通过 `entry.node.painted_text()` 获取 `Some((text, is_placeholder))` 来区分实际输入值与占位提示文本；提交或编辑文本时构造 `control.text_field_intent(submit, &edited_text)`。
- 指示器与标签关联：调用 `quaui::paint::indicator(entry.node, bounds, active_style)` 取得复选框对勾或单选框圆点的标准化多边形/圆形几何；激活复选框、单选框或开关时发送 `control.toggle_intent()`。单选框组需响应方向键切换，`label_for` 指向目标控件的 `Label` 被点击时应将焦点和激活事件转发给对应控件。
- 输入事件补全与分发：宿主把底层键盘、指针和滚轮坐标写入基础意图对象，通过 `intent.with_key(...)`、`intent.with_pointer(...)`、`intent.with_stage_point(...)` 或 `intent.with_scroll(...)` 补充完整元数据，再交给 `actions.dispatch(&intent)` 分发到具体屏幕逻辑。
- 滑块、下拉框与文本规则：Rust 的 `quaui::controls`，以及 `@quajs/quaui/runtime` 中的 `nativeUi…` 函数、`RangeDrag` 和 `SelectPopup`，规定了输入对各控件的作用。它们只返回要发送的意图，不修改应用状态。

```rust
use quaui::controls::{RangeDrag, SelectKey, SelectPopup};

// 滑块上的指针：`at` 是它在控件上的位置，从 0 到 1。
let mut drag = RangeDrag::new(&control)?;
let moved = drag.move_to(&control, at); // 按下时与每次移动时
let rested = drag.end(&control); // 松开时，或指针被系统取走时

// 下拉框：点击、回车或方向键打开，`layout` 绘制在所有内容之上。
let mut popup = SelectPopup::default();
popup.toggle("quality", Some(&control));
let boxes = popup.layout(anchor, window, row_height);
if let Some(SelectKey::Handled(intent)) = popup.key("ArrowDown") {
    // 有 `intent` 时发送，然后重绘。
}

// 文本：位置按 `char` 计数。`None` 表示输入框拒绝了这次编辑。
if let Some((text, caret)) = control.insert_text(&text, start, end, typed) {
    let intent = control.text_field_intent(false, &text);
}
```

- 拖动过程中控件的值会变化，每次都要传入当前界面中的控件。
- 每次提交界面后，用打开的下拉框的控件调用 `popup.commit(...)`；它已消失、隐藏或禁用时传入 `None`。窗口失去焦点或用户按下其他位置时关闭列表，并且不再向下传递这次按下。
- 用 `painted_text()` 绘制输入框，密码已被遮盖。每个 `char` 显示为一个标记，因此光标位置要用 `control.field_text(...)` 换算。
- 滑块的按键交给 `control.range_key_intents(key)`，数字输入框的上下方向键交给 `control.step_number(text, up)`。

完整的 wgpu 原生接入实现可参考仓库中的 [examples/todo/native](https://github.com/QuaDevTeam/QuaUI/tree/main/examples/todo/native)，或结合 [QuaEngine](https://quaengine.com) 查看跨屏幕整合方式。

### 文件选择

在浏览器中，直接从用户的点击或按键处理函数中打开选择器。若只需要一次选择，从 `@quajs/quaui/web` 导入 `pickFiles`，调用 `await pickFiles({ accept: ".txt", multiple: true })`。用户取消时得到空数组。调用前不要等待其他异步操作，以免失去用户激活。

若希望由控件保管选择结果，可以直接激活 `FilePicker`，也可以在界面树中挂载一个隐藏的选择器，由其他按钮打开。

```tsx
const attachments = (
  <Row>
    <Button onClick="browse">添加附件</Button>
    <FilePicker id="docs" style={{ display: 'none' }} accept=".txt" multiple
      onChange="picked" onCancel="cancel" />
  </Row>
)

const surface = createDomSurface({
  container: stage,
  actions: {
    browse() { surface.openFilePicker('docs') },
    picked() { attach(surface.files('docs')) },
    cancel() { showStatus('已取消') },
  },
})
surface.update(compileQuiTsxProjection(attachments).root)
```

`display: 'none'` 隐藏且不占位，`show={false}` 隐藏并保留布局空间。两者都不会增加 Tab 停靠点。触发按钮和选择结果可自行设计，系统选择窗口的外观由操作系统控制。

`openFilePicker` 返回请求是否启动。焦点留在触发按钮上。选择器必须已连接、未禁用且位于当前活动的页面或弹窗内。取消时保留上次选择，卸载时释放。控件失效或新请求取代旧请求后，旧结果会被忽略。

桌面宿主启用 `quaui-desktop` 的 `file-picker` 特性后，可在 UI 线程直接调用 `quaui_desktop::FilePickerOptions::default().accept(".txt").pick_files(None)`。有父窗口时可传入 `Some(&window)`。如果激活的是带 `Control::File` 的按钮，直接使用它的配置。两种调用都会等待对话框关闭。

任意 Rust 宿主都能用 `Surface::file_picker(&self, id: &str, scope: Option<&str>) -> Option<&UiSurfaceControlProjection>` 从其他按钮查找选择器。先向 `Focus` 提交当前界面，再传入 `focus.scope()`。查找会排除禁用、缺失、类型不符或位于其他弹窗作用域的节点。

```rust
if let Some(control) = surface.file_picker("docs", focus.scope()) {
    let paths = quaui_desktop::pick_files(control, Some(&window));
    let intent = control.file_intent(&paths);
    if !paths.is_empty() {
        app.set_attachments(paths);
    }
    if let Some(intent) = intent {
        app.dispatch(intent);
    }
}
```

Todo 原生示例用 `Host::set_file_picker` 接入系统选择器。`host.open_file_picker("docs")` 会按 ID 打开当前作用域内可用的选择器，支持 `.hidden()` 和 `.invisible()`。调用保留触发者的焦点。即使用户取消，只要调用了选择器就返回 `true`。

例如，同时挂载 `button("添加附件").on_click("browse")` 和 `file_picker("").id("docs").hidden().on_change("picked").on_cancel("cancel")`，在示例的 `impl App` 中映射按钮动作。

```rust
fn file_picker_for(&self, intent: &Intent) -> Option<&str> {
    (intent.action.as_deref() == Some("browse")).then_some("docs")
}
```

其余按钮继续调用 `App::update`。选择成功后，`App::files_selected` 接收控件 ID、完整路径和可选的变更意图。取消时只将已绑定的取消意图交给 `App::update`。

自绘 TypeScript 宿主使用 `nativeUiFileIntent(control, names)`。两端的变更意图包含 `metadata.count` 和首个文件名 `metadata.name`。传入空列表会返回已绑定的取消意图。完整路径、文件句柄和文件内容留在本地。`accept` 是筛选提示，处理前仍需检查文件内容。

## 桌面窗口和离屏目标

`desktop/` 中的 `quaui-desktop` crate 接入应用已有的 winit 0.30 事件循环，支持 macOS、Windows 和 Linux。启用可选的 `gpu` feature 可以使用 wgpu 30 交换链、整个客户区的圆角合成和离屏像素读回。核心 `native/` crate 可在无桌面依赖的环境中编译并绘制界面。

```rust
use quaui_desktop::{create_window, WindowOptions, WindowSize};

let options = WindowOptions {
    title: "检查器".into(),
    transparent: true,
    corner_radius: 18.0,
    ..WindowOptions::floating(WindowSize::new(360.0, 240.0))
};
// 在 ApplicationHandler::resumed 或应用操作对应的事件里创建窗口。
let window = create_window(Some(event_loop), &options)?.unwrap();
let presenter = quaui_desktop::gpu::WindowSurface::new(event_loop, window, &options).await?;
```

在 `presenter.present(...)` 中绘制整个客户区。以 `target.clear` 清屏，绘制预乘 alpha 颜色。合成器在文字、媒体等所有内容画完后统一裁切圆角。界面保留半透明的像素可以透出桌面。

收到 `Resized(size)` 时调用 `presenter.resize(size)`。收到 `ScaleFactorChanged` 时调用 `presenter.scale_factor_changed()`，待 winit 应用新的客户区大小后，在下一次输入或重绘时读取 `presenter.viewport()`。同一个快照提供物理尺寸、缩放率和逻辑尺寸。逻辑尺寸变化时重新布局，输入坐标按该窗口的缩放率换算。零尺寸时保留状态并暂停呈现。GPU 目标在下一帧按照实际物理尺寸配置。

绘制文字、边框、裁切区域和圆角时应用一次 `target.scale`。以实际物理字号栅格化字形。例如同一个 1 逻辑像素边框在 2× 显示器上覆盖 2 个物理像素，分数倍率通过边缘覆盖率抗锯齿。离屏宿主使用 `WindowViewport::from_logical(size, scale)` 生成同样的快照。Todo 示例的 `--headless out.png --scale 1.5` 可以指定导出密度，默认为 2×。可用尺寸取决于 GPU 的纹理和读回缓冲区上限。

TSX 应用可以向桌面宿主传递相同的 JSON，也可从 runtime 导入 `floatingWindow(size)` 和 `resolveWindowOptions(options)`。例如，将下面的文件作为 `--windows windows.json` 传给原生 Todo 示例即可打开两个窗口。

```json
[
  {
    "title": "编辑器",
    "sizeBasis": "outer",
    "size": { "width": 800, "height": 600 },
    "minSize": { "width": 480, "height": 320 },
    "maxSize": { "width": 1440, "height": 960 }
  },
  {
    "title": "工具面板",
    "size": { "width": 400, "height": 520 },
    "decorations": false, "transparent": true, "cornerRadius": 18,
    "alwaysOnTop": true, "resizable": false, "minimizable": false, "maximizable": false
  }
]
```

可以通过 `update_window(window, current, next)` 动态更改标题、尺寸上下限、位置、标题栏、置顶和按钮权限。返回 `Applied` 后保存新配置。切换到无窗口模式、离开无窗口模式或更改透明度、圆角半径会返回 `Recreate`，宿主可以先准备新目标，再释放旧目标。自绘标题栏通过 `window_command` 发起拖动、边缘缩放、最小化、最大化或关闭操作。系统发来的关闭请求也要遵守 `closable`。

### 全屏与可变刷新率

用 `mode: "fullscreen"` 在当前显示器打开无边框全屏窗口。Rust 对应 `WindowMode::Fullscreen`。运行时用 `update_window` 切换模式，可以保留同一个窗口及其输入状态。

GPU 呈现器会为每个不透明游戏窗口自动选择模式。在 Windows DX12 上，当窗口处于无边框全屏、AMD 或 NVIDIA 驱动报告该输出已启用游戏 VRR、DXGI 允许 tearing 且交换链支持 Immediate 时，呈现器选择 Immediate。固定刷新率、状态未知和镜像输出使用 FIFO。跨屏或退出全屏会立即撤销旧选择。驱动查询在渲染线程之外执行。

macOS 外接屏可在系统显示设置选择「可变」或「自适应」。Metal 保持显示同步，宿主可根据 `NSScreen` 提供的刷新率范围安排帧。Linux 使用同步呈现，刷新时机由桌面合成器决定。动画时钟与 FPS 上限由宿主管理。`presenter.presentation_timing()` 返回已采样的显示信息和实际配置的交换链模式。面板的实时扫描刷新率需要通过显示器或驱动指标验证。

| 目标 | 窗口行为 |
| --- | --- |
| Windows | 透明客户区通过 DX12 DirectComposition 呈现。无边框窗口在该路径不可用时，可以通过 Win32 分层窗口呈现预乘透明像素。winit 设置原生系统按钮权限。 |
| macOS | Metal 以预乘颜色向 Core Animation 呈现，宿主处理 wgpu 30 报告的 alpha 模式。[wgpu Metal 修正](https://github.com/gfx-rs/wgpu/pull/9922) |
| Linux X11 | 向窗口管理器提交尺寸、置顶和 Motif 操作提示。逐像素透明需要 ARGB visual 和合成器。软件适配器通过 ARGB 图像传输呈现透明画面。 |
| Linux Wayland | 合成器管理顶层窗口的位置、堆叠和系统按钮。应用可以约束自绘标题栏和关闭操作。标准 xdg-toplevel 不支持全局坐标和强制置顶。 |
| 无窗口 | 在创建事件循环前选择 `mode: "headless"`。`create_window(None, &options)` 返回 `None`。可直接交给 `NativePaintHost`，或在无显示器的 GPU 实例上使用 `gpu::OffscreenTarget`。 |

自定义客户区圆角需要关闭系统装饰。GPU 蒙版决定可见像素，原生输入区域由桌面合成器管理。尺寸和位置按逻辑像素填写，初始尺寸必须落在配置的上下限内。`sizeBasis: "client"` 指定内容尺寸。使用 `"outer"` 可让初始、最小和最大尺寸包含系统边框与标题栏。DPI 或系统装饰变化后，宿主调用 `refresh_frame_limits` 更新限制。部分合成器只报告客户区几何，系统也可能强制执行自身的最小尺寸。

## 多窗口通信与组件生命周期

在 `WindowRegistry` 中为每个目标保存独立的界面树、资源和临时输入状态。单独运行一个浮窗只需创建一个条目。Rust 和 TypeScript 的 `post(from, to, payload)` 都会向存活的目标窗口投递消息，接收端通过 `take_messages` 或 `takeMessages` 按顺序取出。投递后由宿主唤醒事件循环或请求重绘。应用需要广播时，用 Rust 的 `iter()` 或 TypeScript 的 `entries()` 枚举接收窗口。关闭接收端会释放它的待收消息，重新打开会分配新地址。跨进程或跨 JS 运行时通信时，宿主可以将自己的持久窗口 ID 映射到这些进程内端点。

`onMount`、`onUpdate`、`onUnmount` 接受动作名或带参数的意图。Rust 对应 `.on_mount`、`.on_update`、`.on_unmount`。根界面和子组件遵循同一套规则。窗口内使用稳定的 ID。相同 ID 和组件、控件类型的节点会在其已解析子树变化后收到更新。同级重排保留身份，隐藏但仍留在树中的节点继续挂载。替换类型时先卸载旧组件，再挂载新组件。卸载按子到父顺序，挂载和更新按父到子顺序。回调意图带有 `metadata.nodeId` 和 `metadata.phase`。

DOM 宿主在树更新完成后派发钩子，销毁时通知卸载。场景图宿主为每个目标创建一个来自 `@quajs/quaui/runtime` 的 `new SurfaceLifecycle(dispatch)`，传给 `renderSceneSurface` 的 `lifecycle`。清空时调用 `commit(undefined)`，关闭时调用 `dispose()`。会话为带钩子的已提交树保留快照，也支持宿主原地修改界面树。Rust 宿主先计算 `next.lifecycle_intents(&previous)`，安装新树后再派发意图。首次挂载和最终卸载分别使用空的前一棵树和后一棵树。重复绘制同一棵树只执行绘制。

### QuaEngine 接入

QuaEngine 的 Web 舞台可以监听所属窗口的分辨率媒体查询，在 DPR 单独变化时刷新舞台。原生帧由物理尺寸除以 DPR 得到逻辑尺寸，交换链使用同一组物理尺寸，字形则使用包含游戏舞台缩放的 `physical_scale` 栅格化。固定设计分辨率的游戏可以在切换显示器时保留自己的镜头和安全区策略。

QuaEngine 通过 Git 子模块 `packages/quaui` 消费这些接口。升级时将子模块指针与相应适配器一起交付。Web 适配器已通过引擎 pipeline 派发 QuaUI 意图。共用 pipeline 时，为每个 `createQuiWebOverlayHost` 或 `createQuiWebSurface` 指定宿主分配的 `windowId`，`native-ui/scroll` 与 `native-ui/focus` 请求按此 ID 和 `elementId` 寻址。各窗口独立持有 DOM 挂载点和资源租约。

场景图适配器按窗口和覆盖层 `elementId` 保留生命周期实例，跨多次重建复用。原生应用按 winit `WindowId` 路由呈现目标，使用该窗口的舞台和焦点做命中测试，每次覆盖层变化只提交一次。QuaEngine 原生 renderer 使用 wgpu 29，可以只引入 `quaui-desktop` 的窗口层，在自己的 GPU 呈现链路落实最终 alpha 合成和圆角裁切后再开放这些模式。Unity、Godot 和 Cocos 嵌入视图可继续使用宿主传入的绘制目标。跨窗口剧情动作和 QPK 来源信息继续由引擎 pipeline 管理。
