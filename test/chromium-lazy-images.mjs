import assert from 'node:assert/strict'

export async function checkLazyImages(page) {
  const requests = []
  const track = request => {
    const tag = new URL(request.url()).searchParams.get('gallery')
    if (tag) requests.push(tag)
  }
  page.on('request', track)
  await page.evaluate(async () => {
    const { Image, Scroll } = await import('/dist/jsx/index.js')
    const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const { createDomSurface } = await import('/dist/web/surface.js')
    const makeContainer = (id, x) => {
      const el = document.createElement('section')
      el.id = id
      el.style.cssText = `position:absolute;left:${x}px;top:0;width:100px;height:64px`
      document.body.append(el)
      return el
    }
    document.body.replaceChildren()
    const oracle = makeContainer('oracle', 0)
    oracle.style.overflow = 'auto'
    oracle.innerHTML = '<img loading="lazy" width="24" height="20" style="position:absolute;top:12000px" src="media/picture.png?gallery=oracle-far">'
    window.galleryLeases = []
    window.gallerySurfaces = []
    for (const [id, x] of [['direct', 110], ['leased', 220]]) {
      const container = makeContainer(id, x)
      const dom = createDomSurface({
        container,
        acquireAsset: id === 'leased' ? (asset, _provenance, _revision, change) => {
          const lease = { name: asset.assetName, releases: 0 }
          window.galleryLeases.push(lease)
          change(asset.assetName)
          return { dispose: () => lease.releases++ }
        } : undefined,
      })
      window.gallerySurfaces.push(dom)
      const photo = (name, y, loading) => Image({ id: name, x: 0, y, loading, width: 24, height: 20, alt: name,
        src: `media/picture.png?gallery=${id}-${name}` })
      dom.update(compileQuiTsxProjection(Scroll({ id: 'list', width: 100, height: 64, children: [
        photo('near', 0, 'lazy'), photo('far', 12000, 'lazy'), photo('eager', 12030, 'eager'),
      ] })).root)
    }
  })
  await page.waitForFunction(() => [...document.querySelectorAll('[data-qui-id="near"],[data-qui-id="eager"]')].every(img => img.naturalWidth > 0))
  assert.deepEqual(requests.toSorted(), ['direct-eager', 'direct-near', 'leased-eager', 'leased-near'])
  assert.deepEqual(await page.locator('[data-qui-id="far"]').evaluateAll(imgs =>
    imgs.map(img => [img.loading, img.hasAttribute('src'), img.offsetHeight, img.alt])),
  [['lazy', true, 20, 'far'], ['lazy', false, 20, 'far']])
  assert.equal(await page.evaluate(() => window.galleryLeases.length), 2)

  await page.locator('#oracle,[data-qui-id="list"]').evaluateAll(lists => lists.forEach(list => { list.scrollTop = 12000 }))
  await page.waitForFunction(() => [...document.images].every(img => img.naturalWidth > 0))
  assert.deepEqual(requests.toSorted(), ['direct-eager', 'direct-far', 'direct-near', 'leased-eager', 'leased-far', 'leased-near', 'oracle-far'])
  assert.deepEqual(await page.evaluate(() => {
    const releases = () => window.galleryLeases.map(lease => lease.releases)
    const before = releases()
    for (const dom of window.gallerySurfaces) dom.dispose()
    return [before, releases()]
  }), [[0, 0, 0], [1, 1, 1]])
  page.off('request', track)
}
