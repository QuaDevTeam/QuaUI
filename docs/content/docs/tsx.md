---
title: "TSX 与 QSS 入门"
description: "安装并配置 @quajs/quaui，使用 TSX、类型安全内联样式与 QSS 样式表编写跨平台界面并挂载到 DOM。"
image: "/brand/quaui.png"
order: 2
---

TSX 路径提供自动 JSX 运行时、编译期类型检查的 `UiStyle` 内联样式、QSS / SCSS 样式表工具，以及可运行在浏览器、Node.js 和嵌入式 JS 引擎中的布局编译器（`@quajs/quaui/runtime`）。完整的组件 Props、子路径导出和属性列表见 [TypeScript / TSX API 参考](/docs/api/tsx) 与 [QSS 样式与属性参考](/docs/api/qss)。

本页对应 `@quajs/quaui` 0.3。从 0.2 升级时，请查看[升级指南](/docs/migration)。

## 安装与配置 JSX

使用 Node.js 22.12 或更高版本，在应用目录中安装 npm 包。

```sh
pnpm add @quajs/quaui@^0.3.0
```

在应用的 `tsconfig.json` 中启用自动 JSX 运行时：

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "@quajs/quaui"
  }
}
```

`@quajs/quaui` 按用途分为几个子入口：`@quajs/quaui` 导出组件与动作辅助函数，`@quajs/quaui/runtime` 提供平台无关的编译器、QSS 解析与界面树查询，`@quajs/quaui/web` 与 `@quajs/quaui/scene` 分别对接 DOM 和场景图，`@quajs/quaui/compiler` 包含构建期格式化、编辑器补全与可选 SCSS 编译。

## 编写并挂载按钮示例

```tsx
import { Button, Column, Text, type UiStyle } from '@quajs/quaui'
import { compileQuiTsxProjection } from '@quajs/quaui/runtime'
import { createDomSurface } from '@quajs/quaui/web'

const primary = {
  width: 144,
  height: 44,
  boxSizing: 'border-box',
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: '#c47f95',
  borderRadius: 22,
  fontFamily: '"Nunito Variable", Arial',
  fontSize: 16,
  fontWeight: 750,
  textAlign: 'center',
  backgroundColor: '#a34161',
  color: '#ffffff',
  ':hover': { backgroundColor: '#85344f' },
  ':active': { backgroundColor: '#69223a' },
  ':focus-visible': { backgroundColor: '#573361' },
  ':disabled': { opacity: 0.45 },
} satisfies UiStyle

export function mountMenu(stage: HTMLElement, advance: () => void) {
  const tree = (
    <Column style={{ width: 240, padding: 16, gap: 10 }}>
      <Text style={{ fontSize: 18, fontWeight: 700, color: '#222222' }}>Paused</Text>
      <Button id="next" style={primary} onClick="advance">Continue →</Button>
    </Column>
  )

  const dom = createDomSurface({
    container: stage,
    actions: { advance },
  })
  dom.update(compileQuiTsxProjection(tree).root)
  return dom.dispose
}
```

舞台容器 `stage` 需要设置 `position: relative` 并预留足够的 CSS 像素空间。`style` 对象中所有数字均为逻辑像素，用 `satisfies UiStyle` 可以在保留字面量推理的同时校验 CSS 属性名和伪状态键。点击按钮、按回车或空格都会触发 `actions.advance`；状态变更后重新运行 `compileQuiTsxProjection(nextTree)` 并调用 `dom.update(surface.root)`，DOM 后端会按节点 ID 复用已有元素。卸载界面时调用 `dom.dispose()` 清理监听器和资源租约。

## 过渡与动画

过渡在元素样式变化时运行，例如悬停。动画在元素出现时就开始播放 `@keyframes`：

```tsx
import { Button, Image, Text } from '@quajs/quaui'

<Text style={{
  '@keyframes pulse': { '50%': { opacity: 0.4, scale: 1.1 } },
  animation: 'pulse 1.2s ease-out infinite',
  ':hover': { animationPlayState: 'paused' },
}}>Live</Text>

<Image src="busy.png" style={{
  width: 24, height: 24,
  '@keyframes spin': { to: { rotate: '360deg' } },
  animation: 'spin 800ms steps(8) infinite',
}} />

<Button style={{
  backgroundColor: '#a34161',
  transition: 'background-color 120ms ease-out, scale 200ms cubic-bezier(0.2, 0, 0, 1) 40ms',
  ':hover': { backgroundColor: '#85344f', scale: 1.02 },
}}>Save</Button>
```

内联关键帧只对所在元素有效。需要共用时，把 `@keyframes` 写入 QSS 样式表。关键帧只改变绘制与变换，不影响布局。延迟、方向、填充方式与可用属性见[动画](/docs/api/qss#动画)。

## 动作绑定与传参

`onClick`、遮罩的 `onDismiss`、表单的 `onChange` / `onSubmit` 以及底层输入 props 都接受 `ActionBinding`（字符串或 `QuiIntent` 对象）：

```tsx
import { Button, action, ui } from '@quajs/quaui'

// 无参命名动作
<Button id="resume" onClick="resume">Continue</Button>

// 附带序列化参数的动作
<Button id="slot-2" onClick={action('save', { slot: 2, overwrite: true })}>
  Save Slot 2
</Button>

// 内置界面导航辅助函数（ui.open / close / back / toggle / confirm / block）
<Button id="open-settings" onClick={ui.open('settings')}>Settings</Button>
```

在 `createDomSurface` 中注册处理函数：

```ts
const dom = createDomSurface({
  container: stage,
  actions: {
    resume: () => resumeGame(),
    save: (intent) => saveSlot(Number(intent.metadata?.slot)),
    open: (intent) => navigate(String(intent.metadata?.arg0)),
  },
  // 未在 actions 中注册的动作或自定义事件会落入 onIntent
  onIntent: (intent) => console.log('Unhandled intent:', intent),
})
```

## 文本中的混排样式与链接

`Text`、`RichText`、`Button` 与 `Label` 的子内容可以任意混用字符串、数字和 `Span`，整句话作为一个段落换行：

```tsx
import { Span, Text, type UiStyle } from '@quajs/quaui'

const link = {
  color: '#a34161',
  textDecoration: 'underline',
  ':hover': { color: '#85344f' },
} satisfies UiStyle

const Saved = ({ count }: { count: number }) => (
  <Text id="saved" style={{ fontSize: 16, color: '#3b2a33' }}>
    已将 <Span style={{ fontWeight: 700 }}>{count} 个文件</Span>保存到
    <Span onClick="open-folder" style={link}>桌面</Span>。
  </Text>
)
```

- `Span` 可以设置字体、字号、颜色、背景、字间距、行高、装饰线和 `text-transform`，内边距等其他属性会被忽略。未设置的属性继承自所在文本，QSS 可以像选择其他元素一样按类型、类名和 ID 选中它。
- 伪状态样式只改变颜色、背景和装饰线，因此悬停链接不会挤动周围文字。
- 带有 `onClick` 的 `Span` 就是链接：它是一个 Tab 停靠点，角色为 `link`，按回车激活。行为更像按钮时使用 `role="button"`，此时空格也能激活。`Button`、`FilePicker` 和 `Label` 本身已是一个整体点击目标，其中的 `Span` 不能设置 `onClick`。
- `Span` 只能包含字符串和数字，不能嵌套。与普通 JSX 一样，行尾需要空格时写 `{' '}`。
- 如果链接前面的其他链接可能增减，请为它设置 `id` 或 `key`，以便保持焦点。

## 表单与受控控件

所有表单控件的状态由应用持有。DOM 后端会渲染设置了 `appearance: none` 的真实 HTML 表单元素：外观完全由作者样式控制，键盘导航、输入法组字与无障碍语义由浏览器原生处理。

### 文本输入框（`TextField` / `TextArea`）

```tsx
<TextField
  id="draft"
  value={state.draft}
  placeholder="What needs to be done?"
  maxLength={120}
  onChange="draft"
  onSubmit="add"
  style={{
    width: 280,
    height: 44,
    boxSizing: 'border-box',
    padding: '0 14px',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: '#cdbcc4',
    borderRadius: 8,
    ':focus': { borderColor: '#a34161' },
  }}
/>
```

`onChange` 和 `onSubmit` 都会把最新文本写入 `intent.metadata?.value`。输入法组字（IME composition）期间按回车只会确认候选词，不会误触发 `onSubmit`；悬停或聚焦触发的重绘不会冲掉用户尚未提交的编辑，直到下一次传入新的 `value`。`<TextArea>` 不接受 `onSubmit` 及单行输入框的类型、密码和数字选项（回车用于换行）。为输入框指定稳定的 `id`，才能在界面更新间保持焦点和光标位置。

`type` 说明 `TextField` 的用途，`readOnly` 让文本可以选中但不能编辑：

```tsx
<TextField id="pin" type="password" value={state.pin} maxLength={6} onChange="pin" />
<TextField id="amount" type="number" min={0} max={10} step={0.5} value={state.amount} onChange="amount" />
<TextField id="serial" readOnly value={state.serial} />
```

- `password` 隐藏文本。
- `number` 只接受数字会用到的字符，上下方向键在 `min` 与 `max` 之间按步长增减。值仍是文本，因为输入过程中会出现 `-` 或 `1.`。请用 `Number(value)` 转换，并自行检查键入的值是否在范围内。
- `email`、`search`、`tel` 和 `url` 只选择触屏键盘类型，不做校验。

### 密码显隐与文件选择

将 `revealed` 初始化为 false。收到 `toggle-password` 时切换这个状态，用同一个字段 ID 重新渲染。掩码仅改变显示，字段值和编辑意图中仍有原文，避免将它们写入日志。

```tsx
const password = (
  <Row>
    <TextField id="password" width={220} height={36} type="password"
      value={state.password} passwordVisible={state.revealed} onChange="edit-password" />
    <Button ariaPressed={state.revealed} onClick="toggle-password">
      {state.revealed ? '隐藏' : '显示'}
    </Button>
  </Row>
)

const attachment = (
  <FilePicker id="attachments" accept=".pdf,image/png" multiple
    onChange="picked" onCancel="cancel-files"
    style={{ width: 156, height: 36, borderRadius: 8, textAlign: 'center',
      backgroundColor: '#a34161', color: '#ffffff', ':hover': { backgroundColor: '#85344f' } }}>
    <Span style={{ fontWeight: 700 }}>＋ </Span>选择文件
  </FilePicker>
)
```

在 DOM 后端的 `picked` 处理函数中调用 `surface.files("attachments")` 取得真实的 `File` 对象。取消选择会保留上一次结果。在移除控件前读取文件。

普通按钮也能直接选文件。把 `<Button onClick="importText">导入文本</Button>` 的动作绑定到下面的 `importText`，在用户激活期间直接调用 `pickFiles`，无需挂载 `FilePicker`。

```ts
import { pickFiles } from '@quajs/quaui/web'

async function importText() {
  try {
    const files = await pickFiles({ accept: '.txt', multiple: true })
    if (files.length) attach(files)
  } catch (error) {
    reportError(error)
  }
}
```

用户取消时返回空数组。若要复用已挂载选择器的筛选条件和动作，可以用 `style={{ display: 'none' }}` 隐藏并移除占位，再从其他按钮的点击处理函数中调用 `surface.openFilePicker("attachments")`。详见[宿主接入](/docs/hosts)。

### 复选框、单选框、进度条与标签

`Checkbox`、`Radio`、`Progress` 和 `Label` 均作为普通盒子排版。勾选折线、半选横线、单选圆点和进度填充以 `color` 绘制在内容盒中，调整 `padding` 即可控制标记大小。

```tsx
const checkStyle = {
  width: 22,
  height: 22,
  boxSizing: 'border-box',
  padding: 5,
  borderWidth: 2,
  borderStyle: 'solid',
  borderColor: '#cdbcc4',
  borderRadius: 6,
  backgroundColor: '#ffffff',
  color: '#ffffff',
  ':checked': { backgroundColor: '#a34161', borderColor: '#a34161' },
  ':focus-visible': { borderColor: '#573361' },
} satisfies UiStyle

const remember = (
  <Row style={{ width: 240, height: 24, gap: 8, alignItems: 'center' }}>
    <Checkbox id="remember" checked={state.remember} onChange="remember" style={checkStyle} />
    <Label for="remember" style={{ height: 24, lineHeight: 24 }}>Remember me</Label>
  </Row>
)
```

`Checkbox` 与 `Radio` 激活后发送 `onChange`，目标布尔状态在 `intent.metadata?.checked`。`Checkbox` 支持 `indeterminate` 显示横线；同 `name` 的 `Radio` 自动组成单选组并支持方向键切换；`<Progress value={3} max={4} />` 填充 75%，省略 `value` 为不确定进度；`<Label for="remember">` 会激活或聚焦目标控件，并自动补充 `aria-label`。

### 复合控件（`Slider` / `Switch` / `Select`）

带 `value` 的 `Slider` 在数值上移动，与 `<input type="range">` 相同。轨道和滑钮作为子元素绘制，并按当前值摆放：

```tsx
const share = state.volume / 100

const volume = (
  <Slider id="volume" value={state.volume} min={0} max={100} step={5}
    onChange="volume" onCommit="save-volume" style={{ width: 200, height: 20 }}>
    <Box id="slider-progress" style={{ position: 'absolute', left: 0, top: 8, width: 200 * share, height: 4, backgroundColor: '#a34161' }} />
    <Box id="slider-thumb" style={{ position: 'absolute', left: 200 * share - 8, top: 2, width: 16, height: 16, borderRadius: 8, backgroundColor: '#a34161' }} />
  </Slider>
)
```

滑动过程中每次变化触发 `onChange`，停下时触发 `onCommit`，保存或网络请求应放在 `onCommit`。两者都把数值写入 `intent.metadata?.value`。指针处的值等于它在控件宽度上的比例，因此滑钮中心应放在同一比例处。`min`、`max`、`step` 默认为 0、100、1，`step={0}` 允许任意值。

`Select`、`Switch` 和分档 `Slider` 都支持 `selectedIndex`、字符串数组和同一个 `onChange`。例如 `<Select selectedIndex={state.qualityIndex} options={['低', '高']} onChange="set-quality" />`。在动作中读取 `metadata.selectedIndex`，更新应用状态。也可像下面这样为每个选项单独指定动作。

```tsx
<Select
  id="quality"
  selectedIndex={state.qualityIndex}
  options={[
    { label: 'Low', intent: action('set-quality', { level: 'low' }) },
    { label: 'Medium', intent: action('set-quality', { level: 'medium' }) },
    { label: 'High', intent: action('set-quality', { level: 'high' }) },
  ]}
  style={{ width: 180, height: 36 }}
/>
```

给 `Select` 指定尺寸。未提供子元素时，编译器自动生成 `<id>:select-value` 和 `<id>:select-chevron` 两个带裁剪的文字部件，前者单行显示当前选项。自行提供子元素时，两个部件的默认 ID 仍为 `select-value` 和 `select-chevron`。浏览器使用原生 `<select>` 的箭头与列表，读取值部件的文字样式和左侧起点，背景、焦点样式和光标由选择框自身决定。

## 列表

普通列表允许每行高度不同。行内容可以是文字、带样式的文本片段或自定义布局。设置高度后即可滚动，视口和行可以分别设样式。

```tsx
<List id="files" height={180} ariaLabel="Files">
  <ListItem height={28} style={{ paddingLeft: 8 }}>Recent</ListItem>
  <ListItem><Button id="notes" onClick="open">Notes</Button></ListItem>
</List>
```

长列表每行等高时，可以使用 [`VirtualList`](/docs/layout-state#虚拟列表模式)，只构建可见行及相邻几行。

## 粘性表头与表格

`Table` 让各行单元格按列对齐，列宽取所有行中最宽的单元格。`columns` 设置列宽：

```tsx
<Scroll id="files" height={320}>
  <Table columns="minmax(160px, 1fr) 90px" ariaLabel="Files">
    <TableRow header style={{ position: 'sticky', top: 0, backgroundColor: '#fffaf2' }}>
      <TableCell ariaSort="ascending" onClick="sort-name">Name</TableCell>
      <TableCell>Size</TableCell>
    </TableRow>
    {files.map(file => (
      <TableRow id={`file-${file.id}`} class="file" onClick={action('open-file', { id: file.id })}>
        <TableCell>{file.name}</TableCell>
        <TableCell>{file.size}</TableCell>
      </TableRow>
    ))}
  </Table>
</Scroll>
```

- 行覆盖表格的一整行，背景、边框与点击区域也是如此。行高是最小高度，行的内边距与边框不会让单元格内缩，内边距应设在单元格上。
- 单元格容纳文本与 `Span`，或像 `Box` 一样容纳其他元素。`colSpan` 让它跨越多列。
- 表格或行中出现其他内容，或行出现在表格之外，都是编译错误。单元格不能跨行。
- 屏幕阅读器会得到 `table`、`row`、`cell` 角色，设置了 `header` 的行中则为 `columnheader`。显式设置的 `role` 会取代它们。

`position: 'sticky'` 配合 `top: 0` 等偏移，可用于 `Scroll` 内的任何元素。规则与 CSS 相同：

- 元素保留布局中的位置，并停在距 `Scroll` 内边距边缘指定距离处。给一列的单元格设置 `left: 0`，该列就始终可见。
- 元素不会离开父元素，因此分组末尾会把该组的标题推出去。
- 若它与 `Scroll` 之间有裁剪内容的盒子（如 `overflow: hidden`），它就不会粘住。
- 未设置 `zIndex` 时，它绘制在兄弟元素之上，并接收被它遮住区域的点击。请设置背景，否则下方的行会透出来。

表头高 40 像素时，给 `Scroll` 加上 `scrollPadding: '40px 0 0'`，滚动到可见处的行就不会落在表头下面。

### 可调整的列宽

单元格上的 `onResize` 会在其右边缘添加一个手柄，用来改变所在列的宽度。它发送从 0 开始的列号 `column` 与新宽度 `size`，应用再把宽度传回 `columns`：

```tsx
<Table columns={`${state.nameWidth}px 1fr 90px`}>
  <TableRow header>
    <TableCell onResize="resize-column" resize={{ min: 80, max: 400 }}>名称</TableCell>
    <TableCell>类型</TableCell>
    <TableCell>大小</TableCell>
  </TableRow>
</Table>
```

第一次拖动从屏幕上的宽度开始，因此 `auto` 与 `1fr` 列同样适用。手柄宽 8 像素，本身不绘制任何内容，用类名 `resize-handle` 设置样式，例如 `.resize-handle:hover { background: #3b82f6; }`。设置了 `colSpan` 的单元格不能使用 `onResize`。

只编译可见行的表格见[虚拟列表模式](/docs/layout-state#虚拟列表模式)。

## 舞台视口与浏览器文字测量

未显式指定宽或高的 `Text`、`Button` 和 `Label` 会在编译期按内容测量尺寸：`Column` 会将文字拉伸至列宽并自动换行，`Row` 先按自然宽度排布子项并在空间不足时收缩（不窄于最长单词）。传入 `viewport: { width, height }` 可让根元素在舞台视口内布局（等价 Rust `compile_in`），`x`、`y` 属性直接按舞台坐标定位并脱离文档流。

在浏览器中使用 `createDomTextMeasure()` 可以按实际加载字体测量文本，并在 Web 字体就绪后编译界面树：

```tsx
import { compileQuiTsxProjection } from '@quajs/quaui/runtime'
import { createDomSurface, createDomTextMeasure } from '@quajs/quaui/web'

const measureText = createDomTextMeasure()
await document.fonts.ready

const surface = compileQuiTsxProjection(tree, {
  viewport: { width: 1280, height: 720 },
  measureText,
})
dom.update(surface.root)

// 卸载页面时释放隐藏测量元素
// measureText.dispose()
```

省略 `measureText` 时编译器回退到确定性的 `estimateTextSize`（与 Rust `EstimatedText` 一致），非浏览器宿主也可以传入自定义的 `(text, style, maxWidth) => ({ width, height })` 函数，它还可以报告基线，见[混排文本](/docs/hosts#混排文本)。

## 键盘、指针与滚动事件

`onKeyDown`、`onPointerDown`、`onPointerUp`、`onPointerMove`、`onPointerEnter`、`onPointerLeave`、`onWheel`、`onContextMenu`、`onDoubleClick` 和 `onScroll` 可绑定在任意组件上：

```tsx
const editor = (
  <Column id="editor" onKeyDown="shortcut">
    <Box
      id="canvas"
      style={{ width: 320, height: 200 }}
      onPointerDown="stroke"
      onPointerMove="ink"
    />
    <Scroll id="log" scrollY={state.scrollY} style={{ height: 160 }} onScroll="log-scrolled">
      {lines.map((line, i) => <Text key={i}>{line}</Text>)}
    </Scroll>
  </Column>
)
```

宿主会将标准元数据写入 `intent.metadata`：按键事件携带 `key`、`code`、`shift`、`ctrl`、`alt`、`meta` 与 `repeat`，并发送给当前获得焦点且绑定了 `onKeyDown` 的最内层节点（DOM 后端会自动为其设置 `tabIndex = 0`）；指针事件携带相对边框盒左上角的逻辑坐标 `x`、`y`、舞台坐标 `stageX`、`stageY` 与按键编号 `button`；滚动事件携带 `scrollX` 与 `scrollY`。禁用的节点与 `pointerEvents: 'none'` 的节点不会发送输入意图。

- **`onWheel`** 还携带逻辑像素的 `deltaX`、`deltaY` 与修饰键。由指针下最内层使用滚轮的节点接收：仍能朝该方向滚动的 `Scroll`，或绑定了 `onWheel` 的节点。因此缩放地图中的列表会先滚动到尽头。
- **`onContextMenu`** 由右键、手指停留半秒或菜单键触发，并取代浏览器自带的菜单。由键盘触发时 `button` 为 `-1`，位置为焦点节点的中心。按下右键不会发送 `onClick`。
- **`onDoubleClick`** 在同一节点上两次快速点击的第二个 `onClick` 之后发送。

用 `stageX` 与 `stageY` 把菜单放在指针处：

```tsx
<Stack modal onKeyDown="menu-key">
  <Backdrop onDismiss="close-menu" />
  <Column role="menu" x={menu.stageX} y={menu.stageY} class="menu">
    <Button role="menuitem" autoFocus onClick={action('delete-task', { id: menu.id })}>删除</Button>
  </Column>
</Stack>
```

## 拖放

绑定了 `onDragStart`、`onDrag` 或 `onDragEnd` 的节点可以拖动，绑定了 `onDrop` 的节点是放置目标：

```tsx
<Row id={`task-${task.id}`} drag={{ data: task.id }} onDragStart="lift" onDrag="carry" onDragEnd="put-down">
  <Text>{task.title}</Text>
</Row>
<Column id="done" onDragEnter="over" onDragLeave="out" onDrop="move-to-done">
  <Text>已完成</Text>
</Column>
```

| 事件 | 接收者 | 指针数据之外的元数据 |
| --- | --- | --- |
| `onDragStart`、`onDrag` | 被拖动的节点 | `dx`、`dy`：自按下起的距离，以节点自身的像素计 |
| `onDragEnd` | 被拖动的节点，在目标的 `onDrop` 之后 | `dx`、`dy`、`cancelled` |
| `onDragEnter`、`onDragLeave`、`onDrop` | 指针下最内层的目标 | `source`：被拖动节点的 `id`；`data`：它的 `drag.data` |

- 按下后移动超过 4 像素（手指为 10 像素）即成为拖动，此后不再发送 `onClick`。`drag={{ axis: 'x' }}` 或 `'y'` 只允许一个方向。
- 被拖动的节点会收到每一次移动，包括在自身盒子之外的移动。拖动时显示的内容由应用绘制，例如在 `stageX`、`stageY` 处放一份副本。
- 按 Escape 或窗口失去焦点时，目标收到 `onDragLeave`，被拖动的节点收到 `cancelled: true` 的 `onDragEnd`。
- 拖动按节点的 `id` 延续，因此可以边拖动边重新排序。节点消失时拖动直接结束，不发送 `onDragEnd`。
- 手指按在可拖动的节点上会拖动而不是滚动。对于用触摸滚动的列表，请把 `drag` 放在每行内的小手柄上。
- 键盘只能改变尺寸。请为排序提供其他方式，例如菜单项。

### 分隔条

`drag.size` 把距离换算成限定范围内的尺寸，以 `size` 传回：

```tsx
<Box
  class="splitter"
  ariaLabel="侧栏宽度"
  drag={{ axis: 'x', size: { value: state.sidebar, min: 160, max: 480 } }}
  onDrag="resize-sidebar"
  style={{ cursor: 'col-resize' }}
/>
```

它可以获得焦点：方向键每次改变 10，Home 与 End 跳到两端。屏幕阅读器会得到带有数值的 `separator`。取消拖动时会再次发送起始尺寸。

## 焦点与对话框

把当前打开的弹层放在根 Stack 中，排在页面之后。传入当前舞台的逻辑像素尺寸。应用保存字段值，收到保存或取消意图后移除弹层。

```tsx
const stage = { width, height }
const settings = (
  <Dialog id="settings" stage={stage} width={320} height={160}
    ariaLabel="设置" onDismiss="cancel"
    style={{ padding: 16, backgroundColor: '#fff', borderRadius: 12 }}
    backdropStyle={{ backgroundColor: '#00000055' }}
    container={<Column style={{ gap: 8 }} />}
    header={<Text height={28}>设置</Text>}
    closeButton={<Button ariaLabel="关闭" width={28} height={28}
      style={{ position: 'absolute', right: 0, top: 0 }}>×</Button>}
    footer={<Button width={96} height={36} onClick="save">保存</Button>}>
    <TextField id="name" value={name} width={260} height={36} autoFocus
      onChange="edit" onSubmit="save" />
  </Dialog>
)

const tools = <Drawer id="tools" stage={stage} side="right" size={280} onDismiss="cancel" />
const menu = <Popup id="menu" stage={stage} anchor={anchor} width={180} height={120} onDismiss="cancel" />
```

这三个组件的面板和遮罩默认透明。可选的内部容器保留已有子节点，随后依次放入页头、关闭按钮、正文和页脚。关闭按钮未指定点击动作时自动复用关闭意图。若要在标题行内自由排版，也可直接在页头里放入带有自定义动作的按钮。

对话框居中，抽屉沿指定边缘铺满。弹窗使用 `nativeUiClientRect(surface, id)` 得到的锚点矩形，优先向下展开，下方放不下且上方空间更大时向上翻转。面板限制在舞台内并裁剪溢出内容，长表单可在内部放置 `<Scroll>`。用 `style` / `backdropStyle` 设置面板和遮罩。弹层默认层级为 1，页面中有更高层级的内容时可通过 `zIndex` 调整。

三者都将 Tab 和 Shift+Tab 限制在弹层内，跳过隐藏和禁用控件，关闭时将焦点交还给仍可用的打开者。只读输入框仍可聚焦，同名单选组只占一个 Tab 停靠点，组内使用方向键切换。点击面板空白处保留弹层，点击外侧请求关闭。

需要自定义布局时，也可以直接组合这些基础元素。

容器设置 `modal` 后，显示期间键盘焦点会留在容器内，关闭时焦点回到原先的元素。设置 `autoFocus` 的元素会在首次显示时获得焦点：

```tsx
const confirm = (
  <Stack id="confirm" modal role="alertdialog" ariaLabel="删除存档？" onKeyDown="confirm-key">
    <Backdrop onDismiss="cancel" />
    <Panel>
      <Text>确定删除这个存档？</Text>
      <Button autoFocus onClick="cancel">取消</Button>
      <Button onClick="delete">删除</Button>
    </Panel>
  </Stack>
)
```

- 把 `modal` 设在包含 `Backdrop` 的元素上，这样按下遮罩仍能关闭对话框。
- 容器内没有元素设置 `autoFocus` 时，由容器自身持有焦点，不显示焦点环。
- Escape 默认派发最后一个可见、可用且绑定关闭动作的直属遮罩的意图。从焦点到弹层根节点之间的 `onKeyDown` 绑定优先处理。按键不会继续传给弹层外的绑定。
- `onFocus` 与 `onBlur` 只报告该元素自身的焦点变化，不包括子元素。获得焦点事件的元数据带有 `focusVisible`，除文本框外，由指针按下获得焦点时为 `false`。元素在持有焦点时被移除或禁用，不会发送失焦事件。

`role` 接受 [ARIA 角色](https://developer.mozilla.org/docs/Web/Accessibility/ARIA/Reference/Roles)，DOM 后端会将其写入元素。`ariaExpanded`、`ariaSelected` 与 `ariaLevel` 提供菜单、标签页、选项和标题所需的状态。表单控件保留自身的角色。

## 共享 QSS 样式表与 SCSS 编译

除了内联 `style`，你可以用 QSS 样式表按组件名、类名（`class="primary"`）、ID（`#resume`）和伪类跨组件复用样式：

```ts
import { analyzeQssSource, compileQuiTsxProjection } from '@quajs/quaui/runtime'

const qss = analyzeQssSource(`
  Button.primary {
    background-color: #a34161;
    color: #ffffff;
    font-weight: 600;
    border-radius: 10px;
  }
  Button.primary:hover {
    background-color: #85344f;
  }
  Checkbox:checked {
    background-color: #a34161;
    border-color: #a34161;
  }
`)

if (qss.diagnostics.length > 0) {
  console.warn(qss.diagnostics)
}

const surface = compileQuiTsxProjection(tree, { qss })
```

同一节点上的样式按以下顺序依次覆盖：匹配的 QSS 样式表规则（按特异性与源码顺序）→ 组件内联 `style` 基础属性 → 组件显式几何 props（`x`、`y`、`width`、`height`）→ 当前激活的交互伪状态样式（`:hover` / `:focus` / `:focus-visible` / `:active` / `:disabled` / `:checked`）。

如果需要在样式表中使用变量、嵌套规则、Mixin 或 `@use`，可安装可选依赖 `sass-embedded`，通过 `@quajs/quaui/compiler` 的 `compileQssScss(scss, { url })` 将 SCSS 展开为 QSS 并自动执行声明诊断；同入口还导出 `formatQssSource`、`getQssCompletions` 和 `getQssHover` 供编辑器工具使用。

继续阅读：[布局与绘制](/docs/layout)、[媒体与图层效果](/docs/media)，或查阅 [TypeScript / TSX API 参考](/docs/api/tsx) 与 [QSS 样式与属性参考](/docs/api/qss)。
