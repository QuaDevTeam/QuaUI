/** @jsxImportSource @quajs/quaui */
// One case per TSX feature with a dedicated Rust spelling. native/tests/rosetta.rs
// builds each case with the Rust builder and must resolve the identical surface,
// so the two case lists read as a TSX ↔ Rust mapping table. Every case has a
// fixed size, so layout is not involved.
import {
  action,
  Backdrop,
  Box,
  Button,
  Canvas,
  canvasConicGradient,
  canvasLinearGradient,
  canvasRadialGradient,
  Column,
  Divider,
  Grid,
  Image,
  Label,
  Layer,
  Panel,
  Row,
  Scroll,
  RichText,
  SafeArea,
  Select,
  Slider,
  Spacer,
  Span,
  Stack,
  Switch,
  Text,
  TextField,
  VirtualList,
  type UiStyle,
} from '../../src/jsx/index.js'
import { compileQuiTsxProjection } from '../../src/compiler/runtime.js'

const size = { width: 40, height: 20 } as const
const box = (style: UiStyle) => <Box style={{ ...size, ...style }} />
const text = (style: UiStyle) => <Text style={{ ...size, ...style }}>Hi</Text>

export const trees = {
  // Shared activation, content slots and controlled selection
  clickableRow: <Row {...size} onClick="open"><Panel {...size} /></Row>,
  disabledColumn: <Column {...size} onClick="ignored" disabled />,
  clickableGrid: <Grid {...size} onClick="grid" />,
  clickableStack: <Stack {...size} onClick="stack" />,
  clickableLayer: <Layer {...size} onClick="layer" />,
  clickableArea: <SafeArea {...size} onClick="area" />,
  clickableScroll: <Scroll {...size} onClick="scroll" />,
  clickableText: <Text {...size} onClick="text">Title</Text>,
  clickableRich: <RichText {...size} onClick="rich">Title</RichText>,
  clickableImage: <Image {...size} src="icon.png" onClick="image" />,
  clickableDivider: <Divider {...size} onClick="split" />,
  spanButton: <Button {...size} onClick="save"><Span style={{ fontStyle: 'italic' }}>OK</Span></Button>,
  numericButton: <Button {...size}>{12}</Button>,
  customButton: <Button {...size} onClick="save"><Row {...size}><Panel {...size} /></Row></Button>,
  customLabel: <Label {...size} for="flag"><Panel {...size} /></Label>,
  nestedTarget: <Row {...size} onClick="outer"><Panel {...size} onClick="inner" /></Row>,
  sharedSelect: <Select {...size} selectedIndex={1} options={['A', 'B']} onChange={action('pick', { field: 'size' })} />,
  sharedSwitch: <Switch {...size} selectedIndex={0} options={['Off', 'On']} onChange="toggle"><Panel {...size} /></Switch>,
  sharedSlider: <Slider {...size} selectedIndex={0} options={['A', 'B']} onChange="step"><Panel {...size} /></Slider>,
  customRange: <Slider {...size} value={3} onChange="slide"><Panel {...size} /></Slider>,
  virtualLabels: <VirtualList id="labels" {...size} itemHeight={20} itemCount={2} scrollY={0} onScroll="move" renderItem={i => `item${i}`} />,
  // Borders
  borderTopColor: box({ borderTopColor: '#ff0000' }),
  borderRightColor: box({ borderRightColor: '#00ff00' }),
  borderBottomColor: box({ borderBottomColor: '#0000ff' }),
  borderLeftColor: box({ borderLeftColor: '#ffffff' }),
  borderSolid: box({ borderStyle: 'solid' }),
  pointerEventsNone: <Box style={{ ...size, pointerEvents: 'none' }} onClick="ignored" onPointerDown="ignored" />,
  hoverBackgroundImage: box({ backgroundImage: 'asset("ui/idle.png")', ':hover': { backgroundImage: 'asset("ui/hover.png")' } }),
  cornerRadii: box({
    borderTopLeftRadius: 1, borderTopRightRadius: 2, borderBottomRightRadius: 3, borderBottomLeftRadius: 4,
    ':hover': { borderTopLeftRadius: 5 },
  }),
  borderNone: box({ borderWidth: 4, borderStyle: 'none' }),
  borderImage: box({
    borderImageSource: 'asset("ui/frame.png")',
    borderImageSlice: '4 4 4 4 fill',
    borderImageWidth: '2',
    borderImageRepeat: 'repeat',
  }),

  // Shadows
  boxShadowSpread: box({ boxShadow: '1px 2px 3px 4px #000000' }),
  boxShadowInset: box({ boxShadow: 'inset 1px 2px 3px -4px #000000' }),
  textShadow: text({ textShadow: '1px 2px 3px #000000' }),
  textShadowNoBlur: text({ textShadow: '1px 2px #000000' }),

  // Text
  textJustify: text({ textAlign: 'justify' }),
  notItalic: text({ fontStyle: 'normal' }),
  noUnderline: text({ textDecoration: 'none' }),
  lowercase: text({ textTransform: 'lowercase' }),
  capitalize: text({ textTransform: 'capitalize' }),
  normalCase: text({ textTransform: 'none' }),
  whitespaceNormal: text({ whiteSpace: 'normal' }),
  whitespacePre: text({ whiteSpace: 'pre' }),
  whitespacePreWrap: text({ whiteSpace: 'pre-wrap' }),
  whitespacePreLine: text({ whiteSpace: 'pre-line' }),
  textEllipsis: text({ textOverflow: 'ellipsis' }),
  textClip: text({ textOverflow: 'clip' }),

  // Filters
  blur: box({ filter: 'blur(4px)' }),
  brightness: box({ filter: 'brightness(1.5)' }),
  saturate: box({ filter: 'saturate(50%)' }),
  contrast: box({ filter: 'contrast(2)' }),
  grayscale: box({ filter: 'grayscale(1)' }),
  sepia: box({ filter: 'sepia(0.25)' }),
  hueRotate: box({ filter: 'hue-rotate(90deg)' }),
  invert: box({ filter: 'invert(0.5)' }),
  filterChain: box({ filter: 'blur(2px) brightness(0.5) saturate(2) contrast(1.25) grayscale(0.5) sepia(1) hue-rotate(450deg) invert(1)' }),
  filterRepeats: box({ filter: 'grayscale(1) brightness(2) grayscale(0.5)' }),
  filterNone: box({ filter: 'none' }),
  backdropBlur: box({ backdropFilter: 'blur(8px)' }),
  backdropNone: box({ backdropFilter: 'none' }),

  // Images
  lazyImage: <Image src="media/picture.png" loading="lazy" style={size} />,
  eagerImage: <img src="media/picture.png" loading="eager" style={size} />,
  bgImage: box({ backgroundImage: 'asset("ui/panel.png")' }),
  bgImageTyped: box({ backgroundImage: 'asset("ui/panel.png", "ui")' }),
  bgGradient: box({ backgroundImage: 'linear-gradient(90deg, #000000, #ffffff 25%, #ff0000)' }),
  bgSize: box({ backgroundSize: 'contain' }),
  bgPosition: box({ backgroundPosition: '25% 75%' }),
  bgPositionKeywords: box({ backgroundPosition: 'right bottom' }),
  objectFit: <Image src="media/picture.png" style={{ ...size, objectFit: 'cover' }} />,
  objectPosition: <Image src="media/picture.png" style={{ ...size, objectPosition: 'left top' }} />,

  // Transforms
  rotate: box({ transform: 'rotate(45deg)' }),
  scale: box({ scale: 1.5, padding: 2 }),
  scaleAxes: box({ transform: 'scale(2, 0.5)', transformOrigin: 'left top' }),
  scaleToNothing: box({ scale: 0 }),
  hoverUndoesTransforms: box({ transform: 'scale(2) rotate(20deg)', ':hover': { transform: 'none' }, ':active': { scale: 3 } }),
  rotateAboutCorner: box({ rotate: '30deg', transformOrigin: 'right bottom', ':hover': { transformOrigin: 'center' } }),
  standaloneRotate: box({ rotate: '30deg', ':hover': { rotate: '0deg' } }),
  hoverRotate: box({ ':hover': { transform: 'rotate(10deg)' } }),
  activeKeepsHover: box({ opacity: 0.9, ':hover': { opacity: 0.5, translate: '2px 0' }, ':active': { backgroundColor: '#112233' } }),
  focusVisibleKeepsFocus: box({ ':focus': { borderRadius: 3 }, ':focus-visible': { backgroundColor: '#112233' } }),
  bgRepeat: box({ backgroundRepeat: 'repeat' }),
  borderShorthand: box({ boxSizing: 'border-box', border: '2px solid #334455' }),
  negativeLetterSpacing: text({ letterSpacing: -1 }),
  transitionRotate: box({ transition: 'rotate 200ms ease' }),

  // Interactive states repaint every paint property
  hoverPaint: text({
    ':hover': {
      fontFamily: 'Nunito, Arial',
      lineHeight: 18,
      textAlign: 'center',
      textTransform: 'uppercase',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    },
  }),
  activeImagePaint: box({
    ':active': {
      filter: 'grayscale(1) blur(1px)',
      backdropFilter: 'blur(2px)',
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      objectFit: 'contain',
      objectPosition: '100% 0%',
    },
  }),

  // Element metadata
  role: <Box role="heading" style={size} />,
  transition: box({ transition: 'opacity 200ms ease-out' }),
  transitionList: box({ transition: 'background-color 160ms ease, transform 220ms cubic-bezier(0.19, 1, 0.22, 1) 50ms' }),
  transitionAll: box({ transition: 'all 0.5s linear' }),
  transitionSteps: box({
    transition: 'letter-spacing 200ms steps(4, start) -50ms, backdrop-filter 10s step-end, background-position 1s steps(3, jump-both), border-radius 1s, '
      + 'object-position 1s, text-shadow 1s, transform-origin 1s',
  }),
  transitionAllButOne: box({ transition: 'all 0.5s linear, opacity 0s' }),

  // Animations
  animation: box({ '@keyframes fade': { from: { opacity: 0 }, to: { opacity: 1 } }, 'animation': 'fade 200ms ease-out' }),
  animationTiming: box({ '@keyframes spin': { to: { rotate: '360deg' } }, 'animation': 'spin 1.5s steps(8, jump-none) -250ms infinite alternate-reverse both paused' }),
  animationList: box({
    '@keyframes pulse': { '50%': { scale: 1.5, backgroundColor: '#ff0000', animationTimingFunction: 'ease-in' } },
    '@keyframes slide': { 'from': { translate: '-20px 50%' }, '100%': { translate: '0 0' } },
    'animation': 'pulse 1s 2.5 reverse, slide 300ms linear 100ms backwards, pulse 1s 3s alternate forwards',
  }),
  keyframePaint: text({
    'borderRadius': 4,
    '@keyframes paint': {
      from: {
        color: '#112233', borderColor: '#445566', borderLeftColor: '#778899', borderRadius: 8, borderTopLeftRadius: 2, boxShadow: '1px 2px 3px 4px #000000',
        textShadow: '1px 2px 3px #ffffff', filter: 'blur(4px) sepia(1)', backdropFilter: 'blur(8px)', letterSpacing: 2, backgroundPosition: '25% 75%', objectPosition: '100% 0%',
      },
      to: { filter: 'none', backdropFilter: 'blur(0)', letterSpacing: 0 },
    },
    'animation': 'paint 1s',
  }),
  keyframeTransforms: box({
    'transform': 'translate(10px, 50%) rotate(90deg) scale(2)', 'transformOrigin': 'left top',
    '@keyframes move': {
      'from': { transform: 'none', transformOrigin: 'center' }, '25%': { rotate: '90deg' }, '50%': { scale: 3 }, '75%': { translate: '8px 0' },
      'to': { transform: 'rotate(90deg) translate(100%, 4px) scale(1, 2)' },
    },
    'animation': 'move 1s',
  }),
  hoverPausesAnimation: box({ '@keyframes spin': { to: { rotate: '360deg' } }, 'animation': 'spin 1s linear infinite', ':hover': { animationPlayState: 'paused' }, ':focus': { opacity: 0.5 } }),
  stateAnimations: box({
    'translate': '4px 0', '@keyframes lift': { to: { translate: '0 -4px' } }, '@keyframes glow': { to: { backgroundColor: '#ffffff' } }, 'animation': 'glow 1s',
    ':hover': { translate: '8px 25%', animation: 'lift 1s, glow 1s' }, ':active': { opacity: 0.5 }, ':focus': { animation: 'none' }, ':focus-visible': { animation: 'lift 2s' },
  }),

  // Kinds
  stack: <Stack style={size} />,
  layer: <Layer style={size} />,
  safeArea: <SafeArea style={size} />,
  spacer: <Spacer style={size} />,
  divider: <Divider style={{ ...size, backgroundColor: '#cccccc' }} />,
  backdrop: <Backdrop onDismiss="close" style={size} />,
  disabledBackdrop: <Backdrop disabled onDismiss="close" style={size} />,
  richText: <RichText style={size}>Rich</RichText>,
  passwordVisible: <TextField type="password" value="é🔐字" passwordVisible placeholder="PIN" onChange="edit" onSubmit="confirm" style={size} />,
  passwordHidden: <TextField type="password" value="é🔐字" passwordVisible={false} style={size} />,
  passwordIgnored: <TextField type="number" value="1" passwordVisible step={2} style={size} />,
  slider: (
    <Slider
      id="volume"
      selectedIndex={1}
      options={[{ label: 'Low', intent: 'volume-low' }, { label: 'High', intent: action('volume', { level: 2 }) }]}
      style={size}
    />
  ),
  sliderParts: (
    <Slider
      id="brightness"
      selectedIndex={0}
      options={[{ label: 'Dim', intent: 'dim' }]}
      parts={{ progress: 'fill', thumb: 'knob', thumbHalo: 'halo', value: 'readout' }}
      style={size}
    />
  ),
  switch: (
    <Switch
      id="music"
      selectedIndex={0}
      options={[{ label: 'Off', intent: 'music-off' }, { label: 'On', intent: 'music-on' }]}
      parts={{ track: 'rail' }}
      style={size}
    />
  ),
  select: (
    <Select
      id="quality"
      selectedIndex={2}
      options={[{ label: 'Low', intent: 'low' }, { label: 'Medium', intent: 'medium' }, { label: 'High', intent: 'high' }]}
      parts={{ chevron: 'arrow' }}
      style={size}
    />
  ),
  disabledSelect: (
    <Select
      id="locked"
      disabled
      selectedIndex={0}
      options={[{ label: 'Only', intent: 'only' }]}
      style={{ ...size, ':hover': { backgroundColor: '#eeeeee' } }}
    />
  ),
  styledSelect: (
    <Select id="status" selectedIndex={1} options={[{ label: 'Any', intent: 'any' }, { label: 'Work in progress', intent: 'open' }]}
      parts={{ value: 'status-text' }}
      style={{ width: 120, height: 32, boxSizing: 'border-box', padding: 4, fontSize: 14, fontWeight: 600, color: '#345678' }} />
  ),
  customSelect: (
    <Select id="custom" selectedIndex={0} options={[{ label: 'Only', intent: 'only' }]} style={size}>
      <Text id="select-value" style={size}>Custom</Text>
    </Select>
  ),

  // Mixed text
  spans: (
    <Text style={{ ...size, color: '#111111' }}>
      Saved <Span style={{ fontWeight: 700, color: '#ff0000', backgroundColor: '#eeeeee' }}>3 files</Span>
      {' to '}
      <Span onClick="open" style={{ textDecoration: 'underline', color: '#0000ff', ':hover': { color: '#00ff00' }, ':active': { backgroundColor: '#dddddd' } }}>Desktop</Span>
      <Span>.</Span>
    </Text>
  ),
  spanIdentity: (
    <Text style={size}>
      <Span key="a" onClick={action('open', { tab: 1 })} role="button" ariaLabel="First">A</Span>
      <Span id="named">B</Span>
      <Span onClick="off" disabled style={{ ':hover': { color: '#00ff00' } }}>C</Span>
      <Span onClick="through" style={{ pointerEvents: 'none' }}>D</Span>
      <Span onClick="unnamed">E</Span>
    </Text>
  ),
  spansOfDisabledText: <RichText disabled style={size}>Ask <Span onClick="help">for help</Span></RichText>,
  buttonSpan: <Button style={size}>Buy <Span style={{ fontStyle: 'italic' }}>now</Span></Button>,
  plainSpans: <Text style={size}>Hello <Span>{'Ada'}</Span>, {3} new{''}</Text>,

  // Canvas & LayerShader data
  canvasChart: (
    <Canvas
      id="chart"
      viewBox={{ x: 0, y: 0, width: 100, height: 50 }}
      revision={2}
      style={{ width: 200, height: 100, padding: 4 }}
      draw={(c) => {
        c.rect(4, 10, 20, 30, {
          radius: 3,
          fill: canvasLinearGradient(4, 10, 4, 40, [{ color: '#38bdf8', position: 0 }, { color: '#0284c7', position: 1 }]),
          stroke: { paint: '#0f172a', width: 1.5, join: 'round' },
        }).hit('bar-0')
        c.circle(40, 20, 6, {
          fill: canvasRadialGradient(40, 20, 1, 40, 20, 6, [{ color: '#ffffff', position: 0 }, { color: '#f43f5e', position: 1 }]),
        }).hit('dot-0')
        c.ellipse(55, 20, 8, 4, { rotationDeg: 15, stroke: { paint: '#10b981', width: 1 } })
        c.line(0, 45, 100, 45, { paint: '#94a3b8', width: 1, dash: [4, 2], dashOffset: 1, cap: 'round' })
        c.polyline([[10, 35], [30, 18], [60, 25]], { paint: '#f59e0b', width: 2, cap: 'round', join: 'round' }).hit('trend')
        c.polygon([[65, 40], [75, 15], [85, 40]], { fill: '#a855f7' })
        c.arc(82, 22, 12, -90, 90, {
          innerRadius: 5,
          fill: canvasConicGradient(82, 22, -90, [{ color: '#22c55e', position: 0 }, { color: '#16a34a', position: 1 }]),
        }).hit('slice-a')
        c.save()
        c.opacity(0.75)
        c.translate(2, 1)
        c.clipRect(0, 0, 96, 48, 2)
        c.path((p) => {
          p.moveTo(5, 40).quadTo(20, 5, 35, 35).cubicTo(45, 45, 55, 10, 70, 20).arc(70, 20, 4, 0, 180).close()
        }, { fill: '#0ea5e9', fillRule: 'evenodd' }).hit('area')
        c.text(50, 48, 'Q1', { color: '#e2e8f0', fontSize: 10, fontFamily: ['Inter', 'sans-serif'], fontWeight: 600, align: 'center', baseline: 'bottom' })
        c.restore()
      }}
    />
  ),
  shaderData: (
    <Box
      id="scope"
      style={size}
      shaders={[{
        wgsl: 'fn effect(uv: vec2<f32>) -> vec4<f32> { let v = sampleData(uv.x); return vec4(v, v, v, 1.0); }',
        progress: 0.25,
        params: [1, 2, 3, 4],
        data: [0.25, 0.5, 0.75, 1.0],
      }]}
    />
  ),
}

export const compiled = Object.fromEntries(
  Object.entries(trees).map(([name, tree]) => [name, compileQuiTsxProjection(tree)]),
)
