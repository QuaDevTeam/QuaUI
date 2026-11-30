/** @jsxImportSource @quajs/quaui */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { Button, Column, Row, Text } from '../src/jsx/index.js'
import { compileQuiTsxProjection, estimateTextSize } from '../src/compiler/runtime.js'
import { compiled } from './fixtures/intrinsic'

const fixture = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/intrinsic.json')
const box = (node: { bounds: { x: number, y: number, width: number, height: number } } | undefined) =>
  node && [node.bounds.x, node.bounds.y, node.bounds.width, node.bounds.height]

describe('content sizing', () => {
  it('compiles the TSX fixture consumed by the native Rust parity test', () => {
    const json = JSON.parse(JSON.stringify(compiled))
    if (process.env.UPDATE_FIXTURES || !existsSync(fixture))
      writeFileSync(fixture, `${JSON.stringify(json, null, 2)}\n`)
    expect(json).toEqual(JSON.parse(readFileSync(fixture, 'utf8')))
  })

  it('stretches, wraps and shrinks text as CSS flexbox does', () => {
    const c = compiled as Record<string, { root?: { bounds: never, children?: { bounds: never, children?: { bounds: never }[] }[] } }>
    expect(box(c.columnStretchesAndWraps.root?.children?.[0])).toEqual([0, 0, 100, 48])
    expect(box(c.rowSharesShrink.root?.children?.[1])).toEqual([50, 0, 50, 48])
    // The short item stops at its min-content width; the column takes the rest.
    expect(box(c.rowShrinksNestedColumn.root?.children?.[0])).toEqual([0, 0, 140, 48])
    expect(box(c.rowKeepsMinContent.root?.children?.[0])).toEqual([0, 0, 80, 48])
    expect(box(c.columnFitsContent.root)).toEqual([0, 0, 120, 70.796875])
  })

  it('measures with a host function and keeps button labels on one line', () => {
    const calls: Array<[string, string | undefined, number | undefined]> = []
    const surface = compileQuiTsxProjection(
      <Column style={{ width: 300 }}>
        <Text>Title</Text>
        <Row><Button>Start game</Button></Row>
      </Column>,
      { measureText: (text, style, maxWidth) => {
        calls.push([text, style.whiteSpace, maxWidth])
        return { width: text.length * 10.001, height: 30 }
      } },
    )
    const [title, buttons] = surface.root!.children!
    expect(box(title)).toEqual([0, 0, 300, 30])
    // Snapped to 1/64 px: 100.01 → 100.015625.
    expect(buttons.children![0].bounds.width).toBe(100.015625)
    expect(calls).toContainEqual(['Start game', 'nowrap', undefined])
    expect(estimateTextSize('Save game', { fontSize: 20 })).toEqual({ width: 85, height: 24 })
  })
})
