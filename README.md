# QuaUI

QuaUI renders TypeScript JSX components styled with QSS, a CSS subset, on multiple platforms. The compiler resolves layout once in logical units. The DOM and scene backends consume that surface, and the Rust crate exposes it to native renderers.

## A TSX surface

Configure TypeScript with `"jsx": "react-jsx"` and `"jsxImportSource": "@quajs/quaui"`. A browser application can mount a surface into an existing stage element.

```tsx
/** @jsxImportSource @quajs/quaui */
import { Button, ui } from '@quajs/quaui'
import { analyzeQssSource, compileQuiTsxProjection } from '@quajs/quaui/runtime'
import { createDomSurface } from '@quajs/quaui/web'

export function mountConfirm(stage: HTMLElement, accept: () => void) {
  const qss = analyzeQssSource('Button.primary { width: 160px; height: 48px; color: #123456; }')
  const tree = <Button class="primary" onClick={ui.confirm('accept')}>Accept</Button>
  const surface = createDomSurface({
    container: stage,
    onIntent(intent) {
      if (intent.action === 'confirm' && intent.metadata?.arg0 === 'accept')
        accept()
    },
  })
  surface.update(compileQuiTsxProjection(tree, { qss }).root)
  return surface.dispose
}
```

Use a positioned stage element as the containing block. Call `update` with the next resolved root when application state changes. Call `dispose` when unmounting. The host can supply image URL leases through `acquireImage`.

## Other entry points

| Entry | Purpose |
| --- | --- |
| `@quajs/quaui/scene` | Render into a scene graph with host-provided node, paint, and resource operations. The host owns the created nodes and their teardown. |
| `@quajs/quaui/compiler` | Validate, format, and inspect QSS, collect surface requirements, or compile SCSS with the optional `sass-embedded` peer. |
| `native/Cargo.toml` | Read surface JSON with Serde and use native paint helpers for corners, filters, transforms, and typography. |

The supported CSS properties and values are defined in [the QSS registry](src/compiler/registry/qss.ts) and exercised by [the acceptance suite](test/qss-acceptance.test.ts). See [AGENTS.md](AGENTS.md) for the project's goals and extension guidelines.

## Development

```sh
pnpm install --frozen-lockfile
pnpm test
cargo test --locked --manifest-path native/Cargo.toml
```
