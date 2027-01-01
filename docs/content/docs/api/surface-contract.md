---
title: "界面树与事件契约"
navTitle: "界面树契约"
description: "Rust 与 TypeScript 共享的 Surface 数据结构、控件描述符、事件元数据键名、包来源与 WGSL 着色器绑定契约。"
image: "/brand/quaui.png"
order: 4
---

无论界面由 Rust 构造还是从 TSX 与 QSS 编译，最终都收敛为同一份强类型、可 JSON 序列化（`camelCase`）的界面树结构。本页列出 Rust `quaui` 与 TypeScript `@quajs/quaui` 之间的字段对应关系和宿主接口契约。

本页对应 `@quajs/quaui` 0.3 和 Rust crate 0.2。升级时，请查看[升级指南](/docs/migration)。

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

`root` 为可选字段；空界面树不含 `root`，绘制时不产生任何宿主调用。

## 节点结构（`UiSurfaceNodeProjection`）

| JSON / TS 字段 | Rust 字段 | 类型 | 默认值与省略规则 |
| --- | --- | --- | --- |
| `id` | `id` | `string` | 必填，同一棵树内唯一 |
| `kind` | `kind` | `UiSurfaceNodeKind` | 默认 `"Box"`；可选 27 种原生节点类型（`Slider` / `Switch` / `Select` 投影为 `"Box"`） |
| `visible` | `visible` | `boolean` | 默认 `true` |
| `clipChildren` | `clip_children` | `boolean` | 默认 `false`；`Scroll` 与 `SafeArea` 总是裁剪后代 |
| `bounds` | `bounds` | `{ x, y, width, height }` | 应用 `scale` 后、旋转前绘制的边框盒，使用父节点的布局单位；祖先均未缩放或旋转时即舞台逻辑像素 |
| `sticky` | `sticky` | `{ top?, right?, bottom?, left?, within }?` | 由 `position: sticky` 生成：到最近 `Scroll` 各边的距离，以及盒子可移动的范围（与 `bounds` 同一坐标）。`bounds` 仍是布局位置 |
| `zIndex` | `z_index` | `number`（`i32`） | 默认 `0`；未设置时粘性节点为 `1` |
| `stackingContext` | `stacking_context` | `boolean` | 默认 `false`；显式 `z-index: 0` 或任意变换设为 `true` |
| `lifecycle` | `lifecycle` | `{ mount?, update?, unmount? }` | 可选，每项为独立的意图，旧界面默认无绑定。 |
| `opacity` | `opacity` | `number`（`f32`） | 默认 `1.0`；有效不透明度为 `node.opacity * style.opacity` |
| `scrollOffsetX` / `scrollOffsetY` | `scroll_offset_x` / `scroll_offset_y` | `number`（`f64`） | 默认 `0.0` |
| `text` | `text` | `string?` | 文本内容，空字符串省略 |
| `runs` | `runs` | `UiSurfaceTextRunProjection[]` | `text` 中样式不同或作为链接的各段，仅在需要时写出；依次拼接即为 `text` |
| `image` | `image` | `{ assetType, assetName }?` | 图片资源请求，`assetType` 默认 `"images"` |
| `imageLoading` | `image_loading` | `ImageLoading?` | 前景图片加载策略，可选 `"lazy"` 或 `"eager"`（默认） |
| `audio` | `audio` | `UiSurfaceMedia?` | 音频播放请求 |
| `video` | `video` | `UiSurfaceMedia?` | 视频播放请求（含可选 `objectFit`） |
| `intent` | `intent` | `UiIntentProjection?` | 点击/激活意图 |
| `events` | `events` | `UiSurfaceEventsProjection?` | 键盘、指针、滚轮、拖动、滚动与焦点意图槽位 |
| `drag` | `drag` | `{ axis?: 'x' \| 'y', data?, size?: { value, min?, max? } }?` | 节点的拖动方式；仅绑定拖动事件时省略 |
| `pointerEventsNone` | `pointer_events_none` | `boolean` | 默认 `false`。设为 `true` 时，指针命中跳过此节点，子节点仍可独立命中 |
| `autoFocus` | `auto_focus` | `boolean` | 默认 `false`；节点首次显示时获得焦点 |
| `modal` | `modal` | `boolean` | 默认 `false`；容器显示期间把焦点限制在内部 |
| `labelFor` | `label_for` | `string?` | `Label` 关联的目标节点 ID |
| `control` | `control` | `UiSurfaceControlProjection?` | 表单与复合控件描述符 |
| `canvas` | `canvas` | `UiSurfaceCanvasProjection?` | `Canvas` 节点的 2D 矢量绘制指令、`viewBox` 与缓存版本号 `revision` |
| `embed` | `embed` | `UiSurfaceEmbedProjection?` | `Embed` 节点的外部目标与属性载荷 |
| `role` | `role` | `string?` | ARIA 角色，或供宿主读取的 `ui-*` 提示；DOM 后端只输出已知的 ARIA 角色 |
| `accessibility` | `accessibility` | `{ label?, pressed?, expanded?, selected?, level?, sort?, rowCount?, rowIndex?, posInSet?, setSize?, colSpan?, disabled? }?` | 无障碍属性；`sort`、`rowCount`、`rowIndex` 与 `colSpan` 描述表格 |
| `style` | `style` | `UiSurfaceResolvedStyle` | 解析后的基础绘制样式 |
| `stateStyles` | `state_styles` | `Record<'hover' \| 'active' \| 'focus' \| 'focus-visible', { bounds, style, animations? }>` | 交互伪态继承基础字段后的样式与变换边界 |
| `transitions` | `transitions` | `UiSurfaceTransitionProjection[]` | 状态过渡列表 |
| `animations` | `animations` | `UiSurfaceAnimationProjection[]` | 节点可见时播放的[动画](#动画) |
| `shaders` | `shaders` | `LayerShader[]` | 子树 WGSL 着色器列表 |
| `provenance` | `provenance` | `PackageProvenance` | 资源包来源，未设置时沿祖先链继承 |
| `children` | `children` | `UiSurfaceNodeProjection[]` | 文档顺序子节点列表 |

### 文本片段（`UiSurfaceTextRunProjection`）

| JSON / TS 字段 | 类型 | 默认值与省略规则 |
| --- | --- | --- |
| `text` | `string` | 必填；所有片段依次拼接等于节点的 `text` |
| `style` | `UiSurfaceTextRunStyle?` | 片段自身设置的 `backgroundColor`、`color`、`fontFamily`、`fontSize`、`fontStyle`、`fontWeight`、`letterSpacing`、`lineHeight`、`textDecoration`、`textTransform`，其余取自节点 |
| `id` | `string?` | 链接与具名片段才有，在界面的节点与片段中唯一 |
| `intent` | `UiIntentProjection?` | 使片段成为链接 |
| `role` | `string?` | 为 `link` 时省略 |
| `accessibility` | `{ label?, disabled? }?` | 无障碍属性 |
| `stateStyles` | `Record<PseudoState, UiSurfaceTextRunStyle>` | 只含 `backgroundColor`、`color` 与 `textDecoration`，叠加在 `style` 之上 |

### 节点几何与文本辅助方法

| Rust 方法 | 返回类型 | 说明 |
| --- | --- | --- |
| `layout_box()` | `UiSurfaceNodeRect` | 应用 `scale` 前的边框盒，左上角不变 |
| `padding_box()` | `UiSurfaceNodeRect` | 布局盒扣除边框宽度（`border_style == None` 时边框宽为 `0`） |
| `content_box()` | `UiSurfaceNodeRect` | 内边距盒再扣除 `style.padding` |
| `style.padding_box(rect)` / `style.content_box(rect)` | `UiSurfaceNodeRect` | 对任意边框盒应用同样的内缩，例如过渡中的某一帧或舞台上经 `magnified` 缩放的绘制 |
| `painted_text()` | `Option<(&str, bool)>` | 返回待绘制文本及是否为占位符（`true` 表示空输入框的 `placeholder`） |

### 变换与滤镜样式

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

| 样式字段 | 含义 |
| --- | --- |
| `scale` | 缩放节点的边框、内边距、文字、图片与后代；这些内容从 `bounds` 左上角起使用缩放前的单位。为 `1` 时省略，`scale: 0` 以极小的正数表示 |
| `transformOrigin` | `scale` 与 `rotateDeg` 的原点，以盒子尺寸的比例表示。`bounds` 已计入该原点，动画仍需要它。位于中心时省略 |
| `rotateDeg` | 围绕 `bounds` 中心顺时针旋转的角度，作用于节点及其后代 |
| `filter` | 最多八个函数，按生效顺序排列；`blur` 为逻辑像素，`hue-rotate` 为角度，其余为系数。`[]` 表示 `none` |

若状态样式要撤销基础变换，会显式写出 `scale: { "x": 1, "y": 1 }`、`transformOrigin: { "x": 0.5, "y": 0.5 }` 或 `rotateDeg: 0`。

### 动画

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

| 字段 | 含义 |
| --- | --- |
| `name` | 在节点的列表中标识动画。名称出现时开始播放，名称保留期间持续播放 |
| `durationMs` / `delayMs` | 毫秒。`delayMs` 可为负，为 `0` 时省略 |
| `easing` | 关键帧未自行设置时使用的缓动函数 |
| `iterations` | 数字或 `"infinite"`，为 `1` 时省略 |
| `direction` | `reverse`、`alternate` 或 `alternate-reverse`，为 `normal` 时省略 |
| `fill` | `forwards`、`backwards` 或 `both`，为 `none` 时省略 |
| `paused` | 暂停时为 `true`，否则省略 |
| `keyframes[].offset` | 从 `0` 到 `1` 按顺序排列。某属性在首尾没有关键帧时，以节点自身的值开始或结束 |
| `keyframes[].translate` | 盒子相对 `bounds` 的位移，每个轴为 `[像素, 宽度比例, 高度比例]` |
| `keyframes[].style` | 关键帧设置的绘制样式。重置会显式写出，如 `filter: []` 或 `rotateDeg: 0` |

状态生效时，它的 `animations` 会替换节点的列表。省略表示不变，`[]` 表示停止。动画会改变透明度、变换或滤镜的节点始终带有 `stackingContext: true`。

过渡与动画的缓动函数为 `linear`、`ease`、`ease-in`、`ease-out`、`ease-in-out`、`cubic-bezier(x1, y1, x2, y2)`，以及 `steps(n)`、`steps(n, start)`、`steps(n, jump-none)` 或 `steps(n, jump-both)`。

## 控件描述符（`UiSurfaceControlProjection`）

按 `"kind"` 字段区分（`camelCase`）：

| `kind` | 字段 | 宿主上报意图规则 |
| --- | --- | --- |
| `"file"` | `accept?`, `multiple?`, `change?`, `cancel?` | 确认后发送 `change`，携带 `metadata.count` 和首个文件的 `metadata.name`。取消时发送 `cancel`。文件和路径保留在宿主 |
| `"textField"` | `value`, `placeholder?`, `type?`, `readOnly?`, `min?`, `max?`, `step?`, `maxLength?`, `multiline?`, `change?`, `submit?` | 编辑发 `change`，非多行输入框非 IME 回车发 `submit`，均带 `metadata.value: string` |
| `"checkbox"` | `checked`, `indeterminate?`, `change?` | 激活发 `change`，附带 `metadata.checked: !checked` |
| `"radio"` | `checked`, `name?`, `change?` | 选中未选中的单选框发 `change`，附带 `metadata.checked: true`；已选中不重复发送 |
| `"progress"` | `value?`, `max` | 仅展示，`max` 默认 `1.0`；省略 `value` 为不确定进度 |
| `"range"` | `options`, `parts: { progress, thumb, thumbHalo?, value }`, `selectedIndex` | 选中档位 `i` 时发送 `options[i].intent` |
| `"range"` + `scale` | `scale: { value, min, max, step }`, `parts`, `change?`, `commit?`, `options: []`, `selectedIndex: 0` | 移动过程中每个值发 `change`，停下时发 `commit`，均带 `metadata.value: number` |
| `"switch"` | `options`（2 项）, `parts: { track, thumb, value }`, `selectedIndex` | 切换时发送另一项的 `intent`（索引 `1` 为开启） |
| `"select"` | `options`, `parts: { value, chevron }`, `selectedIndex` | 选中选项 `i` 时发送 `options[i].intent`；选择当前项不发送 |

`List` 编译为 `Scroll`，`ListItem` 编译为 `Text` 或 `Box`。虚拟行的 `accessibility.posInSet` 从 1 开始，`setSize` 是完整列表的条目数。选择控件共用 `onChange` 时，编译器已将从 0 开始的 `metadata.selectedIndex` 写入各选项的 `intent`，宿主只需分发一次。

文本框的 `type` 为 `password`、`number`、`email`、`search`、`tel` 或 `url`，普通文本省略该字段。`min`、`max` 与 `step` 只在 `number` 时写出。`scale` 中允许的值为从 `min` 起的整数个步长，`step` 为 `0` 时允许任意值。

滑块按十进制刻度吸附。指针落在两个可选值的正中间时取较大值。`End` 取不超过 `max` 的最后一个刻度。如果相邻刻度对应同一个双精度数，滑块和数字输入框的方向键会移到下一个能区分的值。浏览器可能舍入原生滑块的 `.value`，应用应从意图的 `metadata.value` 读取结果。

`maxLength` 使用无符号 32 位整数。编辑时两端都按 Unicode 标量值计数，DOM 的 `maxlength` 属性不能直接代表该限制。进度条的值缺失或非有限时，控件进入不确定状态。

## 意图与事件元数据

```json
{
  "event": "ui/intent",
  "action": "save",
  "choiceId": null,
  "metadata": { "slot": 2 }
}
```

保留字段 `action`、`choiceId` 与 `elementId` 供原生桥接层路由使用，自定义参数请避免在 `metadata` 中复用这三个键名。

| 触发来源 | 节点字段 | 宿主写入的 `metadata` 键名与类型 |
| --- | --- | --- |
| 文本编辑 / 提交 | `control.change` / `control.submit` | `value: string` |
| 数值滑块 | `control.change` / `control.commit` | `value: number` |
| 复选框 / 单选框切换 | `control.change` | `checked: boolean` |
| 键盘按下 | `events.keyDown` | `key: string`, `code: string`, `shift: boolean`, `ctrl: boolean`, `alt: boolean`, `meta: boolean`, `repeat: boolean` |
| 指针输入 | `events.pointerDown` / `Up` / `Move` / `Enter` / `Leave` | `x: number`, `y: number`（从节点边框盒左上角起、缩放与旋转前的逻辑像素）, `stageX: number`, `stageY: number`, `button: number`（`0` 为主按键） |
| 滚轮 | `events.wheel` | 指针键名，`deltaX: number`, `deltaY: number`（逻辑像素），以及修饰键 |
| 右键菜单 / 双击 | `events.contextMenu` / `events.doubleClick` | 指针键名；由键盘打开菜单时 `button` 为 `-1` |
| 拖动 | `events.dragStart` / `drag` / `dragEnd` | 指针键名，`dx: number`, `dy: number`；设置 `drag.size` 时有 `size: number`；`dragEnd` 有 `cancelled: boolean` |
| 放置目标 | `events.dragEnter` / `dragLeave` / `drop` | 指针键名，`source: string`，来源设置了数据时有 `data: string` |
| 视口滚动 | `events.scroll` | `scrollX: number`, `scrollY: number` |
| 获得焦点 | `events.focus` | `focusVisible: boolean` |
| 失去焦点 | `events.blur` | 无 |
| `ui.*` 导航辅助 | `intent` | `arg0: string`（目标名称） |

## 媒体与包来源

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

`volume` 合法范围为 `0.0..=1.0`；`playbackRate` 合法范围为 `(0, 16]`，等于 `1` 时 TSX 编译器省略该字段。

### `PackageProvenance`

```json
{
  "contentPackageId": "story-core",
  "requiredRuntimePackages": ["ui-theme-sakura"]
}
```

合法包 ID（由 `is_safe_native_package_id` 校验）只能包含 ASCII 字母、数字和 `.`、`-`、`_`，首尾必须是 ASCII 字母或数字，且不得包含 `..`、`/`、`\`、`?`、`#` 或控制字符。

## WGSL 着色器绑定

```json
{
  "wgsl": "fn effect(uv: vec2<f32>) -> vec4<f32> { return vec4(sampleData(uv.x)); }",
  "progress": 0.5,
  "params": [1.0, 0.0, 0.0, 0.0],
  "data": [0.2, 0.5, 0.9]
}
```

`data` 为可选浮点数组（最多 `65536` 项有限 `f32`，为空时在 JSON 中省略）。`quaui::shader_pipeline::compile` 生成的管线使用如下绑定与混合模式：

| 绑定槽位 | 类型与用途 |
| --- | --- |
| `@group(0) @binding(0)` | `toTexture: texture_2d<f32>`，离屏预乘 Alpha 输入图层 |
| `@group(0) @binding(1)` | `uniforms: TransitionUniforms`：`timing: vec4<f32>`（`timing.x` 注入为钳制后的 `progress`，`timing.y` 在 `LayerWithData*` 模式下表示逻辑数据长度）、`params: vec4<f32>`、`viewport: vec4<f32>`（物理像素 `[x, y, width, height]`） |
| `clips` 扩展字段 | 仅 `ShaderKind::LayerWithRoundedClips(N)` 与 `LayerWithDataAndRoundedClips(N)` 追加 `clips: array<vec4<f32>, 2 * N>`：偶数项为物理裁剪框 `[x, y, w, h]`，奇数项为四角圆角 `[TL, TR, BR, BL]` |
| `@group(0) @binding(2)` | `LayerWithData*` 绑定 `var<storage, read> quaData: array<f32>`（提供 `dataLen()` / `readData(i)` / `sampleData(t)`，通过 `pack_data_buffer_bytes` 打包）；`Transition` 绑定 `fromTexture: texture_2d<f32>` |
| 输出混合状态 | `Layer*` 系列使用 `PREMULTIPLIED_ALPHA_BLENDING`；`Transition` 直接覆盖写入目标 |
