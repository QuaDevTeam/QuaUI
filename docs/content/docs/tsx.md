---
title: "TSX 与 QSS 入门"
description: "从本地源码构建 TypeScript 包，配置 JSX，并在 DOM 里挂载第一个可点击的按钮。"
image: "/brand/quaui.png"
order: 2
---

## 准备依赖

使用 Node.js 22.12 或更高版本与 pnpm 12.3.4。从源码构建发行包。

```sh
git clone https://github.com/QuaDevTeam/QuaUI.git
cd QuaUI
pnpm install --frozen-lockfile
pnpm build
pnpm pack --pack-destination ../packages
```

在应用目录用 `pnpm add /绝对路径/packages/quajs-quaui-0.1.0.tgz` 安装刚生成的文件。将以下选项合并进应用的 `tsconfig.json`，源码文件使用 `.tsx` 后缀。

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "@quajs/quaui"
  }
}
```

## 挂载按钮

```tsx
import { Button, type UiStyle } from '@quajs/quaui'
import { compileQuiTsxProjection } from '@quajs/quaui/runtime'
import { createDomSurface } from '@quajs/quaui/web'

const primary = {
  width: 144, height: 44, boxSizing: 'border-box',
  borderWidth: 1, borderStyle: 'solid',
  borderColor: '#c47f95', borderRadius: 22,
  fontFamily: '"Nunito Variable", Arial', fontSize: 16,
  fontWeight: 750, textAlign: 'center',
  backgroundColor: '#a34161', color: '#ffffff',
  ':hover': { backgroundColor: '#85344f' },
  ':active': { backgroundColor: '#69223a' },
  ':focus-visible': { backgroundColor: '#573361' },
  ':disabled': { opacity: 0.45 },
} satisfies UiStyle

export function mountButton(stage: HTMLElement, advance: () => void) {
  const tree = <Button id="next" style={primary} onClick="advance">Continue →</Button>
  const dom = createDomSurface({ container: stage, actions: { advance } })
  dom.update(compileQuiTsxProjection(tree).root)
  return dom.dispose
}
```

容器使用 `position: relative`，至少留出 144 × 44 CSS 像素。点击、Enter 或空格会调用传入的 `advance` 函数。应用状态改变时重新编译并调用 `dom.update`，卸载时调用返回的函数。

## 带参数的动作

从 `@quajs/quaui` 导入 `action` 后可以写 `onClick={action('save', { slot: 2 })}`。在 `actions.save` 函数中通过 `intent.metadata?.slot` 取参数。遮罩的 `onDismiss="close"`、选择器和开关选项的 `intent: "mute"` 也使用同一套动作名。自定义事件和未绑定的动作交给可选的 `onIntent`。

## 接收文字输入

`TextField` 是单行输入框，文字内容由应用持有。传入当前的 `value`，在 `onChange` 动作里更新它，并用 `onSubmit` 处理回车。两个意图都在 `intent.metadata?.value` 中携带编辑后的文字。

```tsx
const draftField = <TextField id="draft" value={draft} placeholder="What needs to be done?"
  maxLength={120} onChange="draft" onSubmit="add" style={{
    width: 280, height: 44, boxSizing: 'border-box', padding: '0 14px',
    ':focus': { borderColor: '#a34161' },
  }} />
```

DOM 后端渲染真正的 `<input>`，光标、选区和输入法组字都由浏览器维护。输入法组字期间按回车只会确认候选，不会提交。每次传入新的界面树都会设置输入框文字；悬停或聚焦引起的重绘则保留应用尚未处理的编辑。请给输入框设置稳定的 `id`。[待办示例](https://github.com/QuaDevTeam/QuaUI/tree/main/examples/todo) 是一个包含输入、列表、筛选和本地保存的完整应用。

## 定制表单标签

`Checkbox`、`Radio`、`TextArea`、`Progress` 和 `Label` 与同名 HTML 元素对应，状态由应用持有。它们都是普通的盒子：尺寸、背景、边框、圆角和内边距都来自 `style`，不会出现平台自带的外观。勾选标记、半选横线、单选圆点和进度填充用 `color` 绘制在内容盒中，因此内边距决定它们的大小。`':checked'` 为选中状态换样式，悬停、按下和聚焦样式仍然叠加在其上。

```tsx
const check = {
  width: 22, height: 22, boxSizing: 'border-box', padding: 5,
  borderWidth: 2, borderStyle: 'solid', borderColor: '#cdbcc4', borderRadius: 6,
  backgroundColor: '#ffffff', color: '#ffffff',
  ':checked': { backgroundColor: '#a34161', borderColor: '#a34161' },
  ':focus-visible': { borderColor: '#573361' },
} satisfies UiStyle

const remember = <Row style={{ width: 240, height: 24, gap: 8, alignItems: 'center' }}>
  <Checkbox id="remember" checked={state.remember} onChange="remember" style={check} />
  <Label for="remember" style={{ width: 200, height: 24, lineHeight: 24 }}>Remember me</Label>
</Row>
```

激活时会发送 `onChange`，请求的状态在 `intent.metadata?.checked` 中。`indeterminate` 显示横线。`name` 相同的单选按钮组成一组，可用方向键切换。`<Progress value={3} max={4} />` 填充四分之三，省略 `value` 表示进度不确定。`Label` 会激活 `for` 指定的控件、聚焦文字输入框，并为控件提供无障碍名称。`TextArea` 接受除 `onSubmit` 外的全部 `TextField` 属性，因为回车用于换行。QSS 中可以写 `Checkbox:checked { … }`。DOM 后端渲染设置了 `appearance: none` 的真实输入元素，键盘与表单语义来自浏览器。

## 按内容确定文字尺寸

没有宽度或高度的 `Text`、`Button` 和 `Label` 会在编译时测量。`Column` 把文字拉伸到自身宽度并在此换行；`Row` 先按自然宽度排布每一项，再收缩，但不会窄于最长的单词，与 CSS 弹性布局一致。没有尺寸的行和列随子元素增长，`Scroll` 视口纵向排列子元素，`Box` 则保持子元素的摆放位置。在浏览器中，用 DOM 后端绘制时的字体测量：

```tsx
import { compileQuiTsxProjection } from '@quajs/quaui/runtime'
import { createDomSurface, createDomTextMeasure } from '@quajs/quaui/web'

const measureText = createDomTextMeasure()
await document.fonts.ready
dom.update(compileQuiTsxProjection(tree, { measureText }).root)
```

传入 `viewport: { width, height }` 可在舞台中布局，与 Rust 的 `compile_in` 相同：根元素填满舞台宽度，百分比相对舞台计算。`x`、`y` 属性按舞台坐标放置元素，与 `position: fixed` 相同。请在编译前加载网页字体，或在字体就绪后重新编译。不传 `measureText` 时，编译器使用 `estimateTextSize`，其结果与 Rust 的 `EstimatedText` 完全相同。其他宿主可以传入自己的 `(text, style, maxWidth) => ({ width, height })`。

## 处理按键、指针和滚动

`onKeyDown`、`onPointerDown`、`onPointerUp`、`onPointerMove`、`onPointerEnter`、`onPointerLeave` 和 `onScroll` 与 `onClick` 一样，接受动作名或 `action(...)`。

```tsx
const editor = (
  <Column id="editor" onKeyDown="shortcut">
    <Box id="canvas" style={{ width: 320, height: 200 }} onPointerDown="stroke" onPointerMove="ink" />
    <Scroll id="log" style={{ height: 160 }} onScroll="log-scrolled">
      {lines.map(line => <Text key={line}>{line}</Text>)}
    </Scroll>
  </Column>
)
```

意图的 `metadata` 携带事件数据。按键事件包含 `key`、`code`、`shift`、`ctrl`、`alt`、`meta` 和 `repeat`，交给获得焦点、且绑定了按键的最内层节点。指针事件包含相对节点的逻辑像素坐标 `x`、`y` 以及 `button`。滚动事件包含 `scrollX` 和 `scrollY`。DOM 后端会让绑定了 `onKeyDown` 的节点可以获得焦点，禁用的节点不发送任何输入意图。

## 复用样式

`style` 可以直接写在组件旁边，也可复用上例的 `primary`。数值长度是逻辑像素。内联样式覆盖匹配的 QSS 声明，当前交互态的内联属性最后生效。传入 `disabled` 会应用 `:disabled` 样式并关闭按钮动作。组件之间共用的选择器规则可以写在 QSS 里。

```ts
import { analyzeQssSource } from '@quajs/quaui/runtime'

const qss = analyzeQssSource('Button.primary { font-weight: 600; }')
```

将 `class="primary"` 加到按钮，然后调用 `compileQuiTsxProjection(tree, { qss })`。

## 样式与工具

`@quajs/quaui/runtime` 提供平台无关的 QSS 解析与布局。可在编译前检查 `qss.diagnostics`，定位超出支持范围的声明。`@quajs/quaui/compiler` 提供构建期检查、格式化和可选的 Sass 支持。查看 [布局与绘制](/docs/layout) 和 [媒体与图层效果](/docs/media)。
