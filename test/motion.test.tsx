/** @jsxImportSource @quajs/quaui */
// Transitions sampled at fixed times. The fixture records every frame;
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
})

it('paints a pressed node as hovered too, and one side of a border', () => {
  const root = compile(<Button id="b" style={{
    'width': 100, 'height': 60, 'borderLeft': '10px solid #ff0000',
    ':hover': { backgroundColor: '#00ff00', translate: '4px 0' }, ':active': { opacity: 0.5 },
  }}>Go</Button>)
  expect(root.bounds).toMatchObject({ width: 110, height: 60 })
  expect(root.stateStyles!.active).toMatchObject({ bounds: { x: 4 }, style: { backgroundColor: '#00ff00', opacity: 0.5 } })
})
