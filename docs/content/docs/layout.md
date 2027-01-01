---
title: "布局与绘制"
description: "了解 QuaUI 的 CSS 盒模型、容器布局模式、定位、变换、层叠上下文与绘制规则。"
image: "/brand/quaui.png"
order: 3
---

QuaUI 的布局与绘制规则以 Chromium 实现的 W3C CSS 规范为参照。Rust 端使用 Taffy，TSX 端使用等价的 TypeScript 布局引擎，两者的盒模型计算、换行、百分比、裁剪和层叠排序一致，并由仓库中的 Chromium 对照测试持续验证。

## 盒模型与逻辑坐标

QuaUI 中所有尺寸与坐标均使用逻辑像素，渲染宿主在最终绘制时按设备缩放比映射到物理像素。

默认遵循 CSS `content-box`：`size(160, 48)` 或 `width: 160px; height: 48px` 指定内容盒宽高；如果四边各有 `8px` 内边距与 `1px` 边框，解析后的边框盒为 `178 × 66`。调用 Rust `.border_box()` 或设置 `boxSizing: 'border-box'` 后，内边距和边框计入声明尺寸，边框盒保持 `160 × 48`。

每个编译后的节点暴露三个矩形区域：`node.bounds` 是舞台坐标系中实际绘制的边框盒；`node.padding_box()` 扣除边框宽度，用于裁剪溢出子元素及作为绝对定位子元素的包含块；`node.content_box()` 再扣除内边距，用于排版文本和绘制复选框、单选框与进度条标记。

带 `scale` 的节点从 `bounds` 左上角起，按缩放前的尺寸排布内容。它的 `padding_box()`、`content_box()` 以及后代的 `bounds` 都使用缩放前的单位，只有在外层节点均未缩放时才等于舞台像素。`surface.client_rect(id)` 与命中测试始终使用舞台坐标。

## 容器布局模式

| 容器（Rust / TSX） | 默认布局行为 | 常见用途 |
| --- | --- | --- |
| `row()` / `<Row>` | `display: flex; flex-direction: row` | 水平工具栏、表单行、导航栏 |
| `column()` / `<Column>` | `display: flex; flex-direction: column` | 垂直菜单、卡片正文、列表容器 |
| `grid()` / `<Grid>` | `display: grid`（支持等分或自定义轨道） | 图标网格、属性面板、多列卡片 |
| `stack()` / `<Stack>` | 将非绝对定位子元素叠放在 `(1, 1)` 网格单元 | 角标、图文叠加、弹窗层级 |
| `div()` / `<Box>`、`panel()` / `<Panel>`、`safe_area()` / `<SafeArea>`、`layer()` / `<Layer>` | CSS 块级流（纵向排列，相邻垂直外边距折叠） | 通用区块、面板、安全区与逻辑分组 |
| `scroll()` / `<Scroll>` | CSS 块级流，自动裁剪至内边距盒并接收宿主滚动偏移 | 可滚动列表、日志视图、长文本 |
| `spacer()` / `<Spacer>`、`divider()` / `<Divider>` | 无绘制空白占位 / 视觉分割线 | 配合 `flex_1()` 的留白与分割线 |

### 弹性布局示例

```rust
use quaui::prelude::*;

fn toolbar(names: &[&str]) -> Result<Surface, LayoutError> {
    row()
        .size(360, 64)
        .border_box()
        .p(8)
        .gap(6)
        .items_center()
        .children(names.iter().map(|&name| {
            button(name).key(name).size(72, 36).on_click(name)
        }))
        .child(spacer().flex_1())
        .child(button("Help").id("help").size(64, 36).on_click("help"))
        .compile()
}
```

其中 `flex_1()` 等价于 `flex: 1 1 0%`，`flex_auto()` 等价于 `flex: 1 1 auto`，`flex_none()` 等价于 `flex: 0 0 auto`，`flex_shrink_0()` 阻止项目在溢出时收缩；`.flex_wrap()` 或 `flexWrap: 'wrap'` 允许主轴溢出时折行；弹性子项未指定交叉轴尺寸时默认按 `stretch` 拉伸填满所在行或列。需要命名网格线等高级 Taffy 特性时，可直接修改 `Element.layout`（相关类型由 `quaui::author::taffy` 导出）。

### 网格布局示例

```tsx
<Grid columns={3} gap={12} style={{ width: 324, padding: 12, boxSizing: 'border-box' }}>
  <Box style={{ height: 64, backgroundColor: '#f3e7ec' }} />
  <Box style={{ height: 64, backgroundColor: '#e9d2db' }} />
  <Box style={{ height: 64, backgroundColor: '#dfbcca' }} />
</Grid>
```

在 Rust 中使用 `grid().grid_cols(3).gap(12).w(324).border_box().p(12)` 会生成相同坐标。

## 内容自适应尺寸

省略 `width` 或 `height` 时，QuaUI 会按 CSS 规则推导节点尺寸：

- `Text`、`Button` 与 `Label` 在编译期调用文字测量器计算宽度与换行高度；在 `Row` 中收缩时，宽度不会小于最长不可断行单词。
- 含有 [`Span`](/docs/tsx#文本中的混排样式与链接) 的 `Text` 作为一个段落换行。`Span` 的边缘不是断行点，每行高度取决于其中最高的部分。
- `Image`、`TextField`、`TextArea`、`Checkbox`、`Radio`、`Progress` 与 `RichText` 没有固有内容尺寸，需显式设置尺寸或依赖父容器拉伸。
- 未设尺寸的 `Row`、`Column` 与 `Box` 会随子元素自然增长。
- 根元素在 `compile()`（无视口）中沿未设像素尺寸的轴收缩；在 `compile_in(w, h)` 或传入 `viewport` 时，非绝对定位的根节点未设宽度会自动填满舞台宽度（扣除左右外边距），百分比尺寸按舞台宽高解析。

## 定位与变换

QuaUI 支持三种定位模式：`relative`（默认）正常参与流式布局，设置 `left` / `top` 会在布局后平移自身而不影响兄弟元素；`absolute` 脱离文档流，依据 `top`、`right`、`bottom`、`left` 或 `inset` 相对于父元素内边距盒定位；`fixed`（Rust `.at(x, y)` 与 TSX `x` / `y` 属性）脱离文档流并直接按舞台逻辑坐标放置，适合 HUD、弹窗与拖拽预览。

变换支持 `translate(x, y)`、`scale(s)`、`scale_xy(x, y)`、`origin(x, y)`（归一化比例，默认 `(0.5, 0.5)`）以及 `rotate(deg)`。变换在布局结束后修改绘制盒并带动子树移动，不影响兄弟元素排版；`scale` 会整体缩放节点，包括边框、圆角、阴影、文字、图片与后代，文字换行与未缩放时一致；`scale` 与 `rotate` 均以 `origin` 为原点。`translate`、`rotate`、`scale` 依次生效，随后按书写顺序应用 `transform` 中的函数，每个函数都沿用前面函数变换后的坐标轴：CSS `transform: rotate(90deg) translate(10px)` 或 `.transform(|t| t.rotate(90).translate(10, 0))` 会让盒子向下移动。函数列表在编译界面时就已合并，不增加每帧开销。过渡会在两个最终结果之间直线移动，而 CSS 会逐个函数插值。先做不等比缩放、再旋转非直角的角度会让盒子倾斜，QuaUI 绘制时会去掉倾斜，QSS 会给出警告。旋转会带动后代，命中测试与指针坐标随之变化；交互伪态（如 `:hover`）中只覆写部分变换分量时，会自动保留基础态已设置的其余分量。

## 可见性、裁剪与层叠上下文

`.hidden()` / `display: 'none'` 会将节点移出布局且跳过绘制与命中；`.invisible()` / `show={false}` / `visibility: 'hidden'` 保留布局空间但跳过自身及子树的绘制与命中；`opacity: 0` 仍参与布局和命中，仅绘制完全透明。

设置了 `overflow: hidden` / `clip`（或 Rust `.overflow_hidden()`）的节点，以及所有 `Scroll` 和 `SafeArea` 容器，都会把后代裁剪至自身的内边距盒。

所有后端使用统一的 CSS 层叠排序算法（`PaintOrder` / `nativeUiPaintOrder`），并且绘制顺序与指针命中顺序严格相反。当节点满足下列任意条件时，会建立新的层叠上下文：

- 显式声明 `z-index: 0`（Rust `.z_index(0)` 将 `stacking_context` 置为 `true`）或任意非零 `z_index`
- 节点类型为 `Layer`
- 有效不透明度小于 `1.0`（`node.opacity * style.opacity < 1.0`）
- 设置了 `filter`、`backdrop-filter` 或任意变换
- 附加了 WGSL 图层着色器（`shaders` 非空）

未建立层叠上下文的中性父节点不会隔离带 `z_index` 的后代，后代可直接参与外层层叠上下文的排序。层叠上下文自身的背景与边框最先绘制，随后绘制 `z_index < 0` 的后代，再按文档顺序绘制 `z_index == 0` 的参与者，最后绘制 `z_index > 0` 的后代。

## 视觉绘制与 QSS 范围

QuaUI 在两端支持边框（统一或分边宽度与颜色、`solid` / `dashed` / `none`、独立圆角、九宫格 `border-image-*`）、背景（纯色、资源图与多色标 `linear-gradient` / `radial-gradient`）、单层外/内 `box-shadow` 与 `text-shadow`、`filter` / `backdrop-filter: blur(...)` 滤镜、交互状态过渡（`transition`）以及 `@keyframes` 动画。

QSS 支持的属性清单、取值语法与伪态覆写范围见 [QSS 样式与属性参考](/docs/api/qss)，双语写法对照见 [Rust 与 TSX 对照](/docs/reference)，源码定义位于 [src/compiler/registry/qss.ts](https://github.com/QuaDevTeam/QuaUI/blob/main/src/compiler/registry/qss.ts) 与 [test/qss-acceptance.test.ts](https://github.com/QuaDevTeam/QuaUI/blob/main/test/qss-acceptance.test.ts)。
