---
title: "Layout and paint"
description: "Size and position boxes in logical pixels and use a consistent stacking order for drawing and picking."
image: "/brand/quaui.png"
order: 3
---

## Sizes and positions

`size(160, 48)` and QSS `width: 160px; height: 48px` describe the content box by default. Eight pixels of padding on all sides produce a 176 × 64 outer box. Use `border_box()` or `box-sizing: border-box` to include padding and borders in the specified size. The resolved `bounds` delivered to the host describe the border box.

`row` and `column` lay children out in order. `gap` separates adjacent items. This toolbar keys each button by its action name, producing IDs such as `Button:save`, so each name supplied by its caller must be unique.

```rust
use quaui::prelude::*;

fn toolbar(names: &[&str]) -> Result<Surface, LayoutError> {
    row()
        .size(320, 64)
        .border_box()
        .p(8)
        .gap(6)
        .children(names.iter().map(|&name| {
            button(name).key(name).size(72, 36).on_click(name)
        }))
        .compile()
}
```

`absolute()` with `top`, `right`, `bottom`, `left` or `inset` positions the element against the containing padding box. `w_full`, `w(relative(0.5))`, `mx(auto())`, `flex_1` and `grid_cols(3)` cover common flexible layouts. For other Taffy styles, such as named grid tracks, edit `Element.layout` using types from `quaui::author::taffy`. The backend maps logical coordinates onto the screen.

## Content size

An element without a width or height sizes to its content. Text, buttons and labels are measured, and containers add up their children. Flex items stretch on the cross axis unless an alignment is set, and shrink no narrower than their content, so a long word never overlaps its neighbour. A `Box`, `Panel` or `Scroll` stacks its children as CSS blocks, a `Stack` overlays them, and a `Grid` places them in equal tracks. Rust and TSX resolve all of these identically, including wrapping rows, percentages and min and max sizes.

## Positioning

`left` and `top` on an element without a position move it after layout, as CSS `position: relative` does, and its siblings stay put. `position: absolute` places it in the parent's padding box. `position: fixed` places it at stage coordinates and takes it out of flow; in Rust, `.fixed()` or `.at(x, y)`, and in TSX the `x` / `y` props are shorthand for it. A game HUD or dialog written in stage coordinates uses `position: fixed`. The [Rust and TSX reference](/docs/en/reference) lists every equivalent pair.

## Visibility and stacking

A hidden node can keep its place in a layout. To remove it from flow, use QSS `display: none` or `.hidden()` in Rust. `.invisible()` skips paint but keeps the space.

`z_index(0)` explicitly establishes a stacking context. A neutral parent lets descendants participate in its surrounding context. Negative descendants paint above their context's background. Use the same paint ranks for input picking, so the topmost interactive element receives the click.

## QSS coverage

QuaUI implements a subset of CSS by property and value. Check rules with `analyzeQssSource` and verify layout and painting on your target backend. Consult the [QSS registry](https://github.com/QuaDevTeam/QuaUI/blob/main/src/compiler/registry/qss.ts) and [acceptance cases](https://github.com/QuaDevTeam/QuaUI/blob/main/test/qss-acceptance.test.ts) for supported and rejected declarations.
