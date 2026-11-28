import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { analyzeQssSource, compileNativeUiSurfaceProjection } from '../src/compiler/runtime'
import type { NativeQuiAstNode, NativeQuiDocument } from '../src/compiler/runtime'
import { compiled } from './fixtures/authoring'
import { collectNativeUiSurfaceProjectionRequirements } from '../src/compiler/projection/requirements'

describe('shared authoring contract', () => {
  it('compiles the TSX and QSS fixture consumed by the native Rust parity tests', () => {
    expect(JSON.parse(JSON.stringify(compiled))).toEqual(JSON.parse(readFileSync(new URL('./fixtures/authoring.json', import.meta.url), 'utf8')))
    expect(collectNativeUiSurfaceProjectionRequirements(compiled).projectionFields).toContain('shaders')
    expect(collectNativeUiSurfaceProjectionRequirements(compiled).assetKinds).toEqual(['audio', 'images', 'video'])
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
