---
title: "QSS Style & Property Reference"
navTitle: "QSS Properties"
description: "Supported QSS CSS properties, accepted value syntax, inline UiStyle state overrides, selectors, and build-time SCSS compilation."
image: "/brand/quaui.png"
order: 3
---

QSS (Qua Style Sheets) is QuaUI's supported subset of W3C CSS. In TSX, it can be authored either as typed inline `style` objects (`UiStyle` camelCase keys, where plain numbers mean logical pixels) or as `.qss` / `.scss` stylesheets validated by `analyzeQssSource`. Unsupported declarations produce diagnostics against the property table in [src/compiler/registry/qss.ts](https://github.com/QuaDevTeam/QuaUI/blob/main/src/compiler/registry/qss.ts).

## Selectors and pseudo-classes

| Syntax | Examples and behavior |
| --- | --- |
| Component type | `Button`, `Panel`, `Text`, `Checkbox` (case-sensitive, matching TSX component names) |
| Class & ID | `.primary`, `Button.primary`, `#resume` |
| Attribute | `[disabled]`, `[role="tab"]`, `[data-key^="nav-"]` (`=`, `~=`, `\|=`, `^=`, `$=`, `*=`, plus optional `i` flag) |
| Shadow parts | `Slider::part(thumb)`, `Switch::part(track)`, `Select::part(chevron)` |
| Combinators | Descendant (`Panel.menu Button.primary`) and direct child (`Panel > Button`) |
| At-rules & variables | `@keyframes`, `@media`, `@supports renderer(wgpu)`, `@tokens` / `@theme`, `--*` custom properties, and `var(--name, fallback)` |

### Pseudo-classes

`nativeQssPseudoStates` registers 11 pseudo-classes:

| Pseudo-class | Inline `UiStyle` | Meaning |
| --- | --- | --- |
| `:hover` | Yes | Pointer over element |
| `:active` | Yes | Pointer pressed |
| `:focus` | Yes | Element has focus from any input |
| `:focus-visible` | Yes | Visible keyboard focus indicator |
| `:disabled` | Yes | Control is disabled (`disabled`) |
| `:checked` | Yes | `Checkbox` / `Radio` is checked (merged statically into base paint at compile time) |
| `:enabled` / `:indeterminate` / `:selected` / `:open` / `:root` | Stylesheets only | Static state and root element selectors |

As in CSS, a pressed node keeps its `:hover` styles unless `:active` overrides them, and visible focus keeps its `:focus` styles. When several states apply, `:active` wins over `:focus-visible`, `:focus` and then `:hover`.

In the property tables below, **State = Yes** indicates membership in `inlineStateProperties` (allowed inside `:hover`, `:active`, `:focus`, `:focus-visible`, `:disabled`, and `:checked`). Properties marked `—` apply to base layout only.

## Box model, display, and positioning

Length properties accept logical `px`, `%`, font-relative units (`rem`, `em`), viewport units (`vw`, `vh`, `vmin`, `vmax`, and `sv*` / `lv*` / `dv*`), `var(--name, fallback)`, and math functions (`calc()`, `min()`, `max()`, `clamp()`).

| QSS property | `UiStyle` key | State | Accepted values & notes |
| --- | --- | --- | --- |
| `box-sizing` | `boxSizing` | — | `content-box` (default), `border-box` |
| `aspect-ratio` | `aspectRatio` | — | `auto`, positive number (`1.5`), or ratio (`16 / 9`, honoring `box-sizing`) |
| `width` / `height` | `width` / `height` | — | Non-negative length (`160px` / `160`), percentage (`50%`), `calc(...)`, `auto` |
| `min-width` / `min-height` | `minWidth` / `minHeight` | — | Non-negative length, percentage, `calc(...)`, `auto` |
| `max-width` / `max-height` | `maxWidth` / `maxHeight` | — | Non-negative length, percentage, `calc(...)`, `none` |
| `display` | `display` | — | `block`, `flex`, `grid`, `none` |
| `position` | `position` | — | `relative` (default), `absolute`, `fixed`, `sticky` ([rules](/docs/en/tsx#sticky-headers-and-tables)) |
| `inset` | `inset` | — | 1–4 edge inset shorthand (signed length, percentage, or `auto`) |
| `top` / `right` / `bottom` / `left` | `top` / `right` / `bottom` / `left` | — | Signed length, percentage, `calc(...)`, `auto` |
| `padding` | `padding` | — | 1–4 edge non-negative length or percentage shorthand (resolved against containing inline width) |
| `padding-top` / `-right` / `-bottom` / `-left` | `paddingTop`, etc. | — | Per-side non-negative length or percentage |
| `margin` | `margin` | — | 1–4 edge signed length, percentage, or `auto` (e.g. `'0 auto'`, `'-8px 0'`) |
| `margin-top` / `-right` / `-bottom` / `-left` | `marginTop`, etc. | — | Per-side signed length, percentage, or `auto` |
| `overflow` | `overflow` | — | `visible` (default), `hidden`, `clip` (clips to padding box) |
| `visibility` | `visibility` | — | `visible` (default), `hidden` (keeps layout space, skips paint) |
| `z-index` | `zIndex` | — | Integer; explicit `0` and nonzero values establish a stacking context |
| `pointer-events` | `pointerEvents` | — | `auto` (default), `none` (skips this node in hit tests and suppresses its activation and event bindings) |
| `cursor` | `cursor` | Yes | `default`, `pointer`, `text`, `grab`, `grabbing`, `col-resize`, `row-resize`, `move`, `not-allowed`. Applies to everything inside, until another `cursor` |
| `scroll-padding` | `scrollPadding` | — | 1–4 lengths that a `Scroll` keeps free at its edges when it brings a node into view |
| `scroll-padding-top` / `-right` / `-bottom` / `-left` | `scrollPaddingTop` / … | — | One edge of `scroll-padding` |

## Flexbox and Grid

| QSS property | `UiStyle` key | State | Accepted values & notes |
| --- | --- | --- | --- |
| `gap` / `row-gap` / `column-gap` | `gap` / `rowGap` / `columnGap` | — | Spacing between Flex items or Grid tracks |
| `flex-direction` | `flexDirection` | — | `row`, `column`, `row-reverse`, `column-reverse` |
| `flex-wrap` | `flexWrap` | — | `nowrap` (default), `wrap`, `wrap-reverse` |
| `flex` | `flex` | — | Shorthand: `none`, `auto`, `initial`, or `<grow> [shrink] [basis]` |
| `flex-grow` / `flex-shrink` | `flexGrow` / `flexShrink` | — | Non-negative numbers (defaults `0` / `1`) |
| `flex-basis` | `flexBasis` | — | `auto`, `0`, non-negative length, percentage |
| `align-items` | `alignItems` | — | `stretch` (default), `flex-start` / `start`, `center`, `flex-end` / `end` |
| `align-self` | `alignSelf` | — | `auto`, `stretch`, `flex-start` / `start`, `center`, `flex-end` / `end` |
| `align-content` | `alignContent` | — | `stretch` (default), `flex-start` / `start`, `center`, `flex-end` / `end`, `space-between`, `space-around`, `space-evenly` |
| `justify-content` | `justifyContent` | — | `flex-start` / `start`, `center`, `flex-end` / `end`, `space-between`, `space-around`, `space-evenly` |
| `justify-items` | `justifyItems` | — | `stretch` (default), `start` / `flex-start`, `center`, `end` / `flex-end` |
| `justify-self` | `justifySelf` | — | `auto`, `stretch`, `start` / `flex-start`, `center`, `end` / `flex-end` |
| `place-items` / `place-content` / `place-self` | `placeItems` / `placeContent` / `placeSelf` | — | 1–2 value shorthands (`<align> [justify]`) |
| `grid-template-columns` / `grid-template-rows` | `gridTemplateColumns` / `gridTemplateRows` | — | `none`, or track list: `px`, `%`, `calc(...)`, `Nfr`, `auto`, `min-content`, `max-content`, `minmax(min, max)`, `repeat(N, ...)` |
| `grid-auto-columns` / `grid-auto-rows` | `gridAutoColumns` / `gridAutoRows` | — | Implicit track sizing (single track definition, defaults to `auto`) |
| `grid-auto-flow` | `gridAutoFlow` | — | `row` (default), `column`, `row dense` / `dense`, `column dense` |
| `grid-column` / `grid-row` | `gridColumn` / `gridRow` | — | `auto`, positive/negative line integers (`1`, `-1`), `span N`, or `<start> / <end>` |
| `grid-column-start` / `-end`, `grid-row-start` / `-end` | `gridColumnStart`, etc. | — | Single grid line placement (`auto`, nonzero integer, or `span N`) |

## Backgrounds, colors, and media fit

Color values follow CSS Color 4/5: hex (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`), comma or space `/` `rgb()` / `rgba()`, `hsl()` / `hsla()`, `hwb()`, `oklab()`, `oklch()`, `color-mix(in srgb|srgb-linear|hsl|oklab|oklch, ...)`, all 148 CSS named colors, `transparent`, and `currentColor`.

| QSS property | `UiStyle` key | State | Accepted values & notes |
| --- | --- | --- | --- |
| `background` | `background` | Yes | Shorthand combining color, image/gradient, `position / size`, and `repeat`, or `none` |
| `background-color` | `backgroundColor` | Yes | Any supported CSS color |
| `background-image` | `backgroundImage` | Yes | `none`, `asset("path")`, `asset("path", "images")`, `linear-gradient(...)`, `radial-gradient(...)` (2–8 stops) |
| `background-size` | `backgroundSize` | Yes | `cover`, `contain`, `fill`, `none`, `scale-down`; defaults to the image's natural size, as in CSS |
| `background-position` | `backgroundPosition` | Yes | Keywords (`center`, `left top`, `right bottom`) or percentages (`50% 50%`); defaults to `0% 0%` |
| `background-repeat` | `backgroundRepeat` | Yes | `repeat` (default), `no-repeat`, `repeat-x`, `repeat-y` |
| `color` | `color` | Yes | Text foreground color; also paints checkbox, radio, and progress indicators |
| `opacity` | `opacity` | Yes | `0`–`1`; values `< 1` establish a stacking context |
| `object-fit` | `objectFit` | Yes | `cover`, `contain`, `fill`, `none`, `scale-down` (for `Image` / `Video`) |
| `object-position` | `objectPosition` | Yes | Same syntax as `background-position` |

## Borders and corner radii

| QSS property | `UiStyle` key | State | Accepted values & notes |
| --- | --- | --- | --- |
| `border` | `border` | — | Uniform shorthand: `[width] [style] [color]` or `'none'`. Without a color it uses the text color |
| `border-top` / `-right` / `-bottom` / `-left` | `borderTop`, etc. | — | Per-side shorthand: `[width] [style] [color]` |
| `border-style` | `borderStyle` | — | `solid`, `dashed`, `none` (`none` suppresses border width and paint) |
| `border-width` | `borderWidth` | — | 1–4 edge logical px shorthand |
| `border-top-width` / `-right-` / `-bottom-` / `-left-` | `borderTopWidth`, etc. | — | Per-side logical px width |
| `border-color` | `borderColor` | Yes | 1–4 edge color shorthand |
| `border-top-color` / `-right-` / `-bottom-` / `-left-` | `borderTopColor`, etc. | Yes | Per-side border color |
| `border-radius` | `borderRadius` | Yes | 1–4 corner radius shorthand |
| `border-top-left-radius` / `-top-right-` / `-bottom-right-` / `-bottom-left-` | `borderTopLeftRadius`, etc. | Yes | Per-corner logical px radius |
| `border-image` | `borderImage` | — | Nine-slice shorthand: `<source> <slice> [/ <width>] [repeat]` or `none` |
| `border-image-source` | `borderImageSource` | — | `asset("path")` nine-slice source image |
| `border-image-slice` | `borderImageSlice` | — | 1–4 slice insets with optional `fill` (e.g. `4 4 4 4 fill`) |
| `border-image-width` | `borderImageWidth` | — | 1–4 draw widths; defaults to `slice` |
| `border-image-repeat` | `borderImageRepeat` | — | `stretch` (default), `repeat` |

## Typography

| QSS property | `UiStyle` key | State | Accepted values & notes |
| --- | --- | --- | --- |
| `font-family` | `fontFamily` | Yes | Single family or comma-separated fallback list (e.g. `'"Nunito Variable", Arial'`) |
| `font-size` | `fontSize` | Yes | Length value; defaults to `24px` |
| `font-weight` | `fontWeight` | Yes | `normal`, `bold`, or numeric `1`–`1000` |
| `font-style` | `fontStyle` | Yes | `normal`, `italic` |
| `line-height` | `lineHeight` | Yes | `normal` (`1.2` multiplier), unitless multiplier (`'1.4'`), percentage (`'140%'`), or length |
| `letter-spacing` | `letterSpacing` | Yes | `normal`, `0`, or signed length (supports negative tracking) |
| `text-align` | `textAlign` | Yes | `left`, `center`, `right`, `justify` |
| `text-decoration` | `textDecoration` | Yes | `none`, `underline`, `line-through` |
| `text-transform` | `textTransform` | Yes | `none`, `uppercase`, `lowercase`, `capitalize` |
| `white-space` | `whiteSpace` | Yes | `normal`, `nowrap`, `pre`, `pre-line`, `pre-wrap` |
| `text-overflow` | `textOverflow` | Yes | `clip`, `ellipsis` |

A [`Span`](/docs/en/tsx#mixed-styles-and-links-in-text) takes the properties above from `font-family` to `text-transform`, except `text-align`, along with `color` and `background-color`. Its `:hover`, `:active`, `:focus` and `:focus-visible` rules can change only `color`, `background-color` and `text-decoration`.

## Shadows, filters, transforms, and transitions

| QSS property | `UiStyle` key | State | Accepted values & notes |
| --- | --- | --- | --- |
| `box-shadow` | `boxShadow` | Yes | `none`, or single `[inset] <x> <y> [blur] [spread] <color>` |
| `text-shadow` | `textShadow` | Yes | `none`, or single `<x> <y> [blur] <color>` |
| `filter` | `filter` | Yes | `none`, or up to eight of `blur(Npx)`, `brightness`, `saturate`, `contrast`, `grayscale`, `sepia`, `hue-rotate(Ndeg)` and `invert`, applied in the order written; a function may repeat |
| `backdrop-filter` | `backdropFilter` | Yes | `none` or `blur(Npx)` (requires wgpu host blur pass natively) |
| `transform` | `transform` | Yes | `none`, or any list of `translate` / `translateX` / `translateY` (length or `%`), `scale` / `scaleX` / `scaleY` and `rotate`, applied in the order written, after the `translate`, `rotate` and `scale` properties |
| `translate` | `translate` | Yes | Standalone translation in length or `%` (e.g. `12px 0`, `-50% -50%`) |
| `scale` | `scale` | Yes | Standalone scale (e.g. `1.05` or `1.05 0.95`); magnifies text and descendants too |
| `rotate` | `rotate` | Yes | Standalone rotation (`deg`, `rad`, `grad`, `turn`, `0`, or `none`); turns descendants too |
| `transform-origin` | `transformOrigin` | Yes | Keyword or percentage origin of `scale` and `rotate`; defaults to `50% 50%` |
| `transition` | `transition` | — | `none`, or comma-separated `<property> <duration> [easing] [delay]`. A negative delay starts part-way |
| `transition-property` / `-duration` / `-timing-function` / `-delay` | `transitionProperty`, etc. | — | Longhand comma-separated lists, cycled to match `transition-property` length |

`transition` accepts `all`, `backdrop-filter`, `background-color`, `background-position`, `border-color`, `border-radius`, `box-shadow`, `color`, `filter`, `letter-spacing`, `object-position`, `opacity`, `rotate`, `scale`, `text-shadow`, `transform`, `transform-origin` and `translate`. `all` also interpolates border widths, `padding`, `font-size`, `line-height` and the size of the box. When a property appears more than once, the last entry applies, so `all 200ms, opacity 0s` animates everything except opacity. Transitions are read from the base style. A `transition` inside a state has no effect.

Timing functions are `linear`, `ease`, `ease-in`, `ease-out`, `ease-in-out`, `cubic-bezier(x1, y1, x2, y2)` with `x1, x2 ∈ [0, 1]`, `step-start`, `step-end` and `steps(n, <position>)`. The position is `end` (default), `start`, `jump-none` or `jump-both`. CSS `linear(...)` is not supported.

## Animations

`animation` plays a `@keyframes` rule as soon as the element appears, without a change of state:

```css
@keyframes pulse {
  from { opacity: 1; }
  50% { opacity: 0.4; scale: 1.1; animation-timing-function: ease-in; }
  to { opacity: 1; }
}

.badge { animation: pulse 1.2s ease-out infinite; }
.badge:hover { animation-play-state: paused; }
```

An inline style can hold the keyframes too. They belong to that element:

```tsx
<Text style={{
  '@keyframes pulse': { '50%': { opacity: 0.4, scale: 1.1 } },
  animation: 'pulse 1.2s ease-out infinite',
  ':hover': { animationPlayState: 'paused' },
}}>Live</Text>
```

| QSS property | `UiStyle` key | State | Accepted values & notes |
| --- | --- | --- | --- |
| `animation` | `animation` | Yes | `none`, or comma-separated `<name> <duration> [easing] [delay] [count] [direction] [fill mode] [play state]` in any order; the first time is the duration |
| `animation-name` | `animationName` | Yes | `none`, or the names of `@keyframes` rules. Later names win where they set the same property |
| `animation-duration` | `animationDuration` | Yes | Length of one iteration in `ms` or `s` |
| `animation-timing-function` | `animationTimingFunction` | Yes | Easing between each pair of keyframes. A keyframe can set its own |
| `animation-delay` | `animationDelay` | Yes | Time before the start. A negative delay starts part-way |
| `animation-iteration-count` | `animationIterationCount` | Yes | A number, which may be a fraction, or `infinite` |
| `animation-direction` | `animationDirection` | Yes | `normal`, `reverse`, `alternate`, `alternate-reverse` |
| `animation-fill-mode` | `animationFillMode` | Yes | `none`, `forwards`, `backwards`, `both` |
| `animation-play-state` | `animationPlayState` | Yes | `running`, `paused` |

Keyframes use `from`, `to` or percentages, and can set these properties:

- `background-color`, or `background` with a color
- `color`, `opacity`, `letter-spacing`
- `border-color` and `border-radius`, including single sides and corners
- `box-shadow`, `text-shadow`, `filter`, `backdrop-filter`
- `background-position`, `object-position`
- `transform`, `translate`, `scale`, `rotate`, `transform-origin`
- `animation-timing-function`

Other properties in a keyframe, such as `width` or `padding`, produce a `QSS_UNSUPPORTED_PROPERTY` diagnostic because a layout is not recomputed on each frame. Without a `from` or `to` keyframe, an animation starts or ends at what the element shows anyway.

A box moves in a straight line between two keyframes. CSS follows a curve when `transform` moves after a rotation or scale that changes between them, and the compiler reports that as the warning `QSS_APPROXIMATE_VALUE`. Put `translate` first or turn a parent instead.

An animation keeps its time when other styles or its own timing change, and starts over after its name leaves the list and returns. Transitions do not start for a property that a running animation sets.

## Reserved diagnostic properties

These properties appear in the registry metadata for diagnostics and forward compatibility, with `nativeWgpu: false`:

| Property | Status |
| --- | --- |
| `clip-path` | Planned (P2) |
| `text-wrap` | Planned (P2) |

## SCSS compilation

To author variables, nested rules, mixins, or `@use` modules, install the optional `sass-embedded` peer dependency and run `compileQssScss` from `@quajs/quaui/compiler`:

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

`compileQssScss` invokes `sass-embedded` to emit flat CSS and passes the result directly through `analyzeQssSource`.
