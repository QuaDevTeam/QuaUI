# Focus control, focus events and roles

Status: implemented in QuaUI and in QuaEngine's Web, scene and native renderers.

Dialogs, menus and tables need three things QuaUI lacked:

- **Focus control.** Opening a dialog left focus on its opener, and Tab walked out to the page behind it.
- **Focus events.** An app could not tell when a field gains or loses focus.
- **Roles.** The DOM backend only output `heading` and `button`, and dropped every other authored role.

The design adds a small amount of optional data to the surface contract and one shared focus session, so TSX, Rust and every QuaEngine renderer behave the same way.

## Authoring

```tsx
<Stack id="confirm" modal role="alertdialog" ariaLabel="Delete save?" onKeyDown="confirm-key">
  <Backdrop onDismiss="cancel" />
  <Panel>
    <Text>Delete this save?</Text>
    <Button autoFocus onClick="cancel">Cancel</Button>
    <Button onClick="delete">Delete</Button>
  </Panel>
</Stack>

<TextField id="name" value={name} onChange="rename" onFocus="name-focus" onBlur="name-check" />
```

```rust
stack().id("confirm").modal(true).role("alertdialog").label("Delete save?")
    .on_key_down("confirm-key")
    .child(backdrop().on_click("cancel"))
    .child(panel()
        .child(text("Delete this save?"))
        .child(button("Cancel").auto_focus(true).on_click("cancel"))
        .child(button("Delete").on_click("delete")))
```

| TSX | Rust | Wire | Meaning |
| --- | --- | --- | --- |
| `onFocus`, `onBlur` | `.on_focus(a)`, `.on_blur(a)` | `events.focus`, `events.blur` | This node gained or lost focus |
| `autoFocus` | `.auto_focus(bool)` | `autoFocus: true` | Take focus when the node first appears |
| `modal` | `.modal(bool)` | `modal: true` | Keep focus inside this container while it is shown |
| `role` | `.role(r)` | `role` (exists) | ARIA role, now output by the DOM backend |
| `ariaExpanded`, `ariaSelected`, `ariaLevel` | `.expanded(bool)`, `.selected(bool)`, `.level(n)` | `accessibility.*` | State needed by menus, tabs and headings |

Every field is omitted when unset, so existing surfaces serialize to the same bytes.

## Behaviour

### What can take focus

A node is focusable when it and its ancestors are visible, it is not disabled, and it has an intent, a control, a `keyDown` binding or is a `Scroll`. `Backdrop` and `Progress` are not focusable. Order is document order, as in the DOM. Radios sharing a `name` are one stop: the checked radio, or the first.

### Events

- They fire on the exact node and do not bubble. `focus` carries `focusVisible`.
- Moving focus sends `blur` for the old node, then `focus` for the new one. Lifecycle intents from the same commit go first.
- A hidden node that had focus sends `blur`. A removed or disabled node does not; use `onUnmount` for removal.
- Losing and regaining the window sends nothing and keeps the focused node.
- `focusVisible` is true after keyboard or gamepad input and false after a pointer press. Text fields always report true, as in Chromium. Focus moved by code follows the last input used.

### `autoFocus`

It applies when a node appears, using the same identity rule as `onMount`. If several appear together, the first in document order wins. It is ignored outside the active modal.

### `modal`

- The most recently opened visible modal is active. If two open in one commit, the later one in document order is active.
- On open, focus goes to its `autoFocus` node, or to the container itself with no focus ring.
- Tab and Shift+Tab wrap inside it. A pointer press or `focus(id)` cannot move focus out of it within the same session.
- On close, focus returns to the node that had it. If that node is gone, focus goes to the enclosing modal, or is cleared.
- The DOM backend outputs `aria-modal="true"` alongside a `dialog` or `alertdialog` role.
- Put `modal` on the element that contains the `Backdrop`, so pressing the backdrop stays inside. `inert` is not used, because it would disable a backdrop placed beside the panel.
- Escape has no built-in action. The container's `onKeyDown` receives it, and QuaEngine keeps its own `ui:cancel`.

### Roles

- An authored ARIA role replaces the `button` role the DOM backend gives clickable boxes. Form controls keep their own role.
- Only known ARIA roles reach the DOM. QuaEngine uses `ui-*` roles such as `ui-chevron-right` as paint hints, and those must never be output.
- TSX narrows `role` to the known names plus `ui-${string}`, so a typo is a type error.
- `ariaLevel` defaults to 2 for headings, which was the fixed value before.
- Focusable activation targets and controls get a `data-qui-control` attribute, so hosts can find them without relying on role.

This does not make tables accessible. A flat `Grid` has no row elements, so that belongs to the `Table` step.

## Shared session

`SurfaceFocus` (TypeScript, `/runtime`) and `quaui::focus::Focus` (Rust) decide which node has focus, following the existing `SurfaceMotion` / `Motion` pair. `test/fixtures/focus.tsx` holds one set of sequences that both replay.

```ts
class SurfaceFocus {
  readonly current?: string       // the focused node
  readonly focusVisible: boolean  // whether :focus-visible matches it
  readonly scope?: string         // the open modal
  readonly holder?: string        // the node that receives keys
  commit(root?: Node): SurfaceNodeIntent[]
  commitAll(surfaces: Iterable<{ prefix: string, root: Node }>): SurfaceNodeIntent[]
  focus(id?: string): SurfaceNodeIntent[]
  press(id?: string): SurfaceNodeIntent[]
  step(direction: 1 | -1, accept?: (id: string) => boolean): SurfaceNodeIntent[]
  release(): SurfaceNodeIntent[]
  focusable(): string[]
  order(accept?: (id: string) => boolean): string[]
  setKeyboard(keyboard: boolean): void
  keyBinding(): SurfaceNodeIntent | undefined
}
```

- Calls that can move focus return `{ id, intent }` pairs. The host dispatches them once it has adopted the change, after the lifecycle intents of the same commit.
- `press` finds the nearest focusable node around the pressed one. `step` moves as Tab does. `release` reports that focus went to something outside the session.
- `focusable()` lists every node that can take focus, for controllers, which apply their own spatial order. `order()` lists Tab stops, with one radio per group. `accept` leaves out nodes the host cannot reach now, such as covered ones.
- `keyBinding()` returns the innermost `keyDown` binding at or around the focused node, so `onKeyDown` on a dialog works in every host.
- **One session for every surface on screen.** `commitAll` gives each surface an id prefix. A modal in one overlay then holds focus against the others, and closing it returns focus to the overlay behind.
- The DOM backend lets the browser decide what input focuses, and uses the session for `autoFocus`, modals and where focus returns to. It marks an open modal's container with `data-qui-modal`. `DomSurface` has `focus(id)` and `blur()`.
- The todo host uses the session in place of its own `cycle_focus`. Its list is now a Tab stop, as in the DOM backend.

## QuaEngine

### Compatibility

- **Saved surfaces and QPKs:** the new fields are absent from existing data, and nothing changes until a screen uses them.
- **An older renderer with new content:** the surface types do not reject unknown fields, so a dialog works as before, without the focus trap.
- **Paint hints:** `ui-*` roles still reach the renderers and never reach the DOM.

### What runs on the session

| Area | Change |
| --- | --- |
| Web | Gamepad navigation selects `[data-qui-control]` inside the open modal, so a `menuitem` or `tab` stays reachable |
| Cocos, Godot, Unity | `packages/render/scene/src/qui.ts` keeps one session for all overlays |
| Native | `input/focus.rs` keeps one session for all overlays, plus one more surface for controls outside them, such as story choices |
| `native-ui/focus` | A pipeline event `{ windowId, elementId, nodeId }`, like `native-ui/scroll`. Omitting `nodeId` clears focus |
| Plugin and generative | Know `onFocus`, `onBlur` and the lifecycle callbacks |

### Behavior

- Controllers also stop on text fields, checkboxes and radios, which adds stops to existing screens.
- Key events reach the innermost bound ancestor, with modifiers, in every renderer.
- The scene and native renderers do not move focus with Tab or activate with Enter and Space. The engine's own bindings own those keys.
- Focus survives the window losing focus and the pointer leaving it. Hidden UI keeps its focus for its return.
- An open modal takes controller input ahead of a notice stacked over it and of story choices.
- A native overlay that is fading out no longer takes focus.

The demo's quit and return-to-title confirmations use `modal` with `autoFocus` on Cancel.
