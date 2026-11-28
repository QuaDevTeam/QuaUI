import type { NativeQssResolvedStyle as Style } from '../compiler/model/qss.js'
import type { NativeUiSurfaceNodeProjection as Node, NativeUiSurfaceRect as Rect } from '../compiler/model/surface.js'

type Point = Pick<Rect, 'x' | 'y'>
type ImageSize = Partial<Pick<Rect, 'width' | 'height'>>
export type ScenePaintState = 'hover' | 'active' | 'focus-visible'

/** Drawing operations used by the scene backend. Coordinates are logical units. */
export interface ScenePaintHost<Handle> {
  setNodeTransform: (handle: Handle, transform: Partial<Rect> & { zIndex?: number, opacity?: number, clip?: Rect }) => void
  setNodeBoxStyle?: (handle: Handle, style: Style & { shape?: 'chevron-down' }) => void
  setNodeColor?: (handle: Handle, color?: string) => void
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
  }) => void
}

export interface SceneSurfaceHost<Handle, Image extends ImageSize> extends ScenePaintHost<Handle> {
  createNode: (kind: string, options: { parent: Handle, name?: string }) => Handle
  setNodeSprite: (handle: Handle, image: Image, options: { mode: 'sprite' | 'tiled', filter?: { blur: number } }) => void
}

export function paintSceneNode<Handle>(
  nodes: ScenePaintHost<Handle>, node: Node, handle: Handle, origin: Point, state?: ScenePaintState,
): Style {
  const variants = node.stateStyles
  const variant = state === 'focus-visible' ? variants?.['focus-visible'] || variants?.focus || variants?.hover : state ? variants?.[state] : undefined
  const style = { ...node.style, ...variant?.style }
  if (state === 'focus-visible' && !variant) {
    style.borderColor = style.color || '#ffffff'
    style.borderWidth = Math.max(2, style.borderWidth || 0)
  }
  const bounds = variant?.bounds || node.bounds
  nodes.setNodeTransform(handle, { x: bounds.x - origin.x, y: bounds.y - origin.y, width: bounds.width, height: bounds.height, zIndex: node.zIndex ?? 0, opacity: (node.opacity ?? 1) * (style.opacity ?? 1) })
  if (nodes.setNodeBoxStyle)
    nodes.setNodeBoxStyle(handle, { ...style, ...(node.role === 'ui-select-chevron-down' ? { shape: 'chevron-down' as const } : {}) })
  else
    nodes.setNodeColor?.(handle, style.backgroundColor)
  if (node.text) {
    nodes.setNodeText(handle, node.text, {
      fontSize: style.fontSize ?? 24,
      fontFamily: style.fontFamily?.join(',') ?? 'Noto Sans',
      color: style.color ?? '#ffffff',
      lineHeight: style.lineHeight ?? (style.fontSize ?? 24) * 1.2,
      align: style.textAlign ?? 'left',
      letterSpacing: style.letterSpacing,
      fontWeight: style.fontWeight,
      padding: style.padding,
      verticalAlign: node.kind === 'Button' || (bounds.height <= (style.lineHeight ?? 0) * 1.1 && !node.text.includes('\n')) ? 'center' : 'top',
    })
  }
  return style
}

export interface SceneSurfaceOptions<Handle, Image extends ImageSize> {
  nodes: SceneSurfaceHost<Handle, Image>
  resolveImage?: (image: NonNullable<Node['image']>, node: Node) => Promise<Image | undefined>
  captureBackdrop?: () => Promise<Image>
  stateFor?: (node: Node) => ScenePaintState | undefined
  onNode?: (node: Node, handle: Handle, parent: Handle, origin: Point, style: Style) => void
  scrollOffset?: (node: Node, extent: Point) => Point
}

/** Draw one resolved tree into a host-owned parent. The host owns the created handles and leases. */
export async function renderSceneSurface<Handle, Image extends ImageSize>(
  root: Node, parent: Handle, options: SceneSurfaceOptions<Handle, Image>, origin: Point = { x: 0, y: 0 },
): Promise<void> {
  const { nodes } = options
  async function visit(node: Node, parent: Handle, origin: Point) {
    if (!node.visible)
      return
    const handle = nodes.createNode(node.kind, { parent, name: node.id })
    const style = paintSceneNode(nodes, node, handle, origin, options.stateFor?.(node))
    options.onNode?.(node, handle, parent, origin, style)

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
    if (node.clipChildren || node.kind === 'Scroll')
      nodes.setNodeTransform(handle, { clip })
    const image = node.image || node.style?.backgroundImage
    if (image && options.resolveImage) {
      const resource = await options.resolveImage(image, node)
      if (resource) {
        const fit = node.style?.objectFit ?? node.style?.backgroundSize ?? 'fill'
        if (fit === 'cover' || fit === 'contain' || fit === 'none') {
          const width = resource.width ?? node.bounds.width
          const height = resource.height ?? node.bounds.height
          const scale = fit === 'none' ? 1 : (fit === 'cover' ? Math.max : Math.min)(node.bounds.width / width, node.bounds.height / height)
          const position = node.style?.objectPosition ?? node.style?.backgroundPosition ?? { x: 0.5, y: 0.5 }
          const px = position.x
          const py = position.y
          const imageNode = nodes.createNode('image', { parent: handle, name: `${node.id}:image` })
          const tiled = !!node.style?.backgroundImage && fit === 'none'
          nodes.setNodeTransform(imageNode, { x: tiled ? 0 : (node.bounds.width - width * scale) * px, y: tiled ? 0 : (node.bounds.height - height * scale) * py, width: tiled ? node.bounds.width : width * scale, height: tiled ? node.bounds.height : height * scale })
          nodes.setNodeSprite(imageNode, resource, { mode: tiled ? 'tiled' : 'sprite' })
          nodes.setNodeTransform(handle, { clip })
        }
        else {
          nodes.setNodeSprite(handle, resource, { mode: 'sprite' })
        }
      }
    }
    let offset: Point = { x: 0, y: 0 }
    if (node.kind === 'Scroll') {
      const extent = { x: 0, y: 0 }
      for (const child of node.children || []) {
        if (child.visible) {
          extent.x = Math.max(extent.x, child.bounds.x + child.bounds.width - node.bounds.x - node.bounds.width)
          extent.y = Math.max(extent.y, child.bounds.y + child.bounds.height - node.bounds.y - node.bounds.height)
        }
      }
      const requested = options.scrollOffset?.(node, extent) ?? { x: node.scrollOffsetX ?? 0, y: node.scrollOffsetY ?? 0 }
      offset = { x: Math.max(0, Math.min(extent.x, requested.x)), y: Math.max(0, Math.min(extent.y, requested.y)) }
    }
    const childOrigin = { x: node.bounds.x + offset.x, y: node.bounds.y + offset.y }
    for (const child of node.children || [])
      await visit(child, handle, childOrigin)
  }
  await visit(root, parent, origin)
}
