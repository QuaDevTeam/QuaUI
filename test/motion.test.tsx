/** @jsxImportSource @quajs/quaui */
// Transitions and animations sampled at fixed times. The fixture records every frame;
// native/tests/motion.rs replays it and requires the same ones from Rust.
// Regenerate with UPDATE_FIXTURES=1 after an intentional change.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { Box, Button, type UiStyle } from '@quajs/quaui'
import { compileQuiTsxProjection, easeTransition, nativeUiSurfaceNode, SurfaceMotion, type NativeUiInteraction, type NativeUiSurfaceNodeProjection as Node } from '@quajs/quaui/runtime'
import { expect, it } from 'vitest'

const fixture = new URL('./fixtures/motion.json', import.meta.url)

const compile = (view: Parameters<typeof compileQuiTsxProjection>[0]) =>
  JSON.parse(JSON.stringify(compileQuiTsxProjection(view).root)) as Node

const card = (style: UiStyle, id = 'card') => compile(<Box id="root" style={{ width: 400, height: 300 }}>
  <Box id={id} style={{ width: 100, height: 60, ...style }} />
</Box>)

const hover = card({
  backgroundColor: '#336699', color: '#ffffff', transition: 'transform 200ms ease-out, background-color 100ms linear 50ms',
  ':hover': { translate: '20px 10px', scale: 1.2, backgroundColor: 'rgba(255, 0, 0, 0.5)', color: '#000000' },
})
const plain: UiStyle = { transition: 'all 200ms ease', fontSize: 10, color: '#102030', borderWidth: 2, borderStyle: 'solid' }
const pulse: UiStyle = { ...plain, 'opacity': 0.8, 'borderRadius': 8, '@keyframes pulse': { '50%': { opacity: 0.4, scale: 1.2, backgroundColor: '#ffcc00', boxShadow: '0 4px 8px 2px #000000' } } }
const layers: UiStyle = {
  '@keyframes appear': { from: { opacity: 0, translate: '0 40px' }, to: { opacity: 1, translate: '0 0' } },
  '@keyframes dip': { '50%': { opacity: 0.1 } },
}
const surfaces = {
  hover,
  plain: card(plain),
  // Every kind of value `all` reaches, including a shadow and filter from nothing.
  rich: card({
    ...plain, translate: '40px 0', opacity: 0.25, rotate: '90deg', fontSize: 20, letterSpacing: 2, lineHeight: 30, padding: 8,
    borderRadius: '10px 20px 10px 20px', borderLeftColor: '#ff0000', borderLeftWidth: 6, color: '#302010',
    boxShadow: '4px 8px 12px 2px rgba(0, 0, 0, 0.5)', filter: 'grayscale(1) blur(4px)', backdropFilter: 'blur(8px)',
  }),
  inset: card({ ...plain, boxShadow: 'inset 0 2px 4px 0 #000000' }),
  // One axis and one side turn back while the others go elsewhere.
  far: card({ ...plain, translate: '40px 20px', padding: 8, backgroundPosition: '100% 100%' }),
  aside: card({ ...plain, translate: '-30px 0', padding: '0 4px', backgroundPosition: '0% 50%' }),
  plainAt: card({ ...plain, backgroundPosition: '0% 0%' }),
  replaced: compile(<Box id="root" style={{ width: 400, height: 300 }}>
    <Button id="card" style={{ width: 100, height: 60, transition: 'all 200ms ease', opacity: 0.5 }}>Go</Button>
  </Box>),
  // A shorter filter gains the missing functions. A different list swaps at once.
  blurred: card({ ...plain, filter: 'blur(4px)' }),
  dimmed: card({ ...plain, filter: 'blur(8px) brightness(0.5) hue-rotate(-90deg)' }),
  swapped: card({ ...plain, filter: 'brightness(0.5) blur(8px)' }),
  // The unscaled box grows while `scale` shrinks what is painted.
  zoomed: card({ ...plain, width: 200, scale: '0.5 0.25', transformOrigin: 'left top', padding: 10 }),
  onlyScale: card({ ...plain, transition: 'scale 200ms linear', width: 200, scale: 3 }),
  // The box turns about its corner, so its center follows an arc.
  hinged: card({ ...plain, rotate: '30deg', transformOrigin: 'left top' }),
  swung: card({ ...plain, transition: 'transform 200ms linear', rotate: '120deg', scale: 0.5, transformOrigin: 'left top' }),
  overshoot: card({ transition: 'translate 100ms cubic-bezier(0.3, -0.6, 0.7, 1.6)', translate: '100px 0', opacity: 0 }),
  overshootBack: card({ transition: 'translate 100ms cubic-bezier(0.3, -0.6, 0.7, 1.6)' }),
  // Steps, and delays that start part-way.
  stepped: card({ ...plain, opacity: 0, translate: '100px 0', transition: 'opacity 100ms steps(4, start) 20ms, transform 400ms linear -100ms' }),
  steppedBack: card({ ...plain, transition: 'opacity 100ms steps(5, jump-none), transform 400ms linear -100ms' }),
  pulse: card({ ...pulse, animation: 'pulse 300ms ease-in infinite' }),
  pulsePaused: card({ ...pulse, animation: 'pulse 300ms ease-in infinite paused' }),
  pulseSlower: card({ ...pulse, animation: 'pulse 600ms linear infinite', opacity: 0.4 }),
  slide: card({
    '@keyframes slide': { 'from': { translate: '-20px 10%' }, '30%': { translate: '50% 0', animationTimingFunction: 'ease-in' }, 'to': { translate: '0 100%' } },
    'animation': 'slide 200ms cubic-bezier(0.3, -0.6, 0.7, 1.6) 50ms 2.5 alternate both', 'translate': '10px 0', 'scale': 2, 'transformOrigin': 'left top',
  }),
  steps: card({
    '@keyframes move': { to: { translate: '100px 0' } }, '@keyframes turn': { to: { rotate: '90deg' } }, '@keyframes fade': { to: { opacity: 0 } },
    '@keyframes space': { to: { letterSpacing: 12 } }, '@keyframes round': { to: { borderTopLeftRadius: 20 } }, '@keyframes color': { to: { color: '#ff0000' } },
    'animationName': 'move, turn, fade, space, round, color', 'animationDuration': '240ms', 'animationFillMode': 'forwards', 'animationDirection': 'normal, reverse',
    'animationTimingFunction': 'steps(4), steps(4, jump-start), steps(3, jump-none), steps(3, jump-both), step-start, step-end', 'animationDelay': '-30ms, 30ms',
  }),
  effects: card({
    ...plain,
    '@keyframes effects': {
      from: { boxShadow: 'none', textShadow: '2px 2px 4px #ff0000', filter: 'none', backdropFilter: 'blur(0)', backgroundColor: 'transparent', borderColor: '#0000ff', borderRadius: 4, objectPosition: '0% 0%' },
      to: { boxShadow: 'inset 2px 4px 8px 1px #00ff00', textShadow: 'none', filter: 'sepia(1)', backdropFilter: 'blur(8px)', backgroundColor: '#ffcc00', borderLeftColor: '#00ff00', borderRadius: '8px 12px', backgroundPosition: '100% 50%' },
    },
    'animation': 'effects 200ms linear 2 alternate-reverse',
  }),
  swinging: card({
    '@keyframes swing': { from: { transform: 'translate(-30px, 50%) rotate(-20deg) scale(0.5)', transformOrigin: 'left top' }, to: { transform: 'none', transformOrigin: '100% 50%' } },
    'animation': 'swing 200ms ease-out 20ms backwards', 'transform': 'translateX(40px) rotate(30deg) scale(1.5)', 'transformOrigin': '20% 100%', 'opacity': 0.5,
  }),
  layered: card({ ...layers, animation: 'appear 400ms linear both, dip 200ms linear 100ms', opacity: 0.5 }),
  relayered: card({ ...layers, animation: 'dip 200ms linear 100ms, appear 400ms linear both, dip 100ms linear infinite', opacity: 0.5 }),
  instant: card({ ...layers, animation: 'appear 0s forwards, dip 200ms 0 both' }),
  // The state pauses one list, or replaces it while the transition of its own box runs.
  interactive: card({
    ...layers, 'animation': 'appear 400ms ease infinite alternate', ':hover': { animationPlayState: 'paused' },
  }),
  nudged: card({
    ...plain, '@keyframes nudge': { '50%': { translate: '0 30px' } }, '@keyframes lift': { to: { translate: '0 -20px', backgroundColor: '#ffffff' } },
    'animation': 'nudge 160ms ease-out 2',
    ':hover': { translate: '60px 10%', opacity: 0.2, animation: 'lift 100ms 50ms forwards' },
  }),
}

type Step = { update: keyof typeof surfaces, now: number, on?: Record<string, NativeUiInteraction> } | { frame: number }
const at = (...times: number[]): Step[] => times.map(frame => ({ frame }))
const timelines: Record<string, Step[]> = {
  'hover, with a delayed color and an unlisted one': [
    { update: 'hover', now: 0 }, ...at(0), { update: 'hover', now: 1000, on: { card: { hovered: true } } }, ...at(1000, 1050, 1100, 1150, 1199, 1200),
  ],
  'leaving early returns in the time already spent': [
    { update: 'hover', now: 0 }, { update: 'hover', now: 100, on: { card: { hovered: true } } }, ...at(150),
    { update: 'hover', now: 150 }, ...at(150, 175, 200, 250, 350),
    { update: 'hover', now: 180, on: { card: { hovered: true } } }, ...at(180, 230, 400),
  ],
  'an unrelated update keeps the motion going': [
    { update: 'plain', now: 0 }, { update: 'rich', now: 10 }, { update: 'rich', now: 60 }, ...at(60, 110, 209, 210),
  ],
  'a new target starts from what is shown': [
    { update: 'plain', now: 0 }, { update: 'rich', now: 0 }, { update: 'inset', now: 100 }, ...at(100, 200, 300),
  ],
  'each axis and side turns back on its own': [
    { update: 'plainAt', now: 0 }, { update: 'far', now: 0 }, { update: 'aside', now: 80 }, ...at(80, 110, 160, 230, 280),
  ],
  'a shadow changes sides at once': [{ update: 'rich', now: 0 }, { update: 'inset', now: 0 }, ...at(0, 100)],
  'a replaced component appears finished': [{ update: 'plain', now: 0 }, { update: 'replaced', now: 0 }, ...at(0, 100)],
  'filters blend function by function': [
    { update: 'plain', now: 0 }, { update: 'blurred', now: 0 }, ...at(100), { update: 'dimmed', now: 100 }, ...at(100, 200, 300),
    { update: 'blurred', now: 300 }, ...at(400), { update: 'dimmed', now: 400 }, ...at(400, 450, 650), { update: 'swapped', now: 700 }, ...at(700, 800),
    { update: 'plain', now: 1000 }, ...at(1100),
  ],
  'scale runs apart from the size of the box': [
    { update: 'plain', now: 0 }, { update: 'zoomed', now: 0 }, ...at(0, 100, 200), { update: 'onlyScale', now: 200 }, ...at(200, 300, 400),
    { update: 'plain', now: 400 }, ...at(450),
  ],
  'a hinge swings on its corner': [
    { update: 'plain', now: 0 }, { update: 'hinged', now: 0 }, ...at(0, 100, 200), { update: 'swung', now: 200 }, ...at(200, 300, 350, 400),
    { update: 'plain', now: 400 }, ...at(450),
  ],
  'curves can leave the range': [{ update: 'overshootBack', now: 0 }, { update: 'overshoot', now: 0 }, ...at(20, 50, 80, 100)],
  'steps jump, and a negative delay skips the start': [
    { update: 'steppedBack', now: 0 }, { update: 'stepped', now: 0 }, ...at(0, 19, 20, 50, 110, 119, 200, 299, 300),
    { update: 'steppedBack', now: 400 }, ...at(400, 430, 490, 500), { update: 'stepped', now: 500 }, ...at(510, 560, 800),
  ],
  'an animation repeats, pauses and changes pace without starting over': [
    { update: 'pulse', now: 1000 }, ...at(1000, 1040, 1150, 1290, 1300, 1450), { update: 'pulsePaused', now: 1480 }, ...at(1480, 1900),
    { update: 'pulse', now: 2000 }, ...at(2000, 2120), { update: 'pulseSlower', now: 2120 }, ...at(2120, 2400), { update: 'plain', now: 2420 }, ...at(2420, 2600),
    { update: 'pulse', now: 3000 }, ...at(3000, 3050),
  ],
  'keyframes have their own easing, and the fill holds both ends': [{ update: 'slide', now: 0 }, ...at(0, 49, 60, 109, 110, 200, 249, 250, 420, 549, 550, 9000)],
  'steps of an animation': [{ update: 'steps', now: 0 }, ...at(0, 15, 45, 100, 130, 155, 215, 239, 245, 265, 275)],
  'effects fade from nothing or swap': [{ update: 'effects', now: 0 }, ...at(0, 30, 99, 101, 199, 200, 310, 400)],
  'a transform replaces another one': [{ update: 'swinging', now: 0 }, ...at(0, 19, 20, 70, 150, 219, 220)],
  'later animations win, and keep running when the list changes': [
    { update: 'layered', now: 0 }, ...at(0, 99, 150, 200, 260, 300), { update: 'relayered', now: 310 }, ...at(310, 335, 399, 430), { update: 'layered', now: 450 }, ...at(450, 700),
  ],
  'nothing to run still fills': [{ update: 'instant', now: 0 }, ...at(0, 100)],
  'a state pauses its animations': [
    { update: 'interactive', now: 0 }, ...at(130), { update: 'interactive', now: 130, on: { card: { hovered: true } } }, ...at(130, 300),
    { update: 'interactive', now: 320 }, ...at(320, 500, 700),
  ],
  'an animation overrides a transition': [
    { update: 'nudged', now: 0 }, ...at(40), { update: 'nudged', now: 40, on: { card: { hovered: true } } }, ...at(40, 70, 90, 120, 190, 240, 300),
    { update: 'nudged', now: 320 }, ...at(320, 400, 520, 700),
  ],
}

function play(steps: Step[]) {
  const motion = new SurfaceMotion()
  let node: Node
  return steps.map((step) => {
    if ('update' in step) {
      const root = surfaces[step.update]
      motion.update(root, step.now, n => step.on?.[n.id])
      node = nativeUiSurfaceNode({ root }, 'card')!
      return step
    }
    expect(motion.isActive(step.frame)).toBe(motion.running(step.frame).length > 0)
    return { ...step, running: motion.running(step.frame), shows: motion.frame(node, step.frame) }
  })
}

it('records the frames Rust must reproduce', () => {
  const recorded = JSON.parse(JSON.stringify({ surfaces, timelines: Object.fromEntries(Object.entries(timelines).map(([name, steps]) => [name, play(steps)])) }))
  if (process.env.UPDATE_FIXTURES || !existsSync(fixture))
    writeFileSync(fixture, `${JSON.stringify(recorded, null, 1)}\n`)
  expect(recorded).toEqual(JSON.parse(readFileSync(fixture, 'utf8')))
})

it('limits a transition to the listed properties', () => {
  const motion = new SurfaceMotion()
  const node = nativeUiSurfaceNode({ root: hover }, 'card')!
  motion.update(hover, 0)
  motion.update(hover, 0, () => ({ hovered: true }))
  const start = motion.frame(node, 0)
  expect(start.bounds).toEqual(node.bounds)
  expect(start.style.backgroundColor).toBe('#336699')
  // `color` is not listed, so it already changed.
  expect(start.style.color).toBe('#000000')
  expect(motion.frame(node, 1000).style).toBe(node.stateStyles!.hover!.style)
})

it('reports state changes and rest, so hosts can skip painting', () => {
  const motion = new SurfaceMotion()
  const on = (hovered: boolean) => () => ({ hovered })
  expect(motion.update(hover, 0)).toBe(false)
  expect(motion.atRest(0)).toBe(true)
  expect(motion.update(hover, 0, on(true))).toBe(true)
  expect(motion.update(hover, 10, on(true))).toBe(false)
  expect(motion.isActive(9999)).toBe(false)
  expect(motion.atRest(9999)).toBe(false)
  expect(motion.update(hover, 9999, on(false))).toBe(true)
  expect(motion.atRest(9999)).toBe(false)
  expect(motion.atRest(99999)).toBe(true)
  motion.update(hover, 99999, on(true))
  expect(motion.update(undefined, 99999)).toBe(true)
  expect(motion.atRest(99999)).toBe(true)
})

it('solves CSS timing functions', () => {
  expect(easeTransition('linear', 0.3)).toBe(0.3)
  expect(easeTransition('ease', 0.5)).toBeCloseTo(0.8024, 4)
  expect(easeTransition('ease-in-out', 0.5)).toBeCloseTo(0.5, 9)
  expect(easeTransition('cubic-bezier(0.19, 1, 0.22, 1)', 1)).toBe(1)
  expect([0, 0.3, 0.5, 1].map(x => easeTransition('steps(2)', x))).toEqual([0, 0, 0.5, 1])
  expect([0, 0.3, 0.5, 1].map(x => easeTransition('steps(2, start)', x))).toEqual([0.5, 0.5, 1, 1])
  expect([0, 0.3, 0.5, 1].map(x => easeTransition('steps(2, jump-none)', x))).toEqual([0, 0, 1, 1])
  expect([0, 0.3, 0.5, 1].map(x => easeTransition('steps(2, jump-both)', x))).toEqual([1 / 3, 1 / 3, 2 / 3, 1])
})

it('paints a pressed node as hovered too, and one side of a border', () => {
  const root = compile(<Button id="b" style={{
    'width': 100, 'height': 60, 'borderLeft': '10px solid #ff0000',
    ':hover': { backgroundColor: '#00ff00', translate: '4px 0' }, ':active': { opacity: 0.5 },
  }}>Go</Button>)
  expect(root.bounds).toMatchObject({ width: 110, height: 60 })
  expect(root.stateStyles!.active).toMatchObject({ bounds: { x: 4 }, style: { backgroundColor: '#00ff00', opacity: 0.5 } })
})

it('asks for frames only while an animation can change', () => {
  const motion = new SurfaceMotion()
  motion.update(surfaces.pulse, 0)
  expect([motion.running(1e6), motion.isActive(1e6), motion.atRest(1e6)]).toEqual([['card'], true, false])
  motion.update(surfaces.pulsePaused, 1e6)
  expect([motion.isActive(2e6), motion.atRest(2e6)]).toEqual([false, false])
  motion.update(surfaces.swinging, 2e6)
  expect([motion.isActive(2e6), motion.isActive(2e6 + 220), motion.atRest(2e6 + 220)]).toEqual([true, false, true])
  motion.update(surfaces.slide, 3e6)
  expect([motion.isActive(4e6), motion.atRest(4e6)]).toEqual([false, false])
})

it('starts over after a node was hidden', () => {
  const motion = new SurfaceMotion()
  const node = nativeUiSurfaceNode({ root: surfaces.pulse }, 'card')!
  const hidden = structuredClone(surfaces.pulse)
  hidden.children![0].visible = false
  motion.update(surfaces.pulse, 0)
  const begin = motion.frame(node, 0)
  motion.update(hidden, 70)
  motion.update(surfaces.pulse, 100)
  expect(motion.frame(node, 100)).toEqual(begin)
  expect(motion.frame(node, 200)).not.toEqual(begin)
})
