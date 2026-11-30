---
title: "TSX and QSS authoring"
description: "Build the TypeScript package from source, configure JSX and mount an interactive DOM button."
image: "/brand/quaui.png"
order: 2
---

## Prepare the dependency

Use Node.js 22.12 or later and pnpm 12.3.4. Build the installable package from source.

```sh
git clone https://github.com/QuaDevTeam/QuaUI.git
cd QuaUI
pnpm install --frozen-lockfile
pnpm build
pnpm pack --pack-destination ../packages
```

In the application directory, install the resulting file with `pnpm add /absolute/path/to/packages/quajs-quaui-0.1.0.tgz`. Merge these compiler options into the application's `tsconfig.json` and use a `.tsx` extension.

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "@quajs/quaui"
  }
}
```

## Mount the button

```tsx
import { Button, type UiStyle } from '@quajs/quaui'
import { compileQuiTsxProjection } from '@quajs/quaui/runtime'
import { createDomSurface } from '@quajs/quaui/web'

const primary = {
  width: 144, height: 44, boxSizing: 'border-box',
  borderWidth: 1, borderStyle: 'solid',
  borderColor: '#c47f95', borderRadius: 22,
  fontFamily: '"Nunito Variable", Arial', fontSize: 16,
  fontWeight: 750, textAlign: 'center',
  backgroundColor: '#a34161', color: '#ffffff',
  ':hover': { backgroundColor: '#85344f' },
  ':active': { backgroundColor: '#69223a' },
  ':focus-visible': { backgroundColor: '#573361' },
  ':disabled': { opacity: 0.45 },
} satisfies UiStyle

export function mountButton(stage: HTMLElement, advance: () => void) {
  const tree = <Button id="next" style={primary} onClick="advance">Continue →</Button>
  const dom = createDomSurface({ container: stage, actions: { advance } })
  dom.update(compileQuiTsxProjection(tree).root)
  return dom.dispose
}
```

Use a relatively positioned stage at least 144 × 44 CSS pixels in size. A click, Enter or Space calls the supplied `advance` function. Recompile and call `dom.update` when application state changes. Call the returned function on unmount.

## Pass an action parameter

Import `action` from `@quajs/quaui` and write `onClick={action('save', { slot: 2 })}`. The `actions.save` function receives the slot as `intent.metadata?.slot`. The same names work with `onDismiss="close"` on a backdrop and `intent: "mute"` on a select or switch option. Custom events and unbound actions reach the optional `onIntent` callback.

## Accept text input

`TextField` is a single-line entry whose text belongs to the application. Pass the current `value`, update it from the `onChange` action and handle Enter with `onSubmit`. Both intents carry the edited text as `intent.metadata?.value`.

```tsx
const draftField = <TextField id="draft" value={draft} placeholder="What needs to be done?"
  maxLength={120} onChange="draft" onSubmit="add" style={{
    width: 280, height: 44, boxSizing: 'border-box', padding: '0 14px',
    ':focus': { borderColor: '#a34161' },
  }} />
```

The DOM backend renders a real `<input>`, so the browser keeps the caret, selection and IME composition. Enter during IME composition commits the composition instead of submitting. Each new surface sets the field's text, while repaints for hover or focus keep an edit the application has not applied yet. Give the field a stable `id`. The [todo example](https://github.com/QuaDevTeam/QuaUI/tree/main/examples/todo) is a complete application with entry, lists, filters and persistence.

## Style form tags

`Checkbox`, `Radio`, `TextArea`, `Progress` and `Label` work like their HTML counterparts, with state owned by the application. Each is an ordinary box: size, background, border, radius and padding come from `style`, and the platform's own look never shows. The check, the indeterminate dash, the radio dot and the progress fill are painted in `color` inside the content box, so padding sets their size. `':checked'` restyles a checked checkbox or radio, and hover, active and focus styles still apply over it.

```tsx
const check = {
  width: 22, height: 22, boxSizing: 'border-box', padding: 5,
  borderWidth: 2, borderStyle: 'solid', borderColor: '#cdbcc4', borderRadius: 6,
  backgroundColor: '#ffffff', color: '#ffffff',
  ':checked': { backgroundColor: '#a34161', borderColor: '#a34161' },
  ':focus-visible': { borderColor: '#573361' },
} satisfies UiStyle

const remember = <Row style={{ width: 240, height: 24, gap: 8, alignItems: 'center' }}>
  <Checkbox id="remember" checked={state.remember} onChange="remember" style={check} />
  <Label for="remember" style={{ width: 200, height: 24, lineHeight: 24 }}>Remember me</Label>
</Row>
```

Activation sends `onChange` with the requested state as `intent.metadata?.checked`. `indeterminate` shows a dash. Radios with the same `name` form a group that arrow keys move through. `<Progress value={3} max={4} />` fills three quarters; without `value` it is indeterminate. A `Label` activates the control named by `for`, focuses a text entry and names the control for assistive technology. `TextArea` takes the props of `TextField` except `onSubmit`, because Enter inserts a line break. In QSS, write `Checkbox:checked { … }`. The DOM backend renders real inputs with `appearance: none`, so keyboard and form semantics come from the browser.

## Size text to its content

`Text`, `Button` and `Label` without a width or height are measured when the tree compiles. A `Column` stretches text to its width and wraps it there. A `Row` starts each item at its natural width and shrinks it no narrower than its longest word, as CSS flexbox does. Rows and columns without a size grow to fit their children, and a `Scroll` viewport stacks its children vertically. A `Box` keeps its children where they are placed. In a browser, measure with the fonts the DOM backend paints:

```tsx
import { compileQuiTsxProjection } from '@quajs/quaui/runtime'
import { createDomSurface, createDomTextMeasure } from '@quajs/quaui/web'

const measureText = createDomTextMeasure()
await document.fonts.ready
dom.update(compileQuiTsxProjection(tree, { measureText }).root)
```

Pass `viewport: { width, height }` to lay out inside a stage, as Rust `compile_in` does: the root fills its width and percentages resolve against it. The `x` / `y` props place an element at stage coordinates, as `position: fixed` does. Load web fonts before compiling, or compile again once they are ready. Without `measureText`, the compiler uses `estimateTextSize`, which gives exactly the metrics of Rust's `EstimatedText`. Another host can pass its own `(text, style, maxWidth) => ({ width, height })`.

## Handle keys, pointers and scrolling

`onKeyDown`, `onPointerDown`, `onPointerUp`, `onPointerMove`, `onPointerEnter`, `onPointerLeave` and `onScroll` take an action name or `action(...)`, like `onClick`.

```tsx
const editor = (
  <Column id="editor" onKeyDown="shortcut">
    <Box id="canvas" style={{ width: 320, height: 200 }} onPointerDown="stroke" onPointerMove="ink" />
    <Scroll id="log" style={{ height: 160 }} onScroll="log-scrolled">
      {lines.map(line => <Text key={line}>{line}</Text>)}
    </Scroll>
  </Column>
)
```

The intent's `metadata` holds the event. Key events carry `key`, `code`, `shift`, `ctrl`, `alt`, `meta` and `repeat`, and go to the innermost focused node with a binding. Pointer events carry `x` and `y` in logical pixels relative to the node, plus `button`. Scroll carries `scrollX` and `scrollY`. The DOM backend makes a node with `onKeyDown` focusable, and a disabled node sends no input intents.

## Share a style

Write `style` beside the component or reuse the `primary` object above. Numeric lengths are logical pixels. Inline properties override matching QSS declarations and the current inline state applies last. Supplying `disabled` applies the `:disabled` style and prevents activation. Use QSS for selector rules shared across components.

```ts
import { analyzeQssSource } from '@quajs/quaui/runtime'

const qss = analyzeQssSource('Button.primary { font-weight: 600; }')
```

Give the button `class="primary"` and pass the sheet to `compileQuiTsxProjection(tree, { qss })`.

## Styles and tooling

`@quajs/quaui/runtime` provides platform-neutral QSS parsing and projection. Inspect `qss.diagnostics` before compiling to find unsupported declarations. `@quajs/quaui/compiler` provides build-time checks, formatting and optional Sass support. See [layout and paint](/docs/en/layout) and [media and effects](/docs/en/media).
