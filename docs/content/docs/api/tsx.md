---
title: "TypeScript / TSX API 参考"
navTitle: "TypeScript / TSX API"
description: "@quajs/quaui 公开导出参考：组件与 Props、动作辅助函数、runtime 编译器与查询、compiler 工具、DOM 后端、场景图后端与资源校验。"
image: "/brand/quaui.png"
order: 2
---

`@quajs/quaui` 0.2.0 提供一个 JSX 主入口和七个子路径。

## `@quajs/quaui`

包含 UI 组件、`Fragment`、动作辅助函数与对应 TypeScript 类型。

### `QuiBaseProps`

基础组件继承 `QuiBaseProps`，同时支持 JSX 内置的 `key?: string | number | null`。`Dialog`、`Drawer` 和 `Popup` 接受下文列出的弹层专用属性。

```ts
export interface QuiBaseProps {
  id?: string
  class?: string
  style?: UiStyle
  shaders?: readonly LayerShader[]
  x?: number
  y?: number
  width?: number
  height?: number
  role?: AriaRole | `ui-${string}`
  ariaLabel?: string
  ariaPressed?: boolean
  ariaExpanded?: boolean
  ariaSelected?: boolean
  ariaLevel?: number
  ariaSort?: 'ascending' | 'descending' | 'other'
  ariaRowCount?: number
  ariaRowIndex?: number
  autoFocus?: boolean
  modal?: boolean
  show?: boolean
  opacity?: number
  scrollX?: number
  scrollY?: number
  onKeyDown?: ActionBinding
  onPointerDown?: ActionBinding
  onPointerUp?: ActionBinding
  onPointerMove?: ActionBinding
  onPointerEnter?: ActionBinding
  onPointerLeave?: ActionBinding
  onWheel?: ActionBinding
  onContextMenu?: ActionBinding
  onDoubleClick?: ActionBinding
  drag?: DragOptions
  onDragStart?: ActionBinding
  onDrag?: ActionBinding
  onDragEnd?: ActionBinding
  onDragEnter?: ActionBinding
  onDragLeave?: ActionBinding
  onDrop?: ActionBinding
  onScroll?: ActionBinding
  onFocus?: ActionBinding
  onBlur?: ActionBinding
}

export interface DragOptions {
  axis?: 'x' | 'y'
  data?: string
  size?: { value: number, min?: number, max?: number }
}
```

`role` 接受 ARIA 角色，或仅供宿主读取的 `ui-*` 提示。`autoFocus`、`modal`、`onFocus` 和 `onBlur` 的用法见[焦点与对话框](/docs/tsx#焦点与对话框)。`drag` 及其事件见[拖放](/docs/tsx#拖放)。

### 组件与专属 Props

| 组件 | 专属 Props（含 `QuiBaseProps`） | 说明 |
| --- | --- | --- |
| `Box` / `Panel` | `children?: QuiChildren`, `onClick?: ActionBinding` | 块级容器，支持直接点击动作 |
| `Row` / `Column` / `Stack` / `Layer` / `SafeArea` | `children?: QuiChildren` | 弹性行/列、叠放容器、层叠上下文、安全区 |
| `Grid` | `columns?: number`, `rows?: number`, `gap?: number`, `columnGap?: number`, `rowGap?: number`, `children?: QuiChildren` | 等宽/等高网格容器 |
| `Scroll` | `direction?: 'horizontal' \| 'vertical'`, `children?: QuiChildren` | 裁剪并托管滚动偏移的视口 |
| `Table` | `columns?: string \| number`, `gap?: number`, `columnGap?: number`, `rowGap?: number`, `children?: QuiChildren` | 由行组成的网格，列宽取最宽的单元格 |
| `TableRow` | `header?: boolean`, `onClick?: ActionBinding`, `disabled?: boolean`, `children?: QuiChildren` | 一行及其背景、边框与动作；高度为最小高度 |
| `TableCell` | `colSpan?: number`, `onResize?: ActionBinding`, `resize?: { min?: number, max?: number }`, `onClick?: ActionBinding`, `disabled?: boolean`, `children?: TextChildren` | 文本与 `Span`，或像 `Box` 一样容纳其他元素 |
| `Spacer` / `Divider` | 无额外 Props | 空白占位与视觉分割线 |
| `Backdrop` | `onDismiss?: ActionBinding`, `children?: QuiChildren`, `disabled?: boolean` | 点击请求关闭。禁用时仍拦截点击，不触发关闭。 |
| `Button` | `children?: TextChildren`, `onClick?: ActionBinding`, `disabled?: boolean` | 按钮，默认按单行测量 |
| `Text` | `children?: TextChildren` | 文本叶节点，未设尺寸时编译期测量 |
| `RichText` | `children?: TextChildren`, `disabled?: boolean` | 富文本叶节点，无固有尺寸。禁用时内部链接也会停用。 |
| `Span` | `children?: string \| number` 或其数组, `onClick?: ActionBinding`, `disabled?: boolean` | 文本中带有自身样式的一段，设置 `onClick` 后成为链接。只能放在 `Text`、`RichText`、`Button` 与 `Label` 内，它们的 `TextChildren` 为字符串、数字与 `Span` |
| `Label` | `for: string`, `children?: TextChildren` | 激活或聚焦 `for` 对应的控件 |
| `TextField` | `value: string`, `type?: 'text' \| 'password' \| 'number' \| 'email' \| 'search' \| 'tel' \| 'url'`, `readOnly?: boolean`, `min?: number`, `max?: number`, `step?: number`, `placeholder?: string`, `maxLength?: number`, `disabled?: boolean`, `onChange?: ActionBinding`, `onSubmit?: ActionBinding` | 单行受控输入框 |
| `TextArea` | 同 `TextField`（不含 `type`、`min`、`max`、`step` 与 `onSubmit`） | 多行受控文本域 |
| `Checkbox` | `checked: boolean`, `indeterminate?: boolean`, `disabled?: boolean`, `onChange?: ActionBinding` | 受控复选框 |
| `Radio` | `checked: boolean`, `name?: string`, `disabled?: boolean`, `onChange?: ActionBinding` | 受控单选框 |
| `Progress` | `value?: number`, `max?: number` | 进度条；`max` 默认为 `1`，省略 `value` 为不确定态 |
| `Slider` | `value: number`, `min?: number`, `max?: number`, `step?: number`, `onChange?: ActionBinding`, `onCommit?: ActionBinding`, `disabled?`, `parts?` | 数值滑块；范围默认为 `0` 到 `100`，`step` 默认为 `1` |
| `Slider` | `selectedIndex: number`, `options: readonly QuiControlOption[]`, `disabled?: boolean`, `parts?: { progress?, thumb?, thumbHalo?, value? }` | 步进滑块 |
| `Switch` | `selectedIndex: number`, `options: readonly [QuiControlOption, QuiControlOption]`, `disabled?: boolean`, `parts?: { track?, thumb?, value? }` | 两态开关 |
| `Select` | `selectedIndex: number`, `options: readonly QuiControlOption[]`, `disabled?: boolean`, `parts?: { value?: string, chevron?: string }`, `children?: QuiChildren` | 未指定内容时，编译器会生成选中项文本和箭头 `▾` |
| `Image` / `<img>` / `<image>` | `src: string`, `assetType?: string`, `alt?: string`, `loading?: 'lazy' \| 'eager'`, `objectFit?: ...`, `objectPosition?: string` | 图片节点；`objectFit` 支持 `contain` / `cover` / `fill` / `none` / `scale-down` |
| `Audio` / `<audio>` | `src: string`, `assetType?: string`, `autoplay?: boolean`, `loop?: boolean`, `looped?: boolean`, `muted?: boolean`, `volume?: number`, `playbackRate?: number` | 音频播放器节点 |
| `Video` / `<video>` | 同 `Audio` + `objectFit`, `objectPosition` | 视频播放器节点 |
| `Canvas` | `draw?: (c: CanvasBuilder) => void`, `canvas?`, `commands?`, `viewBox?`, `revision?`, `onClick?`, `disabled?`, `children?` | 2D 矢量画布节点，支持叠加子节点与图元 `hitId` |
| `Embed` | `type?`, `src?`, `props?`, `objectFit?`, `objectPosition?`, `onClick?`, `disabled?`, `children?` | 宿主绑定的外部上屏槽位 |
| `Fragment` | 展开子元素，不产出节点 | 也可使用 `<>…</>` |

### `Select` 的默认部件

给 `Select` 指定尺寸。编译器在布局后生成两个 `Text` 部件，默认 ID 为 `{id}:select-value` 和 `{id}:select-chevron`，不参与固有尺寸计算。可用 `parts.value` 和 `parts.chevron` 改名。自己提供子节点时，编译器不会补齐部件，默认查找的 ID 为 `select-value` 和 `select-chevron`。

DOM 后端使用原生 `<select>` 绘制选中项、箭头和列表，并读取 `value` 部件的文字样式。

### 模态弹层（`Dialog`、`Drawer`、`Popup`）

把弹层作为页面之后的兄弟节点放在滚动容器外。三者都需要唯一的 `id: string`、以逻辑像素计的舞台尺寸 `stage: { width: number, height: number }` 和关闭动作 `onDismiss: ActionBinding`。面板尺寸会限制在舞台内。

| 组件与导出类型 | 其他必需属性 | 位置与尺寸 |
| --- | --- | --- |
| `Dialog` / `DialogProps` | `width: number`, `height: number` | 在舞台中央显示对话框 |
| `Drawer` / `DrawerProps` | `side: 'left' \| 'right' \| 'top' \| 'bottom'`, `size: number` | 左右抽屉使用指定宽度和舞台全高，上下抽屉使用指定高度和舞台全宽 |
| `Popup` / `PopupProps` | `width: number`, `height: number`, `anchor: { x: number, y: number, width?: number, height?: number }` | 与锚点左边缘对齐，优先放在下方。下方放不下且上方空间更大时翻到上方，最后将位置限制在舞台内 |

`anchor` 使用舞台坐标，可传入 `nativeUiClientRect(surface, id)` 查到的矩形。仅传 `{ x, y }` 可在指定点打开右键菜单。

| 可选属性 | 生效位置 |
| --- | --- |
| `show`、`role`、`ariaLabel`、`onKeyDown`、`zIndex?: number` | 覆盖舞台的外层 `Stack`，使用传入的 ID，`modal` 为 `true`，`role` 默认为 `'dialog'`，`zIndex` 默认为 `1` |
| `backdropStyle?: UiStyle` | 遮罩 `{id}-backdrop`。对话框和抽屉默认使用半透明黑色，弹窗默认透明 |
| `class?: string`、`style?: UiStyle`、`children?: QuiChildren` | 内容面板 `{id}-panel`。在需要初始焦点的控件上设置 `autoFocus` |

点击遮罩或按下未被处理的 Escape 会触发 `onDismiss`。应用收到意图后隐藏或移除弹层。自行管理键盘输入的宿主通过 `SurfaceFocus.dismiss()` 查询关闭意图。

### 动作函数与核心类型

```ts
export type ActionBinding = string | QuiIntent | QuiActionCallback
export type QuiActionCallback = (payload: QuiActionPayload) => void | Promise<void>
export type QuiControlOption = { label: string, intent: ActionBinding }
export type LayerShader = {
  wgsl: string
  progress?: number
  params?: readonly [number, number, number, number]
  data?: readonly number[]
}
```

| 导出 | 签名 / 成员 | 说明 |
| --- | --- | --- |
| `action` | `action(name: string, metadata?: QuiIntent['metadata']): QuiIntent` | 创建 `event: 'ui/intent'` 的命名动作 |
| `makeIntent` | `makeIntent(event: string, action?: string, choiceId?: string, metadata?): QuiIntent` | 构造完整意图对象 |
| `ui` | `{ open, close, block, back, toggle, confirm }` | 界面导航快捷动作，目标参数放在 `metadata.arg0`（`back()` 无参） |
| `isQuiIntent` | `isQuiIntent(value: unknown): value is QuiIntent` | 运行时类型守卫 |
| `UiStyle` | 驼峰化 QSS 属性 + `':hover'` / `':active'` / `':focus'` / `':focus-visible'` / `':disabled'` / `':checked'` | 伪态对象仅允许 `inlineStateProperties` 键名 |
| `QuiNode` / `*Props` | `QuiNode`、`QuiNodeKind`、`QuiChildren`、`ImageLoading` 及全部组件 `*Props` 类型 | 供自定义封装函数或组件复用 |

## `@quajs/quaui/runtime`

可在浏览器、Node.js 与嵌入式 JS 运行时中使用，不包含 DOM 或 Sass 依赖。

### TSX 编译器

```ts
export interface CompileQuiTsxProjectionOptions {
  qss?: NativeQssDocument | readonly NativeQssDocument[]
  contentPackageId?: string
  requiredRuntimePackages?: readonly string[]
  rootId?: string
  measureText?: NativeUiTextMeasure
  actions?: QuiActionsBinder
  viewport?: { width: number, height: number }
}

export function compileQuiTsxProjection(
  root: QuiNode | null,
  options?: CompileQuiTsxProjectionOptions,
): NativeUiSurfaceProjection
```

传入 `viewport` 时按视口布局（等价 Rust `compile_in`），省略时按根内容尺寸布局（等价 `compile`）。当顶层存在多个节点（如 `Fragment`）或传入 `rootId` 时，编译器会包裹一个 `kind: 'Fragment'` 根节点。

如果将函数传给 `onDismiss` 等动作属性，先用 `createQuiActions()` 创建 `actions`，再调用 `compileQuiTsxProjection(root, { actions })`。收到生成的动作名时，用 `actions.dispatch(action, payload)` 调用对应的回调。

### 文字测量

| 导出 | 签名 / 值 | 说明 |
| --- | --- | --- |
| `DEFAULT_FONT_SIZE` | `24` | 默认字号（逻辑像素） |
| `NORMAL_LINE_HEIGHT` | `1.2` | 默认 `normal` 行高倍率 |
| `estimateTextSize` | `(text: string, style: NativeQssResolvedStyle, maxWidth?: number) => NativeUiTextSize` | 确定性字体无关估算器，与 Rust `EstimatedText` 一致 |
| `snapTextLength` | `(value: number) => number` | 对齐到 `1/64` 逻辑像素 |
| `NativeUiTextMeasure` | `(text: string, style: NativeQssResolvedStyle, maxWidth?: number) => NativeUiTextSize` | 自定义文字测量函数类型。还可带有 `baseline(style, lineHeight)`（行顶到基线的距离）；宿主自行为混排文本换行时可提供 `runs(runs, style, maxWidth)` |
| `nativeUiNodeTextLayout` | `(node, measure?, style?, bounds?) => NativeUiTextLayout \| undefined` | 带 `runs` 节点的各行片段，坐标与节点 `bounds` 一致 |
| `nativeUiTextLayout` | `(runs, style, width?, measure?) => NativeUiTextLayout` | 不经节点直接为片段断行 |
| `nativeUiRunAt` | `(layout, x, y) => number \| undefined` | 指定位置的片段序号 |
| `nativeUiRunStyle` | `(style, run, state?) => NativeQssResolvedStyle` | 绘制片段所用的样式 |

### QSS 解析与样式求解

| 导出 | 签名 | 说明 |
| --- | --- | --- |
| `analyzeQssSource` | `(source: string, options?: NativeUiLanguageOptions) => NativeQssDocument` | 解析并校验 QSS，返回规则、at-rule 与 `diagnostics` |
| `formatQssSource` | `(source: string, options?: NativeUiLanguageOptions) => string` | 格式化 QSS 源码 |
| `getQssCompletions` | `(source: string, offset: number) => NativeUiCompletionItem[]` | 计算光标处的属性名、取值、组件与伪类补全项 |
| `getQssHover` | `(source: string, offset: number) => NativeUiHover \| undefined` | 返回光标处符号的悬停文档 |
| `resolveNativeQssDeclarations` | `(declarations, ...) => ...` | 将已校验的声明列表解析为内部样式结构 |

### 界面树查询与层叠

| 导出 | 签名 | 说明 |
| --- | --- | --- |
| `nativeUiSurfaceNode` | `(surface, id) => Node \| undefined` | 按文档顺序查找首个匹配 `id` 的节点 |
| `nativeUiSurfaceRun` | `(surface, id) => { node, run } \| undefined` | 查找链接或具名片段及其所在文本 |
| `nativeUiClientRect` | `(surface, id) => Rect \| undefined` | 扣除祖先 `Scroll` 偏移后的舞台坐标盒 |
| `nativeUiScrollMetrics` | `(surface, id) => NativeUiScrollMetrics \| undefined` | 返回视口、内容宽高与最大滚动范围 |
| `nativeUiScrollIntoView` | `(surface, scroll, target, how?) => { x: number, y: number } \| undefined` | 计算让目标可见的钳制偏移（`how` 默认 `'nearest'`） |
| `nativeUiScrollAt` | `(surface, x, y) => Node \| undefined` | 舞台坐标处最上层的 `Scroll`，用于滚轮与拖动；绘制在它上方的盒子不会遮住它 |
| `nativeUiLocalPoint` | `(surface, id, x, y) => { x: number, y: number } \| undefined` | 舞台坐标落在节点内的位置，为应用所有变换之前的逻辑像素 |
| `nativeUiScrolledView` | `(node) => Rect` | `Scroll` 在内边距以内显示的那部分内容，即粘性节点的 `view` |
| `nativeUiStickyShift` | `(node, view) => [x: number, y: number]` | 粘性节点相对 `bounds` 的位移。`view` 为视口的 `nativeUiScrolledView` |
| `nativeUiPaintOrder` | `(root) => Map<Node, NativeUiPaintSpan>` | 计算全树 CSS 层叠序号与子树区间 |
| `nativeUiNodeAt` | `(surface, x, y) => Node \| undefined` | 考虑裁剪、滚动与层叠顺序的命中测试 |
| `nativeUiPointerTarget` | `(surface, x, y, skip?) => Node \| undefined` | 舞台坐标处接收指针输入的最上层节点，排除 `skip` 接受的节点 |
| `nativeUiLayoutChanges` | `(next, previous) => NativeUiLayoutChange[]` | 返回 `added`、`removed`、`resized`、`moved` 布局差异 |

### 焦点会话（`SurfaceFocus`）

自行管理焦点的宿主用 `new SurfaceFocus()` 创建会话，与 Rust `quaui::focus::Focus` 一致，接入方式见[焦点](/docs/hosts#焦点)。会移动焦点的方法返回 `SurfaceNodeIntent[]`，每项包含 `{ id, intent }`。在同次提交的生命周期意图之后，按返回顺序派发 `onBlur` 和 `onFocus` 意图。

最前面的可见模态容器限定焦点范围。同一界面按绘制顺序决定前后。会话分别记住页面和各层模态容器的焦点。恢复到某一层时，如果宿主仍持有焦点，且原控件持续可见、可聚焦、ID 和类型未变，会恢复到原控件。新显示且可聚焦的 `autoFocus` 控件优先。

| 成员 | 用法 |
| --- | --- |
| `commit(root)` / `commitAll(surfaces)` | 接收新的根节点，或按从后到前的顺序接收多个 `SurfaceFocusRoot`。每项为 `{ prefix, root }`，会话给该界面的节点 ID 加上 `prefix` |
| `focus(id?)` / `release()` | 聚焦指定节点。省略 ID 时焦点落到当前模态容器，无模态容器时清除焦点。焦点离开界面时调用 `release()` |
| `press(id?)` | 从按下位置向上查找可聚焦节点。按下标签时优先聚焦其关联的可用控件，包括只读文本框 |
| `step(direction, accept?)` | 在当前范围内循环移动焦点，`1` 对应 Tab，`-1` 对应 Shift+Tab。用 `accept(id)` 筛选停靠点 |
| `focusable()` / `order(accept?)` | 按文档顺序返回可聚焦节点 ID 或 Tab 停靠点。Tab 对同名单选组只保留可达的选中项，否则取首个可达项 |
| `current` / `scope` / `holder` | 分别为焦点节点、当前模态容器和按键接收者的 ID。容器内没有控件聚焦时，容器本身可接收按键 |
| `setKeyboard(keyboard)` / `focusVisible` | 记录最近一次输入是否来自键盘或手柄，读取当前焦点是否匹配 `:focus-visible` |
| `keyBinding()` | 从 `holder` 向上查找最近的 `onKeyDown` 绑定，查到当前模态容器自身为止。返回 `SurfaceNodeIntent` 或 `undefined` |
| `dismiss()` | 焦点在当前模态容器或其内部，且 `keyBinding()` 返回 `undefined` 时，取该容器最后一个可见、可用且绑定了意图的 `Backdrop` 直接子节点。返回该节点的 `SurfaceNodeIntent`，无匹配时返回 `undefined` |

先让输入法、拖动或展开的下拉列表处理 Escape。如果按键仍未被消费，宿主可调用 `dismiss()` 并派发一次返回的意图。查询本身不会关闭弹层。

### 表单标记与路径校验

| 导出 | 签名 / 值 | 说明 |
| --- | --- | --- |
| `nativeUiSurfaceIndicator` | `(node, bounds?, style?) => NativeUiSurfaceIndicator \| undefined` | 返回 `{ kind: 'check' \| 'dash' \| 'dot' \| 'fill', ... }`，与 Rust `quaui::paint::indicator` 一致 |
| `SurfaceMotion` | `update(root, now, interaction?)`、`frame(node, now)`、`running(now)`、`isActive(now)`、`atRest(now)`、`reset()` | 为自绘宿主执行 `transition`，与 Rust `quaui::motion::Motion` 一致；`update` 返回交互状态是否变化 |
| `SurfacePointer` | `new SurfacePointer({ dragsOnly? })`、`commit(root)`、`commitAll(surfaces)`、`press(host, input)`、`move(host, input)`、`release(host, input)`、`cancel(host)`、`tick(host, time)`、`wheel(host, input)`、`key(host, focused, key, modifiers?)`、`cursor(host, x, y)`、`claimed(pointer?)`、`captures(dx, dy)`、`dragging`、`held`、`pointer`、`deadline` | 为自绘宿主处理双击、右键菜单、滚轮与拖动，与 Rust `quaui::pointer::Pointer` 一致，见[滚轮、菜单与拖动](/docs/hosts#滚轮菜单与拖动) |
| `nativeUiPointerHost` | `(surfaces: { prefix, root }[]) => SurfacePointerHost` | 为同时显示的界面提供 `SurfacePointer` 所需的命中测试与坐标换算 |
| `RangeDrag` | `new RangeDrag(control)`、`move(control, fraction)`、`end(control)`、`position` | 指针拖动滑块的过程，与 Rust `quaui::controls::RangeDrag` 一致 |
| `SelectPopup` | `toggle(id, control)`、`commit(control)`、`key(key)`、`highlight(index)`、`choose(index?)`、`close()`、`layout(anchor, area, rowHeight)`、`id`、`highlighted` | 供自绘宿主使用的下拉列表状态，与 Rust `quaui::controls::SelectPopup` 一致 |
| `nativeUiToggleIntent` | `(control) => intent \| undefined` | 激活复选框、单选框或开关时发送的意图 |
| `nativeUiRangePosition` / `nativeUiRangeFraction` / `nativeUiRangeAt` / `nativeUiRangeKey` / `nativeUiRangeIntent` / `nativeUiRangeKeyIntents` | 参数为 `range` 控件 | 滑块的值、它在控件宽度上的比例，以及指针和按键发送的意图 |
| `nativeUiPaintedText` / `nativeUiFieldText` / `nativeUiAcceptedText` / `nativeUiInsertText` / `nativeUiDeleteText` / `nativeUiFieldNumber` / `nativeUiStepNumber` / `nativeUiTextIntent` | 文本输入规则 | 密码遮盖、可接受的字符、长度限制、数字步进与编辑发送的意图。位置按 Unicode 标量值计数 |
| `nativeUiInteractionState` | `(node, { hovered?, pressed?, focused?, focusVisible? }) => state \| undefined` | 返回要绘制的伪状态，与 Rust `interaction_state` 一致 |
| `easeTransition` | `(easing, progress) => number` | CSS 缓动函数的输出 |
| `CHECK_MARK_POINTS` / `MARK_STROKE` | 常量 | 勾选折线坐标与线宽比例（`0.14`） |
| `isSafeNativeAssetType` / `isSafePackageAssetName` | `(value: string) => boolean` | 检查资源类型名与相对资源路径是否安全 |
| `literalStringValue` | `(value: string \| undefined) => string \| undefined` | 去除引号字面量外层引号 |

## `@quajs/quaui/compiler`

重新导出 `/runtime` 的全部符号，并额外提供构建期工具与编辑器服务：

| 导出 | 签名 / 内容 | 说明 |
| --- | --- | --- |
| `compileQssScss` | `(scss: string, options?: CompileQssScssOptions) => Promise<QssScssCompileResult>` | 通过可选依赖 `sass-embedded` 将 SCSS 编译为平面 QSS 并执行合法性诊断 |
| `detectNativeUiDocumentKind` | `(options: NativeUiLanguageOptions) => NativeUiDocumentKind \| undefined` | 根据语言 ID 或 `.qss` / `.scss` 扩展名识别文档类型 |
| `analyzeNativeUiDocument` / `formatNativeUiDocument` / `getNativeUiCompletions` / `getNativeUiHover` | 文档语言服务统一接口 | 面向编辑器与 LSP 插件 |
| `collectNativeUiDocumentRequirements` / `collectNativeUiSurfaceProjectionRequirements` | 依赖提取函数 | 收集界面树引用的全部资源与运行时包依赖 |
| 元数据注册表 | `nativeQssProperties`、`nativeQssPseudoStates`、`inlineStateProperties`、`nativeUiComponents`、`findNativeQssProperty`、`findNativeUiComponent` | 权威组件与 QSS 属性定义 |

## `@quajs/quaui/web`

### `createDomSurface(options)`

```ts
export interface DomSurfaceOptions {
  container: HTMLElement
  actions?: Readonly<Record<string, (intent: Intent) => void>>
  onIntent?: (intent: Intent) => void
  onError?: (error: unknown) => void
  acquireAsset?: (
    image: NonNullable<Node['image']>,
    provenance: Node['provenance'],
    revision: number,
    onChange: (url?: string, error?: Error) => void,
  ) => { dispose: () => void }
  acquireImage?: DomSurfaceOptions['acquireAsset']
  pointer?: DomPointer
}
```

| 返回方法 | 签名 | 说明 |
| --- | --- | --- |
| `update` | `(root: NativeUiSurfaceNodeProjection \| undefined) => void` | 按节点 ID 增量调和并绘制 DOM 树；传 `undefined` 清空挂载内容 |
| `scrollToEdge` | `(nodeId: string, edge: 'start' \| 'end') => void` | 将指定 `Scroll` 元素滚动至首端或尾端 |
| `focus` | `(nodeId: string) => boolean` | 聚焦指定节点；节点当前无法获得焦点时（例如位于已打开的模态容器之外）返回 `false` |
| `blur` | `() => void` | 让焦点离开该界面 |
| `refreshAssets` | `() => void` | 递增资源版本号并重新申请租约 |
| `dispose` | `() => void` | 卸载全部 DOM 元素、事件监听和资源租约 |

### `createDomPointer()`

返回 `DomPointer`。把同一个对象作为 `pointer` 传给多个 `createDomSurface`，即可在它们之间拖动节点。未传入时，界面只处理自身内部的拖动。

### `createDomTextMeasure(document?)`

```ts
export type DomTextMeasure = NativeUiTextMeasure & { dispose: () => void }
export function createDomTextMeasure(document?: Document): DomTextMeasure
```

创建与 DOM 后端默认样式一致的浏览器字体测量函数（内部按文本、样式和最大宽度缓存），不再使用时调用 `measure.dispose()` 移除隐藏测量节点。

## `@quajs/quaui/scene`

```ts
export interface SceneSurfaceOptions<Handle, Image extends { width?: number, height?: number }> {
  nodes: SceneSurfaceHost<Handle, Image>
  viewport?: Rect
  resolveImage?: (image, node, provenance) => Promise<Image | undefined>
  presentMedia?: (kind: 'audio' | 'video', media, node, handle, provenance, filter) => void | Promise<void>
  captureBackdrop?: () => Promise<Image>
  measureText?: NativeUiTextMeasure
  stateFor?: (node: Node) => ScenePaintState | undefined
  runStateFor?: (node: Node, run: number) => NativeQssInteractivePseudoState | undefined
  onText?: (node: Node, handle: Handle, text: SceneText) => void
  onNode?: (node, handle, parent, origin, style, placement) => void
  onSprite?: (node, handle, repaint: (filter) => void) => void
  scrollOffset?: (node: Node, extent: { x: number, y: number }) => { x: number, y: number }
}
```

| 导出 | 签名 / 说明 |
| --- | --- |
| `renderSceneSurface` | `(root, parent, options, origin?) => Promise<void>`，遍历界面树并完成层叠提升、裁剪、背景模糊、图片与媒体绑定 |
| `paintSceneNode` | `(nodes, node, handle, origin, state?, paintZ?, frame?, outerFilter?) => Style`，绘制单个节点，可传入 `'hover' \| 'active' \| 'focus-visible'` 状态或 `SurfaceMotion` 的某一帧 |
| `mountSceneText` | `(nodes, node, parent, bounds, style, measure?) => SceneText \| undefined`，绘制带 `runs` 节点的片段。`SceneText` 含有相对于节点的 `layout`、各片段的宿主节点 `handles` 与 `repaint(style, stateFor?, filter?)` |
| `sceneColorFilter` | `(style, outer?) => NativeUiColorMatrix[]`，节点及其祖先滤镜的颜色矩阵；重绘单个节点时把父节点的结果作为 `outerFilter` 传入 |
| `sceneNodePlacement` | `(bounds, style, origin) => { x, y, width, height, scaleX, scaleY, rotation }`，与 `setNodeTransform` 收到的位置一致 |
| `sceneMediaBox` | `(node, resource, background?) => { clip, rect, repeatX, repeatY }`，按 `objectFit` / `backgroundSize` 与位置计算裁剪与目标矩形；背景重复时 `rect` 为单个图块 |
| `sceneTiledRect` | `(mediaBox) => Rect`，返回铺满重复背景裁剪区所需的整块图块范围 |
| `SceneSurfaceHost` / `ScenePaintHost` / `ScenePaintState` / `NativeUiSurfaceIndicator` | 场景宿主接口与相关类型 |

## `@quajs/quaui/asset-references`

| 导出 | 说明 |
| --- | --- |
| `DEFAULT_FORBIDDEN_CODE_ASSET_EXTENSIONS` | 禁止作为内容资源加载的 18 个可执行/二进制扩展名（`.dylib`、`.so`、`.dll`、`.wasm`、`.exe` 等） |
| `isForbiddenCodeAsset` | `(assetName, forbiddenExtensions?) => boolean`，检查资源路径是否命中禁止扩展名 |
| `isUnsafePackageAssetReference` | `(assetName) => boolean`，拒绝绝对路径、`..` 遍历、URL scheme、反斜杠或控制字符 |
