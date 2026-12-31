import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { nativeUiPointerTarget } from '../src/compiler/runtime.js'
import { compiled } from './fixtures/rosetta'

const fixture = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/rosetta.json')
const root = (name: string) => (compiled as Record<string, { root?: Record<string, any> }>)[name].root!

describe('TSX and Rust feature parity', () => {
  it('compiles the TSX fixture consumed by native/tests/rosetta.rs', () => {
    const json = JSON.parse(JSON.stringify(compiled))
    if (process.env.UPDATE_FIXTURES || !existsSync(fixture))
      writeFileSync(fixture, `${JSON.stringify(json, null, 2)}\n`)
    expect(json).toEqual(JSON.parse(readFileSync(fixture, 'utf8')))
  })

  it('gives a bare select clipped value and chevron parts without replacing authored children', () => {
    const { children, control } = root('styledSelect')
    expect(control.parts).toEqual({ value: 'status-text', chevron: 'status:select-chevron' })
    expect(children).toMatchObject([
      { id: control.parts.value, text: 'Work in progress', bounds: { x: 4, y: 4, width: 98, height: 24 }, clipChildren: true,
        style: { color: '#345678', fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', textOverflow: 'ellipsis' } },
      { id: control.parts.chevron, text: '▾', bounds: { x: 102, y: 4, width: 14, height: 24 }, style: { textAlign: 'center' } },
    ])
    expect(root('customSelect').children).toMatchObject([{ id: 'select-value', text: 'Custom' }])
  })

  it('keeps the disabled backdrop in the hit path without a dismissal action', () => {
    const target = nativeUiPointerTarget(compiled.disabledBackdrop, 10, 10)
    expect(target?.kind).toBe('Backdrop')
    expect(target?.intent).toBeUndefined()
  })

  it('keeps filter functions in their written order', () => {
    expect(root('blur').style.filter).toEqual([{ name: 'blur', value: 4 }])
    expect(root('filterNone').style.filter).toEqual([])
    expect(root('filterChain').style.filter.map((f: { name: string }) => f.name).join(' '))
      .toBe('blur brightness saturate contrast grayscale sepia hue-rotate invert')
    expect(root('filterRepeats').style.filter).toHaveLength(3)
  })

  it('records the scale of a node and what its states change', () => {
    const { bounds, style, stateStyles } = root('hoverUndoesTransforms')
    expect([bounds.width, style.scale]).toEqual([80, { x: 2, y: 2 }])
    expect(stateStyles.hover).toMatchObject({ bounds: { width: 40 }, style: { scale: { x: 1, y: 1 }, rotateDeg: 0 } })
    expect(stateStyles.active).toMatchObject({ bounds: { width: 120 }, style: { scale: { x: 3, y: 3 }, rotateDeg: 0 } })
    // The layout size stays recoverable from a node scaled to nothing.
    const none = root('scaleToNothing')
    expect(none.bounds.width / none.style.scale.x).toBeCloseTo(40, 6)
  })

  it('repaints any paint property in an interactive state', () => {
    expect(root('hoverPaint').stateStyles.hover.style).toMatchObject({
      fontFamily: ['Nunito', 'Arial'], lineHeight: 18, textAlign: 'center', whiteSpace: 'nowrap',
    })
    expect(root('activeImagePaint').stateStyles.active.style).toMatchObject({
      backdropFilter: { blurRadius: 2 }, objectPosition: { x: 1, y: 0 },
    })
  })

  it('makes a transformed node a stacking context', () => {
    expect(root('rotate')).toMatchObject({ stackingContext: true, style: { rotateDeg: 45 } })
    expect(root('hoverRotate').stackingContext).toBeUndefined()
  })
})
