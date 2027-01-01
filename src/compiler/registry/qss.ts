import type {
  NativeQssPropertyDefinition,
  NativeQssPropertyValueDefinition,
} from '../model/types.js'

export const nativeQssPseudoStates = [
  'hover',
  'active',
  'focus',
  'focus-visible',
  'disabled',
  'enabled',
  'checked',
  'indeterminate',
  'selected',
  'open',
  'root',
] as const

const imageFitValues = [
  value('cover', 'Scale the image to cover the paint box while preserving aspect ratio.'),
  value('contain', 'Scale the image to fit inside the paint box while preserving aspect ratio.'),
  value('fill', 'Stretch the image to fill the paint box.'),
  value('none', 'Use the image intrinsic size without scaling.'),
  value('scale-down', 'Use the smaller result of none or contain.'),
] as const

const backgroundPositionValues = [
  value('left', 'Align the background image to the left edge.'),
  value('center', 'Align the background image to the center on the omitted axis.'),
  value('right', 'Align the background image to the right edge.'),
  value('top', 'Align the background image to the top edge.'),
  value('bottom', 'Align the background image to the bottom edge.'),
  value('left top', 'Align the background image to the top-left corner.'),
  value('center top', 'Align the background image to the top center.'),
  value('right top', 'Align the background image to the top-right corner.'),
  value('left bottom', 'Align the background image to the bottom-left corner.'),
  value('center bottom', 'Align the background image to the bottom center.'),
  value('right bottom', 'Align the background image to the bottom-right corner.'),
  value('50% 50%', 'Align the background image by percentage origin.', '$1% $2%'),
] as const

const easingValues = [
  value('ease', 'Start quickly and slow down (default).'),
  value('linear', 'Keep a constant speed.'),
  value('ease-in', 'Start slowly.'),
  value('ease-out', 'End slowly.'),
  value('ease-in-out', 'Start and end slowly.'),
  value('cubic-bezier(0.19, 1, 0.22, 1)', 'Follow a custom curve.'),
  value('steps(4)', 'Jump at the end of each of four equal parts.'),
  value('step-end', 'Jump at the end.'),
] as const

const spacingValues = [
  value('8px', 'Use eight logical pixels of spacing.', '8px'),
  value('12px', 'Use twelve logical pixels of spacing.', '12px'),
  value('16px', 'Use sixteen logical pixels of spacing.', '16px'),
] as const

const alignItemsValues = [
  value('flex-start', 'Align structural children to the cross-axis start edge.'),
  value('center', 'Center structural children on the cross axis.'),
  value('flex-end', 'Align structural children to the cross-axis end edge.'),
  value('stretch', 'Stretch children without a cross-axis size to fill the line (default).'),
] as const

const alignSelfValues = [
  value('auto', 'Inherit the parent container align-items value.'),
  value('flex-start', 'Align this child to the cross-axis start edge.'),
  value('center', 'Center this child on the cross axis.'),
  value('flex-end', 'Align this child to the cross-axis end edge.'),
  value('stretch', 'Stretch this child across the line when it has no cross-axis size.'),
] as const

const justifyContentValues = [
  value('flex-start', 'Pack structural children from the main-axis start edge.'),
  value('center', 'Center structural children on the main axis.'),
  value('flex-end', 'Pack structural children toward the main-axis end edge.'),
  value('space-between', 'Distribute remaining main-axis space between children.'),
  value('space-around', 'Distribute remaining main-axis space around children.'),
  value('space-evenly', 'Distribute remaining main-axis space evenly between and around children.'),
] as const

const boxSizingValues = [
  value('border-box', 'Treat QSS width and height as final native surface bounds.'),
  value('content-box', 'Expand QSS width and height by resolved padding and border width before projection.'),
] as const

const pointerEventsValues = [
  value('auto', 'Allow this node to dispatch its resolved native UI intent.'),
  value('none', 'Render this node while omitting its own pointer intent from the resolved projection.'),
] as const

const cursorValues = [
  value('default', 'The arrow.'),
  value('pointer', 'A hand, for links and buttons.'),
  value('text', 'A text caret.'),
  value('grab', 'Something that can be dragged.'),
  value('grabbing', 'Something being dragged.'),
  value('move', 'Something that can be moved.'),
  value('col-resize', 'A column edge or vertical splitter.'),
  value('row-resize', 'A row edge or horizontal splitter.'),
  value('not-allowed', 'An action that is not available.'),
] as const

export const nativeQssProperties = [
  property('align-content', 'p1', true, 'Multi-line flex and grid track distribution along the cross/block axis.', justifyContentValues),
  property('align-items', 'p1', true, 'Static Row / Column / Grid cross-axis child alignment consumed by native UI projection compilation.', alignItemsValues),
  property('align-self', 'p1', true, 'Per-child cross-axis alignment override for Row / Column / Grid layout (child property).', alignSelfValues),
  property('aspect-ratio', 'p1', true, 'Preferred width-to-height ratio used when one box dimension is auto.', [
    value('16 / 9', 'Widescreen 16:9 aspect ratio.'),
    value('1', 'Square 1:1 aspect ratio.'),
    value('auto', 'Use intrinsic or content sizing.'),
  ]),
  property('background', 'p1', true, 'Shorthand for background color, asset/gradient image, position, size, and repeat.'),
  property('background-color', 'p0', true, 'Fill color for panels, buttons, and box surfaces.'),
  property('border', 'p1', true, 'Shorthand for uniform border width, style, and color.'),
  property('border-top', 'p1', true, 'Shorthand for top edge border width, style, and color.'),
  property('border-right', 'p1', true, 'Shorthand for right edge border width, style, and color.'),
  property('border-bottom', 'p1', true, 'Shorthand for bottom edge border width, style, and color.'),
  property('border-left', 'p1', true, 'Shorthand for left edge border width, style, and color.'),
  property('border-image', 'p1', true, 'Shorthand for nine-slice border-image source, slice, width, and repeat.'),
  property('border-color', 'p0', true, 'Border color for rectangular surfaces.'),
  property('border-top-color', 'p0', true, 'Top edge border color; overrides border-color for that side.'),
  property('border-right-color', 'p0', true, 'Right edge border color; overrides border-color for that side.'),
  property('border-bottom-color', 'p0', true, 'Bottom edge border color; overrides border-color for that side.'),
  property('border-left-color', 'p0', true, 'Left edge border color; overrides border-color for that side.'),
  property('border-radius', 'p0', true, 'Corner radius in logical stage pixels.'),
  property('border-top-left-radius', 'p0', true, 'Top-left corner radius; overrides border-radius for that corner.'),
  property('border-top-right-radius', 'p0', true, 'Top-right corner radius; overrides border-radius for that corner.'),
  property('border-bottom-right-radius', 'p0', true, 'Bottom-right corner radius; overrides border-radius for that corner.'),
  property('border-bottom-left-radius', 'p0', true, 'Bottom-left corner radius; overrides border-radius for that corner.'),
  property('border-width', 'p0', true, 'Border width in logical stage pixels.'),
  property('border-top-width', 'p0', true, 'Top edge border width in logical stage pixels; overrides border-width for that side.'),
  property('border-right-width', 'p0', true, 'Right edge border width in logical stage pixels; overrides border-width for that side.'),
  property('border-bottom-width', 'p0', true, 'Bottom edge border width in logical stage pixels; overrides border-width for that side.'),
  property('border-left-width', 'p0', true, 'Left edge border width in logical stage pixels; overrides border-width for that side.'),
  property('color', 'p0', true, 'Text foreground color.'),
  property('cursor', 'p1', true, 'Pointer shape over this box and everything in it.', cursorValues),
  property('font-family', 'p0', true, 'Font family name resolved by native font assets.'),
  property('font-size', 'p0', true, 'Font size in logical stage pixels.'),
  property('font-weight', 'p0', true, 'Font weight numeric or keyword value.', [
    value('normal', 'Use the normal font weight.'),
    value('bold', 'Use the bold font weight.'),
    value('400', 'Use numeric normal font weight.'),
    value('600', 'Use numeric semibold font weight.'),
    value('700', 'Use numeric bold font weight.'),
  ]),
  property('line-height', 'p0', true, 'Text line height as a number or logical length.'),
  property('text-align', 'p0', true, 'Text alignment for text leaves.', [
    value('left', 'Align text to the left.'),
    value('center', 'Center text horizontally.'),
    value('right', 'Align text to the right.'),
    value('justify', 'Justify text lines.'),
  ]),
  property('object-fit', 'p0', true, 'Image fitting mode for image-like leaves.', imageFitValues),
  property('object-position', 'p1', true, 'Image origin for image-like leaves.', backgroundPositionValues),
  property('display', 'p1', true, 'Container layout mode or visibility suppression.', [
    value('none', 'Hide the node and remove it from layout.'),
    value('block', 'Lay out children vertically as CSS blocks.'),
    value('flex', 'Lay out children with CSS Flexbox.'),
    value('grid', 'Lay out children with CSS Grid.'),
  ]),
  property('position', 'p1', true, 'Static native structural layout positioning subset.', [
    value('relative', 'Participate in Row / Column / Grid structural flow.'),
    value('absolute', 'Use resolved bounds relative to the structural parent without advancing flow.'),
    value('fixed', 'Place at stage coordinates with left / top, out of flow, as the x / y props do.'),
    value('sticky', 'Stay in flow, and at the insets from the edges of the nearest Scroll while it scrolls.'),
  ]),
  property('inset', 'p1', true, 'Static logical inset shorthand used to derive native surface bounds when parent bounds are known.'),
  property('left', 'p1', true, 'Resolved logical x coordinate for static native surface bounds.'),
  property('right', 'p1', true, 'Static right logical inset used to derive x when parent bounds and width are known.'),
  property('top', 'p1', true, 'Resolved logical y coordinate for static native surface bounds.'),
  property('bottom', 'p1', true, 'Static bottom logical inset used to derive y when parent bounds and height are known.'),
  property('width', 'p1', true, 'Resolved non-negative logical width for static native surface bounds.'),
  property('height', 'p1', true, 'Resolved non-negative logical height for static native surface bounds.'),
  property('justify-content', 'p1', true, 'Static Row / Column main-axis child distribution consumed by native UI projection compilation.', justifyContentValues),
  property('min-width', 'p1', true, 'Minimum logical width used to clamp static native surface bounds.'),
  property('max-width', 'p1', true, 'Maximum logical width used to clamp static native surface bounds.'),
  property('min-height', 'p1', true, 'Minimum logical height used to clamp static native surface bounds.'),
  property('max-height', 'p1', true, 'Maximum logical height used to clamp static native surface bounds.'),
  property('box-sizing', 'p1', true, 'Deterministic QSS fallback bounds sizing consumed by native UI projection compilation.', boxSizingValues),
  property('padding', 'p1', true, 'Padding shorthand emitted as native edge inset style IR.'),
  property('padding-left', 'p1', true, 'Left padding emitted as native edge inset style IR.'),
  property('padding-right', 'p1', true, 'Right padding emitted as native edge inset style IR.'),
  property('padding-top', 'p1', true, 'Top padding emitted as native edge inset style IR.'),
  property('padding-bottom', 'p1', true, 'Bottom padding emitted as native edge inset style IR.'),
  property('margin', 'p1', true, 'Static Row / Column / Grid child outer spacing consumed by native UI projection compilation.', spacingValues),
  property('margin-left', 'p1', true, 'Static left outer spacing consumed by native UI projection compilation.', spacingValues),
  property('margin-right', 'p1', true, 'Static right outer spacing consumed by native UI projection compilation.', spacingValues),
  property('margin-top', 'p1', true, 'Static top outer spacing consumed by native UI projection compilation.', spacingValues),
  property('margin-bottom', 'p1', true, 'Static bottom outer spacing consumed by native UI projection compilation.', spacingValues),
  property('gap', 'p1', true, 'Static Row / Column / Grid child spacing consumed by native UI projection compilation.', spacingValues),
  property('row-gap', 'p1', true, 'Static vertical child spacing consumed by native UI projection compilation.', spacingValues),
  property('flex', 'p1', true, 'Shorthand for flex-grow, flex-shrink, and flex-basis.', [
    value('1', 'Grow and shrink equally from a zero basis (1 1 0px).'),
    value('auto', 'Grow and shrink from the item size (1 1 auto).'),
    value('none', 'Inflexible item sized from its own bounds (0 0 auto).'),
  ]),
  property('flex-direction', 'p1', true, 'Main-axis direction for flex containers.', [
    value('row', 'Lay out flex items left to right (default).'),
    value('column', 'Lay out flex items top to bottom.'),
    value('row-reverse', 'Lay out flex items right to left.'),
    value('column-reverse', 'Lay out flex items bottom to top.'),
  ]),
  property('flex-grow', 'p1', true, 'Proportion of remaining main-axis free space this child claims in a flex container.', [
    value('0', 'Do not grow (default).'),
    value('1', 'Claim an equal share of free space.'),
  ]),
  property('flex-shrink', 'p1', true, 'Proportion of main-axis overflow this child absorbs in a flex container.', [
    value('1', 'Shrink proportionally (default).'),
    value('0', 'Do not shrink.'),
  ]),
  property('flex-basis', 'p1', true, 'Initial main-axis size used for flex grow/shrink calculations.', [
    value('auto', 'Use the resolved QSS bounds width or height (default).'),
    value('0', 'Treat the initial main size as zero before distribution.'),
    value('120px', 'Set an explicit logical initial main size.', '$1px'),
  ]),
  property('flex-wrap', 'p1', true, 'Whether a flex container breaks its children onto several lines.', [
    value('nowrap', 'Keep all children on one line (default).'),
    value('wrap', 'Start a new line when the next child does not fit.'),
    value('wrap-reverse', 'Wrap lines in reverse cross-axis order.'),
  ]),
  property('grid-template-columns', 'p1', true, 'Explicit column track list for a Grid (px, %, fr, auto, minmax, repeat).', [
    value('repeat(3, 1fr)', 'Three equal columns.', 'repeat(${1:3}, 1fr)'),
    value('200px 1fr', 'Fixed sidebar and flexible main column.'),
  ]),
  property('grid-template-rows', 'p1', true, 'Explicit row track list for a Grid (px, %, fr, auto, minmax, repeat).', [
    value('repeat(2, 1fr)', 'Two equal rows.', 'repeat(${1:2}, 1fr)'),
  ]),
  property('grid-auto-columns', 'p1', true, 'Size of implicit Grid columns.'),
  property('grid-auto-rows', 'p1', true, 'Size of implicit Grid rows.'),
  property('grid-auto-flow', 'p1', true, 'Auto-placement direction and packing mode for Grid items.', [
    value('row', 'Fill each row in turn (default).'),
    value('column', 'Fill each column in turn.'),
    value('row dense', 'Fill rows and backfill earlier gaps.'),
    value('column dense', 'Fill columns and backfill earlier gaps.'),
  ]),
  property('grid-column', 'p1', true, 'Shorthand for grid-column-start and grid-column-end (e.g. span 2, 1 / 3).'),
  property('grid-column-start', 'p1', true, 'Starting vertical grid line or span for a Grid child.'),
  property('grid-column-end', 'p1', true, 'Ending vertical grid line or span for a Grid child.'),
  property('grid-row', 'p1', true, 'Shorthand for grid-row-start and grid-row-end (e.g. span 2, 1 / 3).'),
  property('grid-row-start', 'p1', true, 'Starting horizontal grid line or span for a Grid child.'),
  property('grid-row-end', 'p1', true, 'Ending horizontal grid line or span for a Grid child.'),
  property('justify-items', 'p1', true, 'Default inline-axis alignment for Grid children.', alignItemsValues),
  property('justify-self', 'p1', true, 'Per-child inline-axis alignment override in a Grid.', alignSelfValues),
  property('place-content', 'p1', true, 'Shorthand for align-content and justify-content.'),
  property('place-items', 'p1', true, 'Shorthand for align-items and justify-items.'),
  property('place-self', 'p1', true, 'Shorthand for align-self and justify-self.'),
  property('column-gap', 'p1', true, 'Static horizontal child spacing consumed by native UI projection compilation.', spacingValues),
  property('overflow', 'p1', true, 'Child clipping mode emitted as resolved native UI projection metadata.', [
    value('visible', 'Allow child nodes to paint outside this node bounds.'),
    value('hidden', 'Clip child nodes to this node bounds.'),
  ]),
  property('scroll-padding', 'p1', true, 'Space a Scroll keeps free at its edges when it brings a node into view, such as the height of a sticky header.'),
  property('scroll-padding-top', 'p1', true, 'Top edge of scroll-padding.'),
  property('scroll-padding-right', 'p1', true, 'Right edge of scroll-padding.'),
  property('scroll-padding-bottom', 'p1', true, 'Bottom edge of scroll-padding.'),
  property('scroll-padding-left', 'p1', true, 'Left edge of scroll-padding.'),
  property('pointer-events', 'p1', true, 'Node-local pointer hit-test participation compiled into native UI intent projection.', pointerEventsValues),
  property('z-index', 'p1', true, 'Node z ordering emitted as resolved native UI projection metadata.'),
  property('opacity', 'p0', true, 'Surface opacity for native UI surface style IR.', [
    value('0', 'Make the surface fully transparent.'),
    value('0.5', 'Make the surface half transparent.'),
    value('1', 'Make the surface fully opaque.'),
  ]),
  property('background-image', 'p1', true, 'Package asset background image for panel-like native surfaces via asset("...").', [
    value('asset("...")', 'Reference a package-relative native asset.', 'asset("$1")'),
    value('asset("...", "images")', 'Reference a package-relative native image asset.', 'asset("$1", "images")'),
    value('linear-gradient(90deg, #10141f, #202838 50%, #080a10)', 'Render an analytic linear gradient with 2 to 8 ordered color stops.'),
    value('radial-gradient(circle at center, transparent 46%, #030407)', 'Render an analytic circle or ellipse gradient with 2 to 8 ordered color stops.'),
  ]),
  property('background-size', 'p1', true, 'Background image size. Defaults to the natural size of the image.', imageFitValues),
  property('background-position', 'p1', true, 'Background image position. Defaults to the top left.', backgroundPositionValues),
  property('background-repeat', 'p1', true, 'Background image repeat mode for native surface image backgrounds.', [
    value('no-repeat', 'Paint the background image once without tiling (default).'),
    value('repeat', 'Tile the background image on both axes.'),
    value('repeat-x', 'Tile the background image horizontally.'),
    value('repeat-y', 'Tile the background image vertically.'),
  ]),
  property('border-style', 'p1', true, 'Limited native border style subset for rectangular surfaces.', [
    value('solid', 'Render the border using border-width and border-color.'),
    value('dashed', 'Render bounded dash segments using the authored border widths and colors.'),
    value('none', 'Suppress the border regardless of border-width and border-color.'),
  ]),
  property('visibility', 'p1', true, 'Node visibility emitted as resolved native UI projection metadata.', [
    value('visible', 'Render the node when no QUI show prop overrides it.'),
    value('hidden', 'Skip the node and its children when no QUI show prop overrides it.'),
  ]),
  property('box-shadow', 'p1', true, 'One analytic outer or inset panel/button shadow projected through native style IR.', [
    value('0 18px 48px rgba(0,0,0,0.32)', 'Render one offset outer shadow.'),
    value('inset 0 2px 8px -2px rgba(0,0,0,0.4)', 'Render one inset shadow with negative spread.'),
    value('none', 'Disable the shadow.'),
  ]),
  property('clip-path', 'p2', false, 'Qua subset clipping planned for native style IR.'),
  property('backdrop-filter', 'p1', true, 'Gaussian blur applied to the content behind this element (requires Backdrop node and wgpu BackdropBlur pipeline).', [
    value('blur(32px)', 'Blur the backdrop by 32 logical pixels.'),
    value('blur(16px)', 'Blur the backdrop by 16 logical pixels.'),
    value('none', 'Disable backdrop blurring.'),
  ]),
  property('border-image-source', 'p1', true, 'Nine-slice source image for this surface via asset("...").', [
    value('asset("...")', 'Reference a package-relative native asset for nine-slice rendering.', 'asset("$1")'),
  ]),
  property('border-image-slice', 'p1', true, 'Per-edge slice insets (top right bottom left) for nine-slice rendering; append fill to paint the centre.', [
    value('4 4 4 4', 'Four logical-pixel uniform slices.'),
    value('4 4 4 4 fill', 'Uniform slices with centre fill.'),
  ]),
  property('border-image-width', 'p1', true, 'Per-edge draw widths for nine-slice rendering (defaults to slice when absent).', [
    value('4 4 4 4', 'Four logical-pixel uniform draw widths.'),
  ]),
  property('border-image-repeat', 'p1', true, 'Tiling mode for the side and centre regions of nine-slice rendering.', [
    value('stretch', 'Scale the nine-slice regions to fill (default).'),
    value('repeat', 'Tile the nine-slice regions.'),
  ]),
  property('filter', 'p1', true, 'Up to eight filter functions, applied to the node and its descendants in the order written.', [
    value('none', 'Disable filtering.'),
    value('brightness(0.5)', 'Halve the brightness.'),
    value('saturate(0.8)', 'Reduce color saturation.'),
    value('grayscale(1) sepia(1)', 'Remove color, then tint the result.'),
  ]),
  property('font-style', 'p1', true, 'Text style for native text and button label draw params.', [
    value('normal', 'Use an upright font face.'),
    value('italic', 'Use an italic font face when available.'),
  ]),
  property('letter-spacing', 'p1', true, 'Text letter spacing for native text and button label draw params.', [
    value('normal', 'Use the default letter spacing.'),
    value('0', 'Use default spacing as an explicit logical value.'),
    value('1px', 'Add one logical pixel between letters.'),
  ]),
  property('white-space', 'p1', true, 'Whitespace and wrapping policy for native text and button label draw params.', [
    value('normal', 'Collapse whitespace and allow wrapping.'),
    value('nowrap', 'Collapse whitespace and disable wrapping.'),
    value('pre', 'Preserve whitespace and disable wrapping.'),
    value('pre-line', 'Preserve line breaks while collapsing other whitespace.'),
    value('pre-wrap', 'Preserve whitespace and allow wrapping.'),
  ]),
  property('text-overflow', 'p1', true, 'Text overflow clipping policy for native text and button label draw params.', [
    value('clip', 'Clip overflowing text at the text box edge.'),
    value('ellipsis', 'Use an ellipsis marker when overflowing text is clipped.'),
  ]),
  property('text-transform', 'p1', true, 'Text casing policy for native text and button label draw params.', [
    value('none', 'Render text without casing transformation.'),
    value('uppercase', 'Transform text to uppercase before text backend layout.'),
    value('lowercase', 'Transform text to lowercase before text backend layout.'),
    value('capitalize', 'Capitalize words before text backend layout.'),
  ]),
  property('text-wrap', 'p2', false, 'Text wrapping metadata planned for native text layout.'),
  property('text-decoration', 'p1', true, 'Text decoration for native text and button label draw params.', [
    value('none', 'Render text without decoration.'),
    value('underline', 'Render text with an underline.'),
    value('line-through', 'Render text with a strike-through line.'),
  ]),
  property('text-shadow', 'p1', true, 'One blurred atlas text shadow projected through native style IR.', [
    value('0 2px 10px rgba(0,0,0,0.72)', 'Render one offset blurred text shadow.'),
    value('none', 'Disable the text shadow.'),
  ]),
  property('transform', 'p1', true, 'Translation, scale and rotation of the box with its text and descendants.', [
    value('translate(12px, 0) scale(1.05)', 'Translate and scale around the resolved transform origin.'),
    value('none', 'Use identity transform bounds.'),
  ]),
  property('transform-origin', 'p1', true, 'The point scale and rotation apply about.', backgroundPositionValues),
  property('translate', 'p1', true, 'Logical x/y translation compiled into final native surface bounds.'),
  property('scale', 'p1', true, 'Scale of the box together with its text and descendants.'),
  property('transition', 'p1', true, 'Renderer-local interpolation for native pseudo-state paint and transform changes.', [
    value('all 180ms ease-out', 'Interpolate every supported state property.'),
    value('transform 180ms ease-out', 'Interpolate resolved logical bounds.'),
    value('background-color 160ms ease, color 160ms ease', 'Interpolate surface and text colors.'),
    value('transform 220ms cubic-bezier(0.19, 1, 0.22, 1)', 'Interpolate with a custom CSS timing function.'),
    value('opacity 400ms steps(4)', 'Change in four equal steps.'),
    value('none', 'Apply state changes immediately.'),
  ]),
  property('transition-property', 'p1', true, 'Comma-separated properties interpolated on state change.'),
  property('transition-duration', 'p1', true, 'Comma-separated transition durations.'),
  property('transition-timing-function', 'p1', true, 'Comma-separated transition timing functions.', easingValues),
  property('transition-delay', 'p1', true, 'Comma-separated transition delays. A negative delay starts part-way.'),
  property('animation', 'p1', true, 'Runs @keyframes on the clock of the host, without a change of state.', [
    value('spin 1s linear infinite', 'Repeat at a constant speed.'),
    value('fade 200ms ease-out both', 'Show the first keyframe before the start and the last one after the end.'),
    value('pulse 2s ease-in-out infinite alternate', 'Run every second iteration backwards.'),
    value('none', 'Stop every animation.'),
  ]),
  property('animation-name', 'p1', true, 'Comma-separated @keyframes names.'),
  property('animation-duration', 'p1', true, 'Comma-separated lengths of one iteration.'),
  property('animation-timing-function', 'p1', true, 'Comma-separated timing functions between keyframes. A keyframe can set its own.', easingValues),
  property('animation-delay', 'p1', true, 'Comma-separated times before the start. A negative delay starts part-way.'),
  property('animation-iteration-count', 'p1', true, 'Comma-separated numbers of iterations.', [
    value('1', 'Run once.'),
    value('infinite', 'Repeat until the animation is removed.'),
  ]),
  property('animation-direction', 'p1', true, 'Comma-separated directions of the iterations.', [
    value('normal', 'Run every iteration forwards.'),
    value('reverse', 'Run every iteration backwards.'),
    value('alternate', 'Run forwards, then backwards.'),
    value('alternate-reverse', 'Run backwards, then forwards.'),
  ]),
  property('animation-fill-mode', 'p1', true, 'Comma-separated choices of what to show outside the iterations.', [
    value('none', 'Show the style of the node.'),
    value('forwards', 'Keep the last keyframe after the end.'),
    value('backwards', 'Show the first keyframe during the delay.'),
    value('both', 'Do both.'),
  ]),
  property('animation-play-state', 'p1', true, 'Comma-separated play states. Pausing keeps the current frame.', [
    value('running', 'Run.'),
    value('paused', 'Hold the current frame.'),
  ]),
  property('rotate', 'p1', true, 'Standalone CSS rotation about the transform origin.', [
    value('45deg', 'Rotate 45 degrees clockwise.'),
    value('none', 'No rotation.'),
  ]),
] as const

export type SupportedQssProperty = Extract<(typeof nativeQssProperties)[number], { nativeWgpu: true }>['name']

/** Interactive variants repaint a laid-out node. */
export const inlineStateProperties = [
  'background', 'background-color', 'color', 'opacity', 'border-color', 'border-radius',
  'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius',
  'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
  'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'line-height', 'text-decoration',
  'text-align', 'text-transform', 'text-overflow', 'white-space',
  'box-shadow', 'text-shadow', 'filter', 'backdrop-filter',
  'background-image', 'background-size', 'background-position', 'background-repeat', 'object-fit', 'object-position',
  'transform', 'translate', 'scale', 'rotate', 'transform-origin', 'cursor',
  'animation', 'animation-name', 'animation-duration', 'animation-timing-function', 'animation-delay',
  'animation-iteration-count', 'animation-direction', 'animation-fill-mode', 'animation-play-state',
] as const satisfies readonly SupportedQssProperty[]

/** What `@keyframes` can change: paint that interpolates, and transforms. None of it moves other nodes. */
export const keyframeProperties = [
  'background', 'background-color', 'color', 'opacity',
  'border-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
  'border-radius', 'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius',
  'box-shadow', 'text-shadow', 'filter', 'backdrop-filter', 'letter-spacing',
  'background-position', 'object-position',
  'transform', 'translate', 'scale', 'rotate', 'transform-origin', 'animation-timing-function',
] as const satisfies readonly SupportedQssProperty[]

function property<Name extends string, Supported extends boolean>(
  name: Name,
  phase: NativeQssPropertyDefinition['phase'],
  nativeWgpu: Supported,
  description: string,
  values?: readonly NativeQssPropertyValueDefinition[],
): NativeQssPropertyDefinition & { name: Name, nativeWgpu: Supported } {
  return {
    name,
    phase,
    nativeWgpu,
    description,
    values,
  }
}

function value(
  label: string,
  description: string,
  insertText?: string,
): NativeQssPropertyValueDefinition {
  return {
    label,
    description,
    insertText,
  }
}
