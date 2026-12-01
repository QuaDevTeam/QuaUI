/** @jsxImportSource @quajs/quaui */
import { Box, Button, Checkbox, Grid, Panel, Row, Slider, Text } from '../src/jsx/index'
import { describe, expect, it } from 'vitest'
import { analyzeQssSource, compileQuiTsxProjection, formatQssSource, resolveNativeQssDeclarations } from '../src/compiler/index'

describe('QSS extended CSS coverage (Waves 1–4)', () => {
  it('resolves unitless, percentage, pixel, and normal line-height regardless of declaration order', () => {
    const qss = analyzeQssSource(`
      Text.ordered { font-size: 20px; line-height: 1.5; letter-spacing: -0.5px; }
      Text.reversed { line-height: 1.5; font-size: 20px; }
      Text.percent { font-size: 16px; line-height: 150%; }
      Text.normal { font-size: 20px; line-height: 32px; }
      Text.reset { line-height: normal; }
    `)
    expect(qss.diagnostics).toEqual([])
    expect(resolveNativeQssDeclarations(qss.rules[0].declarations).style).toMatchObject({ fontSize: 20, lineHeight: 30, letterSpacing: -0.5 })
    expect(resolveNativeQssDeclarations(qss.rules[1].declarations).style).toMatchObject({ fontSize: 20, lineHeight: 30 })
    expect(resolveNativeQssDeclarations(qss.rules[2].declarations).style).toMatchObject({ fontSize: 16, lineHeight: 24 })
    expect(resolveNativeQssDeclarations([
      ...qss.rules[3].declarations,
      ...qss.rules[4].declarations,
    ]).style.lineHeight).toBeUndefined()
  })

  it('allows width: auto, max-width: none, and inset: auto to clear earlier cascade constraints', () => {
    const qss = analyzeQssSource(`
      Button { width: 200px; max-width: 160px; left: 20px; right: 20px; }
      Button.fluid { width: auto; max-width: none; inset: auto; }
    `)
    expect(qss.diagnostics).toEqual([])
    const root = compileQuiTsxProjection(
      <Row style={{ width: 300 }}>
        <Button id="fixed">Go</Button>
        <Button id="fluid" class="fluid">Go</Button>
      </Row>,
      { qss },
    ).root!
    expect(root.children![0].bounds.width).toBe(160)
    // Fluid button shrinks back to measured "Go" width (20px at 24px EstimatedText).
    expect(root.children![1].bounds.width).toBeLessThan(80)
    expect(root.children![1].bounds.x).toBe(160)
  })

  it('evaluates @media and @supports blocks in cascade source order and formats them cleanly', () => {
    const source = `
      Panel { width: 400px; background-color: #112233; }
      @media (max-width: 600px) and (orientation: portrait) {
        Panel { width: 100%; background-color: #445566; }
      }
      @supports renderer(wgpu) {
        Panel { border: 2px solid #778899; box-sizing: border-box; }
      }
    `
    const qss = analyzeQssSource(source)
    expect(qss.diagnostics).toEqual([])
    expect(formatQssSource(source)).toContain('@media (max-width: 600px) and (orientation: portrait) {')

    const desktop = compileQuiTsxProjection(<Panel id="p" height={80} />, { qss, viewport: { width: 1280, height: 720 } }).root!
    expect(desktop.bounds.width).toBe(400)
    expect(desktop.style).toMatchObject({ backgroundColor: '#112233', borderWidth: 2, borderColor: '#778899' })

    const mobile = compileQuiTsxProjection(<Panel id="p" height={80} />, { qss, viewport: { width: 480, height: 800 } }).root!
    expect(mobile.bounds.width).toBe(480)
    expect(mobile.style?.backgroundColor).toBe('#445566')
  })

  it('matches ::part(...), attribute selectors, :root, :enabled, :indeterminate, :selected, and :open', () => {
    const qss = analyzeQssSource(`
      :root { background-color: #0a0c10; }
      Slider::part(thumb) { background-color: #5ac8fa; }
      Slider::part(thumb):hover { background-color: #ffffff; scale: 1.2; }
      Button[role="tab"][data-key^="nav-"]:enabled { color: #aabbcc; }
      Button:selected { background-color: #223344; }
      Checkbox:indeterminate { border-color: #ffaa00; }
    `)
    expect(qss.diagnostics).toEqual([])

    const tree = (
      <Panel id="root">
        <Slider
          id="vol"
          selectedIndex={0}
          options={[{ label: 'Low', intent: 'low' }, { label: 'High', intent: 'high' }]}
          parts={{ thumb: 'custom-knob' }}
        >
          <Box id="custom-knob" width={16} height={16} />
        </Slider>
        <Button id="tab-1" role="tab" {...{ 'data-key': 'nav-home', 'selected': true } as Record<string, unknown>}>Home</Button>
        <Checkbox id="partial" checked={false} indeterminate style={{ width: 20, height: 20, borderStyle: 'solid' }} />
      </Panel>
    )
    const root = compileQuiTsxProjection(tree, { qss }).root!
    expect(root.style?.backgroundColor).toBe('#0a0c10')
    const knob = root.children![0].children![0]
    expect(knob.style?.backgroundColor).toBe('#5ac8fa')
    expect(knob.stateStyles?.hover?.style.backgroundColor).toBe('#ffffff')
    expect(knob.stateStyles?.hover?.bounds.width).toBeCloseTo(19.2)
    const tab = root.children![1]
    expect(tab.style).toMatchObject({ color: '#aabbcc', backgroundColor: '#223344' })
    const cb = root.children![2]
    expect(cb.style?.borderColor).toBe('#ffaa00')
  })

  it('expands CSS shorthands and 1–4 value border-width, border-color, border-radius, and inset', () => {
    const qss = analyzeQssSource(`
      Box.card {
        box-sizing: border-box;
        border-width: 1px 2px 3px 4px;
        border-style: solid;
        border-color: #111111 #222222 #333333 #444444;
        border-radius: 4px 8px 12px 16px;
        background: asset("ui/bg.png") center / cover repeat-x #050608;
        position: absolute;
        inset: 10% 20px 15% 10px;
      }
    `)
    expect(qss.diagnostics).toEqual([])
    const root = compileQuiTsxProjection(
      <Panel width={200} height={100}><Box id="card" class="card" /></Panel>,
      { qss },
    ).root!
    const card = root.children![0]
    expect(card.bounds).toEqual({ x: 10, y: 10, width: 170, height: 75 })
    expect(card.style).toMatchObject({
      backgroundColor: '#050608',
      backgroundImage: { assetName: 'ui/bg.png', assetType: 'images' },
      backgroundPosition: { x: 0.5, y: 0.5 },
      backgroundSize: 'cover',
      backgroundRepeat: 'repeat-x',
      borderTopWidth: 1,
      borderRightWidth: 2,
      borderBottomWidth: 3,
      borderLeftWidth: 4,
      borderTopColor: '#111111',
      borderRightColor: '#222222',
      borderBottomColor: '#333333',
      borderLeftColor: '#444444',
      borderTopLeftRadius: 4,
      borderTopRightRadius: 8,
      borderBottomRightRadius: 12,
      borderBottomLeftRadius: 16,
    })
  })

  it('cascades --custom-properties, @tokens, var() fallbacks, and guards cyclic references', () => {
    const qss = analyzeQssSource(`
      @tokens {
        --space: 12px;
      }
      :root {
        --brand: #3366ff;
        --cycle-a: var(--cycle-b);
        --cycle-b: var(--cycle-a);
      }
      Panel.themed {
        --brand: #ff6633;
      }
      Button {
        background-color: var(--brand);
        color: var(--missing, var(--fallback-ink, #f0f4f8));
        border-color: var(--cycle-a, #99aabb);
        padding: token(--space);
      }
    `)
    expect(qss.diagnostics).toEqual([])
    const root = compileQuiTsxProjection(
      <Panel id="stage">
        <Button id="default-btn" width={80} height={30}>A</Button>
        <Panel id="sub" class="themed">
          <Button id="themed-btn" width={80} height={30}>B</Button>
        </Panel>
      </Panel>,
      { qss },
    ).root!
    expect(root.children![0].style).toMatchObject({
      backgroundColor: '#3366ff',
      color: '#f0f4f8',
      borderColor: '#99aabb',
      padding: { top: 12, right: 12, bottom: 12, left: 12 },
    })
    expect(root.children![1].children![0].style?.backgroundColor).toBe('#ff6633')
  })

  it('evaluates calc(), min(), max(), clamp(), and rem/em/vw/vh/vmin/vmax units', () => {
    const qss = analyzeQssSource(`
      :root { font-size: 16px; }
      Panel {
        width: 50vw;
        height: 50vh;
        padding: 1rem;
        box-sizing: border-box;
      }
      Box.fluid {
        font-size: 1.5em;
        width: calc(100% - 2rem);
        height: clamp(20px, 10vmin, 60px);
        padding: 0.5em;
        box-sizing: border-box;
      }
    `)
    expect(qss.diagnostics).toEqual([])
    const root = compileQuiTsxProjection(
      <Panel id="root"><Box id="fluid" class="fluid" /></Panel>,
      { qss, viewport: { width: 800, height: 400 } },
    ).root!
    // 50vw = 400, 50vh = 200, padding 1rem = 16 -> content width = 368
    expect(root.bounds).toEqual({ x: 0, y: 0, width: 400, height: 200 })
    const fluid = root.children![0]
    // calc(100% - 2rem) = 368 - 32 = 336; 10vmin = 40; fontSize = 1.5 * 16 = 24 -> 0.5em = 12
    expect(fluid.bounds).toEqual({ x: 16, y: 16, width: 336, height: 40 })
    expect(fluid.style?.padding).toEqual({ top: 12, right: 12, bottom: 12, left: 12 })
  })

  it('canonicalizes modern CSS Color 4 & 5 formats (named, space rgb, hsl, hwb, oklab, oklch, color-mix)', () => {
    const qss = analyzeQssSource(`
      Box.named { background-color: rebeccapurple; color: cornflowerblue; }
      Box.rgb4 { background-color: rgb(255 128 0 / 50%); }
      Box.hsl { background-color: hsl(120 100% 50%); border-color: hsla(240, 100%, 50%, 0.25); }
      Box.hwb { background-color: hwb(0 0% 0%); }
      Box.oklch { background-color: oklch(0.7 0.15 240); color: oklab(0.8 -0.1 0.1 / 80%); }
      Box.mix { background-color: color-mix(in srgb, #ff0000 50%, #0000ff); }
    `)
    expect(qss.diagnostics).toEqual([])
    expect(resolveNativeQssDeclarations(qss.rules[0].declarations).style).toEqual({
      backgroundColor: '#663399',
      color: '#6495ed',
    })
    expect(resolveNativeQssDeclarations(qss.rules[1].declarations).style.backgroundColor).toBe('rgba(255, 128, 0, 0.5)')
    expect(resolveNativeQssDeclarations(qss.rules[2].declarations).style).toEqual({
      backgroundColor: '#00ff00',
      borderColor: 'rgba(0, 0, 255, 0.25)',
    })
    expect(resolveNativeQssDeclarations(qss.rules[3].declarations).style.backgroundColor).toBe('#ff0000')
    const oklchStyle = resolveNativeQssDeclarations(qss.rules[4].declarations).style
    expect(oklchStyle.backgroundColor).toMatch(/^#[0-9a-f]{6}$/)
    expect(oklchStyle.color).toMatch(/^rgba\(\d+, \d+, \d+, 0\.8\)$/)
    expect(resolveNativeQssDeclarations(qss.rules[5].declarations).style.backgroundColor).toBe('#800080')
  })

  it('lays out complex CSS Grid templates with column/row spans and auto-placement', () => {
    const qss = analyzeQssSource(`
      Grid.dashboard {
        width: 320px;
        grid-template-columns: 80px 1fr 2fr;
        grid-auto-rows: 40px;
        gap: 10px;
      }
      Box.header { grid-column: 1 / -1; }
      Box.main { grid-column: span 2; }
    `)
    expect(qss.diagnostics).toEqual([])
    const root = compileQuiTsxProjection(
      <Grid id="dash" class="dashboard">
        <Box id="hdr" class="header" />
        <Box id="nav" />
        <Box id="main" class="main" />
      </Grid>,
      { qss },
    ).root!
    // 320 - 2*10 = 300; col0 = 80, remaining 220 split 1:2 -> col1 = 73.333..., col2 = 146.666...
    expect(root.children![0].bounds).toEqual({ x: 0, y: 0, width: 320, height: 40 })
    expect(root.children![1].bounds).toEqual({ x: 0, y: 50, width: 80, height: 40 })
    expect(root.children![2].bounds.x).toBe(90)
    expect(root.children![2].bounds.y).toBe(50)
    expect(root.children![2].bounds.width).toBeCloseTo(230, 5)
  })
})
