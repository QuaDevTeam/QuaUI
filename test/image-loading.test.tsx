// @vitest-environment happy-dom
/** @jsxImportSource @quajs/quaui */
import { Box, Image, Layer, Scroll, type ImageProps } from '@quajs/quaui'
import { compileQuiTsxProjection, isSvgAssetReference } from '@quajs/quaui/runtime'
import { renderSceneSurface } from '@quajs/quaui/scene'
import { createDomSurface, type DomSurfaceOptions } from '@quajs/quaui/web'
import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => vi.unstubAllGlobals())

it('starts only the current image lease and keeps it across loading policy changes', () => {
  const observe = vi.fn(), unobserve = vi.fn(), disconnect = vi.fn()
  let notify: (entries: { target: Element, isIntersecting: boolean }[]) => void
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: typeof notify) { notify = callback }
    observe = observe
    unobserve = unobserve
    disconnect = disconnect
  })
  const leases: { change: (url?: string, error?: Error) => void, dispose: ReturnType<typeof vi.fn> }[] = []
  const acquire = vi.fn<NonNullable<DomSurfaceOptions['acquireAsset']>>((_asset, _provenance, _revision, change) => {
    const lease = { change, dispose: vi.fn() }
    leases.push(lease)
    return lease
  })
  const container = document.createElement('div'), onError = vi.fn()
  const dom = createDomSurface({ container, acquireAsset: acquire, onError })
  const render = (src: string, loading?: ImageProps['loading'], contentPackageId = 'gallery') =>
    dom.update(compileQuiTsxProjection(<Image id="item" src={src} loading={loading} alt="Cover" width={40} height={20} />, { contentPackageId }).root)

  render('a.png', 'lazy')
  const img = container.querySelector('img')!
  expect([img.getAttribute('loading'), img.hasAttribute('src'), img.alt, img.style.width]).toEqual(['lazy', false, 'Cover', '40px'])
  render('b.png', 'lazy')
  dom.refreshAssets()
  expect(acquire).not.toHaveBeenCalled()
  notify([{ target: img, isIntersecting: false }])
  expect(acquire).not.toHaveBeenCalled()
  notify([{ target: img, isIntersecting: true }])
  expect(acquire).toHaveBeenCalledExactlyOnceWith({ assetName: 'b.png', assetType: 'images' },
    expect.objectContaining({ contentPackageId: 'gallery' }), 1, expect.any(Function))
  leases[0].change('first.png')

  render('b.png', 'eager')
  render('b.png', 'lazy')
  notify([{ target: img, isIntersecting: false }, { target: img, isIntersecting: true }])
  expect(container.querySelector('img')).toBe(img)
  expect(acquire).toHaveBeenCalledTimes(1)
  expect(img.getAttribute('src')).toBe('first.png')

  render('b.png', 'lazy', 'other-package')
  expect(leases[0].dispose).toHaveBeenCalledOnce()
  expect(img.hasAttribute('src')).toBe(false)
  render('b.png', 'lazy') // same resource key as the disposed first lease
  render('b.png') // promote the pending request while offscreen
  expect(acquire).toHaveBeenCalledTimes(2)
  expect(img.hasAttribute('loading')).toBe(false)
  leases[0].change('stale.png', new Error('obsolete'))
  expect(img.hasAttribute('src')).toBe(false)
  expect(onError).not.toHaveBeenCalled()
  leases[1].change('current.png')
  expect(img.getAttribute('src')).toBe('current.png')

  render('removed.png', 'lazy')
  dom.update(undefined)
  render('pending.png', 'lazy')
  const replacement = container.querySelector('img')!
  notify([{ target: img, isIntersecting: true }])
  expect(acquire).toHaveBeenCalledTimes(2)
  dom.dispose()
  notify([{ target: replacement, isIntersecting: true }])
  expect(acquire).toHaveBeenCalledTimes(2)
  expect(unobserve).toHaveBeenCalledWith(replacement)
  expect(disconnect).toHaveBeenCalledOnce()
  expect(leases[1].dispose).toHaveBeenCalledOnce()
})

it('loads a lazy package asset eagerly when intersection observation is unavailable', () => {
  vi.stubGlobal('IntersectionObserver', undefined)
  const container = document.createElement('div')
  const acquireImage = vi.fn<NonNullable<DomSurfaceOptions['acquireImage']>>((asset, _provenance, _revision, change) => {
    change(asset.assetName)
    return { dispose: vi.fn() }
  })
  const dom = createDomSurface({ container, acquireImage })
  dom.update(compileQuiTsxProjection(<img src="fallback.png" loading="lazy" />).root)
  expect(container.querySelector('img')?.getAttribute('src')).toBe('fallback.png')
  expect(acquireImage).toHaveBeenCalledOnce()
  dom.dispose()
})

it('resolves scene images near the viewport and nested clips while retaining deferred nodes', async () => {
  const root = compileQuiTsxProjection(<Box id="gallery" width={100} height={100}>
    <Image id="outside" x={0} y={4000} width={20} height={20} src="outside.png" loading="lazy" style={{ transform: 'rotate(30deg)' }} />
    <Scroll id="list" width={100} height={50}>
      <Layer id="group" width={100} height={2000}>
        <Image id="near" x={0} y={150} width={20} height={20} src="near.png" loading="lazy" />
        <Image id="far" x={0} y={1400} width={20} height={20} src="far.png" loading="lazy"
          style={{ zIndex: 2, backgroundImage: 'asset("placeholder.png")' }} />
        <Image id="eager" x={0} y={1800} width={20} height={20} src="eager.png" />
      </Layer>
    </Scroll>
    <Box id="clip" x={0} y={0} width={10} height={10} style={{ overflow: 'hidden' }}>
      <Layer width={100} height={100}><Box>
        <Image id="clipped" x={60} y={0} width={20} height={20} src="clipped.png" loading="lazy" style={{ zIndex: 1 }} />
      </Box></Layer>
    </Box>
  </Box>, { contentPackageId: 'album' }).root!
  const render = async (scrollY: number, viewportY: number | undefined, originY = 0) => {
    const nodes = { createNode: vi.fn((_kind: string, { name }: { name?: string }) => name!), setNodeTransform: vi.fn(), setNodeText: vi.fn(), setNodeSprite: vi.fn() }
    const requests: string[] = []
    await renderSceneSurface(root, 'stage', {
      nodes, viewport: viewportY === undefined ? undefined : { x: 0, y: viewportY, width: 100, height: 100 },
      scrollOffset: () => ({ x: 0, y: scrollY }),
      async resolveImage(asset, _node, provenance) {
        expect(provenance?.contentPackageId).toBe('album')
        requests.push(asset.assetName)
        return { width: 20, height: 20 }
      },
    }, { x: 0, y: originY })
    expect(nodes.createNode).toHaveBeenCalledWith('Image', expect.objectContaining({ name: 'far' }))
    return requests
  }
  expect(await render(0, 0)).toEqual(['near.png', 'placeholder.png', 'eager.png'])
  expect(await render(1390, 0)).toEqual(['placeholder.png', 'far.png', 'eager.png'])
  expect(await render(1390, 4000)).toEqual(['outside.png', 'placeholder.png', 'eager.png'])
  expect(await render(1390, 0, 4000)).toEqual(['outside.png', 'placeholder.png', 'eager.png'])
  // A retained host without viewport updates still has sprites to show after scrolling.
  expect(await render(0, undefined)).toEqual(['outside.png', 'near.png', 'placeholder.png', 'far.png', 'eager.png', 'clipped.png'])
})

it('detects SVG image assets and routes them through Image without a separate component', async () => {
  expect(isSvgAssetReference('icons/play.svg')).toBe(true)
  expect(isSvgAssetReference('icons/PLAY.SVG?v=2#mark')).toBe(true)
  expect(isSvgAssetReference('icons/图标.svgz')).toBe(true)
  expect(isSvgAssetReference('icons/图标')).toBe(false)
  expect(isSvgAssetReference('photos/cover.png')).toBe(false)

  const root = compileQuiTsxProjection(
    <Box id="card" width={120} height={80} style={{ backgroundImage: 'asset("ui/bg.svg")' }}>
      <Image id="icon" src="icons/star.svg" width={40} height={40} objectFit="contain" alt="Star" />
    </Box>,
    { contentPackageId: 'icons-pack' },
  ).root!
  expect(isSvgAssetReference(root.style.backgroundImage!.assetName)).toBe(true)
  expect(isSvgAssetReference(root.children[0]!.image!.assetName)).toBe(true)

  const container = document.createElement('div')
  const dom = createDomSurface({ container })
  dom.update(root)
  const img = container.querySelector('img')!
  expect(img.getAttribute('src')).toBe('icons/star.svg')
  expect(img.style.objectFit).toBe('contain')
  expect(img.alt).toBe('Star')
  dom.dispose()

  const resolved: string[] = []
  const nodes = {
    createNode: vi.fn((_kind: string, { name }: { name?: string }) => name!),
    setNodeTransform: vi.fn(),
    setNodeText: vi.fn(),
    setNodeSprite: vi.fn(),
  }
  await renderSceneSurface(root, 'stage', {
    nodes,
    async resolveImage(asset) {
      resolved.push(`${asset.assetName}:${isSvgAssetReference(asset.assetName) ? 'svg' : 'raster'}`)
      return { width: 24, height: 24 }
    },
  })
  expect(resolved).toEqual(['ui/bg.svg:svg', 'icons/star.svg:svg'])
})

it('requests lazy images whose blur reaches a clip without requesting distant siblings', async () => {
  const root = compileQuiTsxProjection(<Box width={100} height={100} style={{ overflow: 'hidden' }}>
    <Box width={100} height={100} style={{ filter: 'blur(10px)' }}>
      <Image x={107} y={10} width={10} height={10} src="group.png" loading="lazy" />
      <Image x={250} y={10} width={10} height={10} src="outside.png" loading="lazy" />
    </Box>
    <Image x={107} y={10} width={10} height={10} src="self.png" loading="lazy" style={{ filter: 'blur(10px)' }} />
    <Image x={107} y={10} width={10} height={10} src="clipped.png" loading="lazy" />
  </Box>).root!
  const requests: string[] = []
  await renderSceneSurface(root, 0, {
    nodes: { createNode: () => 1, setNodeTransform() {}, setNodeText() {}, setNodeSprite() {} },
    viewport: { x: 0, y: 0, width: 100, height: 100 },
    resolveImage: async image => { requests.push(image.assetName); return { width: 10, height: 10 } },
  })
  expect(requests).toEqual(['group.png', 'self.png'])
})
