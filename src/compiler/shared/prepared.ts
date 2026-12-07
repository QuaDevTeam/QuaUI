import type { LayerShader } from '../../jsx/types.js'
import { CanvasBuilder } from '../../jsx/canvas.js'
import type { NativeUiSurfaceCanvasProjection } from '../model/canvas.js'
import type {
  NativeUiSurfaceNodeProjection as Node,
  NativeUiSurfaceProjection as Surface,
} from '../model/surface.js'
import { nativeUiSurfaceCanvasHitTest, sanitizeCanvasProjection } from './canvas.js'
import { establishesStackingContext, nativeUiPaintOrder, type NativeUiPaintSpan } from './query.js'

/**
 * A retained compiled surface mirroring Rust `quaui::renderer::PreparedSurface`.
 * Paint order is resolved once; scroll offsets, `Canvas` draw lists, and
 * `LayerShader` inputs mutate in place without re-running layout.
 */
export class PreparedSurface {
  private readonly surfaceRef: Surface
  private spans: Map<Node, NativeUiPaintSpan>
  private readonly scrollers = new Map<string, Node>()
  private readonly canvases = new Map<string, Node>()
  private readonly shaderNodes = new Map<string, Node>()

  constructor(surface: Surface | Node | undefined) {
    this.surfaceRef = !surface ? {} : 'kind' in surface ? { root: surface } : surface
    this.spans = this.surfaceRef.root ? nativeUiPaintOrder(this.surfaceRef.root) : new Map()
    if (this.surfaceRef.root)
      this.index(this.surfaceRef.root)
  }

  private index(node: Node): void {
    if (node.kind === 'Scroll' && !this.scrollers.has(node.id))
      this.scrollers.set(node.id, node)
    if (node.kind === 'Canvas' && !this.canvases.has(node.id))
      this.canvases.set(node.id, node)
    if (node.shaders?.length && !this.shaderNodes.has(node.id))
      this.shaderNodes.set(node.id, node)
    for (const child of node.children ?? [])
      this.index(child)
  }

  private findById(node: Node | undefined, id: string): Node | undefined {
    if (!node) return undefined
    if (node.id === id) return node
    for (const child of node.children ?? []) {
      const found = this.findById(child, id)
      if (found) return found
    }
    return undefined
  }

  surface(): Surface {
    return this.surfaceRef
  }

  root(): Node | undefined {
    return this.surfaceRef.root
  }

  paintOrder(): ReadonlyMap<Node, NativeUiPaintSpan> {
    return this.spans
  }

  scrollOffset(id: string): { x: number, y: number } | undefined {
    const node = this.scrollers.get(id)
    return node ? { x: node.scrollOffsetX ?? 0, y: node.scrollOffsetY ?? 0 } : undefined
  }

  setScrollOffset(id: string, x: number, y: number): boolean {
    const node = this.scrollers.get(id)
    if (!node) return false
    node.scrollOffsetX = x
    node.scrollOffsetY = y
    return true
  }

  canvas(id: string): NativeUiSurfaceCanvasProjection | undefined {
    return this.canvases.get(id)?.canvas
  }

  canvasRevision(id: string): number | undefined {
    const c = this.canvas(id)
    return c ? (c.revision ?? 0) : undefined
  }

  setCanvas(id: string, canvas: NativeUiSurfaceCanvasProjection): boolean {
    const node = this.canvases.get(id)
    if (!node) return false
    const sanitized = sanitizeCanvasProjection(canvas)
    const prevRevision = node.canvas?.revision ?? 0
    const nextRevision = sanitized.revision && sanitized.revision > prevRevision
      ? sanitized.revision
      : prevRevision + 1
    node.canvas = {
      ...(sanitized.viewBox ? { viewBox: sanitized.viewBox } : {}),
      revision: nextRevision,
      commands: sanitized.commands,
    }
    return true
  }

  updateCanvas(id: string, draw: (canvas: CanvasBuilder) => void): boolean {
    const node = this.canvases.get(id)
    if (!node) return false
    const builder = new CanvasBuilder()
    if (node.canvas?.viewBox) {
      const vb = node.canvas.viewBox
      builder.viewBox(vb.x, vb.y, vb.width, vb.height)
    }
    draw(builder)
    return this.setCanvas(id, builder.build())
  }

  canvasHitTest(id: string, stageX: number, stageY: number): string | undefined {
    return nativeUiSurfaceCanvasHitTest(this.surfaceRef, id, stageX, stageY)
  }

  shaders(id: string): readonly LayerShader[] | undefined {
    const node = this.shaderNodes.get(id) ?? this.findById(this.surfaceRef.root, id)
    return node?.shaders
  }

  setShaders(id: string, shaders: readonly LayerShader[]): boolean {
    let node = this.shaderNodes.get(id)
    if (!node) {
      node = this.findById(this.surfaceRef.root, id)
      if (!node) return false
      this.shaderNodes.set(id, node)
    }
    const hadContext = establishesStackingContext(node)
    node.shaders = shaders.length ? [...shaders] : undefined
    const hasContext = establishesStackingContext(node)
    if (hadContext !== hasContext && this.surfaceRef.root)
      this.spans = nativeUiPaintOrder(this.surfaceRef.root)
    return true
  }

  updateShader(id: string, index: number, update: (shader: LayerShader) => void): boolean {
    const node = this.shaderNodes.get(id)
    if (!node?.shaders || index < 0 || index >= node.shaders.length) return false
    const next = [...node.shaders]
    const current = next[index]!
    const draft: LayerShader = {
      wgsl: current.wgsl,
      ...(current.progress !== undefined ? { progress: current.progress } : {}),
      ...(current.params ? { params: [...current.params] as [number, number, number, number] } : {}),
      ...(current.data ? { data: [...current.data] } : {}),
    }
    update(draft)
    next[index] = draft
    node.shaders = next
    return true
  }
}
