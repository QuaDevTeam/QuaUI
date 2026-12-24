---
title: "API 参考"
navTitle: "API 参考"
description: "QuaUI 公开接口手册：Rust quaui crate、TypeScript/TSX 子路径导出、QSS 属性表与跨语言界面树契约。"
image: "/brand/quaui.png"
order: 8
---

本手册列出 Rust `quaui` crate 与 npm `@quajs/quaui` 包的公开类型、方法签名、默认行为以及跨后端契约。

```rust
use quaui::prelude::*;
```

```tsx
import { Column, Button, action, type UiStyle } from '@quajs/quaui'
import { compileQuiTsxProjection } from '@quajs/quaui/runtime'
```

## 参考章节

| 页面 | 内容 |
| --- | --- |
| [Rust API](/docs/api/rust) | `quaui::prelude`、`author` 构造方法、`Element` / `Styled` / `Transformable`、意图、查询、文字测量与原生渲染 |
| [TypeScript / TSX API](/docs/api/tsx) | `@quajs/quaui` 组件、动作辅助函数、`/runtime`、`/compiler`、`/web`、`/scene` 与 `/asset-references` |
| [QSS 属性](/docs/api/qss) | 选择器、伪类、支持属性总表、内联 `UiStyle` 键名与 SCSS 编译 |
| [界面树与事件契约](/docs/api/surface-contract) | 共享 `Surface` 字段、控件描述符、事件元数据键名、包来源与 WGSL 绑定 |
| [Rust 与 TSX 对照](/docs/reference) | 两种语言的构造器、布局修饰符、样式属性与事件绑定逐项速查 |

## Rust 模块

| 模块 / Feature | 导出内容 |
| --- | --- |
| `quaui::prelude` | 常用构造方法、`Element`、`Styled`、`Transformable`、`Class`、`Color`、长度单位、`Actions`、`Surface`、`Event`、`Intent`、`TextMeasure` |
| `quaui::author` | 底层元素构建接口，同时重导出 `taffy` 与 `LayoutError` |
| `quaui::text` | `TextMeasure` trait、默认估算器 `EstimatedText` / `estimate` 与排版常量 |
| `quaui::query` | `ScrollMetrics`、`ScrollAlign`、`LayoutChange`、`LayoutChangeKind` 及 `Surface` 查询方法 |
| `quaui::renderer` | `NativePaintHost`、`PaintNode`、`Offset`、`paint_surface`、`PreparedSurface`、`Ink`、`default_ink` |
| `quaui::paint` | 表单标记几何 `indicator` / `Indicator` 与样式数值解析器 `resolve_*` |
| `quaui::controls` | 输入对滑块、下拉框与文本框的作用，供自绘宿主使用（`RangeDrag`、`SelectPopup`） |
| `quaui::pointer` | 双击、右键菜单、滚轮与拖动，供自绘宿主使用（`Pointer`） |
| `quaui::stacking` | 层叠绘制顺序与区间 `PaintOrder`、`PaintSpan` |
| `quaui::shader_pipeline` | `ShaderKind` 与异步 `compile`（需启用 `wgpu` feature） |

## TypeScript 包入口

| 入口路径 | 运行环境 | 导出内容 |
| --- | --- | --- |
| `@quajs/quaui` | 任意 TS / JS | 27 个 UI 组件、`Fragment`、`action` / `makeIntent` / `ui` / `isQuiIntent` 与 Props / `UiStyle` 类型 |
| `@quajs/quaui/jsx-runtime` | 编译器自动导入 | 通过 `tsconfig.json` 的 `"jsxImportSource": "@quajs/quaui"` 自动解析（含 `jsx-dev-runtime`） |
| `@quajs/quaui/runtime` | 浏览器 / Node / 嵌入式 JS | 无外部依赖的 TSX 编译器、QSS 解析校验、界面树查询、文字估算、表单控件规则与表单标记几何 |
| `@quajs/quaui/compiler` | Node / 构建工具 / IDE | 在 `/runtime` 基础上增加可选 `sass-embedded` 编译、依赖收集与元数据注册表 |
| `@quajs/quaui/web` | 浏览器 | DOM 调和器 `createDomSurface`、跨界面拖动 `createDomPointer` 与浏览器字体测量 `createDomTextMeasure` |
| `@quajs/quaui/scene` | 任意 JS / TS 场景引擎 | 场景图渲染器 `renderSceneSurface`、`paintSceneNode`、`sceneMediaBox` 与宿主接口 |
| `@quajs/quaui/asset-references` | 任意 TS / JS | 资源路径与禁止扩展名校验工具 |
