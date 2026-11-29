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
  width: 152, height: 48, borderRadius: 12, fontSize: 18,
  backgroundColor: '#a34161', color: '#ffffff',
  ':hover': { backgroundColor: '#85344f' },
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

Use a relatively positioned stage at least 152 × 48 CSS pixels in size. A click, Enter or Space calls the supplied `advance` function. Recompile and call `dom.update` when application state changes. Call the returned function on unmount.

## Pass an action parameter

Import `action` from `@quajs/quaui` and write `onClick={action('save', { slot: 2 })}`. The `actions.save` function receives the slot as `intent.metadata?.slot`. The same names work with `onDismiss="close"` on a backdrop and `intent: "mute"` on a select or switch option. Custom events and unbound actions reach the optional `onIntent` callback.

## Share a style

Write `style` beside the component or reuse the `primary` object above. Numeric lengths are logical pixels. Inline properties override matching QSS declarations and the current inline state applies last. Supplying `disabled` applies the `:disabled` style and prevents activation. Use QSS for selector rules shared across components.

```ts
import { analyzeQssSource } from '@quajs/quaui/runtime'

const qss = analyzeQssSource('Button.primary { font-weight: 600; }')
```

Give the button `class="primary"` and pass the sheet to `compileQuiTsxProjection(tree, { qss })`.

## Styles and tooling

`@quajs/quaui/runtime` provides platform-neutral QSS parsing and projection. Inspect `qss.diagnostics` before compiling to find unsupported declarations. `@quajs/quaui/compiler` provides build-time checks, formatting and optional Sass support. See [layout and paint](/docs/en/layout) and [media and effects](/docs/en/media).
