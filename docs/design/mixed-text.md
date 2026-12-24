# Mixed styles in one paragraph

Status: implemented in QuaUI and QuaEngine.

A text node has one style. Three things are missing:

- **Emphasis.** A bold word, a colored name or a smaller unit has to be its own node, which does not wrap with the sentence around it.
- **Links.** A sentence cannot contain something to click.
- **Interpolation.** `<Text>Hello {name}</Text>` is a type error, and joins its parts with a comma if the type is ignored.

## Authoring

```tsx
<Text id="notice">
  Saved <Span class="strong">{count} files</Span> to <Span onClick="open-folder">Desktop</Span>.
</Text>
```

```rust
text("Saved ")
    .id("notice")
    .span(span(format!("{count} files")).class(&strong))
    .span(" to ")
    .span(span("Desktop").on_click("open-folder"))
    .span(".")
```

- `Text`, `Label`, `Button` and `RichText` accept strings, numbers, `Span` and arrays or fragments of them. `null`, `undefined` and `false` add nothing.
- A `Span` contains only strings and numbers. Spans do not nest.
- Anything else inside text is a compile error that names the node.
- JSX trims line breaks and indentation as usual, so `{' '}` is needed where a line ends in a space.
- `RichText` keeps its rule of needing a size. `Text` is the element to use.

### What a span can set

| | Properties |
| --- | --- |
| Always | `color`, `background-color`, `font-family`, `font-size`, `font-weight`, `font-style`, `letter-spacing`, `line-height`, `text-decoration`, `text-transform` |
| In `:hover`, `:active`, `:focus` and `:focus-visible` | `color`, `background-color`, `text-decoration` |

A span inherits these from its text, except `background-color`. `em` is relative to the text's font size, and a unitless or `normal` line height is multiplied by the span's own font size. Other properties are ignored. State styles cannot change size, so hovering a link never moves the text around it.

QSS selects spans by kind, class, id and ancestors, as for any other element.

## Contract

A text node gains `runs`:

```ts
interface NativeUiSurfaceTextRunProjection {
  text: string
  /** What the span sets. Everything else comes from the node's style. */
  style?: NativeUiSurfaceTextRunStyle
  /** Present on links and on spans the author named. */
  id?: string
  /** Omitted for `link`. */
  role?: string
  intent?: NativeUiSurfaceIntentProjection
  accessibility?: { label?: string, disabled?: boolean }
  stateStyles?: Partial<Record<PseudoState, NativeUiSurfaceTextRunStyle>>
}
```

- **`text` is still the whole paragraph,** and the runs joined together always equal it. An older renderer ignores `runs` and shows plain text.
- **`runs` is written only when needed.** Interpolated strings without a span compile to the same surface as today.
- Runs hold strings instead of offsets, because TypeScript counts UTF-16 units and Rust counts bytes.

## Layout

`nativeUiTextLayout` and `quaui::text::layout` hold one line breaker per language. It takes the runs, the node's style, a width and the host's measure, and returns lines of fragments:

| Fragment field | Meaning |
| --- | --- |
| `run`, `text` | The piece of a run on this line, with white space collapsed and `text-transform` applied |
| `x`, `width` | Its horizontal extent in the content box, after `text-align` |
| `baseline` | The line's baseline |
| `top`, `height` | The line box of its font, for its background and hit testing. Text drawn there with this line height sits on `baseline` |

The rules are CSS inline layout, which I checked in Chromium:

- White space collapses across span edges.
- The start of a span is not a place to break. `un<Span>do</Span>` stays together.
- A span can wrap in the middle and then has one fragment per line.
- Spaces at the end of a line hang. Their font still counts for the height of the line.
- A run is measured whole on each line, because fonts kern across spaces.
- Punctuation that cannot start or end a line stays with its neighbor, and a line can break after the hyphen of `well-known`.
- The runs of a line share a baseline. The line is as tall as the furthest extents above and below it, including the text's own style even where no run uses it.

**Measuring stays one function.** The line breaker measures each piece with the existing `TextMeasure` and `measureText`, so hosts keep working. A host can also report a font's ascent. The default is 0.8 of the font size with a descent of 0.2, centered in the line. A paragraph without runs does not go through the line breaker and keeps its current size.

The DOM backend does not use it for painting. It creates real inline `<span>` elements and lets the browser wrap them. `createDomTextMeasure` measures the same elements, so layout and paint agree.

## Links

A span with `onClick` is a link:

- **Role:** `link`. `role="button"` is also accepted.
- **Focus:** it is a Tab stop after its text node, in document order. `SurfaceFocus` and `Focus` treat it like a node, with the same ids, `press` and `step`. Enter activates it, as for an HTML link.
- **Hit testing:** any of its fragments. `node_at` still returns the text node. The new `run_at` finds the run at a point of the layout, and `surface.run(id)` finds a link by id.
- **Ids:** a link without one gets `Span:N`. An id must be unique among nodes and spans.
- **Inside a `Button` or `Label`,** `onClick` on a span is a compile error in TSX and is dropped in Rust, because the whole element is already one target.

## Backends

| Backend | How it paints |
| --- | --- |
| DOM | Inline `<span>` elements, kept across updates by id or position |
| Scene | One host text node per fragment, using the existing `setNodeText` |
| Native | The host reads the fragments and draws each one with its own text drawing |

The scene backend needs `measureText`, which Cocos, Godot and Unity already have. A host without it uses the shared estimate.

`text-overflow: ellipsis` cuts the last visible fragment and drops the ones after it.

## QuaEngine

What it had before:

- **Web dialogue** styles each span as an inline-block (`render/vue/src/styles/base.scss`), because animations can move, scale and rotate a span.
- **The native renderer** copies that inline-block layout for dialogue (`InlineTextDrawParams`).
- **Cocos, Godot and Unity** build a markup string for `setNodeRichText`. Reading the code, Godot strips the tags, so its dialogue has no span styles. Godot and Unity also do not decode `&amp;` and `&lt;`, so a line containing `&` or `<` would show the escape.

What changed, in the same work as the submodule update:

1. **Native renderer:** screens draw `runs` from the shared fragments with its font atlas as the measure. Each line of a link is a command of its own that pointer, focus and controller code finds like a button.
2. **Scene renderer:** screens get spans from QuaUI's scene backend, and hit-test the host nodes of links. `measureText` gained a single-line mode that also returns the baseline.
3. **Scene dialogue** moves from markup to the shared fragments. This gives Godot its span styles and removes the escaping problem. `setNodeRichText` stays in the host API for custom renderers.
4. **Generative package:** its copy of the types learns `Span` and `runs`.
5. **Docs and skill files.**

What stays:

- **Dialogue documents** (`rich-text` with blocks and spans) keep their format, so saved games and QPKs do not change.
- **Web and native dialogue** keep their inline-block layout. Its spans can be transformed one by one and it reveals text as it types, which paragraph text does not do.

## Limits

- **No bidirectional reordering** outside the DOM backend. Runs are placed left to right.
- **Kerning and ligatures** do not cross a span edge outside the DOM backend. Browsers can join them when the font is the same.
- **A fallback font** with its own `normal` line height does not make a line taller outside the DOM backend.
- **The scene hosts** paint a run's `background-color` and `text-decoration` as boxes behind and under the fragment.
- **Unity's text component** has no letter spacing, as today.
- **Godot** has a bold or slanted face only when one is registered, so its host emboldens or slants the regular one.
- **Screens in QuaEngine** are laid out with the shared estimate, not with the real fonts. This is already so for plain text without a size, and mixed text does not change it.

## Tests

- `test/fixtures/text-layout.json`: widths, white space, wide characters, mixed sizes and alignment, with expectations written by hand and replayed in both languages.
- The same paragraphs in Chromium, comparing line breaks and heights with a measure based on the browser's fonts.
- New cases in the intrinsic, rosetta, events and focus fixtures.
- The todo example gains a sentence with a link in both languages.
- In QuaEngine: native renderer, scene host and dialogue tests, including a line with `&` and `<`.

## Not included

Nested spans, inline images and icons, superscript and subscript, ruby, justified text, Markdown or HTML parsing, and selecting text in hosts that draw their own.

## Order of work

1. Interpolated strings in `Text`, `Label` and `Button`. This is useful alone and does not change the contract.
2. The contract, `Span` in both languages and the shared line breaker.
3. The DOM and scene backends, the todo host, focus and hit testing.
4. QuaEngine.
5. Docs in both languages.
