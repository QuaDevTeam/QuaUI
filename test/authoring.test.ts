import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { analyzeQssSource, compileNativeUiSurfaceProjection, compileQuiTsxProjection } from '../src/compiler/runtime'
import type { NativeQuiAstNode, NativeQuiDocument } from '../src/compiler/runtime'
import { compiled } from './fixtures/authoring'
import { Box, Button, Column, Row, Text } from '../src/jsx/index'
import { jsx } from '../src/jsx/jsx-runtime'
import { collectNativeUiSurfaceProjectionRequirements } from '../src/compiler/projection/requirements'

describe('shared authoring contract', () => {
  it('compiles the TSX and QSS fixture consumed by the native Rust parity tests', () => {
    expect(JSON.parse(JSON.stringify(compiled))).toEqual(JSON.parse(readFileSync(new URL('./fixtures/authoring.json', import.meta.url), 'utf8')))
    expect(collectNativeUiSurfaceProjectionRequirements(compiled).projectionFields).toContain('shaders')
    expect(collectNativeUiSurfaceProjectionRequirements(compiled).assetKinds).toEqual(['audio', 'images', 'video'])
  })

  it('names idless nodes after their children, as the Rust builder does', () => {
    // Mirrors `unnamed_elements_receive_tsx_fallback_ids_after_their_children` in native/tests/authoring.rs.
    const root = compileQuiTsxProjection(Column({ children: [
      Text({ children: 'Paused' }),
      Button({ id: 'resume', children: 'Resume' }),
      ...['a', 'b'].map(slot => jsx(Button, { children: slot }, slot)),
      Row({ children: Box({}) }),
    ] })).root!
    expect(root.children!.map(child => child.id)).toEqual(['Text:1', 'resume', 'Button:a', 'Button:b', 'Row:3'])
    expect(root.children![4].children![0].id).toBe('Box:2')
    expect(root.id).toBe('Column:4')
  })

  it('keeps the document and JSX image loading hints separate from package identity', () => {
    const point = { line: 0, character: 0 }, range = { start: point, end: point }
    const prop = (name: string, value: string) => ({ name, value: JSON.stringify(value), range, nameRange: range, valueRange: range })
    for (const loading of ['lazy', 'eager', 'LAZY', 'invalid']) {
      const tree: NativeQuiAstNode = { name: 'Image', kind: 'component', children: [], actions: [], classes: [], range, nameRange: range,
        props: [prop('src', 'cover.png'), prop('loading', loading)] }
      const doc: NativeQuiDocument = { kind: 'qui', tree: [tree], actions: [], diagnostics: [], imports: [], props: [], source: '', nodes: [] }
      const legacy = compileNativeUiSurfaceProjection(doc).root!
      const surface = compileQuiTsxProjection(jsx('img', { src: 'cover.png', loading }))
      const expected = loading === 'invalid' ? undefined : loading.toLowerCase()
      expect([legacy.imageLoading, surface.root?.imageLoading]).toEqual([expected, expected])
      expect(legacy.image).toEqual({ assetType: 'images', assetName: 'cover.png' })
      expect(collectNativeUiSurfaceProjectionRequirements(surface).projectionFields.includes('imageLoading')).toBe(expected !== undefined)
    }
  })
})

it('resolves absolute legacy tree geometry against the same parent padding box', () => {
  const point = { line: 0, character: 0 }
  const range = { start: point, end: point }
  const box = (name: string, children: NativeQuiAstNode[] = []): NativeQuiAstNode => ({
    name, children, kind: 'component', props: [], classes: [], actions: [], nameRange: range, range,
  })
  const doc: NativeQuiDocument = { kind: 'qui', tree: [box('Panel', [box('Box')])], actions: [], diagnostics: [], imports: [], props: [], source: '', nodes: [] }
  const qss = analyzeQssSource('Panel { left: 12px; width: 80px; height: 40px; padding: 6px; border-width: 2px; border-style: solid; } Box { position: absolute; bottom: 4px; right: 3px; width: 12px; height: 10px; }')
  expect(compileNativeUiSurfaceProjection(doc, { qss }).root?.children?.[0].bounds).toEqual({ x: 91, y: 40, width: 12, height: 10 })
})
