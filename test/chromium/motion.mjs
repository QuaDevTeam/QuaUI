import assert from 'node:assert/strict'

/** Compare `SurfaceMotion` with the browser's own transitions at paused times. */
export async function checkMotion(page) {
  const samples = await page.evaluate(async () => {
    const { Box } = await import('/dist/jsx/index.js')
    const { compileQuiTsxProjection, SurfaceMotion } = await import('/dist/compiler/runtime.js')
    const { createDomSurface } = await import('/dist/web/surface.js')
    const mount = () => {
      const container = document.body.appendChild(document.createElement('section'))
      const surface = createDomSurface({ container })
      return { surface, container, get element() { return container.firstElementChild } }
    }
    const properties = ['left', 'top', 'width', 'height', 'opacity', 'backgroundColor', 'color', 'borderTopColor', 'borderLeftWidth',
      'borderTopLeftRadius', 'borderTopRightRadius', 'boxShadow', 'textShadow', 'filter', 'backdropFilter', 'scale', 'rotate', 'transformOrigin', 'fontSize', 'letterSpacing', 'lineHeight', 'paddingLeft']
    const read = (element) => {
      const style = getComputedStyle(element)
      return Object.fromEntries(properties.map(key => [key, style[key]]))
    }
    const node = style => compileQuiTsxProjection(Box({ id: 'box', style: { width: 100, height: 60, ...style } })).root
    const base = { backgroundColor: '#336699', color: '#102030', borderWidth: 2, borderStyle: 'solid', borderColor: '#ff0000', fontSize: 10, lineHeight: 12 }
    const rich = {
      ...base, translate: '40px 8px', scale: 1.5, rotate: '40deg', opacity: 0.25, backgroundColor: 'rgba(255, 200, 0, 0.4)', color: '#aabbcc',
      borderColor: '#0000ff', borderLeftWidth: 12, borderRadius: '10px 24px 4px 2px', boxShadow: '4px 8px 12px 2px rgba(0, 0, 0, 0.5)', fontSize: 22,
      textShadow: '2px 2px 4px #ff0000', filter: 'grayscale(1) blur(4px) brightness(0.5)', backdropFilter: 'blur(8px)', letterSpacing: 3, lineHeight: 30, padding: 8,
    }
    const cases = {
      'all': ['all 200ms ease'],
      'delayed ease-in': ['all 200ms ease-in 60ms'],
      'overshooting curve': ['transform 200ms cubic-bezier(0.3, -0.6, 0.7, 1.6), opacity 200ms cubic-bezier(0.3, -0.6, 0.7, 1.6)'],
      'translate only': ['translate 200ms linear'],
      'rotate only': ['rotate 200ms linear'],
      'scale only': ['scale 200ms linear'],
      'scale about a corner': ['transform 200ms ease', 80, { ...base, scale: 0.5, transformOrigin: 'left top' }],
      'rotate about a corner': ['transform 200ms ease', 80, { ...base, rotate: '-100deg', transformOrigin: 'right bottom' }],
      'the origin moves too': ['all 200ms linear', 80, { ...base, rotate: '-100deg', scale: 0.5, transformOrigin: '20% 100%' }],
      'filters gain and lose functions': ['filter 200ms linear', 80, { ...base, filter: 'grayscale(1)' }],
      'filters of another kind swap': ['filter 200ms linear', 80, { ...base, filter: 'blur(4px) grayscale(1)' }],
      'later entries win': ['transform 400ms linear, translate 100ms ease-out'],
      'colors only': ['color 200ms linear, background-color 100ms ease-in-out, border-color 160ms ease'],
      'effects only': ['box-shadow 200ms linear, filter 200ms ease'],
      'interrupted and reversed': ['all 200ms ease', 80, base],
      'interrupted by a new target': ['all 200ms ease', 80, { ...base, translate: '-30px 0', backgroundColor: '#00ff00' }],
    }
    const samples = []
    for (const [name, [transition, interrupt, next]] of Object.entries(cases)) {
      const live = mount(), still = mount(), motion = new SurfaceMotion()
      const show = (root, now) => {
        live.surface.update(root)
        motion.update(root, now)
        read(live.element) // Commit the style, which starts the transitions.
        for (const animation of live.element.getAnimations()) animation.pause()
      }
      const seek = (time) => { for (const animation of live.element.getAnimations()) animation.currentTime = time }
      show(node({ ...base, transition }), 0)
      let root = node({ ...rich, transition })
      show(root, 1000)
      let start = 1000
      if (interrupt) {
        seek(interrupt)
        root = node({ ...next, transition })
        start += interrupt
        show(root, start)
      }
      for (const time of [0, 30, 75, 130, 199, 270, 500]) {
        seek(time)
        const { bounds, style, opacity } = motion.frame(root, start + time)
        still.surface.update({ ...root, bounds, opacity, style: { ...style, opacity: undefined }, transitions: undefined })
        samples.push([`${name} at ${time}`, read(live.element), read(still.element)])
      }
      for (const { surface, container } of [live, still]) { surface.dispose(); container.remove() }
    }
    // A child of a scaled and turned node against CSS the author would write by hand.
    for (const [origin, transition] of [['center', 'scale 200ms ease'], ['left top', 'transform 200ms ease-in'], ['100% 25%', 'all 200ms linear'], ['left bottom', 'rotate 200ms ease']]) {
      const css = document.body.appendChild(document.createElement('section'))
      css.innerHTML = '<div style="position:absolute;left:0;top:0;width:100px;height:60px"><div style="position:absolute;left:20px;top:10px;width:30px;height:12px"></div></div>'
      const outer = css.firstElementChild
      Object.assign(outer.style, { transformOrigin: origin, transition: transition.startsWith('transform') ? ['scale', 'rotate'].map(name => transition.replace('transform', name)).join() : transition, scale: '1' })
      const tree = (scale, rotate) => compileQuiTsxProjection(Box({ id: 'box', style: { width: 100, height: 60, transformOrigin: origin, transition, scale, rotate },
        children: Box({ id: 'child', style: { position: 'absolute', left: 20, top: 10, width: 30, height: 12 } }) })).root
      const live = mount()
      live.surface.update(tree(1, '0deg'))
      const box = element => { const { x, y, width, height } = element.getBoundingClientRect(); return { box: [x, y, width, height].join(' ') } }
      box(outer.firstElementChild), box(live.element)
      Object.assign(outer.style, { scale: '1.6 0.5', rotate: '70deg' })
      live.surface.update(tree('1.6 0.5', '70deg'))
      for (const time of [0, 60, 130, 200]) {
        for (const element of [outer, live.element]) {
          for (const animation of element.getAnimations()) { animation.pause(); animation.currentTime = time }
        }
        samples.push([`child of a node transformed about ${origin} at ${time}`, box(outer.firstElementChild), box(live.element.firstElementChild)])
      }
      live.surface.dispose()
      live.container.remove()
      css.remove()
    }
    return samples
  })
  assertSameStyles(samples)
  return samples.length
}

/** Each sample is a name, the computed style the browser gives plain CSS and the one a surface has. */
export function assertSameStyles(samples) {
  // Colors always read as four channels. Red, green and blue are rounded bytes, everything else is exact.
  const color = /rgba?\(([^)]+)\)/g
  const read = value => ({
    colors: [...value.matchAll(color)].map(([, channels]) => { const [r, g, b, a = 1] = channels.split(',').map(Number); return [r, g, b, a] }),
    numbers: (value.replace(color, '').match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g) ?? []).map(Number),
  })
  const within = (left, right, tolerance) => left.every((value, i) => Math.abs(value - right[i]) <= tolerance)
  for (const [name, browser, motion] of samples) {
    for (const key of Object.keys(browser)) {
      const expected = read(browser[key]), actual = read(motion[key])
      // The browser drops an identity value that a finished or resting style spells out.
      // It also snaps border widths to device pixels, and an interrupted one restarts from the snapped width.
      const same = expected.numbers.length === actual.numbers.length && expected.colors.length === actual.colors.length
        ? within(expected.numbers, actual.numbers, /^border.*Width$/.test(key) ? 1 : 0.02) && expected.colors.every((value, i) =>
          within(value.slice(0, 3), actual.colors[i], 1.01) && Math.abs(value[3] - actual.colors[i][3]) <= 0.01)
        : [...expected.numbers, ...actual.numbers].every(value => Math.abs(value) < 0.02 || value === 1)
      assert(same, `${name}: ${key} is ${motion[key]}, but the browser shows ${browser[key]}`)
    }
  }
}
