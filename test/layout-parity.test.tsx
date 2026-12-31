/** @jsxImportSource @quajs/quaui */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { Dialog, Drawer, Popup } from '@quajs/quaui'
import { compileQuiTsxProjection, nativeUiClientRect, nativeUiPointerTarget } from '@quajs/quaui/runtime'
import { compiled } from './fixtures/layout'

const fixture = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/layout.json')

describe('layout shared with the Rust builder', () => {
  it('pins drawers to each edge and fits anchored or oversized panels to the stage', () => {
    const layer = { stage: { width: 320, height: 180 }, id: 'layer', onDismiss: 'close' }
    const rect = (node: ReturnType<typeof Dialog>) => {
      const surface = compileQuiTsxProjection(node)
      const { x, y, width, height } = nativeUiClientRect(surface, 'layer-panel')!
      expect(nativeUiPointerTarget(surface, x + 1, y + 1)?.id).toBe('layer-panel')
      return [x, y, width, height]
    }
    expect(rect(<Dialog {...layer} width={400} height={100} />)).toEqual([0, 40, 320, 100])
    expect(rect(<Drawer {...layer} side="left" size={60} />)).toEqual([0, 0, 60, 180])
    expect(rect(<Drawer {...layer} side="right" size={60} />)).toEqual([260, 0, 60, 180])
    expect(rect(<Drawer {...layer} side="top" size={40} />)).toEqual([0, 0, 320, 40])
    expect(rect(<Drawer {...layer} side="bottom" size={40} />)).toEqual([0, 140, 320, 40])
    expect(rect(<Drawer {...layer} side="bottom" size={400} />)).toEqual([0, 0, 320, 180])
    const popup = (x: number, y: number, height = 0) => rect(<Popup {...layer} anchor={{ x, y, height }} width={90} height={60} />)
    expect(popup(25, 10, 20)).toEqual([25, 30, 90, 60])
    expect(popup(310, 150)).toEqual([230, 90, 90, 60])
    expect(popup(-100, -15)).toEqual([0, 0, 90, 60])
    expect(popup(400, 290)).toEqual([230, 120, 90, 60])
  })

  it('compiles the TSX fixture consumed by native/tests/layout.rs', () => {
    const json = JSON.parse(JSON.stringify(compiled))
    if (process.env.UPDATE_FIXTURES || !existsSync(fixture))
      writeFileSync(fixture, `${JSON.stringify(json, null, 2)}\n`)
    expect(json).toEqual(JSON.parse(readFileSync(fixture, 'utf8')))
  })
})
