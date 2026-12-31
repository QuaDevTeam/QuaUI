/** @jsxImportSource @quajs/quaui */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { Box, Button, Column, Dialog, Drawer, List, ListItem, Popup, Text, VirtualList } from '@quajs/quaui'
import { analyzeQssSource, compileQuiTsxProjection, createQuiActions, nativeUiClientRect, nativeUiPointerTarget, nativeUiScrollMetrics, nativeUiSurfaceNode, SurfaceFocus } from '@quajs/quaui/runtime'
import { compiled } from './fixtures/layout'

const fixture = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/layout.json')

describe('layout shared with the Rust builder', () => {
  it('pins drawers to each edge and fits anchored or oversized panels to the stage', () => {
    const layer = { stage: { width: 320, height: 180 }, id: 'layer', onDismiss: 'close' }
    const rect = (node: ReturnType<typeof Dialog>) => {
      const surface = compileQuiTsxProjection(node)
      const { x, y, width, height } = nativeUiClientRect(surface, 'layer-panel')!
      for (const id of ['layer-panel', 'layer-backdrop'])
        expect(nativeUiSurfaceNode(surface, id)?.style?.backgroundColor).toBeUndefined()
      expect(nativeUiSurfaceNode(surface, 'layer-panel')?.clipChildren).toBe(true)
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

  it('preserves the panel hit area and slot order with a custom container', () => {
    const dialog = compiled.dialogSlots
    const focus = new SurfaceFocus()
    focus.commit(dialog.root)
    expect(focus.current).toBe('body')
    expect(focus.order()).toEqual(['dismiss', 'body', 'save'])
    focus.step(-1)
    expect(focus.current).toBe('dismiss')
    expect(nativeUiPointerTarget(dialog, 230, 48)?.intent).toEqual(focus.dismiss()?.intent)
    expect(nativeUiPointerTarget(dialog, 255, 160)?.id).toBe('edit-panel')
    expect(nativeUiPointerTarget(dialog, 265, 160)?.id).toBe('edit-backdrop')
    focus.commit(compiled.drawer.root)
    expect(nativeUiPointerTarget(compiled.drawer, 230, 12)?.intent?.action).toBe('confirm')
    expect(focus.dismiss()?.intent.action).toBe('hide')
  })

  it('routes overlay events and keeps the close button independent of backdrop dismissal', () => {
    const dialog = compiled.dialogParts
    const focus = new SurfaceFocus()
    focus.commit(dialog.root)
    expect(focus.order()).toEqual(['exit', 'back', 'next'])
    expect(dialog.root?.lifecycle?.mount?.action).toBe('setup')
    expect(dialog.root?.events?.pointerEnter?.action).toBe('entered')
    const panel = nativeUiSurfaceNode(dialog, 'details-panel')!
    expect(panel.events?.pointerDown?.action).toBe('inside')
    expect(panel.style?.backgroundColor).toBe('#f1f3f4')
    expect(nativeUiSurfaceNode(dialog, 'details-backdrop')?.style?.backgroundColor).toBe('#15233166')
    expect(nativeUiPointerTarget(dialog, 60, 50)?.intent?.action).toBe('close')
    expect(focus.dismiss()?.intent.action).toBe('outside')
    expect(nativeUiPointerTarget(dialog, 2, 2)?.intent).toEqual(focus.dismiss()?.intent)

    const locked = <Drawer id="locked" side="right" size={120} stage={{ width: 300, height: 200 }}
      class="base" panel={{ class: 'sheet' }} backdrop={{ disabled: true }} onDismiss="close"
      closeButton={<Button id="exit">Close</Button>} />
    expect(locked?.children[1]?.classes).toEqual(['sheet'])
    const surface = compileQuiTsxProjection(locked)
    focus.commit(surface.root)
    expect(focus.dismiss()).toBeUndefined()
    expect(nativeUiSurfaceNode(surface, 'exit')?.intent?.action).toBe('close')
  })

  it('binds a shared icon once per overlay without mutating reused slots', async () => {
    const container = <Column id="list"><Text id="prefix">Menu</Text></Column>
    const closeButton = <Box id="icon" ariaLabel="Close" />
    const actions = createQuiActions()
    const calls: string[] = []
    const options = { id: 'menu', stage: { width: 200, height: 140 }, anchor: { x: 0, y: 0 }, width: 100, height: 90, container }
    const menu = compileQuiTsxProjection(
      <Popup {...options} closeButton={closeButton} onDismiss={() => { calls.push('dismiss') }} />,
      { actions },
    )
    for (const id of ['icon', 'menu-backdrop'])
      await actions.dispatch(nativeUiSurfaceNode(menu, id)!.intent!.action!)
    expect(calls).toEqual(['dismiss', 'dismiss'])
    const other = compileQuiTsxProjection(<Popup {...options} closeButton={closeButton} onDismiss="other" />)
    expect(nativeUiSurfaceNode(other, 'list')?.children?.map(node => node.id)).toEqual(['prefix', 'icon'])
    expect(nativeUiSurfaceNode(other, 'icon')?.intent?.action).toBe('other')
    const disabled = compileQuiTsxProjection(<Popup {...options} closeButton={<Button disabled id="locked" />} onDismiss="other" />)
    expect(nativeUiSurfaceNode(disabled, 'locked')?.intent).toBeUndefined()
  })

  it('keeps both kinds of hidden pickers out of Tab order and collapses display:none', () => {
    const surface = compiled.hiddenFiles
    const focus = new SurfaceFocus()
    focus.commit(surface.root)
    expect(focus.order()).toEqual(['trigger'])
    expect(nativeUiClientRect(surface, 'trigger')?.y).toBe(0)
    expect(surface.root?.bounds.height).toBe(72)
    for (const id of ['hidden', 'reserved'])
      expect(nativeUiSurfaceNode(surface, id)?.control?.kind).toBe('file')
  })

  it('styles list rows and keeps the extent, hit targets and positions of a windowed list', () => {
    const qss = analyzeQssSource('List { width: 200px } List > ListItem { color: #223344 } ListItem:hover { color: #112233 }')
    expect(qss.diagnostics).toEqual([])
    const styled = compileQuiTsxProjection(<List><ListItem onClick="open">Title</ListItem></List>, { qss })
    const child = styled.root!.children![0]
    expect(child.bounds.width).toBe(200)
    expect(child.style?.color).toBe('#223344')
    expect(child.stateStyles?.hover?.style?.color).toBe('#112233')
    expect(nativeUiScrollMetrics(compiled.list, 'List:4')?.maxScrollY).toBe(20)
    const list = compiled.virtualList
    expect(nativeUiScrollMetrics(list, 'feed')).toMatchObject({ scrollY: 205, contentHeight: 200000, maxScrollY: 199955 })
    expect(nativeUiPointerTarget(list, 8, 2)?.intent?.action).toBe('open-10')
    expect(nativeUiPointerTarget(list, 8, 44)?.intent?.action).toBe('open-12')
    expect(nativeUiPointerTarget(list, 8, 45)).toBeUndefined()
    expect(nativeUiSurfaceNode(list, 'feed:item:10')?.accessibility).toEqual({ posInSet: 11, setSize: 10000 })
    expect(nativeUiPointerTarget(compiled.virtualEnd, 12, 29)?.id).toBe('file-4')
  })

  it('builds only the visible range and overscan, even after data shrinks', () => {
    function mounted(itemCount: number, scrollY: number, itemHeight = 20, height = 40) {
      const indices: number[] = []
      const tree = <VirtualList id="rows" {...{ itemCount, height, itemHeight, scrollY }}
        onScroll="scroll" renderItem={i => { indices.push(i); return String(i) }} />
      compileQuiTsxProjection(tree)
      return indices
    }
    expect(mounted(100000, 200.5)).toEqual([8, 9, 10, 11, 12, 13, 14])
    expect(mounted(100000, -5)).toEqual([0, 1, 2, 3])
    expect(mounted(6, 1000)).toEqual([2, 3, 4, 5])
    expect(mounted(0, 20)).toEqual([])
    expect(mounted(100, 20, 0)).toEqual([])
    expect(mounted(100, 20, NaN)).toEqual([])
    expect(mounted(100, 20, 20, 0)).toEqual([])
  })

  it('compiles the TSX fixture consumed by native/tests/layout.rs', () => {
    const json = JSON.parse(JSON.stringify(compiled))
    if (process.env.UPDATE_FIXTURES || !existsSync(fixture))
      writeFileSync(fixture, `${JSON.stringify(json, null, 2)}\n`)
    expect(json).toEqual(JSON.parse(readFileSync(fixture, 'utf8')))
  })
})
