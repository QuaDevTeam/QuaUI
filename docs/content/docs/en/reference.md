---
title: "Rust and TSX reference"
description: "Side-by-side mapping between Rust quaui::prelude builders and TSX / QSS components and modifiers."
order: 7
image: "/brand/quaui.png"
---

Both authoring paths compile into the same `UiSurface` contract and produce identical layout geometry and paint commands. Use these tables to map builders and props across languages; for full signatures and type rules, see [Rust API](/docs/en/api/rust), [TSX API](/docs/en/api/tsx), and [QSS reference](/docs/en/api/qss).

All Rust element constructors, unit helpers, and `Styled` modifiers are re-exported from `quaui::prelude::*`.

## Elements and form controls

### Containers and text

| Role | Rust (`quaui::prelude`) | TSX |
| --- | --- | --- |
| Block containers | `div()` / `panel()` | `<Box>` / `<Panel>` |
| Horizontal flex row | `row()` | `<Row>` |
| Vertical flex column | `column()` | `<Column>` |
| Overlay stack | `stack()` | `<Stack>` |
| Disabled backdrop or text links | `backdrop().disabled(true)` / `rich_text(s).disabled(true)` | `<Backdrop disabled />` / `<RichText disabled>…</RichText>` |
| Disabled custom button or drag area | `div().disabled(true)` | `<Box disabled />` |
| Container and content activation | `row().on_click("open")` / `image(src).on_click("open")` | `<Row onClick="open" />` / `<Image src={src} onClick="open" />` |
| Skip this node in pointer hits | `.pointer_events_none()` | `style={{ pointerEvents: 'none' }}` |
| Modal dialog | `dialog(id, (w, h), (320, 180), "close")` | `<Dialog id={id} stage={stage} width={320} height={180} onDismiss="close" />` |
| Anchored popup | `popup(id, (w, h), anchor, (200, 120), "close")` | `<Popup id={id} stage={stage} anchor={anchor} width={200} height={120} onDismiss="close" />` |
| Edge drawer | `drawer(id, (w, h), DrawerSide::Right, 280, "close")` | `<Drawer id={id} stage={stage} side="right" size={280} onDismiss="close" />` |
| Panel and backdrop | `.panel(…)` / `.backdrop(…)` | `class` / `style` / `backdropStyle` |
| Overlay events | `.layer(\|s\| s.on_mount("shown"))` | `onMount="shown"` |
| Panel and backdrop props | `.panel(\|p\| p.p(8)).backdrop(\|b\| b.on_click("outside"))` | `panel={{ style: { padding: 8 } }} backdrop={{ onDismiss: 'outside' }}` |
| Overlay body children | `.children([text("A"), text("B")])` | `<Text>A</Text><Text>B</Text>` |
| Inner layout | `.container(column().size_full())` | `container={<Column style={{ width: '100%', height: '100%' }} />}` |
| Header and footer | `.header(text("Edit")).footer(row())` | `header={<Text>Edit</Text>} footer={<Row />}` |
| Close button | `.close_button(button("×").label("Close"))` | `closeButton={<Button ariaLabel="Close">×</Button>}` |
| Overlay stack level | `.into_element().z_index(3)` | `zIndex={3}` |
| Grid container | `grid()` | `<Grid>` |
| Scroll container | `scroll()` | `<Scroll>` |
| List and item | `list().child(list_item("Name"))` | `<List><ListItem>Name</ListItem></List>` |
| Equal-height list | `virtual_list("feed", ListWindow::new(count, row, height, y).overscan(2), render).on_scroll("scroll")` | `<VirtualList id="feed" itemCount={count} itemHeight={row} height={height} scrollY={y} overscan={2} renderItem={render} onScroll="scroll" />` |
| Render text, numbers or elements | `virtual_list("feed", window, \|i\| i)` / `list_item(1)` / `table_cell(1)` | `renderItem={i => i}` / `<ListItem>{1}</ListItem>` / `<TableCell>{1}</TableCell>` |
| Item position and full count | `.pos_in_set(i + 1).set_size(n)` | `ariaPosInSet={i + 1} ariaSetSize={n}` |
| Table with aligned columns | `table()` | `<Table>` |
| Table row, header row | `table_row()` / `table_row().header()` | `<TableRow>` / `<TableRow header>` |
| Table cell | `table_cell("Size")` / `table_cell(element)` | `<TableCell>Size</TableCell>` |
| Flexible spacer | `spacer()` | `<Spacer>` |
| Text | `text("Body")` | `<Text>Body</Text>` |
| Mixed styles in a sentence | `text("Saved ").span(span("3 files").font_bold())` | `<Text>Saved <Span style={{ fontWeight: 700 }}>3 files</Span></Text>` |
| Link in a sentence | `span("Desktop").on_click("open")` | `<Span onClick="open">Desktop</Span>` |
| Button | `button("Save")` | `<Button>Save</Button>` |
| Custom button content | `button(image(src)).label("Save")` | `<Button ariaLabel="Save"><Image src={src} /></Button>` |
| Shared slot content | `button(12)` / `button(span("OK").italic())` / `file_picker(image(src))` | `<Button>{12}</Button>` / `<Button><Span style={{ fontStyle: 'italic' }}>OK</Span></Button>` / `<FilePicker><Image src={src} /></FilePicker>` |

Explicit grid counts and table tracks are capped at 32,766 per axis. Cells beyond that limit share the last track. Use a virtual list to display a large data set.

Dialog, drawer and popup panels and backdrops are transparent by default. The panel clips overflow and intercepts clicks. The optional container keeps its own children, followed by the header, close button, body and footer. The close button uses the backdrop’s dismissal action unless you bind its own `.on_click(…)` or `onClick`.

### Forms and media

| Role | Rust (`quaui::prelude`) | TSX |
| --- | --- | --- |
| Checkbox | `checkbox(checked)` | `<Checkbox checked={checked} />` |
| Radio button | `radio(checked).name("group")` | `<Radio checked={checked} name="group" />` |
| Single-line input | `text_field(value)` | `<TextField value={value} />` |
| Password input | `text_field(value).password()` | `<TextField type="password" value={value} />` |
| Password visibility | `text_field(value).password().password_visible(show)` | `<TextField type="password" value={value} passwordVisible={show} />` |
| File picker | `file_picker("Choose").id("photos").on_change("picked").on_cancel("cancel")` | `<FilePicker id="photos" onChange="picked" onCancel="cancel">Choose</FilePicker>` |
| File type hints and multiple selection | `.accept(".png,image/jpeg").multiple(true)` | `accept=".png,image/jpeg" multiple` |
| Number input | `text_field(value).number().min(0).max(9).step(1)` | `<TextField type="number" min={0} max={9} step={1} value={value} />` |
| Keyboard hint | `.input_type(InputType::Email)` | `type="email"` (also `search`, `tel`, `url`) |
| Read-only input | `text_field(value).read_only(true)` | `<TextField readOnly value={value} />` |
| Multi-line input | `text_area(value)` | `<TextArea value={value} />` |
| Progress bar | `progress(0.6, 1.0)` | `<Progress value={0.6} />` |
| Slider | `range(value, 0..=100).step(5).on_change("volume").on_commit("save")` | `<Slider value={value} min={0} max={100} step={5} onChange="volume" onCommit="save" />` |
| Stepped slider | `slider(index, options)` | `<Slider selectedIndex={index} options={options} />` |
| Two-state switch | `switch(index, [off, on])` | `<Switch selectedIndex={index} options={[off, on]} />` |
| Drop-down select | `select(index, options)` | `<Select selectedIndex={index} options={options} />` |
| Shared action for a group of choices | `select(index, ["S", "L"]).on_change("pick")` | `<Select selectedIndex={index} options={['S', 'L']} onChange="pick" />` |
| Read the requested zero-based index | `intent.selected_index()` | `intent.metadata?.selectedIndex` |
| Label | `label("Title").for_id("field")` | `<Label for="field">Title</Label>` |
| Custom label content | `label(row()).for_id("field")` | `<Label for="field"><Row /></Label>` |
| Image | `image("cover.png")` | `<Image src="cover.png" />` / `<img>` |
| Video | `video(media)` | `<Video src="clip.mp4" />` / `<video>` |
| Audio | `audio(media)` | `<Audio src="voice.wav" />` / `<audio>` |
| 2D vector canvas | `canvas().draw(\|c\| ...)` / `.view_box(...)` | `<Canvas draw={c => ...} viewBox={...} />` |
| Embed slot | `embed().embed_type(...).embed_src(...)` | `<Embed type="..." src="..." />` |

Form controls render unstyled by default (like CSS `appearance: none`). Application state owns values, while hosts draw indicator geometry from the shared contract described in [Host integration](/docs/en/hosts).

Use a custom button to toggle `show` in application state. Password masking changes only the display. Keep surfaces and input intents containing the plain value out of logs.

### File selection in the host

`FilePicker` compiles to a `Button` with a `file` control. The host keeps the files or paths. A change intent reports `metadata.count` and `metadata.name` (the first file’s base name). Cancellation preserves the previous selection.

| Operation | Rust desktop | TypeScript / DOM |
| --- | --- | --- |
| Choose without a control | Enable `file-picker` and call `quaui_desktop::FilePickerOptions::default().accept(".txt").multiple(true).pick_files(None)` on the UI thread | Import `pickFiles` from `@quajs/quaui/web` and call `await pickFiles({ accept: ".txt", multiple: true })` on a user click. Both APIs return an empty list on cancellation |
| Open from another button | Look up a `.hidden()` picker with `surface.file_picker("photos", focus.scope())` and pass it to `quaui_desktop::pick_files` | Call `surface.openFilePicker("photos")` in the click handler. Use `style={{ display: 'none' }}` to hide the picker without a gap. Both hosts keep focus on the trigger |
| Get selected files | Enable `quaui-desktop`’s `file-picker` feature. Call `quaui_desktop::pick_files(control, Some(&window))` on activation for a `Vec<PathBuf>` | The DOM backend opens the chooser. Use `surface.files("photos")` for a `readonly File[]` |
| Build the result intent | `control.file_intent(&paths)` | `nativeUiFileIntent(control, names)`. The DOM backend calls it automatically |
| Cancellation | Empty paths select `.on_cancel(…)` | Empty names select `onCancel` |

## Layout and geometry

### Units and grid tracks

| Meaning | Rust | TSX / QSS |
| --- | --- | --- |
| Logical pixels | `120` or `px(120.0)` | `120` or `'120px'` |
| Percentage | `relative(0.5)` | `'50%'` |
| Auto size | `auto()` | `'auto'` |
| Grid fraction | `fr(1.0)` | `'1fr'` |
| Track range | `minmax(min, max)` | `'minmax(min, max)'` |
| Intrinsic minimum | `min_content()` | `'min-content'` |
| Intrinsic maximum | `max_content()` | `'max-content'` |

### Box sizing, spacing, and flex

| Property | Rust | TSX / QSS |
| --- | --- | --- |
| Size | `.w(v)` / `.h(v)` / `.size(w, h)` | `width` / `height` |
| Size bounds | `.min_w(v)` / `.min_h(v)` / `.max_w(v)` / `.max_h(v)` | `minWidth` / `minHeight` / `maxWidth` / `maxHeight` |
| Padding | `.p(v)` / `.px(v)` / `.py(v)` / `.pt/pr/pb/pl(v)` | `padding` / `paddingTop/Right/Bottom/Left` |
| Margin | `.m(v)` / `.mx(v)` / `.my(v)` / `.mt/mr/mb/ml(v)` | `margin` / `marginTop/Right/Bottom/Left` |
| Flow and wrap | `.flex_row()` / `.flex_col()` / `.flex_wrap()` / `.flex_nowrap()` | `flexDirection` / `flexWrap` |
| Gaps and alignment | `.gap(v)` / `.items_center()` / `.justify_between()` / `.self_center()` | `gap` / `alignItems` / `justifyContent` / `alignSelf` |
| Flex item sizing | `.flex_1()` / `.grow(f)` / `.shrink(f)` / `.flex_basis(v)` | `flexGrow` / `flexShrink` / `flexBasis` |

### Grid templates and placement

| Feature | Rust | TSX / QSS |
| --- | --- | --- |
| Equal tracks count | `.grid_cols(n)` / `.grid_rows(n)` | `columns={n}` / `rows={n}` |
| Explicit track list | `.grid_template_cols(tracks)` / `.grid_template_rows(tracks)` | `gridTemplateColumns` / `gridTemplateRows` |
| Append single track | `.col_track(t)` / `.row_track(t)` | `gridTemplateColumns` / `gridTemplateRows` |
| Implicit auto tracks | `.grid_auto_cols(t)` / `.grid_auto_rows(t)` | `gridAutoColumns` / `gridAutoRows` |
| Auto-placement flow | `.grid_flow_row()` / `.grid_flow_col()` / `.grid_flow_row_dense()` / `.grid_flow_col_dense()` | `gridAutoFlow` (`'row'` / `'column'` / `'row dense'` / `'column dense'`) |
| Span count | `.col_span(n)` / `.row_span(n)` | `gridColumn: 'span 2'` / `gridRow: 'span 2'` |
| Explicit track lines | `.col_start(n)` / `.col_end(n)` / `.row_start(n)` / `.row_end(n)` | `gridColumnStart` / `gridColumnEnd` / `gridRowStart` / `gridRowEnd` |
| Shorthand range | `.grid_col(start, end)` / `.grid_row(start, end)` | `gridColumn` / `gridRow` |
| Table columns | `table().grid_template_cols(tracks)` / `.grid_cols(n)` | `<Table columns="minmax(160px, 1fr) 90px">` / `columns={n}` |
| Resizable column | `table_cell(...).on_resize("name").resize(80..=400).resize_handle(style)` | `<TableCell onResize="name" resize={{ min: 80, max: 400 }}>` / `.resize-handle` |
| Cell over several columns | `table_cell(...).col_span(n)` | `<TableCell colSpan={n}>` |

### Positioning, z-index, and clipping

| Property | Rust | TSX / QSS |
| --- | --- | --- |
| Stage coordinates | `.at(x, y)` / `.fixed()` | `x={x}` `y={y}` / `position: 'fixed'` |
| Relative offsets | `.relative()` / `.top(v)` / `.right(v)` / `.bottom(v)` / `.left(v)` | `position: 'relative'` / `top` / `right` / `bottom` / `left` |
| Sticky position | `.sticky().top(0)` | `position: 'sticky'` / `top` |
| Stacking priority | `.z_index(n)` | `zIndex` |
| Scroll padding | `.scroll_p(n)` / `.scroll_{px,py,pt,pr,pb,pl}(n)` | `scrollPadding` / `scrollPaddingTop` |
| Pointer shape | `.cursor(Cursor::Grab)` / `.cursor_pointer()` | `cursor: 'grab'` |
| Overflow and clip | `.overflow_hidden()` / `scroll()` | `overflow: 'hidden' \| 'clip'` / `<Scroll>` |

## Paint, pseudo-states, and media

| Feature | Rust | TSX / QSS |
| --- | --- | --- |
| Fill and gradient | `.bg(color)` / `.bg_gradient(g)` | `backgroundColor` / `backgroundImage: 'linear-gradient(...)'` |
| Borders and radii | `.border(w)` / `.border_color(c)` / `.rounded(r)` | `borderWidth` / `borderColor` / `borderRadius` |
| Typography | `.text_color(c)` / `.text_size(px)` / `.font_weight(w)` / `.font_family(f)` / `.line_height(v)` / `.text_left()` / `.text_center()` / `.text_right()` / `.text_justify()` / `.truncate()` | `color` / `fontSize` / `fontWeight` / `fontFamily` / `lineHeight` / `textAlign` / `textOverflow` |
| Opacity and shadow | `.opacity(f)` / `.shadow(...)` | `opacity` / `boxShadow` |
| Transform | `.translate(x, y)` / `.scale(s)` / `.scale_xy(x, y)` / `.rotate(deg)` / `.transform(f)` / `.origin(x, y)` | `translate` / `scale` / `rotate` / `transform` / `transformOrigin` |
| Filter, in order | `.grayscale(1).sepia(1).blur(2)` | `filter: 'grayscale(1) sepia(1) blur(2px)'` |
| Background image | `.bg_image(asset)` with `.bg_size` / `.bg_position` / `.bg_repeat` | `backgroundImage: 'asset(...)'` with `backgroundSize` / `backgroundPosition` / `backgroundRepeat` |
| WGSL layer shaders | `.shader(LayerShader::new(wgsl).with_data(...))` | `shaders={[{ wgsl, progress, params, data }]}` |
| State styles | `.hover(...)` / `.active(...)` / `.focus(...)` / `.focus_visible(...)` / `.checked(...)` / `.when(disabled, ...)` | `:hover` / `:active` / `:focus` / `:focus-visible` / `:checked` / `:disabled` |
| Transitions | `.transition(prop, ms, easing)` / `.transition_delayed(prop, ms, easing, delay)` | `transition: 'opacity 120ms ease-out'` |
| Transition timing | `Easing::CubicBezier([x1, y1, x2, y2])` / `Easing::Steps(4, StepPosition::End)` / a negative delay | `cubic-bezier(x1, y1, x2, y2)` / `steps(4, end)` / a negative delay |
| Keyframes | `keyframes("pulse").from(\|k\| ...).at(50, \|k\| ...).to(\|k\| ...)` | `'@keyframes pulse': { from: {...}, '50%': {...}, to: {...} }` or QSS `@keyframes` |
| Easing of one keyframe | `k.easing(Easing::EaseIn)` | `animationTimingFunction` in the keyframe |
| Animations | `.animate(Animation::new(&pulse, 1200).easing(e).delay(ms))`, once per animation | `animation: 'pulse 1200ms ease-out 100ms'`, comma-separated |
| Animation playback | `.repeat()` / `.times(n)` / `.reverse()` / `.alternate()` / `.alternate_reverse()` / `.fill(AnimationFill::Both)` / `.paused(true)` on `Animation` | `animationIterationCount` / `animationDirection` / `animationFillMode` / `animationPlayState` |
| Animations of a state | `.hover(\|s\| s.animate(...))` / `s.animate_none()` / `s.animation_paused(true)` | `':hover': { animation: '...' }` / `'none'` / `animationPlayState: 'paused'` |
| Transition and animation engine for native and scene hosts | `quaui::motion::Motion` | `SurfaceMotion` (`@quajs/quaui/runtime`) |
| Reversible page fades in milliseconds | `quaui::page::{PageTransition, PageTransitionSpec}` | `PageTransition`, `PageTransitionSpec` (`@quajs/quaui/runtime`) and `setPageOpacity(value)` on DOM surfaces |
| Reusable styles | `class(\|e\| ...)` + `.class(&style)` | `class` and QSS selectors |
| Media fit and lazy load | `.object_fit(fit)` / `.object_position(x, y)` / `.loading(ImageLoading::Lazy)` | `objectFit` / `objectPosition` / `loading="lazy"` |

## Interaction and queries

| Feature | Rust | TSX / TypeScript |
| --- | --- | --- |
| Click action | `.on_click("name")` / `.on_click_with(&mut actions, cb)` | `onClick="name"` |
| Component mount, update, unmount | `.on_mount(...)` / `.on_update(...)` / `.on_unmount(...)` | `onMount` / `onUpdate` / `onUnmount` |
| Edit and submit | `.on_change("name")` / `.on_submit("name")` | `onChange="name"` / `onSubmit="name"` |
| Focus events | `.on_focus("name")` / `.on_blur("name")` | `onFocus` / `onBlur` |
| Default Escape intent | `focus.dismiss()` → `Option<(&str, &Intent)>` | `focus.dismiss()` → `SurfaceNodeIntent` or `undefined` |
| Focus control | `.auto_focus(b)` / `.modal(b)` | `autoFocus` / `modal` |
| Scroll and input | `.on_scroll("name")` / `.on_key_down(...)` / `.on_pointer_{down,up,move,enter,leave}(...)` | `onScroll` / `onKeyDown` / `onPointer{Down,Up,Move,Enter,Leave}` |
| Identity and scroll | `.id(id)` / `.role(s)` / `.label(s)` / `.pressed(b)` / `.disabled(b)` / `.scroll_x(x).scroll_y(y)` | `id` / `role` / `ariaLabel` / `ariaPressed` / `disabled` / `scrollX` / `scrollY` |
| Accessibility state | `.expanded(b)` / `.selected(b)` / `.level(n)` | `ariaExpanded` / `ariaSelected` / `ariaLevel` |
| Table semantics | `.sort(Sort::Ascending)` / `.row_count(n)` / `.row_index(n)` | `ariaSort="ascending"` / `ariaRowCount` / `ariaRowIndex` |
| Wheel, context menu, double-click | `.on_wheel("name")` / `.on_context_menu("name")` / `.on_double_click("name")` | `onWheel` / `onContextMenu` / `onDoubleClick` |
| Dragging | `.drag(Drag::new().data("3").axis_x())` / `.on_drag_start(...)` / `.on_drag(...)` / `.on_drag_end(...)` | `drag={{ data: '3', axis: 'x' }}` / `onDragStart` / `onDrag` / `onDragEnd` |
| Drop target | `.on_drop("name")` / `.on_drag_enter(...)` / `.on_drag_leave(...)` | `onDrop` / `onDragEnter` / `onDragLeave` |
| Splitter | `.drag(Drag::new().size(240).limits(160..=480))` | `drag={{ size: { value: 240, min: 160, max: 480 } }}` |
| Pointer session for native and scene hosts | `quaui::pointer::Pointer` | `SurfacePointer` (`@quajs/quaui/runtime`) |
| Drags between DOM surfaces | — | `createDomPointer()` (`@quajs/quaui/web`) |
| Focus session for native and scene hosts | `quaui::focus::Focus` | `SurfaceFocus` (`@quajs/quaui/runtime`) |
| Lines and links of mixed text | `node.text_layout(&mut measure)` / `layout.run_at(x, y)` / `surface.run(id)` | `nativeUiNodeTextLayout(node, measure)` / `nativeUiRunAt(layout, x, y)` / `nativeUiSurfaceRun(surface, id)` |
| Post-compile & canvas queries | `surface.node(id)` / `rect(id)` / `client_rect(id)` / `scroll_metrics(id)` / `scroll_into_view(...)` / `node_at(x, y)` / `scroll_at(x, y)` / `pointer_target(x, y, skip)` / `local_point(id, x, y)` / `canvas_hit_test(id, x, y)` / `layout_changes(&prev)` | `nativeUiSurfaceNode(surface, id)` / `node.bounds` / `nativeUiClientRect` / `nativeUiScrollMetrics` / `nativeUiScrollIntoView` / `nativeUiNodeAt` / `nativeUiScrollAt` / `nativeUiPointerTarget` / `nativeUiLocalPoint` / `nativeUiSurfaceCanvasHitTest` / `nativeUiLayoutChanges` |
| Sticky offset for custom hosts | `quaui::sticky_shift(node, Some(scrolled_view(scroll)))` | `nativeUiStickyShift(node, nativeUiScrolledView(scroll))` |
| Retained local updates | `PreparedSurface::set_scroll_offset` / `set_canvas` / `update_canvas` / `set_shaders` / `update_shader` | `PreparedSurface` (`@quajs/quaui/runtime`) and DOM `setCanvas` / `setShaders` / `updateShader` |

Cross-language parity cases for every style modifier and layout rule live in `test/fixtures/{layout,intrinsic,rosetta,events,focus,sticky,pointer}.tsx` alongside their Rust twins under `native/tests/`. Both languages also replay the line breaks in `test/fixtures/text-layout.json`.

## Desktop window configuration

| Capability | Rust `WindowOptions` | TypeScript `WindowOptions` |
| --- | --- | --- |
| Window or offscreen target | `mode`, `title` | `mode`, `title` |
| Borderless fullscreen with automatic presentation | `mode: WindowMode::Fullscreen` | `mode: "fullscreen"` |
| Size, client or outer bounds, position | `size`, `size_basis`, `min_size`, `max_size`, `position` | `size`, `sizeBasis`, `minSize`, `maxSize`, `position` |
| System chrome, alpha and corners | `decorations`, `transparent`, `corner_radius` | `decorations`, `transparent`, `cornerRadius` |
| Floating and window controls | `always_on_top`, `resizable`, `minimizable`, `maximizable`, `closable` | `alwaysOnTop`, `resizable`, `minimizable`, `maximizable`, `closable` |

| Host measurement | Rust desktop | TypeScript Web |
| --- | --- | --- |
| Logical extent, backing pixels and display scale | `WindowSurface::viewport()`, `WindowViewport::from_window(window)`, `WindowViewport::from_logical(size, scale)` | `observeDomViewport(container, callback)` reports `width`, `height`, `physicalWidth`, `physicalHeight` and `devicePixelRatio`; `setPixelRatio(ratio)` on DOM surfaces sets the `Canvas` bitmap density |
