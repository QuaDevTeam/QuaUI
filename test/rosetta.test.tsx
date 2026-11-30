import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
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

  it('combines filter functions over the identity filter', () => {
    expect(root('blur').style.filter).toEqual({ brightness: 1, saturate: 1, blur: 4 })
    expect(root('filterNone').style.filter).toEqual({ brightness: 1, saturate: 1 })
    expect(root('filterChain').style.filter).toMatchObject({ blur: 2, hueRotate: 90, invert: 1 })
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
