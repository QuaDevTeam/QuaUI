import { assertSameStyles } from './motion.mjs'

// The same CSS styles a plain element and a surface. `.hover` stands for `:hover` on the plain one.
const base = '#box { width: 100px; height: 60px; background-color: #336699; color: #102030; border: 2px solid #ff0000 }'
const cases = {
  'pulse without a first and last keyframe': `
    @keyframes pulse { 50% { opacity: 0.4; scale: 1.2; background-color: #ffcc00; box-shadow: 0 4px 8px 2px #000000 } }
    #box { animation: pulse 300ms ease-in infinite; opacity: 0.8; border-radius: 8px }`,
  'spin': `@keyframes spin { to { rotate: 360deg } } #box { animation: spin 400ms linear infinite; transform-origin: left top }`,
  'alternate with an easing for each keyframe': `
    @keyframes slide { from { translate: -20px 10% } 30% { translate: 50% 0; animation-timing-function: ease-in } to { translate: 0 100% } }
    #box { animation: slide 200ms cubic-bezier(0.3, -0.6, 0.7, 1.6) 50ms 3 alternate both }`,
  'colors and corners in reverse for part of an iteration': `
    @keyframes paint {
      from { background-color: rgba(255, 200, 0, 0.4); color: #aabbcc; border-color: #0000ff; border-radius: 10px 24px }
      40%, 60% { border-left-color: #00ff00; border-radius: 2px; letter-spacing: 4px }
      to { background: transparent; border-top-left-radius: 20px }
    }
    #box { animation: paint 200ms ease-out 1.5 reverse forwards }`,
  'steps': `
    @keyframes a { to { translate: 100px 0 } } @keyframes b { to { rotate: 90deg } } @keyframes c { to { opacity: 0 } }
    @keyframes d { to { letter-spacing: 12px } } @keyframes e { to { border-top-left-radius: 20px } } @keyframes f { to { border-top-right-radius: 20px } }
    #box {
      animation-name: a, b, c, d, e, f; animation-duration: 240ms; animation-fill-mode: forwards; animation-iteration-count: 2;
      animation-timing-function: steps(4), steps(4, jump-start), steps(3, jump-none), steps(3, jump-both), step-start, step-end;
    }`,
  'effects that start from nothing': `
    @keyframes effects {
      from { box-shadow: none; text-shadow: 2px 2px 4px #ff0000; filter: none; backdrop-filter: blur(0) }
      to { box-shadow: inset 2px 4px 8px 1px #00ff00; text-shadow: none; filter: blur(4px) brightness(0.5); backdrop-filter: blur(8px) }
    }
    #box { animation: effects 200ms linear 2 alternate }`,
  'shadows that cannot blend swap half way': `
    @keyframes swap { from { box-shadow: inset 2px 4px 8px 1px #00ff00; filter: blur(4px) } to { box-shadow: 2px 4px 8px 1px #0000ff; filter: sepia(1) } }
    #box { animation: swap 200ms linear }`,
  'a transform over another one': `
    @keyframes enter { from { transform: translate(-30px, 50%) rotate(-20deg) scale(0.5) } to { transform: none } }
    #box { animation: enter 200ms ease-out backwards 80ms; transform: translateX(40px) rotate(30deg) scale(1.5); transform-origin: 20% 100% }`,
  'an origin that moves': `
    @keyframes swing { from { transform-origin: left top; rotate: 0deg } to { transform-origin: 100% 50%; rotate: 180deg } }
    #box { animation: swing 200ms linear infinite alternate-reverse; scale: 0.5 }`,
  'a negative delay': `@keyframes fade { from { opacity: 0 } } #box { animation: fade 400ms ease-in-out -150ms 2 alternate-reverse }`,
  'nothing to run': `
    @keyframes a { from { translate: 10px 0 } to { translate: 90px 0 } } @keyframes b { from { opacity: 0.2 } to { opacity: 0.6 } }
    #box { animation: a 0s forwards, b 200ms 0 both, unknown 1s, none }`,
  'later animations win': `
    @keyframes a { from { opacity: 0; translate: 0 40px } to { opacity: 1; translate: 0 0 } } @keyframes b { 50% { opacity: 0.1 } }
    #box { animation: a 400ms linear both, b 200ms linear 100ms; opacity: 0.5 }`,
  'images move': `
    @keyframes pan { to { background-position: 100% 50%; object-position: 0% 100% } }
    #box { animation: pan 200ms linear infinite; background-image: linear-gradient(90deg, #ff0000, #0000ff); background-size: cover }`,
  'custom properties': `
    @keyframes tint { from { background-color: var(--from); translate: var(--away) 0 } }
    #box { --from: #00ff00; --away: 50%; animation: tint 200ms linear infinite }`,
  'hovering pauses': [`
    @keyframes slide { to { translate: 100px 0; opacity: 0 } }
    #box { animation: slide 400ms ease infinite } #box:hover { animation-play-state: paused }`, { 130: true, 320: false, 500: true }],
  'hovering adds, moves and drops animations': [`
    @keyframes a { from { opacity: 0 } to { opacity: 1 } } @keyframes b { from { opacity: 1; translate: 0 } to { opacity: 0.5; translate: 50px } }
    @keyframes c { from { opacity: 0.2; translate: 0 20px } to { opacity: 0.3; translate: 0 0 } }
    #box { animation: a 400ms linear infinite, b 300ms linear infinite } #box:hover { animation: c 200ms linear infinite, b 500ms ease infinite alternate }`, { 90: true, 270: false }],
  'hovering stops and restarts': [`
    @keyframes a { from { opacity: 0; scale: 2 } } #box { animation: a 300ms ease } #box:hover { animation: none }`, { 100: true, 270: false }],
  'an animation over transitions': [`
    @keyframes nudge { 50% { translate: 0 30px } }
    #box { transition: all 200ms linear; animation: nudge 160ms ease-out 2 } #box:hover { translate: 60px 0; background-color: #ffffff; opacity: 0.2 }`, { 40: true, 400: false, 480: true }],
  'an animation of a hovered box': [`
    @keyframes shake { 25% { rotate: -10deg } 75% { rotate: 10deg } } @keyframes lift { from { translate: 5px 0 } to { translate: 0 -20px } }
    #box { transition: translate 300ms ease } #box:hover { translate: 10px 10%; scale: 1.1; animation: shake 120ms 2, lift 100ms forwards }`, { 20: true, 420: false }],
}

/** Compare the DOM backend and `SurfaceMotion` with CSS animations the browser runs on a plain element. */
export async function checkAnimations(page) {
  const samples = await page.evaluate(async ({ base, cases }) => {
    const { Box } = await import('/dist/jsx/index.js')
    const { analyzeQssSource, compileQuiTsxProjection, SurfaceMotion } = await import('/dist/compiler/runtime.js')
    const { createDomSurface } = await import('/dist/web/surface.js')
    const mount = () => {
      const container = document.body.appendChild(document.createElement('section'))
      const surface = createDomSurface({ container })
      return { surface, container, get element() { return container.firstElementChild } }
    }
    const properties = ['opacity', 'backgroundColor', 'color', 'borderTopColor', 'borderRightColor', 'borderLeftColor', 'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius',
      'boxShadow', 'textShadow', 'filter', 'backdropFilter', 'letterSpacing', 'backgroundPosition', 'objectPosition', 'transformOrigin']
    const box = (element) => {
      const { x, y, width, height } = element.getBoundingClientRect()
      return [x, y, width, height].join(' ')
    }
    const read = (element, extra = []) => {
      const style = getComputedStyle(element)
      return Object.fromEntries([...properties, ...extra].map(key => [key, style[key]]).concat([['box', box(element)]]))
    }
    /** Move every animation of an element to a time on a clock of ours. They keep running, as pausing would override the style. */
    const clock = (element) => {
      const starts = new Map()
      return (now) => {
        for (const animation of element.getAnimations()) {
          if (!starts.has(animation)) starts.set(animation, now - (animation.currentTime ?? 0))
        }
        for (const [animation, start] of starts) {
          if (animation.playState === 'idle') starts.delete(animation)
          else if (animation.playState === 'paused') starts.set(animation, now - animation.currentTime)
          else animation.currentTime = now - start
        }
      }
    }
    const samples = []
    for (const [name, value] of Object.entries(cases)) {
      const [source, hovers = {}] = typeof value === 'string' ? [value] : value
      const css = `${base}${source}`
      const qss = analyzeQssSource(css)
      if (qss.diagnostics.length) throw new Error(`${name}: ${JSON.stringify(qss.diagnostics)}`)
      const root = compileQuiTsxProjection(Box({ id: 'box', children: Box({ id: 'child', style: { position: 'absolute', left: 20, top: 10, width: 30, height: 12 } }) }), { qss }).root
      const plain = document.body.appendChild(document.createElement('section'))
      plain.attachShadow({ mode: 'open' }).innerHTML = `<style>div { position: absolute; left: 0; top: 0 }
        #child { left: 20px; top: 10px; width: 30px; height: 12px }${css.replaceAll(':hover', '.hover')}</style><div id="box"><div id="child"></div></div>`
      const reference = plain.shadowRoot.querySelector('#box')
      const live = mount(), still = mount(), motion = new SurfaceMotion()
      live.surface.update(root)
      let hovered = false
      motion.update(root, 0, () => ({ hovered }))
      const seek = [reference, live.element].map(clock)
      read(reference), read(live.element)
      seek.forEach(to => to(0))
      const times = [0, 31, 70, 100, 130, 149, 190, 209, 250, 299, 310, 391, 450, 470, 530, 599, 777, 1234]
      for (const time of [...new Set([...times, ...Object.keys(hovers).map(Number)])].sort((a, b) => a - b)) {
        seek.forEach(to => to(time))
        if (time in hovers) {
          read(reference), read(live.element)
          hovered = hovers[time]
          reference.classList.toggle('hover', hovered)
          live.element[hovered ? 'onpointerenter' : 'onpointerleave']()
          motion.update(root, time, () => ({ hovered }))
          read(reference), read(live.element)
          seek.forEach(to => to(time))
        }
        const { bounds, style, opacity } = motion.frame(root, time)
        still.surface.update({ ...root, bounds, opacity, style: { ...style, opacity: undefined }, animations: undefined, stateStyles: undefined, transitions: undefined, children: [] })
        const shown = read(live.element, ['scale', 'rotate'])
        samples.push([`${name} at ${time} in the DOM`, { ...read(reference), child: box(reference.firstElementChild) }, { ...shown, child: box(live.element.firstElementChild) }])
        samples.push([`${name} at ${time} on a clock`, { ...read(reference), scale: shown.scale, rotate: shown.rotate }, read(still.element, ['scale', 'rotate'])])
      }
      for (const { surface, container } of [live, still]) { surface.dispose(); container.remove() }
      plain.remove()
    }
    return samples
  }, { base, cases })
  assertSameStyles(samples)
  return samples.length
}
