---
title: "QuaUI 开发手册"
description: "了解 QuaUI 的核心设计、数据流架构，以及如何选择 Rust 或 TSX 编写跨平台界面。"
image: "/brand/quaui.png"
order: 0
---

QuaUI 适合嵌入已有应用或游戏引擎。你可以用纯 Rust 函数和链式修饰符拼装控件，也可以用 TypeScript JSX（TSX）搭配内联样式对象或 QSS 样式表编写界面。两条路径产出完全一致的 `Surface` 快照，包含节点 ID、逻辑像素边界、绘制样式、无障碍属性、交互意图和媒体请求，直接交给浏览器 DOM、场景图或原生 Rust / wgpu 宿主绘制。

本页对应 `@quajs/quaui` 0.3 和 `main` 分支中的 Rust crate。Rust 端的文件选择器、列表和统一的选项回调尚未发布。升级时，请查看[升级指南](/docs/migration)。

## 数据流与工作方式

应用始终持有状态，渲染宿主负责绘制和瞬态交互：

```text
应用状态 (State)
   │
   ▼  Rust prelude / TSX + QSS
元素树 (Element / QuiNode)
   │
   ▼  compile() / compileQuiTsxProjection()   ← 布局、文字测量、样式解析
界面树 (Surface)
   │
   ▼  DOM / 场景图 / NativePaintHost (wgpu)    ← 绘制、裁剪、命中测试、焦点与滚动
用户交互 ──▶ 意图 (Intent) ──▶ 应用更新 State ──▶ 提交下一棵 Surface
```

应用根据当前状态声明元素树，调用 `compile()`（Rust）或 `compileQuiTsxProjection()`（TSX）同步算出逻辑像素坐标，再将 `Surface` 交给渲染宿主。宿主按统一的层叠顺序绘制节点，并维护焦点、光标、输入法组字、滚动位置、图片租约与音视频播放器。用户点击、输入、按键或滚动时，宿主回传结构化的 `Intent`（动作名与事件元数据）；应用在状态确实发生变化时才重新编译下一棵 `Surface`，悬停、聚焦或滚动可直接复用现有树重绘。

## 选择 Rust 还是 TSX

两种写法共享同一套布局引擎规则、控件语义和输入模型，跨语言测试要求两者编译出逐字段一致的 `Surface`。选择哪一边通常只取决于你的项目环境：

| 维度 | 纯 Rust（`quaui` crate） | TSX + QSS（`@quajs/quaui`） |
| --- | --- | --- |
| 运行依赖 | 仅 Rust 工具链，无需 JS 运行时或 JSON 序列化 | Node.js、浏览器或嵌入式 JS 运行时 |
| 写法风格 | GPUI / Tailwind 风格链式修饰符，`.class(&style)` 复用样式 | JSX 组件、`UiStyle` 内联对象与 QSS / SCSS 样式表 |
| 事件回调 | `.on_click_with(&mut actions, closure)` 或命名动作 | 命名动作字符串、`action(name, params)` 配合 `actions` / `onIntent` |
| 布局引擎 | Taffy | 与 Taffy 逐像素对齐的 TypeScript 布局引擎 |
| 适用场景 | 原生桌面与游戏引擎（wgpu）、无 JS 的 Rust 应用 | Web 前端、脚本化界面、需要热更新或前端团队协作的 UI |

想先看实际效果，可以在首页切换并点击同一个按钮的 Rust 与 TSX 编译结果：[打开在线示例](/)。

## 手册导读

| 章节 | 内容 |
| --- | --- |
| [纯 Rust 入门](/docs/rust) | 引入 `quaui` crate、使用 `prelude` 排布控件、组合 `Class`、绑定本地闭包或命名动作、定制表单与字体测量 |
| [TSX 与 QSS 入门](/docs/tsx) | 配置 JSX 运行时、编写 `UiStyle` 与共享 QSS 样式表、挂载 DOM 后端并接入浏览器字体测量 |
| [布局与绘制](/docs/layout) | 盒模型、容器布局模式、内容自适应尺寸、三种定位、变换、层叠上下文与 QSS 支持边界 |
| [媒体与图层效果](/docs/media) | 图片、音视频声明与包来源校验，以及通过 WGSL 为子树编写后处理效果 |
| [宿主接入](/docs/hosts) | 接入浏览器 DOM、自定义场景图或原生 Rust `NativePaintHost`（含 `PreparedSurface` 视口剔除） |
| [布局与滚动状态](/docs/layout-state) | 在绘制前同步查询节点边界、滚动范围、命中节点与布局差异，并实现虚拟列表 |
| [Rust 与 TSX 对照](/docs/reference) | 两种语言的构造方法、布局修饰符、样式属性与事件绑定速查表 |
| [API 参考](/docs/api) | 覆盖 [Rust API](/docs/api/rust)、[TSX API](/docs/api/tsx)、[QSS 属性](/docs/api/qss) 与 [界面树契约](/docs/api/surface-contract) |

仓库中的 [examples/todo](https://github.com/QuaDevTeam/QuaUI/tree/main/examples/todo) 使用同一套布局分别用 TSX（浏览器 DOM）和 Rust（原生 wgpu 窗口）实现了一遍，涵盖单行输入、复选框切换、筛选、滚动列表与持久化，测试套件会通过同一段录制操作检验两者是否产出相同的界面树。
