// @vitest-environment happy-dom
/** @jsxImportSource @quajs/quaui */
import { action, Backdrop, Box, Button, makeIntent, Panel, Row, Select, ui, type UiStyle } from '@quajs/quaui'
import { jsxDEV } from '@quajs/quaui/jsx-dev-runtime'
import { analyzeQssSource, compileQuiTsxProjection } from '@quajs/quaui/runtime'
import { renderSceneSurface } from '@quajs/quaui/scene'
import { createDomSurface } from '@quajs/quaui/web'
import { expect, it, vi } from 'vitest'

it('renders the same styled TSX button through DOM and scene host entries', async () => {
  const markup = <Panel id="panel" width={160} height={96}>
    <Button id="accept" class="primary" onClick={ui.confirm('accept')}>Accept</Button>
  </Panel>
  const qss = analyzeQssSource('Button.primary { left: 12px; top: 8px; width: 80px; height: 32px; color: #123456; }')
  expect(qss.diagnostics).toEqual([])
  const root = compileQuiTsxProjection(markup, { qss }).root!
  const onIntent = vi.fn()
  const container = document.createElement('div')
  const surface = createDomSurface({ container, onIntent })
  surface.update(root)
  const button = container.querySelector('button')!
  expect([button.textContent, button.style.left, button.style.width]).toEqual(['Accept', '12px', '80px'])
  button.click()
  expect(onIntent).toHaveBeenCalledWith(root.children![0]!.intent)

  const nodes = {
    createNode: (_kind: string, { name }: { name?: string }) => name!,
    setNodeTransform: vi.fn(),
    setNodeText: vi.fn(),
    setNodeSprite: vi.fn(),
  }
  await renderSceneSurface(root, 'host', { nodes })
  expect(nodes.setNodeTransform).toHaveBeenCalledWith('accept', expect.objectContaining({ x: 12, y: 8, width: 80, height: 32 }))
  expect(nodes.setNodeText).toHaveBeenCalledWith('accept', 'Accept', expect.objectContaining({ color: '#123456' }))
  surface.dispose()
  expect(container.children).toHaveLength(0)
  expect(jsxDEV('Text', { id: 'dev' })?.id).toBe('dev')
})

it('carries stacked descendants, clips and media provenance through scene hosts', async () => {
  const tree = <Box id="root"><Box id="neutral"><Box id="overlay" /></Box>
    <Box id="group"><Box id="nested" /></Box><video id="player" src="movie.mp4" /></Box>
  const qss = analyzeQssSource('#neutral { overflow: hidden; } #overlay { z-index: 3; } #group { z-index: 0; } #nested { z-index: 99; } video { width: 48px; }')
  const root = compileQuiTsxProjection(tree, { qss }).root!
  root.provenance = { contentPackageId: 'fixture' }
  const parents = new Map<string, string>()
  const placement = new Map<string, { lifted: boolean, z: number }>()
  const nodes = {
    createNode: (kind: string, { parent, name }: { parent: string, name?: string }) => {
      const id = name ?? `${kind}-${parents.size}`
      parents.set(id, parent)
      return id
    },
    setNodeTransform: vi.fn(), setNodeText: vi.fn(), setNodeSprite: vi.fn(),
  }
  const presentMedia = vi.fn()
  await renderSceneSurface(root, 'stage', { nodes, presentMedia,
    onNode(node, _host, _parent, _origin, _style, order) { placement.set(node.id, order) },
  })
  expect(placement.get('overlay')!.lifted).toBe(true)
  expect(parents.get(parents.get('overlay')!)).toBe('root')
  expect(parents.get('nested')).toBe('group')
  const mask = parents.get('overlay')!
  const groupZ = placement.get('group')!.z
  const maskZ = nodes.setNodeTransform.mock.calls.find(([id]) => id === mask)![1].zIndex
  expect(maskZ).toBeGreaterThan(groupZ)
  expect(presentMedia).toHaveBeenCalledWith('video', expect.anything(), expect.objectContaining({ bounds: expect.objectContaining({ width: 48 }) }), 'player', root.provenance)
})

it('lays out a simple flex row without extra declarations', () => {
  const root = compileQuiTsxProjection(<Row id="row" width={80} height={24}><Box width={16} /><Box width={20} /></Row>).root!
  expect(root.children?.map(child => child.bounds.x)).toEqual([0, 16])
})

it('keeps hidden flex space and drops display-none items from gap distribution', () => {
  const tree = <Row width={100}><Box id="absent" width={8}/><Box id="hidden" width={20}/><Box id="shown" width={14}/></Row>
  const qss = analyzeQssSource('Row { gap: 3px; } #absent { display: none; } #hidden { visibility: hidden; }')
  expect(compileQuiTsxProjection(tree, { qss }).root?.children?.at(-1)?.bounds.x).toBe(23)
})

it('resolves reusable inline style, stylesheet rules and sparse interaction overrides together', () => {
  const qss = analyzeQssSource('Button { height: 24px; color: #112233; } #save:hover { background-color: #111111; color: #778899; }')
  const primary = {
    width: 90, backgroundColor: '#334455', ':hover': { opacity: 0.5 },
    ':focus-visible': { backgroundColor: '#654321' }, ':disabled': { opacity: 0.25 },
  } satisfies UiStyle
  const button = (disabled = false) => compileQuiTsxProjection(
    <Button id="save" style={primary} disabled={disabled} onClick="save">Save</Button>, { qss },
  ).root!
  const node = button()
  expect(node.bounds).toMatchObject({ width: 90, height: 24 })
  expect(node.style).toEqual({ color: '#112233', backgroundColor: '#334455' })
  expect(node.stateStyles?.hover).toEqual({
    bounds: node.bounds, style: { backgroundColor: '#334455', color: '#778899', opacity: 0.5 },
  })
  expect(node.stateStyles?.['focus-visible']?.style).toEqual({ ...node.style, backgroundColor: '#654321' })
  const disabled = button(true)
  expect(disabled.style).toEqual({ ...node.style, opacity: 0.25 })
  expect(disabled.intent).toBeUndefined()
  expect(disabled.stateStyles).toBeUndefined()
  expect(() => compileQuiTsxProjection(<Box style={{ width: '2vh' }} />)).toThrow(/width.*vh/)
  // Untyped consumers receive actionable diagnostics for unsupported layout changes.
  expect(() => compileQuiTsxProjection(<Box style={{ ':hover': { width: 20 } } as UiStyle} />)).toThrow(/hover.*width/)
})

it('dispatches named actions, parameters and control options once with fallback for custom events', () => {
  const save = vi.fn(), dismiss = vi.fn(), fallback = vi.fn()
  const container = document.createElement('div')
  const dom = createDomSurface({ container, actions: { save, dismiss }, onIntent: fallback })
  dom.update(compileQuiTsxProjection(<Panel>
    <Button id="save" onClick={action('save', { slot: 2 })}>Save</Button>
    <Button id="custom" onClick={makeIntent('app/saved', 'save')}>Custom</Button>
    <Button id="unknown" onClick="toString">Unknown</Button>
    <Button id="disabled" disabled onClick="save">Disabled</Button>
    <Backdrop id="back" onDismiss="dismiss" />
    <Select id="slot" selectedIndex={0} options={[{ label: 'Back', intent: 'dismiss' }, { label: 'Three', intent: action('save', { slot: 3 }) }]} />
  </Panel>).root)
  const byId = (id: string) => container.querySelector<HTMLElement>(`[data-qui-id="${id}"]`)!
  byId('save').click()
  byId('custom').click()
  byId('unknown').click()
  byId('disabled').click()
  byId('back').click()
  const select = byId('slot') as HTMLSelectElement
  select.value = '1'
  select.dispatchEvent(new Event('input'))
  expect(save.mock.calls).toEqual([[{ event: 'ui/intent', action: 'save', metadata: { slot: 2 } }], [{ event: 'ui/intent', action: 'save', metadata: { slot: 3 } }]])
  expect(dismiss.mock.calls).toEqual([[{ event: 'ui/intent', action: 'dismiss' }]])
  expect(fallback.mock.calls).toEqual([[{ event: 'app/saved', action: 'save' }], [{ event: 'ui/intent', action: 'toString' }]])
  dom.dispose()
})

it('keeps a disabled select visible with its options and restores its action on re-enable', () => {
  const choose = vi.fn()
  const container = document.createElement('div')
  const dom = createDomSurface({ container, actions: { choose } })
  const render = (disabled: boolean) => dom.update(compileQuiTsxProjection(
    <Select id="choice" disabled={disabled} selectedIndex={1} options={[
      { label: 'One', intent: 'choose' }, { label: 'Two', intent: 'choose' },
    ]} style={{ ':disabled': { opacity: 0.4 } }} />,
  ).root)
  render(true)
  const select = container.querySelector('select')!
  expect(select.disabled).toBe(true)
  expect(select.selectedOptions[0]?.text).toBe('Two')
  expect(select.style.opacity).toBe('0.4')
  select.dispatchEvent(new Event('input'))
  expect(choose).not.toHaveBeenCalled()
  render(false)
  expect(container.querySelector('select')).toBe(select)
  expect(select.disabled).toBe(false)
  select.dispatchEvent(new Event('input'))
  expect(choose).toHaveBeenCalledOnce()
  dom.dispose()
})
