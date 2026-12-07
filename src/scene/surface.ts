import type { NativeQssResolvedStyle as Style } from '../compiler/model/qss.js'
import { nativeQssContentBounds, nativeQssPaddingBounds } from '../compiler/projection/layout.js'
import type { NativeUiSurfaceNodeProjection as Node, NativeUiSurfaceRect as Rect } from '../compiler/model/surface.js'
import { nativeUiSurfaceIndicator, type NativeUiSurfaceIndicator } from '../compiler/shared/indicator.js'
import { LAZY_IMAGE_MARGIN } from '../compiler/shared/assets.js'
import { establishesStackingContext, nativeUiNodeScrollMetrics, nativeUiPaintOrder } from '../compiler/shared/query.js'

export type { NativeUiSurfaceIndicator } from '../compiler/shared/indicator.js'

type Point = Pick<Rect, 'x' | 'y'>
type ImageSize = Partial<Pick<Rect, 'width' | 'height'>>
export type ScenePaintState = 'hover' | 'active' | 'focus-visible'

/** Drawing operations used by the scene backend. Coordinates are logical units. */
export interface ScenePaintHost<Handle> {
  setNodeTransform: (handle: Handle, transform: Partial<Rect> & { zIndex?: number, opacity?: number, clip?: Rect }) => void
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
    padding?: Style['padding']
    verticalAlign: 'center' | 'top'
    /** An empty text field's placeholder. Hosts paint it in a muted color. */
    placeholder?: boolean
  }) => void
}

export interface SceneSurfaceHost<Handle, Image extends ImageSize> extends ScenePaintHost<Handle> {
  createNode: (kind: string, options: { parent: Handle, name?: string }) => Handle
  setNodeSprite: (handle: Handle, image: Image, options: { mode: 'sprite' | 'tiled', filter?: { blur: number } }) => void
}

function sceneVariant(node: Node, state?: ScenePaintState) {
  const variants = node.stateStyles
  return state === 'focus-visible' ? variants?.['focus-visible'] || variants?.focus || variants?.hover : state ? variants?.[state] : undefined
}

export function paintSceneNode<Handle>(
  nodes: ScenePaintHost<Handle>, node: Node, handle: Handle, origin: Point, state?: ScenePaintState, paintZ = node.zIndex ?? 0,
): Style {
  const variant = sceneVariant(node, state)
  const style = { ...node.style, ...variant?.style }
  if (state === 'focus-visible' && !variant) {
    style.borderColor = style.color || '#ffffff'
    style.borderWidth = Math.max(2, style.borderWidth || 0)
  }
  const bounds = variant?.bounds || node.bounds
  nodes.setNodeTransform(handle, { x: bounds.x - origin.x, y: bounds.y - origin.y, width: bounds.width, height: bounds.height, zIndex: paintZ, opacity: (node.opacity ?? 1) * (style.opacity ?? 1) })
  if (nodes.setNodeBoxStyle)
    nodes.setNodeBoxStyle(handle, { ...style, ...(node.role === 'ui-select-chevron-down' ? { shape: 'chevron-down' as const } : {}) })
  else
    nodes.setNodeColor?.(handle, style.backgroundColor)
  // A text field paints its value, or its placeholder while empty. The host owns the caret.
  const field = node.control?.kind === 'textField' ? node.control : undefined
  const text = field ? field.value || field.placeholder : node.text
  if (text) {
    nodes.setNodeText(handle, text, {
      fontSize: style.fontSize ?? 24,
      fontFamily: style.fontFamily?.join(',') ?? 'Noto Sans',
      color: style.color ?? '#ffffff',
      lineHeight: style.lineHeight ?? (style.fontSize ?? 24) * 1.2,
      align: style.textAlign ?? 'left',
      letterSpacing: style.letterSpacing,
      fontWeight: style.fontWeight,
      padding: style.padding,
      verticalAlign: node.kind === 'Button' || (field && !field.multiline) || (bounds.height <= (style.lineHeight ?? 0) * 1.1 && !text.includes('\n')) ? 'center' : 'top',
      ...(field && !field.value ? { placeholder: true } : {}),
    })
  }
  if (nodes.setNodeIndicator && node.control && ['checkbox', 'radio', 'progress'].includes(node.control.kind)) {
    const mark = nativeUiSurfaceIndicator(node, bounds, style)
    const local = (rect: Rect) => ({ ...rect, x: rect.x - bounds.x, y: rect.y - bounds.y })
    nodes.setNodeIndicator(handle, mark && (mark.kind === 'check'
      ? { ...mark, points: mark.points.map(([x, y]) => [x - bounds.x, y - bounds.y] as [number, number]) }
      : { ...mark, rect: local(mark.rect) }), style.color ?? '#ffffff')
  }
  if (nodes.setNodeCanvas && node.kind === 'Canvas') {
    const content = nativeQssContentBounds(bounds, style)
    nodes.setNodeCanvas(handle, node.canvas, { ...content, x: content.x - bounds.x, y: content.y - bounds.y })
  }
  return style
}

export interface SceneSurfaceOptions<Handle, Image extends ImageSize> {
  nodes: SceneSurfaceHost<Handle, Image>
  /** Supply the visible rectangle in the host parent's logical coordinates to
   * defer images. Render again after scrolling or resizing. Hosts that retain
   * and move handles without another traversal can omit this for eager loading. */
  viewport?: Rect
  resolveImage?: (image: NonNullable<Node['image']>, node: Node, provenance: Node['provenance']) => Promise<Image | undefined>
  /** Bind the host's player to this node. The host reconciles playback by stable node ID. */
  presentMedia?: (kind: 'audio' | 'video', media: NonNullable<Node['audio']>, node: Node, handle: Handle, provenance: Node['provenance']) => void | Promise<void>
  /** Mount or update an embedded presenter or external visual target inside `<Embed />`. */
  presentEmbed?: (embed: NonNullable<Node['embed']>, node: Node, handle: Handle, provenance: Node['provenance']) => void | Promise<void>
  /** Persistent per target. Commit an empty tree on removal, dispose on host teardown. */
  lifecycle?: import('../compiler/shared/lifecycle.js').SurfaceLifecycle
  captureBackdrop?: () => Promise<Image>
  stateFor?: (node: Node) => ScenePaintState | undefined
  onNode?: (node: Node, handle: Handle, parent: Handle, origin: Point, style: Style, placement: { z: number, lifted: boolean, logicalOrigin: Point }) => void
  scrollOffset?: (node: Node, extent: Point) => Point
}

function createsContext(node: Node) {
  return establishesStackingContext(node)
}

type ImageArea = { left: number, top: number, right: number, bottom: number }

function clipImageArea(rect: Rect, dx: number, dy: number, margin: number, parent?: ImageArea): ImageArea {
  return {
    left: Math.max(parent?.left ?? -Infinity, rect.x + dx - margin),
    top: Math.max(parent?.top ?? -Infinity, rect.y + dy - margin),
    right: Math.min(parent?.right ?? Infinity, rect.x + dx + rect.width + margin),
    bottom: Math.min(parent?.bottom ?? Infinity, rect.y + dy + rect.height + margin),
  }
}

function imageInRange(bounds: Rect, scroll: Point, region: ImageArea, rotateDeg = 0) {
  if (rotateDeg % 360 !== 0) {
    const radians = rotateDeg * Math.PI / 180
    const cos = Math.abs(Math.cos(radians)), sin = Math.abs(Math.sin(radians))
    const width = bounds.width * cos + bounds.height * sin
    const height = bounds.width * sin + bounds.height * cos
    bounds = { x: bounds.x + (bounds.width - width) / 2, y: bounds.y + (bounds.height - height) / 2, width, height }
  }
  const area = clipImageArea(bounds, -scroll.x, -scroll.y, 0, region)
  return area.left <= area.right && area.top <= area.bottom
}

export function sceneMediaBox(node: Node, resource: ImageSize, background = false) {
  const style = node.style
  const bounds = background ? nativeQssPaddingBounds(node.bounds, style) : nativeQssContentBounds(node.bounds, style)
  const clip = { ...bounds, x: bounds.x - node.bounds.x, y: bounds.y - node.bounds.y }
  const fit = background ? style?.backgroundSize ?? 'fill' : style?.objectFit ?? node.video?.objectFit ?? 'fill'
  const position = (background ? style?.backgroundPosition : style?.objectPosition) ?? { x: 0.5, y: 0.5 }
  const tiled = background && (style?.backgroundRepeat ? style.backgroundRepeat !== 'no-repeat' : fit === 'none')
  const width = resource.width ?? 0, height = resource.height ?? 0
  if (fit === 'fill' || tiled || width <= 0 || height <= 0) return { clip, rect: clip, tiled }
  const contain = Math.min(clip.width / width, clip.height / height)
  const scale = fit === 'cover' ? Math.max(clip.width / width, clip.height / height)
    : fit === 'none' ? 1 : fit === 'scale-down' ? Math.min(1, contain) : contain
  const rect = { x: clip.x + (clip.width - width * scale) * position.x, y: clip.y + (clip.height - height * scale) * position.y,
    width: width * scale, height: height * scale }
  return { clip, rect, tiled }
}

/** Draw one resolved tree into a host-owned parent. The host owns the created handles and leases. */
export async function renderSceneSurface<Handle, Image extends ImageSize>(
  root: Node, parent: Handle, options: SceneSurfaceOptions<Handle, Image>, origin: Point = { x: 0, y: 0 },
): Promise<void> {
  const commit = options.lifecycle?.begin()
  const { nodes } = options
  const ranks = nativeUiPaintOrder(root)
  type Level = { handle: Handle, screen: Point, rank: number, imageArea?: ImageArea }
  // A neutral ancestor cannot trap an explicitly stacked descendant. Move its
  // paint handle to the owning context and carry over ancestor overflow clips.
  async function visit(node: Node, parent: Level, context: Level, scroll: Point, clips: Rect[], inherited?: Node['provenance']) {
    if (!node.visible)
      return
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
    const state = options.stateFor?.(node)
    const style = paintSceneNode(nodes, node, handle, origin, state, z)
    const bounds = sceneVariant(node, state)?.bounds ?? node.bounds
    options.onNode?.(node, handle, parent.handle, origin, style, { z, lifted, logicalOrigin: { x: parent.screen.x + scroll.x, y: parent.screen.y + scroll.y } })

    if (node.style?.backdropFilter?.blurRadius && options.captureBackdrop) {
      nodes.setNodeBoxStyle?.(handle, { ...node.style, backgroundColor: 'transparent' })
      const backdrop = await options.captureBackdrop()
      const image = nodes.createNode('backdrop-image', { parent: handle })
      nodes.setNodeTransform(image, { width: node.bounds.width, height: node.bounds.height })
      nodes.setNodeSprite(image, backdrop, { mode: 'sprite', filter: { blur: node.style.backdropFilter.blurRadius } })
      const tint = nodes.createNode('backdrop-tint', { parent: handle })
      nodes.setNodeTransform(tint, { width: node.bounds.width, height: node.bounds.height })
      nodes.setNodeColor?.(tint, node.style.backgroundColor)
    }
    const clip = { x: 0, y: 0, width: node.bounds.width, height: node.bounds.height }
    const overflow = node.clipChildren || node.kind === 'Scroll' || node.kind === 'SafeArea'
    const padding = nativeQssPaddingBounds(node.bounds, style)
    if (overflow)
      nodes.setNodeTransform(handle, { clip: { ...padding, x: padding.x - node.bounds.x, y: padding.y - node.bounds.y } })
    async function paintImage(image: Node['image'], background: boolean) {
      if (!image || !options.resolveImage) return
      const resource = await options.resolveImage(image, node, provenance)
      if (!resource) return
      const box = sceneMediaBox(node, resource, background)
      if (!node.image && box.rect === box.clip && box.rect.x === 0 && box.rect.y === 0
        && box.rect.width === clip.width && box.rect.height === clip.height && !box.tiled) {
        nodes.setNodeSprite(handle, resource, { mode: 'sprite' })
        return
      }
      const mask = nodes.createNode('clip', { parent: handle })
      nodes.setNodeTransform(mask, { ...box.clip, clip: { ...box.clip, x: 0, y: 0 } })
      const imageNode = nodes.createNode('image', { parent: mask, name: `${node.id}:${background ? 'background' : 'image'}` })
      nodes.setNodeTransform(imageNode, { ...box.rect, x: box.rect.x - box.clip.x, y: box.rect.y - box.clip.y })
      nodes.setNodeSprite(imageNode, resource, { mode: box.tiled ? 'tiled' : 'sprite' })
    }
    await paintImage(node.style?.backgroundImage, true)
    if (node.image && (node.imageLoading !== 'lazy' || !parent.imageArea || imageInRange(bounds, scroll, parent.imageArea, style.rotateDeg)))
      await paintImage(node.image, false)
    const media = node.video || node.audio
    if (media) {
      if (!options.presentMedia) throw new Error(`Missing media host for ${node.id}`)
      await options.presentMedia(node.video ? 'video' : 'audio', media, node, handle, provenance)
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
    const moved = (style.rotateDeg ?? 0) % 360 !== 0 || bounds.x !== node.bounds.x || bounds.y !== node.bounds.y
    let imageArea = moved ? undefined : parent.imageArea
    if (overflow && options.viewport)
      imageArea = clipImageArea(padding, -scroll.x, -scroll.y, node.kind === 'Scroll' ? LAZY_IMAGE_MARGIN : 0, imageArea)
    const level = { handle, screen: { x: node.bounds.x - scroll.x, y: node.bounds.y - scroll.y }, rank, imageArea }
    const childContext = node === root || createsContext(node) ? level : context
    let childClips = childContext === level ? [] : clips
    if (overflow)
      childClips = [...childClips, { ...padding, x: padding.x - scroll.x, y: padding.y - scroll.y }]
    const childScroll = { x: scroll.x + offset.x, y: scroll.y + offset.y }
    for (const child of node.children || [])
      await visit(child, level, childContext, childScroll, childClips, provenance)
  }
  const imageArea = options.viewport && clipImageArea(options.viewport, origin.x, origin.y, LAZY_IMAGE_MARGIN)
  const stage = { handle: parent, screen: origin, rank: 0, imageArea }
  await visit(root, stage, stage, { x: 0, y: 0 }, [])
  commit?.(root)
}
