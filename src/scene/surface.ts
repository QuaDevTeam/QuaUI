import type { NativeQssInteractivePseudoState as State, NativeQssResolvedStyle as Style } from '../compiler/model/qss.js'
import type { NativeUiSurfaceNodeProjection as Node, NativeUiSurfaceRect as Rect } from '../compiler/model/surface.js'
import { nativeUiSurfaceIndicator, type NativeUiSurfaceIndicator } from '../compiler/shared/indicator.js'
import { nativeUiPaintedText } from '../compiler/shared/controls.js'
import { nativeUiNodeTextLayout, nativeUiRunStyle, type NativeUiTextLayout } from '../compiler/shared/text-layout.js'
import type { NativeUiTextMeasure } from '../compiler/projection/text-measure.js'
import { LAZY_IMAGE_MARGIN } from '../compiler/shared/assets.js'
import { applyColorMatrices, mergeColorMatrices, nativeUiFilterSteps, type NativeUiColorMatrix } from '../compiler/shared/filter.js'
import { establishesStackingContext, nativeUiNodeScrollMetrics, paintOrderFor } from '../compiler/shared/query.js'

import type { NativeUiMotionFrame, SurfaceMotion } from '../compiler/shared/motion.js'
import { contentBox, insideNode, layoutBox, nativeUiScrolledView, nativeUiStickyShift, onStage, paddingBox, paintedRotation, paintedScale, rotatePoint, scrolledBy, STAGE, type Space } from '../compiler/shared/space.js'

export type { NativeUiColorMatrix } from '../compiler/shared/filter.js'
export type { NativeUiSurfaceIndicator } from '../compiler/shared/indicator.js'

type Point = Pick<Rect, 'x' | 'y'>
type ImageSize = Partial<Pick<Rect, 'width' | 'height'>>
export type ScenePaintState = 'hover' | 'active' | 'focus-visible'

/**
 * Drawing operations used by the scene backend. Coordinates are logical units.
 * Colors already include the CSS `filter` of the node and its ancestors.
 */
export interface ScenePaintHost<Handle> {
  /**
   * `x` and `y` place the node's top-left corner. `scaleX`, `scaleY` and the
   * clockwise `rotation` in degrees then scale and turn it about that corner
   * together with its contents and children, so `width`, `height`, `clip` and
   * everything set on the node are before scaling. They are 1 and 0 for a node
   * without a CSS transform.
   *
   * `blur` is the standard deviation, in the node's units, of a Gaussian blur of
   * the node drawn together with its children. A host that cannot draw them
   * into a texture first can ignore it.
   */
  setNodeTransform: (handle: Handle, transform: Partial<Rect> & { scaleX?: number, scaleY?: number, rotation?: number, zIndex?: number, opacity?: number, blur?: number, clip?: Rect }) => void
  setNodeBoxStyle?: (handle: Handle, style: Style & { shape?: 'chevron-down' }) => void
  setNodeColor?: (handle: Handle, color?: string) => void
  /**
   * A checkbox's check or dash, a radio's dot or a progress fill, in the
   * node's local coordinates and `color`. Called with no mark to clear it.
   */
  setNodeIndicator?: (handle: Handle, mark: NativeUiSurfaceIndicator | undefined, color: string) => void
  /** Paint a `Canvas` node's vector draw list inside its content box (local coordinates). */
  setNodeCanvas?: (handle: Handle, canvas: Node['canvas'], contentBounds: Rect) => void
  setNodeText: (handle: Handle, text: string, style: {
    fontSize: number
    fontFamily: string
    color: string
    lineHeight: number
    align: string
    letterSpacing?: number
    fontWeight?: Style['fontWeight']
    fontStyle?: Style['fontStyle']
    padding?: Style['padding']
    verticalAlign: 'center' | 'top'
    /** False for a piece of a line that is already broken, which must stay on one line. */
    wrap?: false
    /** An empty text field's placeholder. Hosts paint it in a muted color. */
    placeholder?: boolean
  }) => void
}

export interface SceneSurfaceHost<Handle, Image extends ImageSize> extends ScenePaintHost<Handle> {
  createNode: (kind: string, options: { parent: Handle, name?: string }) => Handle
  /**
   * A tiled sprite repeats from the node's top-left corner at the size in
   * `tile`. Apply the at most 8 matrices in `filter.color` in order to the
   * image's straight-alpha sRGB colors.
   */
  setNodeSprite: (handle: Handle, image: Image, options: { mode: 'sprite' | 'tiled', tile?: { width: number, height: number }, filter?: { blur?: number, color?: readonly NativeUiColorMatrix[] } }) => void
}

function sceneVariant(node: Node, state?: ScenePaintState) {
  const variants = node.stateStyles
  if (state === 'focus-visible') return variants?.['focus-visible'] ?? variants?.focus
  if (state === 'active') return variants?.active ?? variants?.hover
  return state ? variants?.[state] : undefined
}

const NO_FILTER: readonly NativeUiColorMatrix[] = []

/**
 * The color matrices to paint a node and its children with, in order: those of
 * its own `filter`, then the `outer` ones of its parent. A color matrix gives
 * the same result on each color as on the finished group, unless translucent
 * layers overlap and one of them clips.
 */
export function sceneColorFilter(style: Style | undefined, outer: readonly NativeUiColorMatrix[] = NO_FILTER): readonly NativeUiColorMatrix[] {
  return sceneEffects(style, outer).color
}

function sceneEffects(style: Style | undefined, outer: readonly NativeUiColorMatrix[]) {
  if (!style?.filter?.length) return { color: outer, blur: 0 }
  const own: NativeUiColorMatrix[] = []
  let blur = 0
  for (const step of nativeUiFilterSteps(style)) {
    if (step.kind === 'color') own.push(step.matrix)
    // Consecutive Gaussian blurs add their variances.
    else blur = Math.hypot(blur, step.radius)
  }
  return { color: own.length ? mergeColorMatrices([...own, ...outer]) : outer, blur }
}

/** Everything in a style or a draw list that is a color. */
function mapColors<T>(value: T, tint: (color: string) => string): T {
  if (Array.isArray(value)) return value.map(item => mapColors(item, tint)) as T
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) =>
    [key, typeof item === 'string' && /color$/i.test(key) ? tint(item) : mapColors(item, tint)])) as T
}

function authoredStyle(node: Node, state?: ScenePaintState, frame?: NativeUiMotionFrame): Style {
  // Variants contain the resolved cascade, including properties reset to none.
  return frame?.style ?? sceneVariant(node, state)?.style ?? node.style ?? {}
}

/**
 * The placement `paintSceneNode` gives a node with this painted box: its corner
 * relative to `origin`, then its scale and clockwise rotation about that corner.
 */
export function sceneNodePlacement(bounds: Rect, style: Style | undefined, origin: Point) {
  const { width, height } = layoutBox(bounds, style)
  const scale = paintedScale(style)
  // Turning about the center moves the corner that hosts turn about.
  const radians = paintedRotation(style)
  let { x, y } = bounds
  if (radians) {
    const [cornerX, cornerY] = rotatePoint(-bounds.width / 2, -bounds.height / 2, radians)
    x += bounds.width / 2 + cornerX
    y += bounds.height / 2 + cornerY
  }
  return { x: x - origin.x, y: y - origin.y, width, height, scaleX: scale.x, scaleY: scale.y, rotation: radians && style!.rotateDeg! % 360 }
}

const spriteFilter = (color: readonly NativeUiColorMatrix[]) => color.length ? { filter: { color } } : {}

/** Paint one node. Returns the style it was painted with, whose colors include the filters. */
export function paintSceneNode<Handle>(
  nodes: ScenePaintHost<Handle>, node: Node, handle: Handle, origin: Point, state?: ScenePaintState, paintZ = node.zIndex ?? 0,
  /** From `SurfaceMotion.frame`, in place of the resting state. */
  frame?: NativeUiMotionFrame,
  /** The {@link sceneColorFilter} of the parent. */
  outerFilter: readonly NativeUiColorMatrix[] = NO_FILTER,
): Style {
  return paintEntry(nodes, node, handle, origin, state, paintZ, frame, outerFilter).style
}

function paintEntry<Handle>(
  nodes: ScenePaintHost<Handle>, node: Node, handle: Handle, origin: Point, state: ScenePaintState | undefined,
  paintZ: number, frame: NativeUiMotionFrame | undefined, outerFilter: readonly NativeUiColorMatrix[],
) {
  const variant = sceneVariant(node, state)
  const resolved = frame?.style ?? variant?.style ?? node.style ?? {}
  const { filter, ...authored } = resolved
  if (state === 'focus-visible' && !variant) {
    authored.borderColor = authored.color || '#ffffff'
    authored.borderWidth = Math.max(2, authored.borderWidth || 0)
  }
  const { color, blur } = sceneEffects(resolved, outerFilter)
  const tint = (value: string) => applyColorMatrices(value, color)
  const style: Style = color.length ? mapColors(authored, tint) : authored
  const bounds = frame?.bounds ?? variant?.bounds ?? node.bounds
  const placement = sceneNodePlacement(bounds, style, origin)
  nodes.setNodeTransform(handle, { ...placement, zIndex: paintZ, opacity: frame?.opacity ?? (node.opacity ?? 1) * (style.opacity ?? 1), blur })
  if (nodes.setNodeBoxStyle)
    nodes.setNodeBoxStyle(handle, { ...style, ...(node.role === 'ui-select-chevron-down' ? { shape: 'chevron-down' as const } : {}) })
  else
    nodes.setNodeColor?.(handle, style.backgroundColor)
  // A text field paints its value, or its placeholder while empty. The host owns the caret.
  const field = node.control?.kind === 'textField' ? node.control : undefined
  // A retained field with no placeholder must also erase its previous value.
  const painted = node.runs?.length ? undefined : nativeUiPaintedText(node) ?? (field ? { text: '', placeholder: false } : undefined)
  if (painted) {
    const { text, placeholder } = painted
    nodes.setNodeText(handle, text, {
      fontSize: style.fontSize ?? 24,
      fontFamily: style.fontFamily?.join(',') ?? 'Noto Sans',
      color: style.color ?? tint('#ffffff'),
      lineHeight: style.lineHeight ?? (style.fontSize ?? 24) * 1.2,
      align: style.textAlign ?? 'left',
      letterSpacing: style.letterSpacing,
      fontWeight: style.fontWeight,
      fontStyle: style.fontStyle,
      padding: style.padding,
      ...(style.whiteSpace === 'nowrap' ? { wrap: false as const } : {}),
      verticalAlign: node.kind === 'Button' || (field && !field.multiline) || (placement.height <= (style.lineHeight ?? 0) * 1.1 && !text.includes('\n')) ? 'center' : 'top',
      ...(placeholder ? { placeholder } : {}),
    })
  }
  if (nodes.setNodeIndicator && node.control && ['checkbox', 'radio', 'progress'].includes(node.control.kind)) {
    const mark = nativeUiSurfaceIndicator(node, bounds, style)
    const local = (rect: Rect) => ({ ...rect, x: rect.x - bounds.x, y: rect.y - bounds.y })
    nodes.setNodeIndicator(handle, mark && (mark.kind === 'check'
      ? { ...mark, points: mark.points.map(([x, y]) => [x - bounds.x, y - bounds.y] as [number, number]) }
      : { ...mark, rect: local(mark.rect) }), style.color ?? tint('#ffffff'))
  }
  if (nodes.setNodeCanvas && node.kind === 'Canvas') {
    const content = contentBox(bounds, style)
    nodes.setNodeCanvas(handle, color.length ? mapColors(node.canvas, tint) : node.canvas, { ...content, x: content.x - bounds.x, y: content.y - bounds.y })
  }
  return { style, bounds, authored: resolved, filter: color, blur }
}

/** The mounted fragments of a node with `runs`. */
export interface SceneText<Handle = unknown> {
  /** Where the fragments are, relative to the node's corner. Find a link under the pointer with `nativeUiRunAt`. */
  readonly layout: NativeUiTextLayout
  /** The host node of each fragment, for hosts that find links by hit-testing their nodes. */
  readonly handles: readonly Handle[]
  /**
   * Paint again with the style `paintSceneNode` returned, and the states of the
   * links by run index. `filter` is the node's {@link sceneColorFilter}. The
   * lines do not change, so render the surface again when the text does.
   */
  repaint: (style: Style, stateFor?: (run: number) => State | undefined, filter?: readonly NativeUiColorMatrix[]) => void
}

/** Draw a node's `runs` inside its handle, one host node for each run on a line. */
export function mountSceneText<Handle>(
  nodes: ScenePaintHost<Handle> & Pick<SceneSurfaceHost<Handle, ImageSize>, 'createNode'>, node: Node, parent: Handle, bounds: Rect, style: Style, measure?: NativeUiTextMeasure,
): SceneText<Handle> | undefined {
  const placed = nativeUiNodeTextLayout(node, measure, style, bounds)
  if (!placed) return
  const layout = { ...placed, fragments: placed.fragments.map(item => ({ ...item, x: item.x - bounds.x, top: item.top - bounds.y, baseline: item.baseline - bounds.y })) }
  const mounted = layout.fragments.map((fragment, index) => {
    const handle = nodes.createNode('Span', { parent, name: node.runs![fragment.run]!.id ?? `${node.id}:text:${index}` })
    nodes.setNodeTransform(handle, { x: fragment.x, y: fragment.top, width: fragment.width, height: fragment.height, zIndex: 0 })
    return { index, fragment, handle, line: undefined as Handle | undefined }
  })
  return {
    layout,
    handles: mounted.map(({ handle }) => handle),
    repaint(style, stateFor, filter = NO_FILTER) {
      const tint = (color: string) => applyColorMatrices(color, filter)
      for (const item of mounted) {
        const { fragment, handle } = item
        const run = node.runs![fragment.run]!
        const state = stateFor?.(fragment.run)
        const variant = state === 'focus-visible' && !run.stateStyles?.['focus-visible'] ? 'focus'
          : state === 'active' && !run.stateStyles?.active ? 'hover' : state
        const own = nativeUiRunStyle(undefined, run, variant)
        const text = nativeUiRunStyle(style, run, variant)
        const color = own.color ? tint(own.color) : style.color ?? tint('#ffffff')
        const background = own.backgroundColor && tint(own.backgroundColor)
        const ring = state === 'focus-visible' && !run.stateStyles?.['focus-visible'] && !run.stateStyles?.focus
        if (nodes.setNodeBoxStyle)
          nodes.setNodeBoxStyle(handle, { ...(background ? { backgroundColor: background } : {}), ...(ring ? { borderColor: color, borderWidth: 2 } : {}) })
        else
          nodes.setNodeColor?.(handle, background)
        const fontSize = text.fontSize ?? 24
        nodes.setNodeText(handle, fragment.text, {
          fontSize,
          fontFamily: text.fontFamily?.join(',') ?? 'Noto Sans',
          color,
          lineHeight: fragment.height,
          align: 'left',
          letterSpacing: text.letterSpacing,
          fontWeight: text.fontWeight,
          fontStyle: text.fontStyle,
          verticalAlign: 'center',
          wrap: false,
        })
        const decoration = text.textDecoration
        if (decoration === 'underline' || decoration === 'line-through') {
          const height = Math.max(1, fontSize / 16)
          const y = fragment.baseline - fragment.top + (decoration === 'underline' ? fontSize * 0.1 : -fontSize * 0.3)
          item.line ??= nodes.createNode('Span', { parent: handle, name: `${node.id}:line:${item.index}` })
          nodes.setNodeTransform(item.line, { x: 0, y, width: fragment.width, height, opacity: 1 })
          if (nodes.setNodeColor) nodes.setNodeColor(item.line, color)
          else nodes.setNodeBoxStyle?.(item.line, { backgroundColor: color })
        }
        else if (item.line !== undefined) nodes.setNodeTransform(item.line, { opacity: 0 })
      }
    },
  }
}

export interface SceneSurfaceOptions<Handle, Image extends ImageSize> {
  nodes: SceneSurfaceHost<Handle, Image>
  /** Supply the visible rectangle in the host parent's logical coordinates to
   * defer images. Render again after scrolling or resizing. Hosts that retain
   * and move handles without another traversal can omit this for eager loading. */
  viewport?: Rect
  resolveImage?: (image: NonNullable<Node['image']>, node: Node, provenance: Node['provenance']) => Promise<Image | undefined>
  /** Bind the host's player to this node. The host reconciles playback by stable node ID and applies `filter` to its frames. */
  presentMedia?: (kind: 'audio' | 'video', media: NonNullable<Node['audio']>, node: Node, handle: Handle, provenance: Node['provenance'], filter: readonly NativeUiColorMatrix[]) => void | Promise<void>
  /** Mount or update an embedded presenter or external visual target inside `<Embed />`. */
  presentEmbed?: (embed: NonNullable<Node['embed']>, node: Node, handle: Handle, provenance: Node['provenance']) => void | Promise<void>
  /** Persistent per target. Commit an empty tree on removal, dispose on host teardown. */
  lifecycle?: import('../compiler/shared/lifecycle.js').SurfaceLifecycle
  /** Measures the parts of texts with `runs`, with the fonts `setNodeText` paints. Defaults to `estimateTextSize`. */
  measureText?: NativeUiTextMeasure
  /** The states of the links in a text, by run index. */
  runStateFor?: (node: Node, run: number) => State | undefined
  /** The fragments drawn for a node with `runs`. Repaint them after `paintSceneNode` paints the node again. */
  onText?: (node: Node, handle: Handle, text: SceneText<Handle>) => void
  captureBackdrop?: () => Promise<Image>
  stateFor?: (node: Node) => ScenePaintState | undefined
  /** Paint running transitions and animations at `now`, on the clock passed to `motion.update`. */
  motion?: SurfaceMotion
  now?: number
  /** `placement.filter` is what the node's contents were painted with, see {@link sceneColorFilter}. */
  onNode?: (node: Node, handle: Handle, parent: Handle, origin: Point, style: Style, placement: { z: number, lifted: boolean, logicalOrigin: Point, filter: readonly NativeUiColorMatrix[] }) => void
  /** An image drawn for a node. Call `repaint` when its {@link sceneColorFilter} changes between surfaces. */
  onSprite?: (node: Node, handle: Handle, repaint: (filter: readonly NativeUiColorMatrix[]) => void) => void
  scrollOffset?: (node: Node, extent: Point) => Point
}

type ImageArea = { left: number, top: number, right: number, bottom: number }

function clipImageArea(rect: Rect, margin: number, parent?: ImageArea): ImageArea {
  return {
    left: Math.max(parent?.left ?? -Infinity, rect.x - margin),
    top: Math.max(parent?.top ?? -Infinity, rect.y - margin),
    right: Math.min(parent?.right ?? Infinity, rect.x + rect.width + margin),
    bottom: Math.min(parent?.bottom ?? Infinity, rect.y + rect.height + margin),
  }
}

function imageInRange(bounds: Rect, region: ImageArea, rotateDeg = 0) {
  if (rotateDeg % 360 !== 0) {
    const radians = rotateDeg * Math.PI / 180
    const cos = Math.abs(Math.cos(radians)), sin = Math.abs(Math.sin(radians))
    const width = bounds.width * cos + bounds.height * sin
    const height = bounds.width * sin + bounds.height * cos
    bounds = { x: bounds.x + (bounds.width - width) / 2, y: bounds.y + (bounds.height - height) / 2, width, height }
  }
  const area = clipImageArea(bounds, 0, region)
  return area.left <= area.right && area.top <= area.bottom
}

/**
 * Where an image goes inside `node`, in its unscaled border-box coordinates,
 * matching CSS `object-fit` / `background-size` and `object-position` /
 * `background-position`. Foreground media fills its box by default. A
 * background keeps its natural size at the top left and repeats, as in CSS.
 *
 * `rect` is the image, or the tile the others are placed from. `repeatX` and
 * `repeatY` are set when more tiles beside it are needed to cover `clip`.
 */
export function sceneMediaBox(node: Node, resource: ImageSize, background = false) {
  const style = node.style
  const bounds = background ? paddingBox(node.bounds, style) : contentBox(node.bounds, style)
  const clip = { ...bounds, x: bounds.x - node.bounds.x, y: bounds.y - node.bounds.y }
  const fit = background ? style?.backgroundSize ?? 'none' : style?.objectFit ?? node.video?.objectFit ?? 'fill'
  const width = resource.width ?? 0, height = resource.height ?? 0
  if (fit === 'fill' || !(width > 0) || !(height > 0)) return { clip, rect: clip, repeatX: false, repeatY: false }
  const position = background ? style?.backgroundPosition ?? { x: 0, y: 0 } : style?.objectPosition ?? { x: 0.5, y: 0.5 }
  const contain = Math.min(clip.width / width, clip.height / height)
  const scale = fit === 'cover' ? Math.max(clip.width / width, clip.height / height)
    : fit === 'none' ? 1 : fit === 'scale-down' ? Math.min(1, contain) : contain
  const rect = { x: clip.x + (clip.width - width * scale) * position.x, y: clip.y + (clip.height - height * scale) * position.y,
    width: width * scale, height: height * scale }
  const repeat = style?.backgroundRepeat ?? 'repeat'
  // Rounding in `cover` and `contain` must not add a hairline tile.
  const uncovered = (start: number, size: number, edge: number, extent: number) =>
    background && size > 0 && (start > edge + 1e-6 || start + size < edge + extent - 1e-6)
  return {
    clip,
    rect,
    repeatX: (repeat === 'repeat' || repeat === 'repeat-x') && uncovered(rect.x, rect.width, clip.x, clip.width),
    repeatY: (repeat === 'repeat' || repeat === 'repeat-y') && uncovered(rect.y, rect.height, clip.y, clip.height),
  }
}

/** The whole tiles that cover the clip of a {@link sceneMediaBox}, starting at a tile's corner. */
export function sceneTiledRect({ clip, rect, repeatX, repeatY }: ReturnType<typeof sceneMediaBox>): Rect {
  const axis = (repeats: boolean, start: number, size: number, edge: number, extent: number) => {
    if (!repeats) return [start, size]
    const first = start - Math.ceil((start - edge) / size) * size
    return [first, Math.ceil((edge + extent - first) / size) * size]
  }
  const [x, width] = axis(repeatX, rect.x, rect.width, clip.x, clip.width)
  const [y, height] = axis(repeatY, rect.y, rect.height, clip.y, clip.height)
  return { x, y, width, height }
}

/** Draw one resolved tree into a host-owned parent. The host owns the created handles and leases. */
export async function renderSceneSurface<Handle, Image extends ImageSize>(
  root: Node, parent: Handle, options: SceneSurfaceOptions<Handle, Image>, origin: Point = { x: 0, y: 0 },
): Promise<void> {
  const commit = options.lifecycle?.begin()
  const { nodes } = options
  // An interaction can start or end a stacking context. Sample each parent
  // once, so its rank and the actual owner of its children always agree.
  const sample = (node: Node) => ({
    state: options.stateFor?.(node),
    frame: options.motion?.frame(node, options.now ?? 0),
  })
  const parents = new Map<Node, ReturnType<typeof sample>>()
  const ranks = paintOrderFor(root, node => {
    if (!node.children?.length || (!options.motion && !options.stateFor))
      return establishesStackingContext(node)
    const current = parents.get(node) ?? sample(node)
    parents.set(node, current)
    return establishesStackingContext(node, authoredStyle(node, current.state, current.frame), current.frame?.opacity)
  })
  type Level = { handle: Handle, screen: Point, rank: number, imageArea?: ImageArea }
  // A neutral ancestor cannot trap an explicitly stacked descendant. Move its
  // paint handle to the owning context and carry over ancestor overflow clips.
  // Handles, screens, scroll and clips are in the coordinates of the parent's
  // children. A scaled node owns its context, so they never cross a scale.
  // `space` maps them to the root for `imageArea`.
  async function visit(node: Node, parent: Level, context: Level, space: Space, scroll: Point, clips: Rect[], view: Rect | undefined, outerFilter: readonly NativeUiColorMatrix[], inherited?: Node['provenance']) {
    if (!node.visible)
      return
    // A sticky subtree moves as if its viewport had scrolled less.
    const [stuckX, stuckY] = nativeUiStickyShift(node, view)
    if (stuckX || stuckY) {
      scroll = { x: scroll.x - stuckX, y: scroll.y - stuckY }
      space = scrolledBy(space, -stuckX, -stuckY)
      view = { ...view!, x: view!.x - stuckX, y: view!.y - stuckY }
    }
    const provenance = node.provenance ?? inherited
    const rank = ranks.get(node)!.start
    const lifted = !!node.zIndex && parent !== context
    const owner = lifted ? context : parent
    let physicalParent = owner.handle
    let parentScreen = owner.screen
    let parentRank = owner.rank
    if (lifted && clips.length) {
      const left = Math.max(...clips.map(r => r.x)), top = Math.max(...clips.map(r => r.y))
      const width = Math.max(0, Math.min(...clips.map(r => r.x + r.width)) - left)
      const height = Math.max(0, Math.min(...clips.map(r => r.y + r.height)) - top)
      physicalParent = nodes.createNode('clip', { parent: owner.handle })
      nodes.setNodeTransform(physicalParent, { x: left - parentScreen.x, y: top - parentScreen.y, width, height, zIndex: rank - owner.rank, clip: { x: 0, y: 0, width, height } })
      parentScreen = { x: left, y: top }
      parentRank = rank
    }
    const origin = { x: parentScreen.x + scroll.x, y: parentScreen.y + scroll.y }
    const handle = nodes.createNode(node.kind, { parent: physicalParent, name: node.id })
    const z = rank - parentRank
    const { state, frame } = parents.get(node) ?? sample(node)
    const { style, bounds, authored, filter, blur } = paintEntry(nodes, node, handle, origin, state, z, frame, outerFilter)
    options.onNode?.(node, handle, parent.handle, origin, style, { z, lifted, logicalOrigin: { x: parent.screen.x + scroll.x, y: parent.screen.y + scroll.y }, filter })

    // Plain leaves are complete. Avoid a second pass over box geometry and
    // an asynchronous asset lookup for each label in a long list.
    const overflow = node.clipChildren || node.kind === 'Scroll' || node.kind === 'SafeArea'
    if (!node.children?.length && !overflow && !node.runs?.length && !node.image && !style.backgroundImage
      && !node.video && !node.audio && node.kind !== 'Embed' && !style.backdropFilter?.blurRadius)
      return

    const box = layoutBox(bounds, style)
    const drawSprite = (draw: (filter: readonly NativeUiColorMatrix[]) => void) => {
      draw(filter)
      options.onSprite?.(node, handle, draw)
    }
    if (style.backdropFilter?.blurRadius && options.captureBackdrop) {
      nodes.setNodeBoxStyle?.(handle, { ...style, backgroundColor: 'transparent' })
      const backdrop = await options.captureBackdrop()
      const image = nodes.createNode('backdrop-image', { parent: handle })
      nodes.setNodeTransform(image, { width: box.width, height: box.height })
      const { blurRadius } = style.backdropFilter
      drawSprite(filter => nodes.setNodeSprite(image, backdrop, { mode: 'sprite', filter: { blur: blurRadius, ...spriteFilter(filter).filter } }))
      const tint = nodes.createNode('backdrop-tint', { parent: handle })
      nodes.setNodeTransform(tint, { width: box.width, height: box.height })
      nodes.setNodeColor?.(tint, style.backgroundColor)
    }
    const padding = paddingBox(bounds, style)
    const local = { ...padding, x: padding.x - bounds.x, y: padding.y - bounds.y }
    if (overflow)
      nodes.setNodeTransform(handle, { clip: local })
    async function paintImage(image: Node['image'], background: boolean) {
      if (!image || !options.resolveImage) return
      const resource = await options.resolveImage(image, node, provenance)
      if (!resource) return
      const media = sceneMediaBox({ ...node, style, bounds }, resource, background)
      const single = !style.backdropFilter && (!node.image
        || (!background && !style.backgroundImage && !style.backgroundColor && !style.backgroundGradient))
      if (single && media.rect === media.clip && media.rect.x === 0 && media.rect.y === 0
        && media.rect.width === box.width && media.rect.height === box.height) {
        drawSprite(filter => nodes.setNodeSprite(handle, resource, { mode: 'sprite', ...spriteFilter(filter) }))
        return
      }
      const tiled = media.repeatX || media.repeatY
      const rect = tiled ? sceneTiledRect(media) : media.rect
      const { clip } = media
      const cropped = rect.x < clip.x || rect.y < clip.y
        || rect.x + rect.width > clip.x + clip.width || rect.y + rect.height > clip.y + clip.height
      const owner = cropped ? nodes.createNode('clip', { parent: handle }) : handle
      if (cropped) nodes.setNodeTransform(owner, { ...clip, clip: { ...clip, x: 0, y: 0 } })
      const imageNode = nodes.createNode('image', { parent: owner, name: `${node.id}:${background ? 'background' : 'image'}` })
      nodes.setNodeTransform(imageNode, cropped ? { ...rect, x: rect.x - clip.x, y: rect.y - clip.y } : rect)
      drawSprite(filter => nodes.setNodeSprite(imageNode, resource, {
        ...(tiled ? { mode: 'tiled', tile: { width: media.rect.width, height: media.rect.height } } : { mode: 'sprite' }),
        ...spriteFilter(filter),
      }))
    }
    if (style.backgroundImage) await paintImage(style.backgroundImage, true)
    const text = mountSceneText(nodes, node, handle, bounds, style, options.measureText)
    if (text) {
      text.repaint(style, run => options.runStateFor?.(node, run), filter)
      options.onText?.(node, handle, text)
    }
    const inside = insideNode(space, node, bounds, style)
    // Blur can bring pixels inside an ancestor's clip. Widen its search
    // area before applying any local (pre-filter) clip to the children.
    let imageArea = parent.imageArea
    if (imageArea && blur > 0) {
      const margin = 3 * blur
      const x = margin * inside.scale.x, y = margin * inside.scale.y
      imageArea = { left: imageArea.left - x, top: imageArea.top - y, right: imageArea.right + x, bottom: imageArea.bottom + y }
    }
    if (node.image && (node.imageLoading !== 'lazy' || !imageArea || imageInRange(onStage(space, bounds), imageArea, style.rotateDeg)))
      await paintImage(node.image, false)
    const media = node.video || node.audio
    if (media) {
      if (!options.presentMedia) throw new Error(`Missing media host for ${node.id}`)
      await options.presentMedia(node.video ? 'video' : 'audio', media, node, handle, provenance, filter)
    }
    if (node.kind === 'Embed') {
      await options.presentEmbed?.(node.embed ?? {}, node, handle, provenance)
    }
    let offset: Point = { x: 0, y: 0 }
    if (node.kind === 'Scroll') {
      const metrics = nativeUiNodeScrollMetrics(node)
      const extent = { x: metrics.maxScrollX, y: metrics.maxScrollY }
      const requested = options.scrollOffset?.(node, extent) ?? { x: node.scrollOffsetX ?? 0, y: node.scrollOffsetY ?? 0 }
      offset = { x: Math.max(0, Math.min(extent.x, requested.x)), y: Math.max(0, Math.min(extent.y, requested.y)) }
    }
    // Logical clips also apply across stacking contexts and lifted handles.
    // A host may move the entire subtree in an interaction state.
    const moved = (style.rotateDeg ?? 0) % 360 !== 0 || (['x', 'y', 'width', 'height'] as const).some(key => bounds[key] !== node.bounds[key])
    if (moved) imageArea = undefined
    if (overflow && options.viewport)
      imageArea = clipImageArea(onStage(insideNode(space, { ...node, bounds }, bounds, style), padding), node.kind === 'Scroll' ? LAZY_IMAGE_MARGIN : 0, imageArea)
    const level = { handle, screen: { x: node.bounds.x - scroll.x, y: node.bounds.y - scroll.y }, rank, imageArea }
    const childContext = node === root || establishesStackingContext(node, authored, frame?.opacity) ? level : context
    let childClips = childContext === level ? [] : clips
    if (overflow)
      childClips = [...childClips, { ...local, x: local.x + node.bounds.x - scroll.x, y: local.y + node.bounds.y - scroll.y }]
    const childScroll = { x: scroll.x + offset.x, y: scroll.y + offset.y }
    const childView = node.kind === 'Scroll' ? nativeUiScrolledView(node, offset.x, offset.y) : view
    const childSpace = offset.x || offset.y ? scrolledBy(inside, offset.x, offset.y) : inside
    for (const child of node.children || [])
      await visit(child, level, childContext, childSpace, childScroll, childClips, childView, filter, provenance)
  }
  const imageArea = options.viewport && clipImageArea({ ...options.viewport, x: options.viewport.x + origin.x, y: options.viewport.y + origin.y }, LAZY_IMAGE_MARGIN)
  const stage = { handle: parent, screen: origin, rank: 0, imageArea }
  await visit(root, stage, stage, STAGE, { x: 0, y: 0 }, [], undefined, NO_FILTER)
  commit?.(root)
}
