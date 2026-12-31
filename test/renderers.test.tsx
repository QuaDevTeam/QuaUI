// @vitest-environment happy-dom
/** @jsxImportSource @quajs/quaui */
import { action, Backdrop, Box, Button, defineQuiEmbed, Embed, Image, makeIntent, Panel, Row, Select, Span, Text, TextField, ui, type UiStyle } from '@quajs/quaui'
import { jsxDEV } from '@quajs/quaui/jsx-dev-runtime'
import { analyzeQssSource, compileQuiTsxProjection, nativeUiRunAt, SurfaceMotion } from '@quajs/quaui/runtime'
import { type NativeUiColorMatrix, renderSceneSurface, type SceneText } from '@quajs/quaui/scene'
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
  expect(presentMedia).toHaveBeenCalledWith('video', expect.anything(), expect.objectContaining({ bounds: expect.objectContaining({ width: 48 }) }), 'player', root.provenance, [])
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
  expect(() => compileQuiTsxProjection(<Box style={{ width: '2pt' }} />)).toThrow(/width.*pt/)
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
  select.selectedIndex = -1
  select.dispatchEvent(new Event('input'))
  expect(choose).not.toHaveBeenCalled()
  select.value = '0'
  select.dispatchEvent(new Event('input'))
  expect(choose).toHaveBeenCalledOnce()
  dom.dispose()
})

it('projects a controlled text field and reports edits and Enter with the typed value', () => {
  const draft = vi.fn(), add = vi.fn()
  const container = document.createElement('div')
  const dom = createDomSurface({ container, actions: { draft, add } })
  const render = (value: string, disabled = false) => {
    const root = compileQuiTsxProjection(<TextField id="title" value={value} placeholder="What needs doing?" maxLength={80}
      disabled={disabled} onChange="draft" onSubmit={action('add', { list: 1 })} style={{ width: 200, height: 32 }} />).root!
    dom.update(root)
    return root
  }
  const root = render('')
  expect(root.kind).toBe('TextField')
  expect(root.control).toEqual({ kind: 'textField', value: '', placeholder: 'What needs doing?', maxLength: 80,
    change: { event: 'ui/intent', action: 'draft' }, submit: { event: 'ui/intent', action: 'add', metadata: { list: 1 } } })
  const input = container.querySelector('input')!
  expect([input.type, input.placeholder, input.maxLength, input.getAttribute('aria-label')]).toEqual(['text', 'What needs doing?', 80, 'What needs doing?'])

  input.value = 'Buy milk'
  input.dispatchEvent(new Event('input'))
  expect(draft).toHaveBeenLastCalledWith({ event: 'ui/intent', action: 'draft', metadata: { value: 'Buy milk' } })
  // Repainting for pointer state keeps an edit the application has not applied yet.
  input.dispatchEvent(new Event('pointerenter'))
  expect(input.value).toBe('Buy milk')
  // Enter while an IME composes text commits the composition instead of submitting.
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }))
  expect(add).not.toHaveBeenCalled()
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
  expect(add).toHaveBeenCalledWith({ event: 'ui/intent', action: 'add', metadata: { list: 1, value: 'Buy milk' } })

  // The next surface is authoritative: clearing the draft clears the same input.
  render('')
  expect(container.querySelector('input')).toBe(input)
  expect(input.value).toBe('')
  render('Walk', true)
  expect([input.value, input.disabled]).toEqual(['Walk', true])
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
  expect(draft).toHaveBeenCalledOnce()
  expect(add).toHaveBeenCalledOnce()
  dom.dispose()
})

it('paints a text field value or its muted placeholder through scene hosts', async () => {
  const paint = async (value: string) => {
    const nodes = { createNode: (_: string, { name }: { name?: string }) => name!, setNodeTransform: vi.fn(), setNodeText: vi.fn(), setNodeSprite: vi.fn() }
    await renderSceneSurface(compileQuiTsxProjection(<TextField id="field" value={value} placeholder="Name" style={{ width: 120, height: 30, color: '#123456' }} />).root!, 'host', { nodes })
    return nodes.setNodeText.mock.calls
  }
  expect(await paint('')).toEqual([['field', 'Name', expect.objectContaining({ placeholder: true, color: '#123456', verticalAlign: 'center' })]])
  const [[, text, style]] = await paint('Ada')
  expect([text, style.placeholder]).toEqual(['Ada', undefined])
})

it('renders styled Embed and defineQuiEmbed components across DOM (handlers + arbitrary elements) and scene hosts', async () => {
  const AvatarEmbed = defineQuiEmbed<{ model: string, motion?: string }>('live2d', props => ({
    model: props.model,
    ...(props.motion ? { motion: props.motion } : {}),
  }))
  const qss = analyzeQssSource(`
    Embed.card {
      padding: 8px;
      border-width: 2px;
      border-style: solid;
      border-color: #334455;
      border-radius: 16px;
      object-fit: contain;
    }
    Embed.card:hover { opacity: 0.9; }
  `)
  expect(qss.diagnostics).toEqual([])
  const buildTree = (motion: string) => (
    <Box id="stage" width={320} height={240}>
      <AvatarEmbed id="hero" class="card" x={10} y={20} width={160} height={180} model="haru" motion={motion} onClick={ui.open('inspect')}>
        <Text id="badge" x={18} y={28} width={60} height={24}>LIVE</Text>
      </AvatarEmbed>
      <Embed id="preview-canvas" width={80} height={60} objectFit="cover" />
      <Embed id="watermark" type="watermark" src="embeds/wm.bin" props={{ alpha: 0.5 }} width={40} height={20} />
    </Box>
  )
  const first = compileQuiTsxProjection(buildTree('Idle'), { qss, contentPackageId: 'pkg.demo' }).root!
  const heroNode = first.children![0]!
  expect(heroNode.kind).toBe('Embed')
  expect(heroNode.embed).toEqual({ type: 'live2d', props: { model: 'haru', motion: 'Idle' } })
  expect(heroNode.intent).toEqual({ event: 'ui/intent', action: 'open', metadata: { arg0: 'inspect' } })
  expect(heroNode.style).toMatchObject({ borderRadius: 16, objectFit: 'contain' })

  const directCanvas = document.createElement('canvas')
  const updateMock = vi.fn()
  const disposeMock = vi.fn()
  const mountMock = vi.fn(() => ({ update: updateMock, dispose: disposeMock }))
  const resolveEmbed = vi.fn()
  const onIntent = vi.fn()
  const container = document.createElement('div')
  const dom = createDomSurface({
    container,
    onIntent,
    embeds: {
      live2d: mountMock,
      'preview-canvas': directCanvas,
    },
    resolveEmbed,
  })
  dom.update(first)
  const heroEl = container.querySelector<HTMLElement>('[data-qui-id="hero"]')!
  const embedHost = heroEl.querySelector<HTMLElement>('.qui-embed-host')!
  expect(heroEl.dataset.quiEmbedType).toBe('live2d')
  expect(embedHost).toBeTruthy()
  expect(embedHost.style.width).toBe('140px')
  expect(embedHost.style.height).toBe('160px')
  expect(mountMock).toHaveBeenCalledTimes(1)

  const canvasHost = container.querySelector<HTMLElement>('[data-qui-id="preview-canvas"] .qui-embed-host')!
  expect(directCanvas.parentElement).toBe(canvasHost)
  expect(directCanvas.style.width).toBe('100%')
  expect(directCanvas.style.objectFit).toBe('cover')
  expect(resolveEmbed).toHaveBeenCalledWith(
    { type: 'watermark', src: 'embeds/wm.bin', props: { alpha: 0.5 } },
    expect.objectContaining({ provenance: { contentPackageId: 'pkg.demo' } }),
  )

  heroEl.click()
  expect(onIntent).toHaveBeenCalledWith(heroNode.intent)

  const second = compileQuiTsxProjection(buildTree('TapBody'), { qss, contentPackageId: 'pkg.demo' }).root!
  dom.update(second)
  expect(mountMock).toHaveBeenCalledTimes(1)
  expect(directCanvas.parentElement).toBe(canvasHost)
  expect(updateMock).toHaveBeenCalledWith({ type: 'live2d', props: { model: 'haru', motion: 'TapBody' } }, expect.objectContaining({
    node: second.children![0],
    provenance: { contentPackageId: 'pkg.demo' },
  }))
  expect(disposeMock).not.toHaveBeenCalled()

  const presentEmbed = vi.fn()
  const nodes = {
    createNode: (_kind: string, { name }: { name?: string }) => name ?? 'anon',
    setNodeTransform: vi.fn(),
    setNodeText: vi.fn(),
    setNodeSprite: vi.fn(),
  }
  await renderSceneSurface(first, 'scene-root', { nodes, presentEmbed })
  expect(presentEmbed).toHaveBeenCalledTimes(3)
  expect(presentEmbed).toHaveBeenNthCalledWith(1, { type: 'live2d', props: { model: 'haru', motion: 'Idle' } }, heroNode, 'hero', { contentPackageId: 'pkg.demo' })
  expect(presentEmbed).toHaveBeenNthCalledWith(2, {}, first.children![1]!, 'preview-canvas', { contentPackageId: 'pkg.demo' })

  dom.dispose()
  expect(disposeMock).toHaveBeenCalledOnce()
  expect(directCanvas.parentElement).toBeNull()
})

it('hot-swaps multiple bindings dynamically on the same Embed slot via setEmbed and clearEmbeds', () => {
  const qss = analyzeQssSource('Embed.slot { border-radius: 12px; padding: 6px; border-width: 2px; border-style: solid; border-color: #ffffff; }')
  expect(qss.diagnostics).toEqual([])
  const root = compileQuiTsxProjection(
    <Box id="stage" width={400} height={300}>
      <Embed id="main-slot" class="slot" x={20} y={30} width={200} height={150} />
      <Embed id="side-slot" class="slot" x={240} y={30} width={120} height={150} />
    </Box>,
    { qss },
  ).root!

  const disposeA = vi.fn()
  const disposeB = vi.fn()
  const canvasA = document.createElement('canvas')
  const videoB = document.createElement('video')
  const sideUpdate = vi.fn()
  const sideDispose = vi.fn()

  const container = document.createElement('div')
  const dom = createDomSurface({
    container,
    embeds: {
      'side-slot': { update: sideUpdate, dispose: sideDispose },
    },
  })
  dom.update(root)

  // Unbound main-slot renders QSS container without any child embed content yet.
  const mainEl = container.querySelector<HTMLElement>('[data-qui-id="main-slot"]')!
  expect(mainEl.style.borderRadius).toBe('12px')
  expect(mainEl.querySelector('.qui-embed-host')).toBeNull()

  // Bind handler A onto main-slot live without re-calling update().
  dom.setEmbed('main-slot', (host) => {
    host.append(canvasA)
    return { element: canvasA, dispose: disposeA }
  })
  expect(canvasA.parentElement).toBe(mainEl.querySelector('.qui-embed-host'))
  expect(sideUpdate).toHaveBeenCalledTimes(2)
  expect(sideDispose).not.toHaveBeenCalled()

  // Switch the exact same Embed slot to handler B; A disposes cleanly and side-slot stays live.
  dom.setEmbed('main-slot', (host) => {
    host.append(videoB)
    return { element: videoB, dispose: disposeB }
  })
  expect(disposeA).toHaveBeenCalledOnce()
  expect(canvasA.parentElement).toBeNull()
  expect(videoB.parentElement).toBe(mainEl.querySelector('.qui-embed-host'))
  expect(sideDispose).not.toHaveBeenCalled()

  // Delete single slot binding cleanly.
  dom.setEmbed('main-slot', undefined)
  expect(disposeB).toHaveBeenCalledOnce()
  expect(mainEl.querySelector('.qui-embed-host')).toBeNull()
  expect(sideDispose).not.toHaveBeenCalled()

  // Clear all remaining embed bindings.
  dom.clearEmbeds()
  expect(sideDispose).toHaveBeenCalledOnce()
  dom.dispose()
})

it('paints running transitions through scene hosts on the host clock', async () => {
  const view = (borderWidth: number, borderLeftWidth: number, x: number) => compileQuiTsxProjection(<Box id="card" style={{
    width: 100, height: 60, borderWidth, borderStyle: 'solid', borderColor: '#336699', borderLeftWidth, translate: `${x}px 0`, transition: 'all 100ms linear',
  }}><Box id="child" style={{ width: 10, height: 10 }} /></Box>).root!
  const motion = new SurfaceMotion()
  const paint = async (root: ReturnType<typeof view>, now: number) => {
    const nodes = {
      createNode: (_kind: string, { name }: { name?: string }) => name!,
      setNodeTransform: vi.fn(), setNodeBoxStyle: vi.fn(), setNodeText: vi.fn(), setNodeSprite: vi.fn(),
    }
    await renderSceneSurface(root, 'stage', { nodes, motion, now })
    return { x: nodes.setNodeTransform.mock.calls[0]![1].x, box: nodes.setNodeBoxStyle.mock.calls[0]![1] }
  }
  motion.update(view(2, 2, 0), 0)
  const target = view(4, 12, 40)
  motion.update(target, 1000)
  // Four equal sides collapse to one width. The target's own side must not show through.
  const first = await paint(target, 1000)
  expect(first.x).toBe(0)
  expect([first.box.borderWidth, first.box.borderLeftWidth]).toEqual([2, undefined])
  const half = await paint(target, 1050)
  expect(half.x).toBe(20)
  expect(half.box.borderLeftWidth).toBe(7)
  expect(motion.isActive(1050)).toBe(true)
  const last = await paint(target, 1100)
  expect([last.x, last.box.borderLeftWidth, motion.isActive(1100)]).toEqual([40, 12, false])
})

it('scales a scene node with its contents and tiles a background from its natural size', async () => {
  const child = { width: 20, height: 10, translate: '30px 10px' }
  const root = compileQuiTsxProjection(<Box id="root" style={{ width: 400, height: 300 }}>
    <Box id="card" style={{ width: 100, height: 60, padding: 5, scale: '2 0.5', transformOrigin: 'left top', overflow: 'hidden', backgroundImage: 'asset("dots.png")' }}>
      <Box id="child" style={{ ...child, scale: 0.5, transformOrigin: 'left top' }} />
    </Box>
    <Box id="hovered" style={{ 'width': 40, 'height': 40, ':hover': { scale: 1.5 } }}><Box id="inner" style={{ width: 10, height: 10 }} /></Box>
  </Box>).root!
  const transforms = new Map<string, Record<string, unknown>>()
  const nodes = {
    createNode: (kind: string, { parent, name }: { parent: string, name?: string }) => name ?? `${parent}/${kind}`,
    setNodeTransform: (id: string, transform: object) => transforms.set(id, { ...transforms.get(id), ...transform }),
    setNodeText: vi.fn(), setNodeSprite: vi.fn(),
  }
  await renderSceneSurface(root, 'stage', {
    nodes, stateFor: node => node.id === 'hovered' ? 'hover' : undefined,
    resolveImage: async () => ({ width: 32, height: 48 }),
  })
  // Everything inside a scaled node is in its unscaled units.
  expect(transforms.get('card')).toMatchObject({ x: 0, y: 0, width: 110, height: 70, scaleX: 2, scaleY: 0.5, clip: { x: 0, y: 0, width: 110, height: 70 } })
  expect(transforms.get('child')).toMatchObject({ x: 35, y: 15, width: 20, height: 10, scaleX: 0.5, scaleY: 0.5 })
  expect(transforms.get('card:background')).toMatchObject({ x: 0, y: 0, width: 128, height: 96 })
  expect(nodes.setNodeSprite).toHaveBeenCalledWith('card:background', expect.anything(), { mode: 'tiled', tile: { width: 32, height: 48 } })
  // A state that scales about its center moves the corner, and children follow it.
  expect(transforms.get('hovered')).toMatchObject({ x: -10, y: 60, width: 40, height: 40, scaleX: 1.5, scaleY: 1.5 })
  expect(transforms.get('inner')).toMatchObject({ x: 0, y: 0, width: 10, height: 10, scaleX: 1, scaleY: 1 })
})

it('turns a scene node about its origin and filters its subtree color by color', async () => {
  const root = compileQuiTsxProjection(<Box id="root" style={{ width: 400, height: 300 }}>
    <Box id="hinge" style={{ position: 'absolute', left: 100, top: 50, width: 60, height: 20, rotate: '90deg', transformOrigin: 'left top' }}><Box id="leaf" style={{ width: 10, height: 10, rotate: '-30deg' }} /></Box>
    <Box id="gray" style={{ width: 100, height: 60, filter: 'brightness(3) grayscale(1) blur(3px) blur(4px)', backgroundColor: '#ff0000', border: '1px solid rgba(0, 0, 255, 0.5)' }}>
      <Text id="flipped" style={{ width: 20, height: 20, filter: 'invert(1)', color: '#00ff00', boxShadow: '1px 2px 3px #ffffff', background: 'linear-gradient(90deg, #ff0000, #00ff00)' }}>Hi</Text>
      <Box id="picture" style={{ width: 20, height: 20, filter: 'invert(1)', backgroundImage: 'asset("dot.png")' }} />
    </Box>
    <Box id="plain" style={{ width: 10, height: 10, backgroundColor: '#ff0000' }} />
  </Box>).root!
  const calls = { setNodeTransform: new Map<string, any>(), setNodeBoxStyle: new Map<string, any>(), setNodeText: new Map<string, any>(), setNodeSprite: new Map<string, any>() }
  const repaints: ((filter: readonly NativeUiColorMatrix[]) => void)[] = []
  const filters = new Map<string, number>()
  await renderSceneSurface(root, 'stage', {
    nodes: {
      createNode: (kind: string, { parent, name }: { parent: string, name?: string }) => name ?? `${parent}/${kind}`,
      setNodeTransform: (id, value) => calls.setNodeTransform.set(id, { ...calls.setNodeTransform.get(id), ...value }),
      setNodeBoxStyle: (id, value) => calls.setNodeBoxStyle.set(id, value),
      setNodeText: (id, _text, value) => calls.setNodeText.set(id, value),
      setNodeSprite: (id, _image, value) => calls.setNodeSprite.set(id, value),
    },
    resolveImage: async () => ({ width: 20, height: 20 }),
    onNode: (node, _handle, _parent, _origin, _style, { filter }) => filters.set(node.id, filter.length),
    onSprite: (_node, _handle, repaint) => repaints.push(repaint),
  })
  // The corner stays put while the box swings down from it, and children are placed in the turned node.
  expect(calls.setNodeTransform.get('hinge')).toMatchObject({ x: 100, y: 50, width: 60, height: 20, rotation: 90, blur: 0 })
  const leaf = calls.setNodeTransform.get('leaf')
  expect([leaf.rotation, leaf.x, leaf.y].map(v => Math.round(v * 100) / 100)).toEqual([-30, -1.83, 3.17])
  expect(calls.setNodeTransform.get('gray')).toMatchObject({ rotation: 0, blur: 5 })
  // Red saturates before it turns gray. The child inverts first, then its parent brightens and turns it gray.
  const gray = '#363636'
  expect(calls.setNodeBoxStyle.get('gray')).toMatchObject({ backgroundColor: gray, borderColor: 'rgba(18, 18, 18, 0.5)' })
  expect(calls.setNodeBoxStyle.get('gray')).not.toHaveProperty('filter')
  expect(calls.setNodeText.get('flipped').color).toBe('#494949')
  expect(calls.setNodeBoxStyle.get('flipped')).toMatchObject({ boxShadow: { color: '#000000' }, backgroundGradient: { stops: [{ color: '#c9c9c9' }, { color: '#494949' }] } })
  expect(calls.setNodeBoxStyle.get('plain').backgroundColor).toBe('#ff0000')
  expect(Object.fromEntries(filters)).toEqual({ root: 0, hinge: 0, leaf: 0, gray: 2, flipped: 2, picture: 2, plain: 0 })
  const sprite = () => calls.setNodeSprite.get('picture:background')
  expect(sprite().filter.color).toHaveLength(2)
  repaints[0]!([])
  expect(sprite()).toEqual({ mode: 'sprite' })
})

it('leases a border image and releases it when the style drops it', () => {
  const dispose = vi.fn()
  const acquireAsset = vi.fn((_image: unknown, _provenance: unknown, _revision: number, ready: (url: string) => void) => (ready('/frame.png'), { dispose }))
  const surface = createDomSurface({ container: document.createElement('div'), acquireAsset })
  const framed = (borderImage: string) => compileQuiTsxProjection(<Box id="frame" style={{ width: 90, height: 90, borderWidth: 6, borderStyle: 'solid', borderImage }} />).root!
  surface.update(framed('asset("frame.png") 4 8 fill / 6 repeat'))
  surface.update(framed('asset("frame.png") 4 8 fill / 6 repeat'))
  expect(acquireAsset).toHaveBeenCalledTimes(1)
  expect(acquireAsset.mock.calls[0]![0]).toMatchObject({ assetName: 'frame.png' })
  surface.update(framed('none'))
  expect(dispose).toHaveBeenCalledTimes(1)
  surface.dispose()
  expect(dispose).toHaveBeenCalledTimes(1)
})

it('uses the text color for a border without one', () => {
  const container = document.createElement('div')
  const surface = createDomSurface({ container })
  surface.update(compileQuiTsxProjection(<Box id="box" style={{ width: 90, height: 90, borderWidth: 6, borderStyle: 'solid', color: '#123456' }} />).root!)
  expect((container.firstElementChild as HTMLElement).style.borderColor.toLowerCase()).toContain('currentcolor')
  surface.dispose()
})

it('keeps hover styles while pressed and focus styles while focus is visible', () => {
  const qss = analyzeQssSource('#b:hover { color: #111111; opacity: 0.5; } #b:active { color: #222222; } #b:focus { opacity: 0.7; } #b:focus-visible { color: #333333; }')
  const { stateStyles } = compileQuiTsxProjection(<Button id="b">Go</Button>, { qss }).root!
  expect(stateStyles!.active!.style).toMatchObject({ color: '#222222', opacity: 0.5 })
  expect(stateStyles!['focus-visible']!.style).toMatchObject({ color: '#333333', opacity: 0.7 })
  const inline = compileQuiTsxProjection(<Button id="b" style={{ ':hover': { opacity: 0.5 }, ':active': { color: '#222222' } }}>Go</Button>).root!
  expect(inline.stateStyles!.active!.style).toMatchObject({ color: '#222222', opacity: 0.5 })
})

it('draws mixed text as positioned pieces and repaints a link in place', async () => {
  const root = compileQuiTsxProjection(<Panel id="panel" style={{ width: 90, height: 100, padding: 10 }}>
    <Text id="note" style={{ fontSize: 20, color: '#111111' }}>
      Go <Span id="home" onClick="home" style={{ color: '#0000ff', textDecoration: 'underline', ':hover': { color: '#ff0000' } }}>home now</Span>
    </Text>
  </Panel>).root!
  const nodes = {
    createNode: vi.fn((_kind: string, { name }: { name?: string }) => name!),
    setNodeTransform: vi.fn(), setNodeText: vi.fn(), setNodeColor: vi.fn(), setNodeSprite: vi.fn(),
  }
  let text: SceneText | undefined
  let style: UiStyle | undefined
  await renderSceneSurface(root, 'host', {
    nodes,
    onNode(node, _handle, _parent, _origin, painted) { if (node.id === 'note') style = painted as UiStyle },
    onText(_node, _handle, mounted) { text = mounted },
  })
  // The node itself paints no text. Its pieces sit at the shared line breaks.
  expect(nodes.setNodeText.mock.calls.map(([, text, { color, wrap, verticalAlign }]) => [text, color, wrap, verticalAlign])).toEqual([
    ['Go ', '#111111', false, 'center'], ['home', '#0000ff', false, 'center'], ['now', '#0000ff', false, 'center'],
  ])
  const pieces = nodes.setNodeTransform.mock.calls.filter(([, box]) => box.height === 24 && box.width < 90).map(([, { x, y, width }]) => [x, y, width])
  expect(pieces).toEqual([[0, 0, 25], [25, 0, 40], [0, 24, 30]])
  expect(text!.handles).toEqual(['note:text:0', 'home', 'home'])
  expect(nativeUiRunAt(text!.layout, 40, 10)).toBe(1)
  expect(nativeUiRunAt(text!.layout, 5, 30)).toBe(1)
  expect(nativeUiRunAt(text!.layout, 60, 30)).toBeUndefined()

  const created = nodes.createNode.mock.calls.length
  nodes.setNodeText.mockClear()
  text!.repaint(style!, run => run === 1 ? 'hover' : undefined)
  expect(nodes.setNodeText.mock.calls.map(([, text, { color }]) => [text, color])).toEqual([['Go ', '#111111'], ['home', '#ff0000'], ['now', '#ff0000']])
  expect(nodes.createNode.mock.calls).toHaveLength(created)
})

it('uses the current background, crop and font in scene paint, including hover', async () => {
  const root = compileQuiTsxProjection(<Box id="root" width={320} height={200}>
    <Box id="card" style={{ width: 100, height: 80, backgroundImage: 'asset("base.png")',
      ':hover': { backgroundImage: 'asset("hover.png")', backgroundSize: 'cover' } }} />
    <Box id="empty" style={{ width: 20, height: 20, backgroundImage: 'asset("base.png")',
      ':hover': { backgroundImage: 'none' } }} />
    <Image id="photo" src="photo.png" width={80} height={40} style={{ objectFit: 'contain',
      ':hover': { objectFit: 'cover', objectPosition: 'right bottom' } }} />
    <Text id="title" style={{ fontStyle: 'italic' }}>Hello</Text>
  </Box>).root!
  const transforms = new Map<string, object>()
  const assets: string[] = []
  const nodes = {
    createNode: (kind: string, { name }: { name?: string }) => name ?? kind,
    setNodeTransform: (id: string, transform: object) => transforms.set(id, transform),
    setNodeText: vi.fn(), setNodeSprite: vi.fn(),
  }
  await renderSceneSurface(root, 'stage', {
    nodes, stateFor: () => 'hover',
    resolveImage: async ({ assetName }) => {
      assets.push(assetName)
      return { width: 20, height: 20 }
    },
  })
  expect(assets).toEqual(['hover.png', 'photo.png'])
  expect(transforms.get('card:background')).toMatchObject({ x: 0, y: 0, width: 100, height: 100 })
  expect(transforms.get('photo:image')).toMatchObject({ x: 0, y: -40, width: 80, height: 80 })
  expect(nodes.setNodeText).toHaveBeenCalledWith('title', 'Hello', expect.objectContaining({ fontStyle: 'italic' }))
})

it('keeps the painted image lease across rerenders and drops it for background-image: none', () => {
  const container = document.createElement('div')
  const acquired: string[] = [], released: string[] = []
  const dom = createDomSurface({
    container,
    acquireAsset({ assetName }, _provenance, _revision, ready) {
      acquired.push(assetName)
      ready(assetName)
      return { dispose: () => released.push(assetName) }
    },
  })
  const view = (backgroundImage: string) => compileQuiTsxProjection(<Button id="hero" style={{
    width: 90, height: 30, backgroundImage: 'asset("base.png")', ':hover': { backgroundImage },
  }}>Open</Button>).root!
  dom.update(view('asset("hover.png")'))
  const element = container.firstElementChild as HTMLButtonElement
  element.dispatchEvent(new PointerEvent('pointerenter'))
  expect(element.style.backgroundImage).toContain('hover.png')
  dom.update(view('asset("hover.png")'))
  dom.update(view('none'))
  expect(element.style.backgroundImage).not.toContain('base.png')
  expect(element.style.backgroundImage).not.toContain('hover.png')
  expect(acquired).toEqual(['base.png', 'hover.png'])
  expect(released).toEqual(acquired)
  dom.dispose()
})

it('clears the previous text and inline links when a retained node becomes empty', () => {
  const container = document.createElement('div')
  const dom = createDomSurface({ container })
  const blank = compileQuiTsxProjection(<Text id="message" width={90} height={24} />).root!
  for (const text of [
    <Text id="message">Old</Text>,
    <Text id="message">Visit <Span id="link" onClick="open">here</Span></Text>,
  ]) {
    dom.update(compileQuiTsxProjection(text).root!)
    const element = container.firstElementChild!
    expect(element.textContent).not.toBe('')
    dom.update(blank)
    expect(container.firstElementChild).toBe(element)
    expect(element.textContent).toBe('')
    expect(element.childNodes).toHaveLength(0)
  }
  dom.dispose()
})

it('reuses the image handle for a full sprite and retains distinct image layers', async () => {
  const nodes = {
    createNode: vi.fn((kind: string, { name }: { name?: string }) => name ?? kind),
    setNodeTransform: vi.fn(), setNodeText: vi.fn(), setNodeSprite: vi.fn(),
  }
  const render = async (layered: boolean) => {
    const style = layered ? { backgroundImage: 'asset("base.png")' } : undefined
    const root = compileQuiTsxProjection(<Image id="picture" src="photo.png" width={80} height={40} style={style} />).root!
    await renderSceneSurface(root, 'stage', {
      nodes, resolveImage: async ({ assetName }) => ({ assetName, width: 80, height: 40 }),
    })
  }
  await render(false)
  expect(nodes.createNode).toHaveBeenCalledTimes(1)
  expect(nodes.setNodeSprite.mock.calls.map(([handle]) => handle)).toEqual(['picture'])
  nodes.setNodeSprite.mockClear()
  nodes.createNode.mockClear()
  await render(true)
  expect(nodes.createNode).toHaveBeenCalledTimes(3)
  expect(nodes.setNodeSprite.mock.calls.map(([handle, image]) => [handle, image.assetName])).toEqual([
    ['picture:background', 'base.png'], ['picture:image', 'photo.png'],
  ])
})

it('keeps raised descendants inside a stacking context created by a hover transform', async () => {
  const root = compileQuiTsxProjection(<Box id="root" width={200} height={100}>
    <Box id="group" style={{ width: 120, height: 60, ':hover': { scale: 1.2 } }}>
      <Box id="raised" width={40} height={40} style={{ zIndex: 9 }} />
    </Box>
    <Box id="peer" width={40} height={40} style={{ zIndex: 1 }} />
  </Box>).root!
  const render = async (hover: boolean, motion?: SurfaceMotion) => {
    const visited: string[] = []
    const parent = new Map<string, string>()
    const z = new Map<string, number>()
    const nodes = {
      createNode: (_kind: string, { parent: owner, name }: { parent: string, name?: string }) => {
        parent.set(name!, owner)
        return name!
      },
      setNodeTransform: (id: string, t: { zIndex?: number }) => { if (t.zIndex !== undefined) z.set(id, t.zIndex) },
      setNodeText: vi.fn(), setNodeSprite: vi.fn(),
    }
    await renderSceneSurface(root, 'stage', {
      nodes, motion,
      stateFor: node => {
        visited.push(node.id)
        return hover && node.id === 'group' ? 'hover' : undefined
      },
    })
    expect(visited.sort()).toEqual(['group', 'peer', 'raised', 'root'])
    return [parent.get('raised'), z.get('peer'), z.get('raised')]
  }
  expect(await render(false)).toEqual(['root', 2, 3])
  expect(await render(true)).toEqual(['group', 3, 1])
  const motion = new SurfaceMotion()
  motion.update(root, 0, node => ({ hovered: node.id === 'group' }))
  expect(await render(false, motion)).toEqual(['group', 3, 1])
})

it('keeps the animated stacking group until the fade returns to full opacity', async () => {
  const root = compileQuiTsxProjection(<Box id="root" width={200} height={100}>
    <Box id="group" style={{ width: 100, height: 60, transition: 'opacity 100ms linear', ':hover': { opacity: 0.5 } }}>
      <Box id="low" width={40} height={10} style={{ zIndex: -3 }} />
      <Box id="high" width={40} height={10} style={{ zIndex: 9 }} />
    </Box>
    <Box id="peer" width={40} height={10} style={{ zIndex: 1 }} />
  </Box>).root!
  const motion = new SurfaceMotion()
  // Same frames as native/tests/motion.rs. Ranks on a host handle are
  // relative to the stacking context that physically owns it.
  for (const [now, hover, isolated] of [
    [0, false, false], [10, true, false], [60, true, true], [112, true, true],
    [120, false, true], [170, false, true], [221, false, false],
  ] as const) {
    motion.update(root, now, node => ({ hovered: hover && node.id === 'group' }))
    const owners = new Map<string, string>()
    const ranks = new Map<string, number>([['stage', 0]])
    const nodes = {
      createNode: (_kind: string, { parent, name }: { parent: string, name?: string }) => {
        owners.set(name!, parent)
        return name!
      },
      setNodeTransform: (id: string, t: { zIndex?: number }) => {
        if (t.zIndex !== undefined) ranks.set(id, ranks.get(owners.get(id)!)! + t.zIndex)
      },
      setNodeText: vi.fn(), setNodeSprite: vi.fn(),
    }
    await renderSceneSurface(root, 'stage', { nodes, motion, now })
    const ids = [...ranks].filter(([id]) => id !== 'stage').sort((a, b) => a[1] - b[1]).map(([id]) => id)
    expect(ids, String(now)).toEqual(isolated
      ? ['root', 'group', 'low', 'high', 'peer']
      : ['root', 'low', 'group', 'peer', 'high'])
  }
})

it('keeps hover on press, leaves it on keyboard focus and draws decorations through the box host', async () => {
  const root = compileQuiTsxProjection(<Button id="target" style={{
    color: 'navy', ':hover': { color: 'red' },
  }}>Read <Span id="link" style={{ textDecoration: 'underline' }}>more</Span></Button>).root!
  const styles = new Map<string, { color?: string, backgroundColor?: string }>()
  const nodes = {
    createNode: (_kind: string, { name }: { name?: string }) => name!,
    setNodeTransform: vi.fn(), setNodeText: vi.fn(), setNodeSprite: vi.fn(),
    setNodeBoxStyle: (id: string, style: object) => styles.set(id, style),
  }
  await renderSceneSurface(root, 'stage', { nodes, stateFor: () => 'active' })
  expect(styles.get('target')?.color).toBe('red')
  expect(styles.get('target:line:1')?.backgroundColor).toBe('red')
  await renderSceneSurface(root, 'stage', { nodes, stateFor: () => 'focus-visible' })
  expect(styles.get('target')?.color).toBe('navy')
})
