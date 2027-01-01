/** @jsxImportSource @quajs/quaui */
import { Box, type UiStyle } from '@quajs/quaui'
import { analyzeQssSource, compileQuiTsxProjection, formatQssSource, type NativeUiSurfaceNodeProjection as Node } from '@quajs/quaui/runtime'
import { describe, expect, it } from 'vitest'

const styled = (source: string): Node => {
  const qss = analyzeQssSource(source)
  expect(qss.diagnostics).toEqual([])
  return compileQuiTsxProjection(<Box id="a" />, { qss }).root!
}
const inline = (style: UiStyle): Node => compileQuiTsxProjection(<Box id="a" style={style} />).root!
const problems = (source: string) => analyzeQssSource(source).diagnostics.map(({ code, severity, message, range }) =>
  `${severity} ${code} at ${range.start.line}:${range.start.character}: ${message}`)

describe('@keyframes', () => {
  it('gives each named animation the values of its keyframes, in order', () => {
    expect(styled(`
      @keyframes enter { to { opacity: 1 } from, 50% { opacity: 0; translate: 0 50% } 50% { color: red; animation-timing-function: ease-in } }
      #a { animation: enter 200ms ease-out, missing 1s, enter 1s 2; width: 100px; translate: 4px 0 }
    `).animations).toEqual([
      { name: 'enter', durationMs: 200, easing: 'ease-out', keyframes: enter },
      { name: 'enter', durationMs: 1000, easing: 'ease', iterations: 2, keyframes: enter },
    ])
  })

  it('uses the last rule of a name, like CSS', () => {
    expect(styled('@keyframes a { to { opacity: 0 } } @keyframes a { to { color: #ff0000 } } #a { animation: a 1s }').animations![0].keyframes)
      .toEqual([{ offset: 1, style: { color: '#ff0000' } }])
  })

  it('spells out what a keyframe resets', () => {
    expect(styled(`
      @keyframes a { to { box-shadow: none; text-shadow: none; filter: none; backdrop-filter: none; transform: none; transform-origin: center } }
      #a { animation: a 1s; box-shadow: 0 1px 2px 3px #000000; filter: blur(2px); transform: translateX(8px) rotate(20deg) scale(2); transform-origin: left top }
    `).animations![0].keyframes).toEqual([{
      offset: 1,
      translate: { x: [-8, 0, 0], y: [0, 0, 0] },
      style: {
        boxShadow: { offsetX: 0, offsetY: 0, blurRadius: 0, spreadRadius: 0, color: 'transparent', inset: false },
        textShadow: { offsetX: 0, offsetY: 0, blurRadius: 0, spreadRadius: 0, color: 'transparent', inset: false },
        filter: [], backdropFilter: { blurRadius: 0 }, scale: { x: 1, y: 1 }, rotateDeg: 0, transformOrigin: { x: 0.5, y: 0.5 },
      },
    }])
  })

  it('lets a state change the animations, and leaves the others to the node', () => {
    const { animations, stateStyles } = styled(`
      @keyframes spin { to { rotate: 360deg } } @keyframes lift { to { translate: 0 -4px } }
      #a { animation: spin 1s linear infinite; translate: 2px 0 }
      #a:hover { animation-play-state: paused; translate: 6px 0 } #a:active { animation: none } #a:focus { opacity: 0.5 } #a:focus-visible { animation: lift 1s }
    `)
    expect(stateStyles!.hover!.animations).toEqual([{ ...animations![0], paused: true }])
    expect(stateStyles!.active!.animations).toEqual([])
    expect(stateStyles!.focus).not.toHaveProperty('animations')
    // Offsets count from the node's own box, whichever state lists them.
    expect(stateStyles!['focus-visible']!.animations![0].keyframes).toEqual([{ offset: 1, translate: { x: [-2, 0, 0], y: [-4, 0, 0] } }])
  })

  it('keeps the paint order of a node that an animation could make translucent or move', () => {
    const order = (keyframe: string, where = '#a') => styled(`@keyframes k { to { ${keyframe} } } ${where} { animation: k 1s } `).stackingContext
    expect(order('opacity: 0')).toBe(true)
    expect(order('rotate: 9deg')).toBe(true)
    expect(order('filter: blur(1px)')).toBe(true)
    expect(order('opacity: 0', '#a:hover')).toBe(true)
    expect(order('color: #ff0000')).toBeUndefined()
  })

  it('reads inline keyframes and states', () => {
    const { animations, stateStyles } = inline({
      '@keyframes enter': { 'to': { opacity: 1 }, 'from, 50%': { opacity: 0, translate: '0 50%' }, '50%': { color: 'red', animationTimingFunction: 'ease-in' } },
      'animation': 'enter 200ms ease-out', 'width': 100, 'translate': '4px 0',
      ':hover': { animationDuration: '1s' },
    })
    expect(animations).toEqual([{ name: 'enter', durationMs: 200, easing: 'ease-out', keyframes: enter }])
    expect(stateStyles!.hover!.animations).toEqual([{ ...animations![0], durationMs: 1000 }])
  })

  it('rejects inline keyframes that CSS or a surface cannot run', () => {
    expect(() => inline({ '@keyframes a': { to: { width: 20 } as never } })).toThrow(/cannot animate "width"/)
    expect(() => inline({ '@keyframes a': { '120%': { opacity: 0 } } })).toThrow(/is not a keyframe/)
    expect(() => inline({ '@keyframes none': { to: { opacity: 0 } } })).toThrow(/needs a name/)
  })

  it('explains what a keyframe cannot hold', () => {
    expect(problems('@keyframes none { to { opacity: 0 } }')).toEqual([expect.stringContaining('error QSS_INVALID_VALUE')])
    expect(problems('@keyframes a { half { opacity: 0 } 101% { opacity: 0 } }')).toEqual([
      expect.stringContaining('error QSS_UNSUPPORTED_SELECTOR at 0:15'), expect.stringContaining('error QSS_UNSUPPORTED_SELECTOR at 0:35')])
    expect(problems('@keyframes a { to { width: 20px; opacity: 2x; background: linear-gradient(red, blue) } }')).toEqual([
      expect.stringContaining('error QSS_UNSUPPORTED_PROPERTY at 0:20'), expect.stringContaining('error QSS_INVALID_VALUE'), expect.stringContaining('error QSS_UNSUPPORTED_PROPERTY')])
    expect(problems('@media (min-width: 10px) { @keyframes a { to { opacity: 0 } } }')).toEqual([expect.stringContaining('error')])
  })

  it('warns when a box would follow a curve in CSS', () => {
    const warns = (from: string, to: string) => problems(`@keyframes a { from { transform: ${from} } to { transform: ${to} } }`)
    expect(warns('rotate(0deg) translateX(40px)', 'rotate(360deg) translateX(40px)')).toEqual([expect.stringContaining('warning QSS_APPROXIMATE_VALUE')])
    expect(warns('translateX(40px) rotate(0deg)', 'translateX(0) rotate(360deg)')).toEqual([])
    expect(warns('scale(2) translateX(40px)', 'scale(2) translateX(0)')).toEqual([])
  })

  it('formats keyframes', () => {
    const source = '@keyframes a {\n  from, 50% {\n    opacity: 0;\n  }\n}\n'
    expect(formatQssSource('@keyframes a{from, 50%{opacity:0}}')).toBe(source)
  })
})

const enter = [
  { offset: 0, translate: { x: [-4, 0, 0], y: [0, 0, 0.5] }, style: { opacity: 0 } },
  { offset: 0.5, easing: 'ease-in', translate: { x: [-4, 0, 0], y: [0, 0, 0.5] }, style: { opacity: 0, color: 'red' } },
  { offset: 1, style: { opacity: 1 } },
]
