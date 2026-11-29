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
import { Button, makeIntent } from '@quajs/quaui'
import { analyzeQssSource, compileQuiTsxProjection } from '@quajs/quaui/runtime'
import { createDomSurface } from '@quajs/quaui/web'

export function mountButton(stage: HTMLElement, advance: () => void) {
  const qss = analyzeQssSource(
    'Button { width: 152px; height: 48px; border-radius: 12px; background-color: #a34161; color: #ffffff; }'
  )
  const tree = <Button id="next" onClick={makeIntent('ui/intent', 'advance')}>Continue →</Button>
  const dom = createDomSurface({
    container: stage,
    onIntent(intent) {
      if (intent.action === 'advance') advance()
    }
  })
  dom.update(compileQuiTsxProjection(tree, { qss }).root)
  return dom.dispose
}
```

传入一个 `position: relative`、至少 152 × 48 CSS 像素的容器。`advance` 是你的应用函数。应用状态改变时，编译新的元素树并调用 `dom.update`；卸载页面时调用返回的释放函数。

## 样式与工具

`@quajs/quaui/runtime` 提供平台无关的 QSS 解析与布局。可在编译前检查 `qss.diagnostics`，定位超出支持范围的声明。`@quajs/quaui/compiler` 提供构建期检查、格式化和可选的 Sass 支持。查看 [布局与绘制](/docs/layout) 和 [媒体与图层效果](/docs/media)。
