/** @jsxImportSource @quajs/quaui */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { Box, Fragment, Scroll, Table, TableCell, TableRow, Text } from '../src/jsx/index.js'
import { compileQuiTsxProjection } from '../src/compiler/runtime.js'
import { renderSceneSurface } from '../src/scene/surface.js'
import { compiled } from './fixtures/sticky'

const fixture = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/sticky.json')

describe('sticky boxes and tables', () => {
  it('compiles the TSX fixture consumed by the native Rust parity test', () => {
    const json = JSON.parse(JSON.stringify(compiled))
    if (process.env.UPDATE_FIXTURES || !existsSync(fixture))
      writeFileSync(fixture, `${JSON.stringify(json, null, 1)}\n`)
    expect(json).toEqual(JSON.parse(readFileSync(fixture, 'utf8')))
  })

  it('moves sticky boxes on a scene host', async () => {
    for (const [name, { root, views }] of Object.entries(compiled)) {
      for (const { rects, scroll } of views) {
        const placed = new Map<string, { parent: string, x: number, y: number }>()
        const nodes = {
          createNode: (_kind: string, { name = `part-${placed.size}`, parent }: { name?: string, parent: string }) => {
            placed.set(name, { parent, x: 0, y: 0 })
            return name
          },
          setNodeTransform: (id: string, { x, y }: { x?: number, y?: number }) => {
            const node = placed.get(id)!
            node.x = x ?? node.x
            node.y = y ?? node.y
          },
          setNodeText: () => {}, setNodeSprite: () => {},
        }
        await renderSceneSurface(root, 'stage', {
          nodes,
          scrollOffset: ({ id }) => ({ x: scroll[id]?.[0] ?? 0, y: scroll[id]?.[1] ?? 0 }),
        })
        const onStage = (id: string): number[] => {
          const node = placed.get(id)
          if (!node) return [0, 0]
          const [x, y] = onStage(node.parent)
          return [x + node.x, y + node.y]
        }
        const painted = [...placed.keys()].filter(id => id in rects)
        expect(painted).toContain(root.id)
        for (const id of painted) {
          const rounded = (point: number[]) => point.map(value => Math.round(value * 1e3) / 1e3)
          expect(rounded(onStage(id)), `${name} ${JSON.stringify(scroll)} ${id}`).toEqual(rounded(rects[id].slice(0, 2)))
        }
      }
    }
  })

  it('rejects anything but rows and cells', () => {
    const compile = (tree: Parameters<typeof compileQuiTsxProjection>[0]) => () => compileQuiTsxProjection(tree)
    expect(compile(<Table id="t"><Box /></Table>)).toThrow('Table "t" can only contain TableRow, not Box')
    expect(compile(<Table><TableRow><Text>a</Text></TableRow></Table>)).toThrow('TableRow can only contain TableCell, not Text')
    expect(compile(<Box><TableRow id="r" /></Box>)).toThrow('TableRow "r" must be inside a Table')
    expect(compile(<Box><TableCell>a</TableCell></Box>)).toThrow('TableCell must be inside a TableRow')
    expect(compile(<Table><TableRow><TableCell {...{ rowSpan: 2 }}>a</TableCell></TableRow></Table>)).toThrow('TableCell cannot have rowSpan')
  })

  it('takes rows and cells from fragments', () => {
    const { root } = compileQuiTsxProjection(
      <Table><Fragment><TableRow><Fragment><TableCell>a</TableCell>{null}</Fragment></TableRow></Fragment>{false}</Table>)
    expect(root!.children![0].children![0]).toMatchObject({ kind: 'Text', role: 'cell', text: 'a' })
  })

  it('leaves an authored stacking level alone', () => {
    const { root } = compileQuiTsxProjection(<Scroll><Box style={{ position: 'sticky', top: 0, zIndex: 0 }} /></Scroll>)
    expect(root).not.toHaveProperty('stackingContext')
    expect(root!.children![0].zIndex).toBe(0)
  })
})
