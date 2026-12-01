/** @jsxImportSource @quajs/quaui */
// One case per TSX feature with a dedicated Rust spelling. native/tests/rosetta.rs
// builds each case with the Rust builder and must resolve the identical surface,
// so the two case lists read as a TSX ↔ Rust mapping table. Every case has a
// fixed size, so layout is not involved.
import {
  action,
  Backdrop,
  Box,
  Divider,
  Image,
  Layer,
  RichText,
  SafeArea,
  Select,
  Slider,
  Spacer,
  Stack,
  Switch,
  Text,
  type UiStyle,
} from '../../src/jsx/index.js'
import { compileQuiTsxProjection } from '../../src/compiler/runtime.js'

const size = { width: 40, height: 20 } as const
const box = (style: UiStyle) => <Box style={{ ...size, ...style }} />
const text = (style: UiStyle) => <Text style={{ ...size, ...style }}>Hi</Text>

export const trees = {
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
  standaloneRotate: box({ rotate: '30deg', ':hover': { rotate: '0deg' } }),
  hoverRotate: box({ ':hover': { transform: 'rotate(10deg)' } }),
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

  // Kinds
  stack: <Stack style={size} />,
  layer: <Layer style={size} />,
  safeArea: <SafeArea style={size} />,
  spacer: <Spacer style={size} />,
  divider: <Divider style={{ ...size, backgroundColor: '#cccccc' }} />,
  backdrop: <Backdrop onDismiss="close" style={size} />,
  richText: <RichText style={size}>Rich</RichText>,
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
}

export const compiled = Object.fromEntries(
  Object.entries(trees).map(([name, tree]) => [name, compileQuiTsxProjection(tree)]),
)
