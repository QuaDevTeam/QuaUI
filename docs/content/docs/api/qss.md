---
title: "QSS 样式与属性参考"
navTitle: "QSS 属性"
description: "QSS 已支持的 CSS 属性清单、取值语法、内联 UiStyle 伪态白名单、选择器规则与 SCSS 构建期编译。"
image: "/brand/quaui.png"
order: 3
---

QSS（Qua Style Sheets）是 QuaUI 实现的 CSS 子集，在 TSX 路径中支持两种书写形式：

1. **内联 `style` 对象**：使用驼峰键名（如 `backgroundColor`、`borderTopLeftRadius`），受 `UiStyle` 类型检查；未写单位的数字直接表示逻辑像素。
2. **外部 QSS / SCSS 样式表**：使用连字符 CSS 语法，经 `analyzeQssSource` 解析和校验。不支持的声明会在 `diagnostics` 列表中报错，具体注册表位于 [src/compiler/registry/qss.ts](https://github.com/QuaDevTeam/QuaUI/blob/main/src/compiler/registry/qss.ts)。

## 选择器与伪类

| 语法 | 示例与行为 |
| --- | --- |
| 组件类型选择器 | `Button`、`Panel`、`Text`、`Checkbox`（区分大小写，与 TSX 组件名一致） |
| 类与 ID 选择器 | `.primary`、`Button.primary`、`#resume` |
| 属性选择器 | `[disabled]`、`[role="tab"]`、`[data-key^="nav-"]`（支持 `=`、`~=`、`\|=`、`^=`、`$=`、`*=` 及 `i` 修饰符） |
| 部件伪元素 | `Slider::part(thumb)`、`Switch::part(track)`、`Select::part(chevron)` |
| 组合选择器 | 后代 `Panel.menu Button.primary` 与直接子代 `Panel > Button` |
| `@` 规则与变量 | `@keyframes`、`@media`、`@supports renderer(wgpu)`、`@tokens` / `@theme`、`--*` 自定义属性与 `var(--name, fallback)` |

### 伪类状态

`nativeQssPseudoStates` 共注册了 11 个伪类：

| 伪类 | 内联 `UiStyle` | 说明 |
| --- | --- | --- |
| `:hover` | 支持 | 指针悬停 |
| `:active` | 支持 | 指针按下 |
| `:focus` | 支持 | 任意方式获得焦点 |
| `:focus-visible` | 支持 | 键盘聚焦等可见焦点指示 |
| `:disabled` | 支持 | 控件处于禁用态（`disabled`） |
| `:checked` | 支持 | `Checkbox` / `Radio` 处于选中态（编译期合入基础绘制样式） |
| `:enabled` / `:indeterminate` / `:selected` / `:open` / `:root` | 仅 QSS 样式表 | 静态状态与根节点选择器 |

与 CSS 一致，按下的节点会保留 `:hover` 样式，除非 `:active` 覆盖；可见焦点同样保留 `:focus` 样式。多个状态同时成立时，优先级依次为 `:active`、`:focus-visible`、`:focus`、`:hover`。

以下属性表中，「伪态覆写」为 **是** 的属性属于 `inlineStateProperties`，可在 `:hover`、`:active`、`:focus`、`:focus-visible`、`:disabled`、`:checked` 中覆写；标记为 `—` 的属性仅作用于基础布局。

## 盒模型、显示与定位

长度属性除 `px` 与百分比外，还支持 `rem`、`em`、视口单位（`vw`、`vh`、`vmin`、`vmax` 及其 `sv*` / `lv*` / `dv*` 变体）、`var(--name, fallback)` 以及 `calc()`、`min()`、`max()`、`clamp()`。

| QSS 属性 | `UiStyle` 键名 | 伪态覆写 | 支持取值与说明 |
| --- | --- | --- | --- |
| `box-sizing` | `boxSizing` | — | `content-box`（默认）、`border-box` |
| `aspect-ratio` | `aspectRatio` | — | `auto`、正数（`1.5`）或比例（`16 / 9`，按 `box-sizing` 推导缺省轴） |
| `width` / `height` | `width` / `height` | — | 非负长度（`160px` / `160`）、百分比（`50%`）、`calc(...)`、`auto` |
| `min-width` / `min-height` | `minWidth` / `minHeight` | — | 非负长度、百分比、`calc(...)`、`auto` |
| `max-width` / `max-height` | `maxWidth` / `maxHeight` | — | 非负长度、百分比、`calc(...)`、`none` |
| `display` | `display` | — | `block`、`flex`、`grid`、`none` |
| `position` | `position` | — | `relative`（默认）、`absolute`、`fixed`、`sticky`（[规则](/docs/tsx#粘性表头与表格)） |
| `inset` | `inset` | — | 1–4 边偏移简写（有符号长度、百分比或 `auto`） |
| `top` / `right` / `bottom` / `left` | `top` / `right` / `bottom` / `left` | — | 有符号长度、百分比、`calc(...)`、`auto` |
| `padding` | `padding` | — | 1–4 边非负长度或百分比简写（百分比相对包含块内联宽度） |
| `padding-top` / `-right` / `-bottom` / `-left` | `paddingTop` 等 | — | 单边非负长度或百分比 |
| `margin` | `margin` | — | 1–4 边有符号长度、百分比或 `auto`（如 `'0 auto'`、`'-8px 0'`） |
| `margin-top` / `-right` / `-bottom` / `-left` | `marginTop` 等 | — | 单边有符号长度、百分比或 `auto` |
| `overflow` | `overflow` | — | `visible`（默认）、`hidden`、`clip`（裁剪至内边距盒） |
| `visibility` | `visibility` | — | `visible`（默认）、`hidden`（保留布局空间，跳过绘制） |
| `z-index` | `zIndex` | — | 整数；显式 `0` 或非零值均建立层叠上下文 |
| `pointer-events` | `pointerEvents` | — | `auto`（默认）、`none`（跳过本节点的指针命中，停用其点击和事件绑定） |
| `cursor` | `cursor` | 是 | `default`、`pointer`、`text`、`grab`、`grabbing`、`col-resize`、`row-resize`、`move`、`not-allowed`；对内部所有内容生效，直到另有 `cursor` |
| `scroll-padding` | `scrollPadding` | — | 1–4 个长度，`Scroll` 把节点滚动到可见处时在边缘空出的距离 |
| `scroll-padding-top` / `-right` / `-bottom` / `-left` | `scrollPaddingTop` / … | — | `scroll-padding` 的单边 |

## 弹性盒与网格布局

| QSS 属性 | `UiStyle` 键名 | 伪态覆写 | 支持取值与说明 |
| --- | --- | --- | --- |
| `gap` / `row-gap` / `column-gap` | `gap` / `rowGap` / `columnGap` | — | Flex 与 Grid 子元素间距 |
| `flex-direction` | `flexDirection` | — | `row`、`column`、`row-reverse`、`column-reverse` |
| `flex-wrap` | `flexWrap` | — | `nowrap`（默认）、`wrap`、`wrap-reverse` |
| `flex` | `flex` | — | 简写：`none`、`auto`、`initial`，或 `<grow> [shrink] [basis]` |
| `flex-grow` / `flex-shrink` | `flexGrow` / `flexShrink` | — | 非负数字（默认 `0` / `1`） |
| `flex-basis` | `flexBasis` | — | `auto`、`0`、非负长度、百分比 |
| `align-items` | `alignItems` | — | `stretch`（默认）、`flex-start` / `start`、`center`、`flex-end` / `end` |
| `align-self` | `alignSelf` | — | `auto`、`stretch`、`flex-start` / `start`、`center`、`flex-end` / `end` |
| `align-content` | `alignContent` | — | `stretch`（默认）、`flex-start` / `start`、`center`、`flex-end` / `end`、`space-between`、`space-around`、`space-evenly` |
| `justify-content` | `justifyContent` | — | `flex-start` / `start`、`center`、`flex-end` / `end`、`space-between`、`space-around`、`space-evenly` |
| `justify-items` | `justifyItems` | — | `stretch`（默认）、`start` / `flex-start`、`center`、`end` / `flex-end` |
| `justify-self` | `justifySelf` | — | `auto`、`stretch`、`start` / `flex-start`、`center`、`end` / `flex-end` |
| `place-items` / `place-content` / `place-self` | `placeItems` / `placeContent` / `placeSelf` | — | 1–2 值对齐简写（`<align> [justify]`） |
| `grid-template-columns` / `grid-template-rows` | `gridTemplateColumns` / `gridTemplateRows` | — | `none`，或轨道列表：`px`、`%`、`calc(...)`、`Nfr`、`auto`、`min-content`、`max-content`、`minmax(min, max)`、`repeat(N, ...)` |
| `grid-auto-columns` / `grid-auto-rows` | `gridAutoColumns` / `gridAutoRows` | — | 隐式轨道尺寸（单个轨道定义，默认 `auto`） |
| `grid-auto-flow` | `gridAutoFlow` | — | `row`（默认）、`column`、`row dense` / `dense`、`column dense` |
| `grid-column` / `grid-row` | `gridColumn` / `gridRow` | — | `auto`、正负线号（`1`、`-1`）、`span N` 或 `<start> / <end>` |
| `grid-column-start` / `-end`、`grid-row-start` / `-end` | `gridColumnStart` 等 | — | 单端网格线定位（`auto`、非零整数或 `span N`） |

## 背景、颜色与媒体适配

颜色支持 CSS Color 4/5：十六进制（`#rgb`、`#rgba`、`#rrggbb`、`#rrggbbaa`）、逗号或空格斜杠语法 `rgb()` / `rgba()`、`hsl()` / `hsla()`、`hwb()`、`oklab()`、`oklch()`、`color-mix(in srgb|srgb-linear|hsl|oklab|oklch, ...)`、148 个标准 CSS 命名色、`transparent` 与 `currentColor`。

| QSS 属性 | `UiStyle` 键名 | 伪态覆写 | 支持取值与说明 |
| --- | --- | --- | --- |
| `background` | `background` | 是 | 背景简写：组合颜色、图片/渐变、`position / size` 与 `repeat`，或 `none` |
| `background-color` | `backgroundColor` | 是 | 任意受支持的 CSS 颜色 |
| `background-image` | `backgroundImage` | 是 | `none`、`asset("path")`、`asset("path", "images")`、`linear-gradient(...)`、`radial-gradient(...)`（2–8 色标） |
| `background-size` | `backgroundSize` | 是 | `cover`、`contain`、`fill`、`none`、`scale-down`；与 CSS 一致，默认使用图片原始尺寸 |
| `background-position` | `backgroundPosition` | 是 | 关键字（`center`、`left top`、`right bottom`）或百分比（`50% 50%`），默认 `0% 0%` |
| `background-repeat` | `backgroundRepeat` | 是 | `repeat`（默认）、`no-repeat`、`repeat-x`、`repeat-y` |
| `color` | `color` | 是 | 文字前景色与复选框/单选框/进度条标记颜色 |
| `opacity` | `opacity` | 是 | `0` ~ `1`；`< 1` 建立层叠上下文 |
| `object-fit` | `objectFit` | 是 | `cover`、`contain`、`fill`、`none`、`scale-down`（用于 `Image` / `Video`） |
| `object-position` | `objectPosition` | 是 | 同 `background-position` |

## 边框与圆角

| QSS 属性 | `UiStyle` 键名 | 伪态覆写 | 支持取值与说明 |
| --- | --- | --- | --- |
| `border` | `border` | — | 统一边框简写：`[width] [style] [color]` 或 `'none'`。省略颜色时使用文字颜色 |
| `border-top` / `-right` / `-bottom` / `-left` | `borderTop` 等 | — | 单边边框简写：`[width] [style] [color]` |
| `border-style` | `borderStyle` | — | `solid`、`dashed`、`none`（`none` 抑制边框宽度与绘制） |
| `border-width` | `borderWidth` | — | 1–4 边逻辑像素宽度简写 |
| `border-top-width` / `-right-` / `-bottom-` / `-left-` | `borderTopWidth` 等 | — | 单边逻辑像素宽度 |
| `border-color` | `borderColor` | 是 | 1–4 边边框颜色简写 |
| `border-top-color` / `-right-` / `-bottom-` / `-left-` | `borderTopColor` 等 | 是 | 单边边框颜色 |
| `border-radius` | `borderRadius` | 是 | 1–4 角圆角半径简写 |
| `border-top-left-radius` / `-top-right-` / `-bottom-right-` / `-bottom-left-` | `borderTopLeftRadius` 等 | 是 | 单角逻辑像素圆角 |
| `border-image` | `borderImage` | — | 九宫格简写：`<source> <slice> [/ <width>] [repeat]` 或 `none` |
| `border-image-source` | `borderImageSource` | — | `asset("path")` 九宫格源图 |
| `border-image-slice` | `borderImageSlice` | — | 1–4 个切分边距，末尾可选 `fill`（如 `4 4 4 4 fill`） |
| `border-image-width` | `borderImageWidth` | — | 1–4 个绘制边宽，省略时取 `slice` |
| `border-image-repeat` | `borderImageRepeat` | — | `stretch`（默认）、`repeat` |

## 文字排版

| QSS 属性 | `UiStyle` 键名 | 伪态覆写 | 支持取值与说明 |
| --- | --- | --- | --- |
| `font-family` | `fontFamily` | 是 | 单个字体名或逗号分隔回退列表（如 `'"Nunito Variable", Arial'`） |
| `font-size` | `fontSize` | 是 | 长度值，默认 `24px` |
| `font-weight` | `fontWeight` | 是 | `normal`、`bold` 或 `1`–`1000` 数值 |
| `font-style` | `fontStyle` | 是 | `normal`、`italic` |
| `line-height` | `lineHeight` | 是 | `normal`（`1.2` 倍率）、无单位倍率（`'1.4'`）、百分比（`'140%'`）或长度 |
| `letter-spacing` | `letterSpacing` | 是 | `normal`、`0` 或有符号长度（支持负值） |
| `text-align` | `textAlign` | 是 | `left`、`center`、`right`、`justify` |
| `text-decoration` | `textDecoration` | 是 | `none`、`underline`、`line-through` |
| `text-transform` | `textTransform` | 是 | `none`、`uppercase`、`lowercase`、`capitalize` |
| `white-space` | `whiteSpace` | 是 | `normal`、`nowrap`、`pre`、`pre-line`、`pre-wrap` |
| `text-overflow` | `textOverflow` | 是 | `clip`、`ellipsis` |

[`Span`](/docs/tsx#文本中的混排样式与链接) 支持上表从 `font-family` 到 `text-transform` 的属性（`text-align` 除外），以及 `color` 与 `background-color`。它的 `:hover`、`:active`、`:focus` 与 `:focus-visible` 规则只能改变 `color`、`background-color` 与 `text-decoration`。

## 阴影、滤镜、变换与过渡

| QSS 属性 | `UiStyle` 键名 | 伪态覆写 | 支持取值与说明 |
| --- | --- | --- | --- |
| `box-shadow` | `boxShadow` | 是 | `none`，或单层 `[inset] <x> <y> [blur] [spread] <color>` |
| `text-shadow` | `textShadow` | 是 | `none`，或单层 `<x> <y> [blur] <color>` |
| `filter` | `filter` | 是 | `none`，或最多八个 `blur(Npx)`、`brightness`、`saturate`、`contrast`、`grayscale`、`sepia`、`hue-rotate(Ndeg)`、`invert`，按书写顺序依次生效，同一函数可重复 |
| `backdrop-filter` | `backdropFilter` | 是 | `none` 或 `blur(Npx)`（需支持毛玻璃管线的 wgpu 宿主） |
| `transform` | `transform` | 是 | `none`，或由 `translate` / `translateX` / `translateY`（长度或 `%`）、`scale` / `scaleX` / `scaleY`、`rotate` 组成的列表，在 `translate`、`rotate`、`scale` 属性之后按书写顺序生效 |
| `translate` | `translate` | 是 | 独立平移分量，支持长度与百分比（如 `12px 0`、`-50% -50%`） |
| `scale` | `scale` | 是 | 独立缩放分量（如 `1.05` 或 `1.05 0.95`），文字与后代一同缩放 |
| `rotate` | `rotate` | 是 | 独立旋转角（`deg`、`rad`、`grad`、`turn`、`0` 或 `none`），后代一同旋转 |
| `transform-origin` | `transformOrigin` | 是 | `scale` 与 `rotate` 的关键字或百分比原点，默认 `50% 50%` |
| `transition` | `transition` | — | `none`，或逗号分隔 `<property> <duration> [easing] [delay]`。延迟为负时从中途开始 |
| `transition-property` / `-duration` / `-timing-function` / `-delay` | `transitionProperty` 等 | — | 逗号分隔列表，按 CSS 规则循环对齐至 `transition-property` 长度 |

`transition` 可指定 `all`、`backdrop-filter`、`background-color`、`background-position`、`border-color`、`border-radius`、`box-shadow`、`color`、`filter`、`letter-spacing`、`object-position`、`opacity`、`rotate`、`scale`、`text-shadow`、`transform`、`transform-origin` 与 `translate`。`all` 还会插值边框宽度、`padding`、`font-size`、`line-height` 以及盒子尺寸。同一属性出现多次时以最后一项为准，因此 `all 200ms, opacity 0s` 会过渡除透明度外的所有属性。过渡只从基础样式读取，写在伪态中的 `transition` 不生效。

缓动函数支持 `linear`、`ease`、`ease-in`、`ease-out`、`ease-in-out`、`cubic-bezier(x1, y1, x2, y2)`（`x1, x2 ∈ [0, 1]`）、`step-start`、`step-end` 与 `steps(n, <position>)`。`position` 可为 `end`（默认）、`start`、`jump-none` 或 `jump-both`。不支持 CSS 的 `linear(...)`。

## 动画

`animation` 在元素出现时就开始播放 `@keyframes`，不需要状态变化：

```css
@keyframes pulse {
  from { opacity: 1; }
  50% { opacity: 0.4; scale: 1.1; animation-timing-function: ease-in; }
  to { opacity: 1; }
}

.badge { animation: pulse 1.2s ease-out infinite; }
.badge:hover { animation-play-state: paused; }
```

内联样式也可以直接写关键帧，只对该元素有效：

```tsx
<Text style={{
  '@keyframes pulse': { '50%': { opacity: 0.4, scale: 1.1 } },
  animation: 'pulse 1.2s ease-out infinite',
  ':hover': { animationPlayState: 'paused' },
}}>Live</Text>
```

| QSS 属性 | `UiStyle` 键名 | 伪态覆写 | 支持取值与说明 |
| --- | --- | --- | --- |
| `animation` | `animation` | 是 | `none`，或逗号分隔 `<name> <duration> [easing] [delay] [count] [direction] [fill mode] [play state]`，顺序不限，第一个时间为时长 |
| `animation-name` | `animationName` | 是 | `none`，或 `@keyframes` 的名称。多个动画设置同一属性时，靠后的生效 |
| `animation-duration` | `animationDuration` | 是 | 单次播放的时长，单位为 `ms` 或 `s` |
| `animation-timing-function` | `animationTimingFunction` | 是 | 相邻关键帧之间的缓动，关键帧可单独设置 |
| `animation-delay` | `animationDelay` | 是 | 开始前的等待时间。为负时从中途开始 |
| `animation-iteration-count` | `animationIterationCount` | 是 | 播放次数，可为小数，或 `infinite` |
| `animation-direction` | `animationDirection` | 是 | `normal`、`reverse`、`alternate`、`alternate-reverse` |
| `animation-fill-mode` | `animationFillMode` | 是 | `none`、`forwards`、`backwards`、`both` |
| `animation-play-state` | `animationPlayState` | 是 | `running`、`paused` |

关键帧使用 `from`、`to` 或百分比，可设置以下属性：

- `background-color`，或只含颜色的 `background`
- `color`、`opacity`、`letter-spacing`
- `border-color` 与 `border-radius`，包括单边和单角
- `box-shadow`、`text-shadow`、`filter`、`backdrop-filter`
- `background-position`、`object-position`
- `transform`、`translate`、`scale`、`rotate`、`transform-origin`
- `animation-timing-function`

播放时不会逐帧重新布局，因此关键帧中的 `width`、`padding` 等其他属性会产生 `QSS_UNSUPPORTED_PROPERTY` 诊断。省略 `from` 或 `to` 时，动画以元素原本的样子开始或结束。

盒子在两个关键帧之间沿直线移动。如果 `transform` 先旋转或缩放再平移，且旋转或缩放在关键帧之间变化，CSS 的轨迹是曲线，编译器会给出 `QSS_APPROXIMATE_VALUE` 警告。可把 `translate` 写在最前，或改为旋转父元素。

其他样式或动画自身的时间参数变化时，动画会接着播放。名称从列表中移除后再加回，动画才会重新开始。正在播放的动画所设置的属性不会触发过渡。

## 保留诊断属性

以下属性已登记在注册表中用于提示与向前兼容，当前未启用原生绘制（`nativeWgpu: false`），使用时会产生诊断信息：

| 属性 | 状态 |
| --- | --- |
| `clip-path` | 规划中（P2） |
| `text-wrap` | 规划中（P2） |

## SCSS 构建期编译

需要使用 SCSS 变量、嵌套规则、Mixin 或 `@use` 时，安装可选对等依赖 `sass-embedded` 并调用 `@quajs/quaui/compiler` 的 `compileQssScss`：

```ts
import { compileQssScss } from '@quajs/quaui/compiler'

const { qss, diagnostics } = await compileQssScss(`
  $accent: #a34161;
  Button.primary {
    background-color: $accent;
    &:hover { background-color: #85344f; }
  }
`, { url: import.meta.url })
```

`compileQssScss` 会先运行 `sass-embedded` 生成平面 CSS，再自动调用 `analyzeQssSource` 检查每条声明是否落在 QSS 子集内。
