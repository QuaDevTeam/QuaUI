# Text field types, numeric sliders and shared control rules

Status: implemented in QuaUI and QuaEngine.

Three gaps kept form screens from working the same way everywhere:

- **Text fields** had no password, number or read-only form.
- **Sliders** only stepped through a list of options, so a volume of 0 to 100 needed 101 of them.
- **Hosts that draw controls** each wrote their own slider, drop-down and text rules. QuaUI's native todo example ignored sliders, switches and selects altogether.

## Authoring

```tsx
<TextField id="pin" type="password" value={pin} maxLength={6} onChange="pin" />
<TextField id="amount" type="number" min={0} max={10} step={0.5} value={amount} onChange="amount" />
<TextField id="serial" readOnly value={serial} />
<Slider id="volume" value={volume} min={0} max={100} step={5} onChange="volume" onCommit="save" />
```

```rust
text_field(pin).id("pin").password().max_length(6).on_change("pin")
text_field(amount).id("amount").number().min(0).max(10).step(0.5).on_change("amount")
text_field(serial).id("serial").read_only(true)
range(volume, 0..=100).id("volume").step(5).on_change("volume").on_commit("save")
```

## Contract

- `textField` gains `type`, `readOnly`, `min`, `max` and `step`. Plain fields are written as before.
- `range` gains `scale: { value, min, max, step }`, `change` and `commit`. A numeric slider has `options: []` and `selectedIndex: 0`. A slider over options is written as before.
- A numeric slider sends a number in `metadata.value`. A number field sends text.

## Decisions

- **A number field's value is text.** `-` and `1.` are valid while typing, and a controlled field that dropped them could not be typed into. `intent.number()` reads the number in Rust.
- **The DOM number field is `<input type="text">`** with `inputmode` and `role="spinbutton"`. `<input type="number">` reports an empty value for partial text, so the application could not hold what the user sees.
- **Typed numbers are not clamped,** as in HTML. The limits apply to the arrow keys.
- **The value under the pointer is its share of the control's width.** Chromium insets a native range by half its thumb, but here the author draws the thumb. The DOM backend maps the pointer itself, so every host agrees.
- **`change` while moving, `commit` at rest.** An application can preview each value and save once.
- **Choosing the current option sends nothing,** as in HTML.
- **A drop-down shows up to eight options,** below the control, or above it when that side has more room.
- **The DOM backend keeps the browser's `<select>`,** so phones show their own picker. Its text starts where the author put the `value` part.

## Shared rules

`src/compiler/shared/controls.ts` and `native/src/controls.rs` hold the same functions. They take the current control and an input, and return the intents to send. Both languages replay `test/fixtures/control-rules.json`, whose expectations are written by hand.

| State | Held by |
| --- | --- |
| Values and text | The application |
| A drag in progress | `RangeDrag` |
| The open list and its highlighted option | `SelectPopup` |
| Caret, selection and composition | The host |

## QuaEngine

- **Saved surfaces and QPKs** contain none of the new fields and do not change.
- **An older native renderer** rejects a numeric slider, because it requires a range to have options. Update the engine before a screen uses one.
- The scene hosts (Cocos, Godot, Unity) and the native renderer replace their own slider, drop-down, switch and text code with the shared rules. Dragging a slider now works in the scene hosts, where only a click moved it. Their thumb follows the values the application projects, while the native renderer also moves it at once.
- **The settings plugin** makes its numeric fields numeric sliders, instead of up to 512 options each. A product that lays out those controls itself reads `scale` in place of `options`.

## Not included

Option groups, disabled options, multiple selection, date and file fields, and text selection with a clipboard in hosts that draw their own text.
