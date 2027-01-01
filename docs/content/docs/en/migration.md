---
title: "Migration guide"
description: "Upgrade component wrappers and rendering hosts from @quajs/quaui 0.2 and Rust quaui 0.1, including selects and file pickers."
image: "/brand/quaui.png"
order: 9
---

This page covers `@quajs/quaui` 0.3.0 and the Rust crates 0.2.0. Existing calls such as `button("Save")`, `<Button>Save</Button>` and choices with individual actions still work. If you maintain component wrappers or a custom renderer, check the changes below before upgrading.

| Package | Starting version | New version |
| --- | --- | --- |
| `@quajs/quaui` | `0.2.0` | `0.3.0` |
| `quaui`, `quaui-desktop`, `quaui-vector` | `0.1.0` | `0.2.0` |
| `quaui-display` | `0.1.1` | Stays at `0.1.1` |

Update the Rust crates you use together. `quaui-desktop` and `quaui-vector` 0.2 need `quaui` 0.2, and types from 0.1 do not match them.

## Choice controls

Use one binding strategy for `Select`, `Switch` and stepped `Slider`. Existing `{ label, intent }` options keep their individual actions. For one callback, supply string labels and `onChange`. Read the requested zero-based index from `metadata.selectedIndex` and update application state. `Switch` takes exactly two options.

`SelectProps`, `SwitchProps` and `OptionSliderProps` are now unions. In wrappers, replace `interface … extends SelectProps` with an intersection type. Narrow each option before reading its label.

```tsx
import { Select, type SelectProps } from '@quajs/quaui'

type SizeSelectProps = SelectProps & { caption: string }

function SizeSelect({ caption, ...props }: SizeSelectProps) {
  return <Select {...props} ariaLabel={caption} />
}

function firstLabel(props: SelectProps) {
  const item = props.options[0]
  return typeof item === 'string' ? item : item?.label
}
```

In Rust, use `select(index, ["S", "L"]).on_change("size")` and `intent.selected_index()`. The `.on_change(...)` modifier replaces every option's action. If you pass tuples such as `("S", "small")`, keep the tuples and omit the shared binding, or switch all options to string labels.

## Content and embedded components

Rust `button` and `label` now accept the same `IntoContent` inputs as `file_picker`, `list_item` and `table_cell`. Pass text, numbers or elements directly. The existing name `IntoCell` remains available. Generic wrappers can accept `IntoContent` or keep the old parameter and convert it before calling the constructor.

```rust
use quaui::prelude::*;

fn save(content: impl IntoContent) -> Element {
    button(content).on_click("save")
}

fn caption(value: impl Into<String>) -> Element {
    let text: String = value.into();
    label(text).for_id("name")
}
```

`defineQuiEmbed` now routes shared props such as `onFocus` and `onDrag` to the host. If your embedded data uses a reserved name, rename the field or pass it explicitly with `<Embed type="chart" props={{ onFocus: "series" }} />`. Custom fields such as `onPeak` still reach the embedded component.

## Custom hosts

1. **Upgrade surface readers first.** Handle `UiSurfaceControlProjection::File` and the TypeScript `kind: 'file'` case. Older Rust hosts fail to deserialize a surface containing this control. Wait until they have upgraded before sending such surfaces. Tools matching every `QuiNodeKind` also need `FilePicker`, `List` and `ListItem`.
2. **Update node construction and hit testing.** Add `pointer_events_none`, `pos_in_set` and `set_size` to Rust struct literals where applicable. Use `..` in patterns. Missing fields in older data default to `false`, `None` and `None` respectively. Use `pointer_target` or `nativeUiPointerTarget` for pointer input so decorative elements let clicks through.
3. **Check select rendering.** A `Select` without children generates `{id}:select-value` and `{id}:select-chevron`. Custom renderers should draw each part once using `control.parts` and remove any duplicate label or arrow. The DOM backend still uses the browser's `<select>`.
4. **Exercise forms and overlays.** Test Tab and Shift+Tab, focus restoration on Escape, password visibility, file selection and cancellation. Enter inserts a line break in a multiline field. Only single-line fields submit on Enter.

The host keeps files and paths. A button can call `pickFiles()` on the web or `FilePickerOptions::pick_files` on desktop with the `file-picker` feature. See [host integration](/docs/en/hosts#file-selection), the [surface contract](/docs/en/api/surface-contract) and the [Rust and TSX reference](/docs/en/reference).

## Animations

These changes come after `@quajs/quaui` 0.3.0 and the Rust crates 0.2.0. Nodes and state styles can list `animations`, and transitions accept `steps(...)` and more properties. Older Rust hosts ignore `animations` but fail to deserialize the new easings and property names, so upgrade them first. Add `animations` to Rust struct literals and handle `Easing::Steps` in exhaustive matches. Hosts that already paint through `Motion` or `SurfaceMotion` play animations without other changes. Transition times are no longer capped at 5 seconds.
