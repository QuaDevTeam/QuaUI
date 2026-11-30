---
title: "QuaUI 开发手册"
description: "从创作语言选起，了解元素树怎样变成宿主可以绘制和交互的界面。"
image: "/brand/quaui.png"
order: 0
---

QuaUI 适合嵌入已有应用或引擎。你可以用 Rust 函数组织控件，也可以用 TSX 组合组件，在 `style` 中写样式或引入共享 QSS。两条路径都产出带逻辑坐标的界面树，每个节点有稳定的 ID、边界和绘制属性。

## 从一个按钮开始

- [Rust 入门](/docs/rust) 用 `button` 创建控件，用 `column` 和 `child` 排版，再交给原生绘制宿主。只需要 Rust 工具链。
- [TSX 入门](/docs/tsx) 配置 JSX 运行时，编译样式，并把按钮挂到网页中。
- [布局与绘制](/docs/layout) 解释边框盒、绝对定位、层叠以及命中顺序。
- [媒体与图层效果](/docs/media) 介绍图片、音视频的资源标识与 WGSL 图层。
- [宿主接入](/docs/hosts) 涵盖 DOM 的更新与释放、场景图绘制和 Rust 绘制回调。
- [Rust 与 TSX 对照](/docs/reference) 列出每个 Rust 构造方法对应的 TSX 与 QSS 写法。
- [待办示例](https://github.com/QuaDevTeam/QuaUI/tree/main/examples/todo) 是包含文字输入、筛选和滚动列表的完整应用，用两种语言分别编写。Rust 版本运行在原生 wgpu 窗口中。

## 一次点击怎样回到应用

应用根据当前状态创建元素树。QuaUI 计算逻辑像素边界，宿主绘制文字和控件。当读者点击按钮时，宿主收到包含 `event` 和 `action` 的意图。应用处理该操作，再提交下一棵树。比如“继续”按钮可以映射到 `advance`，由阅读器决定翻到哪一页。

[在首页实际点击 Rust 或 TSX 示例](/)。
