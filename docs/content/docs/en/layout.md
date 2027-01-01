---
title: "Layout and paint"
description: "Understand QuaUI's CSS box model, container layout modes, positioning, transforms, stacking contexts, and paint features across backends."
image: "/brand/quaui.png"
order: 3
---

QuaUI models layout and painting after Chromium's implementation of W3C CSS. Rust runs layout through Taffy and TSX uses a matching TypeScript engine; both produce identical logical boxes, line wrapping, percentages, clipping, and paint ranks, verified continuously by Chromium comparison tests.

## Box model and logical pixels

All sizes and coordinates in QuaUI are logical pixels. Backends scale logical coordinates to physical device pixels at paint time.

By default, elements use CSS `content-box`: `size(160, 48)` or `width: 160px; height: 48px` sets the content box, so adding `8px` padding and a `1px` border on each side results in a `178 × 66` border box. Calling Rust `.border_box()` or setting `boxSizing: 'border-box'` includes padding and borders inside the declared dimensions.

Each compiled node exposes three rectangles: `node.bounds` is the painted border box in stage coordinates; `node.padding_box()` insets borders to define the child clip rect and the containing block for `position: absolute` descendants; and `node.content_box()` insets padding for text layout and checkbox, radio, and progress indicators.

A scaled node lays out its content before `scale`, from the top-left corner of `bounds`. Its `padding_box()`, `content_box()` and descendants' `bounds` are in those unscaled units, so they match stage pixels only where no enclosing node is scaled. `surface.client_rect(id)` and the hit tests return and accept stage coordinates.

## Container layout modes

| Container (Rust / TSX) | Default layout behavior | Common use |
| --- | --- | --- |
| `row()` / `<Row>` | `display: flex; flex-direction: row` | Toolbars, form rows, horizontal nav bars |
| `column()` / `<Column>` | `display: flex; flex-direction: column` | Vertical menus, card bodies, lists |
| `grid()` / `<Grid>` | `display: grid` (equal or custom tracks) | Icon grids, inspector panels, card grids |
| `stack()` / `<Stack>` | Overlays in-flow children in cell `(1, 1)` | Badges, image overlays, layered cards |
| `div()` / `<Box>`, `panel()` / `<Panel>`, `safe_area()` / `<SafeArea>`, `layer()` / `<Layer>` | CSS block flow (vertical stacking, collapsing vertical margins) | General blocks, panels, safe areas, grouping |
| `scroll()` / `<Scroll>` | CSS block flow, clips to padding box, applies host scroll offsets | Scrollable lists, logs, long content |
| `spacer()` / `<Spacer>`, `divider()` / `<Divider>` | Unpainted spacing and visual rule | Flexible spacers (`flex_1()`) and separators |

### Flexbox example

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

`flex_1()` expands to `flex: 1 1 0%`, `flex_auto()` to `flex: 1 1 auto`, `flex_none()` to `flex: 0 0 auto`, and `flex_shrink_0()` prevents shrinking on overflow. `.flex_wrap()` or `flexWrap: 'wrap'` wraps children onto additional lines, and flex items without an explicit cross-axis size stretch to fill their line by default. For Taffy capabilities not exposed on `Element` (such as named grid lines), modify `Element.layout` using types from `quaui::author::taffy`.

### Grid example

```tsx
<Grid columns={3} gap={12} style={{ width: 324, padding: 12, boxSizing: 'border-box' }}>
  <Box style={{ height: 64, backgroundColor: '#f3e7ec' }} />
  <Box style={{ height: 64, backgroundColor: '#e9d2db' }} />
  <Box style={{ height: 64, backgroundColor: '#dfbcca' }} />
</Grid>
```

In Rust, `grid().grid_cols(3).gap(12).w(324).border_box().p(12)` produces the exact same boxes.

## Intrinsic content sizing

When `width` or `height` is omitted, QuaUI resolves box dimensions from content following CSS rules:

- `Text`, `Button`, and `Label` nodes are measured at compile time. Inside a `Row`, flex items shrink no narrower than their longest unbreakable word so text does not overlap adjacent siblings.
- A `Text` with [spans](/docs/en/tsx#mixed-styles-and-links-in-text) wraps as one paragraph. The edge of a span is not a place to break, and a line is as tall as its largest part needs.
- `Image`, `TextField`, `TextArea`, `Checkbox`, `Radio`, `Progress`, and `RichText` have no intrinsic content size; give them explicit dimensions or let a parent stretch them.
- Unsized `Row`, `Column`, and `Box` containers expand to wrap their children.
- Under `compile()` (no viewport), the root shrinks to fit its content on any axis without a pixel size. Under `compile_in(w, h)` or `{ viewport: { width, height } }`, an unsized, non-absolute root fills the stage width minus horizontal margins, and percentages resolve against the stage dimensions.

## Positioning and transforms

Three CSS positioning modes are supported: `relative` (default) participates in normal flow and shifts visually by `left`/`top` without moving siblings; `absolute` takes the element out of flow and positions it via `top`, `right`, `bottom`, `left`, or `inset` against its parent's padding box; and `fixed` (Rust `.at(x, y)` or TSX `x` / `y` props) places the element directly at stage coordinates for HUDs, dialogs, and drag previews.

Transforms support `translate(x, y)`, `scale(s)`, `scale_xy(x, y)`, `origin(x, y)` (normalized fractions `0.0..=1.0`, defaulting to `(0.5, 0.5)`), and `rotate(deg)`. Transforms run after layout and displace the painted `bounds` and descendants without shifting siblings. `scale` magnifies the whole node: borders, corner radii, shadows, text, images and descendants. Text wraps as it would without `scale`. Both `scale` and `rotate` are about the `origin`. `translate`, `rotate` and `scale` apply in that order, then the functions of `transform`, each along the axes the ones before it left: CSS `transform: rotate(90deg) translate(10px)`, or `.transform(|t| t.rotate(90).translate(10, 0))`, moves the box down. The list is combined when the surface is compiled, so it costs nothing per frame. A transition moves straight between the two results, where CSS animates each function. Rotating by other than a right angle after an unequal scale would skew the box, which QuaUI paints without the skew; QSS warns about it. Rotation turns descendants too, and hit tests and pointer positions follow it. A pseudo-state override such as `:hover { scale: 1.05 }` inherits any `translate` or `origin` declared on the base element.

## Visibility, clipping, and stacking contexts

`.hidden()` / `display: 'none'` removes a node from layout and skips painting and hit testing. `.invisible()` / `show={false}` / `visibility: 'hidden'` keeps the node's layout space while skipping paint and hit testing for the subtree. `opacity: 0` keeps both layout and hit testing while painting fully transparent.

Nodes with `overflow: hidden` or `clip` (Rust `.overflow_hidden()`), along with every `Scroll` and `SafeArea` container, clip descendants to their padding box.

All backends share the same CSS stacking order (`PaintOrder` / `nativeUiPaintOrder`), and pointer hit testing walks the reverse of that paint order. A node creates a new stacking context when any of the following applies:

- Explicit `z-index: 0` (`.z_index(0)` sets `stacking_context = true`) or any nonzero `z_index`
- Node kind is `Layer`
- Effective opacity is below `1.0` (`node.opacity * style.opacity < 1.0`)
- Has `filter`, `backdrop-filter`, or any transform
- Has one or more WGSL layer `shaders`

Neutral ancestors that do not create a stacking context never trap stacked descendants; those descendants participate directly in the enclosing stacking context. A stacking context paints its own background and borders first, then `z_index < 0` descendants, `z_index == 0` participants in document order, and finally `z_index > 0` descendants.

## Visual features and QSS coverage

Both Rust and TSX support uniform and per-side borders (`solid`, `dashed`, `none`, per-corner radii, and nine-slice `border-image-*`), solid, image, and 2–8 stop `linear-gradient`/`radial-gradient` backgrounds, single outer or `inset` `box-shadow` and blurred `text-shadow`, CSS filters and `backdrop-filter: blur(Npx)`, state `transition` rules, and `@keyframes` animations.

See the [QSS Style & Property Reference](/docs/en/api/qss) for every supported property and state rule, the [Rust and TSX reference](/docs/en/reference) for side-by-side equivalents, and the source definitions in [src/compiler/registry/qss.ts](https://github.com/QuaDevTeam/QuaUI/blob/main/src/compiler/registry/qss.ts) and [test/qss-acceptance.test.ts](https://github.com/QuaDevTeam/QuaUI/blob/main/test/qss-acceptance.test.ts).
