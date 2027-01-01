/** @jsxImportSource @quajs/quaui */
// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import {
  Box,
  Canvas,
  canvasConicGradient,
  canvasLinearGradient,
  createCanvas,
  MAX_LAYER_SHADER_DATA_LEN,
  Panel,
  Scroll,
  Text,
} from '../src/jsx/index.js'
import {
  compileQuiTsxProjection,
  nativeUiCanvasBounds,
  nativeUiCanvasHitTest,
  PreparedSurface,
  sanitizeCanvasProjection,
} from '../src/compiler/runtime.js'
import canvasHits from './fixtures/canvas-hit.json'
import { collectNativeUiSurfaceProjectionRequirements } from '../src/compiler/projection/requirements.js'
import { createDomSurface } from '../src/web/surface.js'
import { renderSceneSurface } from '../src/scene/surface.js'

function mockCanvas2dContext() {
  const calls: Array<[string, ...unknown[]]> = []
  const record = (name: string) => vi.fn((...args: unknown[]) => {
    calls.push([name, ...args])
  })
  const gradient = () => ({ addColorStop: record('addColorStop') })
  const ctx = {
    calls,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    miterLimit: 10,
    lineDashOffset: 0,
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    setTransform: record('setTransform'),
    transform: record('transform'),
    clearRect: record('clearRect'),
    save: record('save'),
    restore: record('restore'),
    beginPath: record('beginPath'),
    closePath: record('closePath'),
    moveTo: record('moveTo'),
    lineTo: record('lineTo'),
    quadraticCurveTo: record('quadraticCurveTo'),
    bezierCurveTo: record('bezierCurveTo'),
    rect: record('rect'),
    roundRect: record('roundRect'),
    arc: record('arc'),
    ellipse: record('ellipse'),
    fill: record('fill'),
    stroke: record('stroke'),
    clip: record('clip'),
    fillText: record('fillText'),
    setLineDash: record('setLineDash'),
    createLinearGradient: vi.fn((...args: unknown[]) => {
      calls.push(['createLinearGradient', ...args])
      return gradient()
    }),
    createRadialGradient: vi.fn((...args: unknown[]) => {
      calls.push(['createRadialGradient', ...args])
      return gradient()
    }),
    createConicGradient: vi.fn((...args: unknown[]) => {
      calls.push(['createConicGradient', ...args])
      return gradient()
    }),
  }
  return ctx
}

describe('Canvas, PreparedSurface and LayerShader data', () => {
  it.each(canvasHits)('hit-tests $name', ({ canvas, bounds, hits }) => {
    const drawing = sanitizeCanvasProjection(canvas)
    const content = { x: 0, y: 0, width: 100, height: 100 }
    if (bounds) expect(nativeUiCanvasBounds(drawing, content)).toEqual(bounds)
    for (const [x, y, expected] of hits)
      expect(nativeUiCanvasHitTest(drawing, content, Number(x), Number(y)) ?? null).toBe(expected)
  })

  it('compiles TSX Canvas with draw builder, viewBox, overlaid children and requirements', () => {
    const surface = compileQuiTsxProjection(
      <Canvas
        id="chart"
        width={240}
        height={120}
        viewBox={{ x: 0, y: 0, width: 120, height: 60 }}
        revision={1}
        onClick="select"
        draw={(c) => {
          c.fillRect(10, 10, 30, 40, canvasLinearGradient(10, 10, 10, 50, [
            { color: '#38bdf8', position: 0 },
            { color: '#0284c7', position: 1 },
          ])).hit('bar-0')
          c.arc(80, 30, 20, -90, 90, {
            innerRadius: 8,
            fill: canvasConicGradient(80, 30, -90, [
              { color: '#22c55e', position: 0 },
              { color: '#16a34a', position: 1 },
            ]),
          }).hit('slice-0')
        }}
      >
        <Text id="tip" x={12} y={8} width={60} height={16}>Tooltip</Text>
      </Canvas>,
    )
    const root = surface.root!
    expect(root.kind).toBe('Canvas')
    expect(root.canvas?.viewBox).toEqual({ x: 0, y: 0, width: 120, height: 60 })
    expect(root.canvas?.revision).toBe(1)
    expect(root.canvas?.commands).toHaveLength(2)
    expect(root.children?.[0]?.id).toBe('tip')

    const reqs = collectNativeUiSurfaceProjectionRequirements(surface)
    expect(reqs.quiComponents).toContain('Canvas')
    expect(reqs.projectionFields).toContain('canvas')

    const bounds = nativeUiCanvasBounds(root.canvas!, root.bounds)
    expect(bounds).toBeDefined()
    expect(bounds!.width).toBeGreaterThanOrEqual(160)
    expect(nativeUiCanvasHitTest(root.canvas!, root.bounds, 40, 60)).toBe('bar-0')
    expect(nativeUiCanvasHitTest(root.canvas!, root.bounds, 190, 60)).toBe('slice-0')
    // Inside donut hole -> miss
    expect(nativeUiCanvasHitTest(root.canvas!, root.bounds, 160, 60)).toBeUndefined()
  })

  it('validates LayerShader.data and Canvas draw payloads', () => {
    const empty = compileQuiTsxProjection(
      <Box id="ok" width={20} height={20} shaders={[{ wgsl: 'fn effect(uv: vec2<f32>) -> vec4<f32> { return sampleLayer(uv); }', data: [] }]} />,
    )
    expect(empty.root?.shaders?.[0]).not.toHaveProperty('data')

    const withData = compileQuiTsxProjection(
      <Box id="wave" width={20} height={20} shaders={[{ wgsl: 'fn effect(uv: vec2<f32>) -> vec4<f32> { return vec4(sampleData(uv.x)); }', data: [0.1, 0.5, 0.9] }]} />,
    )
    expect(withData.root?.shaders?.[0]?.data).toEqual([0.1, 0.5, 0.9])

    expect(() => compileQuiTsxProjection(
      <Box width={10} height={10} shaders={[{ wgsl: 'fn effect(uv: vec2<f32>) -> vec4<f32> { return sampleLayer(uv); }', data: [Number.NaN] }]} />,
    )).toThrow()

    expect(() => compileQuiTsxProjection(
      <Box width={10} height={10} shaders={[{ wgsl: 'fn effect(uv: vec2<f32>) -> vec4<f32> { return sampleLayer(uv); }', data: new Array(MAX_LAYER_SHADER_DATA_LEN + 1).fill(0) }]} />,
    )).toThrow()

    expect(() => compileQuiTsxProjection(
      <Canvas width={10} height={10} viewBox={{ x: 0, y: 0, width: 0, height: 10 }} />,
    )).toThrow()
  })

  it('supports retained PreparedSurface updates for scroll, Canvas and LayerShader', () => {
    const surface = compileQuiTsxProjection(
      <Panel id="root" width={240} height={200}>
        <Scroll id="scroller" width={220} height={160} scrollY={20}>
          <Canvas
            id="plot"
            x={0}
            y={0}
            width={220}
            height={200}
            viewBox={{ x: 0, y: 0, width: 110, height: 100 }}
            draw={(c) => {
              c.fillCircle(50, 50, 12, '#38bdf8').hit('a')
            }}
          />
        </Scroll>
        <Box
          id="group"
          x={0}
          y={0}
          width={50}
          height={50}
          shaders={[{ wgsl: 'fn effect(uv: vec2<f32>) -> vec4<f32> { return sampleLayer(uv); }', progress: 0.2, data: [0.2, 0.4] }]}
        />
      </Panel>,
    )

    const prepared = new PreparedSurface(surface)
    expect(prepared.canvasRevision('plot')).toBe(0)
    // Circle center (50, 50) * 2x scale = (100, 100); minus scrollY=20 -> stage (100, 80).
    expect(prepared.canvasHitTest('plot', 100, 80)).toBe('a')

    expect(prepared.setScrollOffset('scroller', 0, 0)).toBe(true)
    expect(prepared.canvasHitTest('plot', 100, 100)).toBe('a')

    expect(prepared.updateCanvas('plot', (c) => {
      c.fillRect(10, 10, 30, 30, '#f43f5e').hit('b')
    })).toBe(true)
    expect(prepared.canvasRevision('plot')).toBe(1)
    expect(prepared.canvas('plot')?.viewBox).toEqual({ x: 0, y: 0, width: 110, height: 100 })
    expect(prepared.canvasHitTest('plot', 40, 40)).toBe('b')

    expect(prepared.updateShader('group', 0, (s) => {
      s.progress = 0.9
      s.data = [0.9, 0.8, 0.7]
    })).toBe(true)
    expect(prepared.shaders('group')?.[0]?.progress).toBe(0.9)
    expect(prepared.shaders('group')?.[0]?.data).toEqual([0.9, 0.8, 0.7])
  })

  it('paints DOM Canvas, preserves overlaid child order, and hot-updates via setCanvas and setShaders', () => {
    const ctx = mockCanvas2dContext()
    const origGetContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ctx as unknown as CanvasRenderingContext2D) as typeof HTMLCanvasElement.prototype.getContext
    try {
      const root = compileQuiTsxProjection(
        <Canvas
          id="chart"
          width={200}
          height={100}
          style={{ padding: 4 }}
          draw={(c) => {
            c.fillRect(0, 0, 40, 80, '#38bdf8').hit('bar')
            c.line(0, 90, 190, 90, { paint: '#94a3b8', width: 1, dash: [4, 2] })
          }}
        >
          <Text id="badge" x={8} y={8} width={60} height={20}>LIVE</Text>
        </Canvas>,
      ).root!

      const container = document.createElement('div')
      const onShadersChange = vi.fn()
      const dom = createDomSurface({ container, onShadersChange })
      dom.update(root)

      const host = container.querySelector<HTMLElement>('[data-qui-id="chart"]')!
      const canvasEl = host.querySelector<HTMLCanvasElement>('canvas.qui-canvas-surface')!
      const badgeEl = host.querySelector<HTMLElement>('[data-qui-id="badge"]')!
      expect(canvasEl).toBeTruthy()
      expect(host.firstElementChild).toBe(canvasEl)
      expect(badgeEl.previousElementSibling).toBe(canvasEl)
      expect(canvasEl.width).toBe(192)
      expect(canvasEl.height).toBe(92)
      const callsAfterMount = ctx.calls.length
      expect(callsAfterMount).toBeGreaterThan(0)

      // Updating with same surface does not repaint the canvas.
      dom.update(root)
      expect(ctx.calls.length).toBe(callsAfterMount)

      // Live hot update via setCanvas repaints directly without calling update().
      expect(dom.setCanvas('chart', (c) => {
        c.fillCircle(50, 40, 20, '#22c55e').hit('live-dot')
      })).toBe(true)
      expect(ctx.calls.length).toBeGreaterThan(callsAfterMount)
      expect(dom.canvasHitTest('chart', 54, 44)).toBe('live-dot')

      // Live shader mutation updates isolation & notifies observer.
      expect(dom.setShaders('chart', [{
        wgsl: 'fn effect(uv: vec2<f32>) -> vec4<f32> { return vec4(sampleData(uv.x)); }',
        data: [0.1, 0.9],
      }])).toBe(true)
      expect(host.style.isolation).toBe('isolate')
      expect(onShadersChange).toHaveBeenCalledTimes(1)
      expect(dom.updateShader('chart', 0, (s) => { s.data = [0.2, 0.8, 0.4] })).toBe(true)
      expect(onShadersChange).toHaveBeenLastCalledWith('chart', [expect.objectContaining({ data: [0.2, 0.8, 0.4] })])

      dom.dispose()
    }
    finally {
      HTMLCanvasElement.prototype.getContext = origGetContext
    }
  })

  it('sizes DOM Canvas bitmaps by the host pixel ratio, including scale outside the container', () => {
    const ctx = mockCanvas2dContext()
    const origGetContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ctx as unknown as CanvasRenderingContext2D) as typeof HTMLCanvasElement.prototype.getContext
    const density = vi.spyOn(window, 'devicePixelRatio', 'get').mockReturnValue(1)
    try {
      const root = compileQuiTsxProjection(
        <Canvas id="chart" width={200} height={100} draw={c => c.fillRect(0, 0, 40, 80, '#38bdf8')} />,
      ).root!
      const container = document.createElement('div')
      const dom = createDomSurface({ container, pixelRatio: 2 })
      dom.update(root)
      const canvas = container.querySelector<HTMLCanvasElement>('canvas.qui-canvas-surface')!
      const size = () => [canvas.width, canvas.height]
      expect(size()).toEqual([400, 200])

      const painted = ctx.calls.length
      dom.setPixelRatio(2)
      expect(ctx.calls.length).toBe(painted)
      dom.setPixelRatio(0.5)
      expect(size()).toEqual([100, 50])
      expect(ctx.calls.length).toBeGreaterThan(painted)
      expect(canvas.style.width).toBe('200px')

      // Without a usable ratio the bitmap follows the window, read again on each call.
      density.mockReturnValue(3)
      for (const ratio of [undefined, 0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
        dom.setPixelRatio(1)
        expect(size()).toEqual([200, 100])
        dom.setPixelRatio(ratio)
        expect(size()).toEqual([600, 300])
      }

      dom.dispose()
      expect(() => dom.setPixelRatio(1)).not.toThrow()
    }
    finally {
      density.mockRestore()
      HTMLCanvasElement.prototype.getContext = origGetContext
    }
  })

  it('forwards Canvas draw lists and content bounds to ScenePaintHost.setNodeCanvas', async () => {
    const drawing = createCanvas((c) => {
      c.fillRect(0, 0, 50, 20, '#38bdf8')
    })
    const root = compileQuiTsxProjection(
      <Canvas id="scene-chart" width={120} height={80} style={{ padding: 6 }} canvas={drawing} />,
    ).root!

    const setNodeCanvas = vi.fn()
    const nodes = {
      createNode: (_kind: string, { name }: { name?: string }) => name ?? 'anon',
      setNodeTransform: vi.fn(),
      setNodeText: vi.fn(),
      setNodeSprite: vi.fn(),
      setNodeCanvas,
    }
    await renderSceneSurface(root, 'stage', { nodes })
    expect(setNodeCanvas).toHaveBeenCalledOnce()
    expect(setNodeCanvas).toHaveBeenCalledWith(
      'scene-chart',
      expect.objectContaining({ commands: drawing.commands }),
      { x: 6, y: 6, width: 108, height: 68 },
    )
  })
})
