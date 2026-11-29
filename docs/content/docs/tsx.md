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
  width: 152, height: 48, borderRadius: 12, fontSize: 18,
  backgroundColor: '#a34161', color: '#ffffff',
  ':hover': { backgroundColor: '#85344f' },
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

容器使用 `position: relative`，至少留出 152 × 48 CSS 像素。点击、Enter 或空格会调用传入的 `advance` 函数。应用状态改变时重新编译并调用 `dom.update`，卸载时调用返回的函数。

## 带参数的动作

从 `@quajs/quaui` 导入 `action` 后可以写 `onClick={action('save', { slot: 2 })}`。在 `actions.save` 函数中通过 `intent.metadata?.slot` 取参数。遮罩的 `onDismiss="close"`、选择器和开关选项的 `intent: "mute"` 也使用同一套动作名。自定义事件和未绑定的动作交给可选的 `onIntent`。

## 复用样式

`style` 可以直接写在组件旁边，也可复用上例的 `primary`。数值长度是逻辑像素。内联样式覆盖匹配的 QSS 声明，当前交互态的内联属性最后生效。传入 `disabled` 会应用 `:disabled` 样式并关闭按钮动作。组件之间共用的选择器规则可以写在 QSS 里。

```ts
import { analyzeQssSource } from '@quajs/quaui/runtime'

const qss = analyzeQssSource('Button.primary { font-weight: 600; }')
```

将 `class="primary"` 加到按钮，然后调用 `compileQuiTsxProjection(tree, { qss })`。

## 样式与工具

`@quajs/quaui/runtime` 提供平台无关的 QSS 解析与布局。可在编译前检查 `qss.diagnostics`，定位超出支持范围的声明。`@quajs/quaui/compiler` 提供构建期检查、格式化和可选的 Sass 支持。查看 [布局与绘制](/docs/layout) 和 [媒体与图层效果](/docs/media)。
