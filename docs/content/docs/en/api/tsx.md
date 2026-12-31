---
title: "TypeScript / TSX API Reference"
navTitle: "TypeScript / TSX API"
description: "Public exports for @quajs/quaui: JSX components and props, intent helpers, runtime compiler and queries, compiler tooling, DOM backend, scene graph, and asset guards."
image: "/brand/quaui.png"
order: 2
---

`@quajs/quaui` 0.2.0 provides a JSX entry and seven subpaths.

## `@quajs/quaui`

Exports UI components, `Fragment`, intent helpers, and TypeScript prop/style interfaces.

### `QuiBaseProps`

Primitive components inherit `QuiBaseProps`, along with JSX `key?: string | number | null`. The overlay helpers `Dialog`, `Drawer` and `Popup` accept the specific props listed below.

```ts
export interface QuiBaseProps {
  id?: string
  class?: string
  style?: UiStyle
  shaders?: readonly LayerShader[]
  x?: number
  y?: number
  width?: number
  height?: number
  role?: AriaRole | `ui-${string}`
  ariaLabel?: string
  ariaPressed?: boolean
  ariaExpanded?: boolean
  ariaSelected?: boolean
  ariaLevel?: number
  ariaSort?: 'ascending' | 'descending' | 'other'
  ariaRowCount?: number
  ariaRowIndex?: number
  autoFocus?: boolean
  modal?: boolean
  show?: boolean
  opacity?: number
  scrollX?: number
  scrollY?: number
  onKeyDown?: ActionBinding
  onPointerDown?: ActionBinding
  onPointerUp?: ActionBinding
  onPointerMove?: ActionBinding
  onPointerEnter?: ActionBinding
  onPointerLeave?: ActionBinding
  onWheel?: ActionBinding
  onContextMenu?: ActionBinding
  onDoubleClick?: ActionBinding
  drag?: DragOptions
  onDragStart?: ActionBinding
  onDrag?: ActionBinding
  onDragEnd?: ActionBinding
  onDragEnter?: ActionBinding
  onDragLeave?: ActionBinding
  onDrop?: ActionBinding
  onScroll?: ActionBinding
  onFocus?: ActionBinding
  onBlur?: ActionBinding
}

export interface DragOptions {
  axis?: 'x' | 'y'
  data?: string
  size?: { value: number, min?: number, max?: number }
}
```

`role` takes an ARIA role, or a `ui-*` hint that only the host reads. [Focus and dialogs](/docs/en/tsx#focus-and-dialogs) explains `autoFocus`, `modal`, `onFocus` and `onBlur`. [Drag and drop](/docs/en/tsx#drag-and-drop) explains `drag` and its events.

### Components and specific props

| Component | Specific props (beyond `QuiBaseProps`) | Notes |
| --- | --- | --- |
| `Box` / `Panel` | `children?: QuiChildren`, `onClick?: ActionBinding` | Block containers with optional click activation |
| `Row` / `Column` / `Stack` / `Layer` / `SafeArea` | `children?: QuiChildren` | Flex row/column, overlay stack, stacking context, safe area |
| `Grid` | `columns?: number`, `rows?: number`, `gap?: number`, `columnGap?: number`, `rowGap?: number`, `children?: QuiChildren` | Equal-track grid container |
| `Scroll` | `direction?: 'horizontal' \| 'vertical'`, `children?: QuiChildren` | Clipping scroll viewport |
| `Table` | `columns?: string \| number`, `gap?: number`, `columnGap?: number`, `rowGap?: number`, `children?: QuiChildren` | A grid of rows. Columns are as wide as their widest cell |
| `TableRow` | `header?: boolean`, `onClick?: ActionBinding`, `disabled?: boolean`, `children?: QuiChildren` | A row and its background, border and action. A height is a minimum |
| `TableCell` | `colSpan?: number`, `onResize?: ActionBinding`, `resize?: { min?: number, max?: number }`, `onClick?: ActionBinding`, `disabled?: boolean`, `children?: TextChildren` | Text and `Span`s, or other elements as in a `Box` |
| `Spacer` / `Divider` | None | Unpainted spacing and visual separator |
| `Backdrop` | `onDismiss?: ActionBinding`, `children?: QuiChildren`, `disabled?: boolean` | Tapping requests dismissal. A disabled backdrop blocks clicks without dismissing. |
| `Button` | `children?: TextChildren`, `onClick?: ActionBinding`, `disabled?: boolean` | Button measured on one line by default |
| `Text` | `children?: TextChildren` | Text leaf; measured when unsized |
| `RichText` | `children?: TextChildren`, `disabled?: boolean` | Rich text without intrinsic size. Disabling it disables the links inside. |
| `Span` | `children?: string \| number`, or an array of them, `onClick?: ActionBinding`, `disabled?: boolean` | Part of a text with its own style. With `onClick` it is a link. Only inside `Text`, `RichText`, `Button` and `Label`, whose `TextChildren` are strings, numbers and `Span` elements |
| `Label` | `for: string`, `children?: TextChildren` | Activates or focuses the node with ID `for` |
| `TextField` | `value: string`, `type?: 'text' \| 'password' \| 'number' \| 'email' \| 'search' \| 'tel' \| 'url'`, `readOnly?: boolean`, `min?: number`, `max?: number`, `step?: number`, `placeholder?: string`, `maxLength?: number`, `disabled?: boolean`, `onChange?: ActionBinding`, `onSubmit?: ActionBinding` | Controlled single-line text entry |
| `TextArea` | Same as `TextField` except `type`, `min`, `max`, `step` and `onSubmit` | Controlled multi-line text area |
| `Checkbox` | `checked: boolean`, `indeterminate?: boolean`, `disabled?: boolean`, `onChange?: ActionBinding` | Controlled checkbox |
| `Radio` | `checked: boolean`, `name?: string`, `disabled?: boolean`, `onChange?: ActionBinding` | Controlled radio button |
| `Progress` | `value?: number`, `max?: number` | Progress bar; `max` defaults to `1`, omit `value` for indeterminate |
| `Slider` | `value: number`, `min?: number`, `max?: number`, `step?: number`, `onChange?: ActionBinding`, `onCommit?: ActionBinding`, `disabled?`, `parts?` | Slider over numbers; the limits default to `0` and `100` and `step` to `1` |
| `Slider` | `selectedIndex: number`, `options: readonly QuiControlOption[]`, `disabled?: boolean`, `parts?: { progress?, thumb?, thumbHalo?, value? }` | Stepped range control |
| `Switch` | `selectedIndex: number`, `options: readonly [QuiControlOption, QuiControlOption]`, `disabled?: boolean`, `parts?: { track?, thumb?, value? }` | Two-state switch |
| `Select` | `selectedIndex: number`, `options: readonly QuiControlOption[]`, `disabled?: boolean`, `parts?: { value?: string, chevron?: string }`, `children?: QuiChildren` | For a select without children, the compiler generates the selected label and a `▾` arrow |
| `Image` / `<img>` / `<image>` | `src: string`, `assetType?: string`, `alt?: string`, `loading?: 'lazy' \| 'eager'`, `objectFit?: ...`, `objectPosition?: string` | Image leaf; `objectFit` accepts `contain` / `cover` / `fill` / `none` / `scale-down` |
| `Audio` / `<audio>` | `src: string`, `assetType?: string`, `autoplay?: boolean`, `loop?: boolean`, `looped?: boolean`, `muted?: boolean`, `volume?: number`, `playbackRate?: number` | Audio player node |
| `Video` / `<video>` | Same as `Audio` + `objectFit`, `objectPosition` | Video player node |
| `Canvas` | `draw?: (c: CanvasBuilder) => void`, `canvas?`, `commands?`, `viewBox?`, `revision?`, `onClick?`, `disabled?`, `children?` | 2D vector drawing surface with overlaid children and per-shape `hitId` |
| `Embed` | `type?`, `src?`, `props?`, `objectFit?`, `objectPosition?`, `onClick?`, `disabled?`, `children?` | Host-bound external on-screen slot |
| `Fragment` | Flattens children with no wrapper node | Also available as `<>…</>` |

### Default `Select` parts

Give the `Select` room in the layout. The compiler generates two `Text` parts after sizing, with default IDs `{id}:select-value` and `{id}:select-chevron`. They do not contribute to intrinsic size. Rename them with `parts.value` and `parts.chevron`. Supplying children disables generation of both parts. With custom children, the default part IDs are `select-value` and `select-chevron`.

The DOM backend uses a native `<select>` to draw the selected label, arrow and list. It reads the text style from the `value` part.

### Modal overlays (`Dialog`, `Drawer`, `Popup`)

Mount the overlay as a sibling after the page, outside scroll containers. All three helpers require a unique `id: string`, the logical stage size `stage: { width: number, height: number }` and a close action `onDismiss: ActionBinding`. Panel dimensions are capped at the stage size.

| Component and exported type | Additional required props | Placement and size |
| --- | --- | --- |
| `Dialog` / `DialogProps` | `width: number`, `height: number` | Centers the dialog on the stage |
| `Drawer` / `DrawerProps` | `side: 'left' \| 'right' \| 'top' \| 'bottom'`, `size: number` | Left and right drawers use the given width and full stage height. Top and bottom drawers use the given height and full stage width |
| `Popup` / `PopupProps` | `width: number`, `height: number`, `anchor: { x: number, y: number, width?: number, height?: number }` | Aligns with the anchor’s left edge and opens below it. If it does not fit and there is more room above, it flips up. The final position is clamped to the stage |

`anchor` uses stage coordinates. Pass a rectangle from `nativeUiClientRect(surface, id)` or just `{ x, y }` to open a context menu at a point.

| Optional props | Target |
| --- | --- |
| `show`, `role`, `ariaLabel`, `onKeyDown`, `zIndex?: number` | The full-stage `Stack` with the given ID and `modal` set to `true`. The defaults are `'dialog'` for `role` and `1` for `zIndex` |
| `backdropStyle?: UiStyle` | The `{id}-backdrop` scrim. Dialogs and drawers default to translucent black. Popups use a transparent backdrop |
| `class?: string`, `style?: UiStyle`, `children?: QuiChildren` | The `{id}-panel` content panel. Set `autoFocus` on the initial control |

Clicking the backdrop or pressing an unhandled Escape triggers `onDismiss`. The application hides or removes the overlay when it receives the intent. Hosts that handle keyboard input can query this intent with `SurfaceFocus.dismiss()`.

### Intent helpers and core types

```ts
export type ActionBinding = string | QuiIntent | QuiActionCallback
export type QuiActionCallback = (payload: QuiActionPayload) => void | Promise<void>
export type QuiControlOption = { label: string, intent: ActionBinding }
export type LayerShader = {
  wgsl: string
  progress?: number
  params?: readonly [number, number, number, number]
  data?: readonly number[]
}
```

| Export | Signature / shape | Notes |
| --- | --- | --- |
| `action` | `action(name: string, metadata?: QuiIntent['metadata']): QuiIntent` | Builds a `ui/intent` action |
| `makeIntent` | `makeIntent(event: string, action?: string, choiceId?: string, metadata?): QuiIntent` | Constructs a full intent descriptor |
| `ui` | `{ open, close, block, back, toggle, confirm }` | Navigation helpers placing the target in `metadata.arg0` (`back()` takes no args) |
| `isQuiIntent` | `isQuiIntent(value: unknown): value is QuiIntent` | Runtime type guard |
| `UiStyle` | CamelCase QSS properties + `':hover'` / `':active'` / `':focus'` / `':focus-visible'` / `':disabled'` / `':checked'` | State blocks accept `inlineStateProperties` only |
| `QuiNode` / `*Props` | `QuiNode`, `QuiNodeKind`, `QuiChildren`, `ImageLoading`, and per-component `*Props` types | Public JSX node and prop types |

## `@quajs/quaui/runtime`

Runs in browsers, Node.js, and embedded JS runtimes with zero DOM or Sass dependencies.

### TSX compiler

```ts
export interface CompileQuiTsxProjectionOptions {
  qss?: NativeQssDocument | readonly NativeQssDocument[]
  contentPackageId?: string
  requiredRuntimePackages?: readonly string[]
  rootId?: string
  measureText?: NativeUiTextMeasure
  actions?: QuiActionsBinder
  viewport?: { width: number, height: number }
}

export function compileQuiTsxProjection(
  root: QuiNode | null,
  options?: CompileQuiTsxProjectionOptions,
): NativeUiSurfaceProjection
```

Passing `viewport` lays out inside a stage (matching Rust `compile_in`); omitting it shrinks unsized root axes to content (matching `compile`). Multiple top-level nodes or an explicit `rootId` wrap the tree in a `kind: 'Fragment'` root node.

For a function binding such as an `onDismiss` callback, create `actions` with `createQuiActions()` and pass it to `compileQuiTsxProjection(root, { actions })`. Use `actions.dispatch(action, payload)` to invoke the callback when its generated action name arrives.

### Text measurement

| Export | Signature / value | Notes |
| --- | --- | --- |
| `DEFAULT_FONT_SIZE` | `24` | Default font size in logical pixels |
| `NORMAL_LINE_HEIGHT` | `1.2` | Default `normal` line-height multiplier |
| `estimateTextSize` | `(text: string, style: NativeQssResolvedStyle, maxWidth?: number) => NativeUiTextSize` | Deterministic estimator matching Rust `EstimatedText` |
| `snapTextLength` | `(value: number) => number` | Snaps a length to `1/64` logical pixel |
| `NativeUiTextMeasure` | `(text: string, style: NativeQssResolvedStyle, maxWidth?: number) => NativeUiTextSize` | Custom text measurement callback type. It can also have `baseline(style, lineHeight)`, from the top of a line to its baseline, and `runs(runs, style, maxWidth)` when the host wraps mixed text itself |
| `nativeUiNodeTextLayout` | `(node, measure?, style?, bounds?) => NativeUiTextLayout \| undefined` | Lines of a node with `runs`, as fragments in the coordinates of its bounds |
| `nativeUiTextLayout` | `(runs, style, width?, measure?) => NativeUiTextLayout` | The same for runs without a node |
| `nativeUiRunAt` | `(layout, x, y) => number \| undefined` | Index of the run at a point |
| `nativeUiRunStyle` | `(style, run, state?) => NativeQssResolvedStyle` | The style to paint a run with |

### QSS parsing and resolution

| Export | Signature | Notes |
| --- | --- | --- |
| `analyzeQssSource` | `(source: string, options?: NativeUiLanguageOptions) => NativeQssDocument` | Parses and validates QSS, returning rules, at-rules, and `diagnostics` |
| `formatQssSource` | `(source: string, options?: NativeUiLanguageOptions) => string` | Formats QSS source |
| `getQssCompletions` | `(source: string, offset: number) => NativeUiCompletionItem[]` | Returns property, value, component, and pseudo-state completions |
| `getQssHover` | `(source: string, offset: number) => NativeUiHover \| undefined` | Returns hover docs at `offset` |
| `resolveNativeQssDeclarations` | `(declarations, ...) => ...` | Resolves validated declarations into internal style structures |

### Surface queries and stacking

| Export | Signature | Notes |
| --- | --- | --- |
| `nativeUiSurfaceNode` | `(surface, id) => Node \| undefined` | Finds the first node matching `id` in document order |
| `nativeUiSurfaceRun` | `(surface, id) => { node, run } \| undefined` | Finds a link or named span and the text it is in |
| `nativeUiClientRect` | `(surface, id) => Rect \| undefined` | Stage border box shifted by enclosing `Scroll` offsets |
| `nativeUiScrollMetrics` | `(surface, id) => NativeUiScrollMetrics \| undefined` | Returns viewport, content extent, and max scroll range |
| `nativeUiScrollIntoView` | `(surface, scroll, target, how?) => { x: number, y: number } \| undefined` | Clamped target offset (`how` defaults to `'nearest'`) |
| `nativeUiScrollAt` | `(surface, x, y) => Node \| undefined` | The topmost `Scroll` at a stage point, for a wheel or a drag. Boxes painted over it do not hide it |
| `nativeUiLocalPoint` | `(surface, id, x, y) => { x: number, y: number } \| undefined` | Where a stage point falls in a node, in logical pixels before every transform |
| `nativeUiScrolledView` | `(node) => Rect` | The part of its content that a `Scroll` shows inside its padding, which is the `view` of a sticky node |
| `nativeUiStickyShift` | `(node, view) => [x: number, y: number]` | How far a sticky node moves from its `bounds`. `view` is the `nativeUiScrolledView` of its viewport |
| `nativeUiPaintOrder` | `(root) => Map<Node, NativeUiPaintSpan>` | Computes CSS paint ranks and subtree spans |
| `nativeUiNodeAt` | `(surface, x, y) => Node \| undefined` | Hit test respecting clips, scroll offsets, and paint order |
| `nativeUiPointerTarget` | `(surface, x, y, skip?) => Node \| undefined` | The topmost node at a stage point that takes pointer input, leaving out nodes that `skip` accepts |
| `nativeUiLayoutChanges` | `(next, previous) => NativeUiLayoutChange[]` | Returns `added`, `removed`, `resized`, and `moved` diffs |

### Focus session (`SurfaceFocus`)

Hosts that manage focus create a session with `new SurfaceFocus()`, matching Rust’s `quaui::focus::Focus`. See [Focus](/docs/en/hosts#focus) for integration. Methods that move focus return `SurfaceNodeIntent[]`, with `{ id, intent }` per entry. Dispatch the `onBlur` and `onFocus` intents in the returned order, after the lifecycle intents of the same commit.

The frontmost visible modal limits where focus can go. Paint order decides which modal is in front within one surface. The session remembers focus separately for the page and each covered modal. When a scope returns to the front and the host still holds focus, the previous control regains focus if it stayed visible and focusable with the same ID and type. A newly shown, focusable `autoFocus` control takes priority.

| Member | Usage |
| --- | --- |
| `commit(root)` / `commitAll(surfaces)` | Adopt a new root or several `SurfaceFocusRoot` entries in back-to-front order. Each entry is `{ prefix, root }`. The session prepends `prefix` to the node IDs in that surface |
| `focus(id?)` / `release()` | Focus a node. Omitting the ID moves focus to the active modal container or clears it if no modal is open. Call `release()` when focus leaves the surfaces |
| `press(id?)` | Searches from the pressed node up for a focusable target. A label gives priority to its enabled control, including a read-only field |
| `step(direction, accept?)` | Cycle within the scope with `1` (Tab) or `-1` (Shift+Tab). Use `accept(id)` to filter stops |
| `focusable()` / `order(accept?)` | Return focusable IDs or Tab stops in document order. Each named radio group contributes the checked radio to Tab order if reachable, otherwise its first reachable radio |
| `current` / `scope` / `holder` | IDs of the focused node, current modal and key recipient. The modal can receive keys while no control inside it has focus |
| `setKeyboard(keyboard)` / `focusVisible` | Record whether the last input came from a key or controller and read whether the focused node matches `:focus-visible` |
| `keyBinding()` | Finds the nearest `onKeyDown` binding from `holder` up to and including the current modal. Returns a `SurfaceNodeIntent` or `undefined` |
| `dismiss()` | When focus is on or inside the modal and `keyBinding()` is `undefined`, finds the last visible, enabled `Backdrop` with an intent among the modal’s direct children. Returns its `SurfaceNodeIntent` or `undefined` if no match |

Let the input method, active drag or open select handle Escape first. If the key remains unhandled, call `dismiss()` and dispatch any returned intent once. The query itself leaves the overlay open.

### Form indicators and asset helpers

| Export | Signature / value | Notes |
| --- | --- | --- |
| `nativeUiSurfaceIndicator` | `(node, bounds?, style?) => NativeUiSurfaceIndicator \| undefined` | Returns `{ kind: 'check' \| 'dash' \| 'dot' \| 'fill', ... }`, matching Rust `quaui::paint::indicator` |
| `SurfaceMotion` | `update(root, now, interaction?)`, `frame(node, now)`, `running(now)`, `isActive(now)`, `atRest(now)`, `reset()` | Runs `transition` for hosts that paint surfaces themselves, matching Rust `quaui::motion::Motion`. `update` returns whether an interaction state changed |
| `SurfacePointer` | `new SurfacePointer({ dragsOnly? })`, `commit(root)`, `commitAll(surfaces)`, `press(host, input)`, `move(host, input)`, `release(host, input)`, `cancel(host)`, `tick(host, time)`, `wheel(host, input)`, `key(host, focused, key, modifiers?)`, `cursor(host, x, y)`, `claimed(pointer?)`, `captures(dx, dy)`, `dragging`, `held`, `pointer`, `deadline` | Double-clicks, context menus, the wheel and drags for hosts that paint surfaces themselves, matching Rust `quaui::pointer::Pointer`. See [Wheel, menus, and drags](/docs/en/hosts#wheel-menus-and-drags) |
| `nativeUiPointerHost` | `(surfaces: { prefix, root }[]) => SurfacePointerHost` | Hit tests and coordinates that `SurfacePointer` needs, for surfaces shown together |
| `RangeDrag` | `new RangeDrag(control)`, `move(control, fraction)`, `end(control)`, `position` | One pointer dragging a slider, matching Rust `quaui::controls::RangeDrag` |
| `SelectPopup` | `toggle(id, control)`, `commit(control)`, `key(key)`, `highlight(index)`, `choose(index?)`, `close()`, `layout(anchor, area, rowHeight)`, `id`, `highlighted` | The open list of a select, for hosts that draw it, matching Rust `quaui::controls::SelectPopup` |
| `nativeUiToggleIntent` | `(control) => intent \| undefined` | What activating a checkbox, radio or switch sends |
| `nativeUiRangePosition` / `nativeUiRangeFraction` / `nativeUiRangeAt` / `nativeUiRangeKey` / `nativeUiRangeIntent` / `nativeUiRangeKeyIntents` | Take a `range` control | Slider values, their share of the control's width, and the intents pointers and keys send |
| `nativeUiPaintedText` / `nativeUiFieldText` / `nativeUiAcceptedText` / `nativeUiInsertText` / `nativeUiDeleteText` / `nativeUiFieldNumber` / `nativeUiStepNumber` / `nativeUiTextIntent` | Text entry rules | Password masking, accepted characters, length limits, number steps and the intents edits send. Positions count Unicode scalar values |
| `nativeUiInteractionState` | `(node, { hovered?, pressed?, focused?, focusVisible? }) => state \| undefined` | The pseudo-state variant to paint, matching Rust `interaction_state` |
| `easeTransition` | `(easing, progress) => number` | Output of a CSS timing function |
| `CHECK_MARK_POINTS` / `MARK_STROKE` | Constants | Normalized check polyline points and stroke ratio (`0.14`) |
| `isSafeNativeAssetType` / `isSafePackageAssetName` | `(value: string) => boolean` | Validates asset type names and relative asset paths |
| `literalStringValue` | `(value: string \| undefined) => string \| undefined` | Unquotes string literals |

## `@quajs/quaui/compiler`

Re-exports everything from `/runtime` and adds build-time and editor services:

| Export | Signature / contents | Notes |
| --- | --- | --- |
| `compileQssScss` | `(scss: string, options?: CompileQssScssOptions) => Promise<QssScssCompileResult>` | Compiles SCSS to flat QSS via optional `sass-embedded` peer dependency and validates declarations |
| `detectNativeUiDocumentKind` | `(options: NativeUiLanguageOptions) => NativeUiDocumentKind \| undefined` | Detects QSS/SCSS documents from language ID or extension |
| `analyzeNativeUiDocument` / `formatNativeUiDocument` / `getNativeUiCompletions` / `getNativeUiHover` | Language-service wrappers | Unified helpers for editors and LSPs |
| `collectNativeUiDocumentRequirements` / `collectNativeUiSurfaceProjectionRequirements` | Requirement collectors | Extracts asset and runtime package dependencies |
| Metadata registries | `nativeQssProperties`, `nativeQssPseudoStates`, `inlineStateProperties`, `nativeUiComponents`, `findNativeQssProperty`, `findNativeUiComponent` | Authoritative component and QSS property tables |

## `@quajs/quaui/web`

### `createDomSurface(options)`

```ts
export interface DomSurfaceOptions {
  container: HTMLElement
  actions?: Readonly<Record<string, (intent: Intent) => void>>
  onIntent?: (intent: Intent) => void
  onError?: (error: unknown) => void
  acquireAsset?: (
    image: NonNullable<Node['image']>,
    provenance: Node['provenance'],
    revision: number,
    onChange: (url?: string, error?: Error) => void,
  ) => { dispose: () => void }
  acquireImage?: DomSurfaceOptions['acquireAsset']
  pointer?: DomPointer
}
```

| Handle method | Signature | Notes |
| --- | --- | --- |
| `update` | `(root: NativeUiSurfaceNodeProjection \| undefined) => void` | Reconciles DOM elements, styles, controls, media players, and scroll offsets; pass `undefined` to clear |
| `scrollToEdge` | `(nodeId: string, edge: 'start' \| 'end') => void` | Scrolls a `Scroll` element to its start or end edge |
| `focus` | `(nodeId: string) => boolean` | Focuses a node; returns `false` when it cannot take focus now, for example behind an open modal |
| `blur` | `() => void` | Takes focus out of the surface |
| `refreshAssets` | `() => void` | Increments the asset revision and re-acquires leases |
| `dispose` | `() => void` | Removes all DOM nodes, listeners, and asset leases |

### `createDomPointer()`

Returns a `DomPointer`. Pass the same one as `pointer` to several `createDomSurface` calls to drag nodes between them. A surface without one drags within itself.

### `createDomTextMeasure(document?)`

```ts
export type DomTextMeasure = NativeUiTextMeasure & { dispose: () => void }
export function createDomTextMeasure(document?: Document): DomTextMeasure
```

Creates a cached browser text measurer aligned with the DOM backend's base font styles. Call `measure.dispose()` on teardown to remove the hidden measuring element.

## `@quajs/quaui/scene`

```ts
export interface SceneSurfaceOptions<Handle, Image extends { width?: number, height?: number }> {
  nodes: SceneSurfaceHost<Handle, Image>
  viewport?: Rect
  resolveImage?: (image, node, provenance) => Promise<Image | undefined>
  presentMedia?: (kind: 'audio' | 'video', media, node, handle, provenance, filter) => void | Promise<void>
  captureBackdrop?: () => Promise<Image>
  measureText?: NativeUiTextMeasure
  stateFor?: (node: Node) => ScenePaintState | undefined
  runStateFor?: (node: Node, run: number) => NativeQssInteractivePseudoState | undefined
  onText?: (node: Node, handle: Handle, text: SceneText) => void
  onNode?: (node, handle, parent, origin, style, placement) => void
  onSprite?: (node, handle, repaint: (filter) => void) => void
  scrollOffset?: (node: Node, extent: { x: number, y: number }) => { x: number, y: number }
}
```

| Export | Signature / notes |
| --- | --- |
| `renderSceneSurface` | `(root, parent, options, origin?) => Promise<void>`; handles stacking lifts, clips, backdrop blur, sprites, and media binding |
| `paintSceneNode` | `(nodes, node, handle, origin, state?, paintZ?, frame?, outerFilter?) => Style`; repaints one node with an optional `'hover' \| 'active' \| 'focus-visible'` state, or a `SurfaceMotion` frame |
| `mountSceneText` | `(nodes, node, parent, bounds, style, measure?) => SceneText \| undefined`; draws the fragments of a node with `runs`. `SceneText` has their `layout`, relative to the node, the host node of each fragment in `handles`, and `repaint(style, stateFor?, filter?)` |
| `sceneColorFilter` | `(style, outer?) => NativeUiColorMatrix[]`; color matrices of a node's filter and its ancestors'. Pass the parent's as `outerFilter` when repainting one node |
| `sceneNodePlacement` | `(bounds, style, origin) => { x, y, width, height, scaleX, scaleY, rotation }`; the placement `setNodeTransform` receives |
| `sceneMediaBox` | `(node, resource, background?) => { clip, rect, repeatX, repeatY }`; computes clip and destination rects for `objectFit` / `backgroundSize`. `rect` is one tile when the background repeats |
| `sceneTiledRect` | `(mediaBox) => Rect`; the whole tiles that cover the clip of a repeating background |
| `SceneSurfaceHost` / `ScenePaintHost` / `ScenePaintState` / `NativeUiSurfaceIndicator` | TypeScript host interfaces and indicator type |

## `@quajs/quaui/asset-references`

| Export | Notes |
| --- | --- |
| `DEFAULT_FORBIDDEN_CODE_ASSET_EXTENSIONS` | List of 18 forbidden executable/binary extensions (`.dylib`, `.so`, `.dll`, `.wasm`, `.exe`, etc.) |
| `isForbiddenCodeAsset` | `(assetName, forbiddenExtensions?) => boolean`; checks whether an asset path uses a forbidden extension |
| `isUnsafePackageAssetReference` | `(assetName) => boolean`; rejects absolute paths, `..` traversal, URL schemes, backslashes, and control characters |
