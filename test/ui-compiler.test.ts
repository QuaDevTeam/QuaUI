import { describe, expect, it } from 'vitest'
import {
  analyzeNativeUiDocument,
  analyzeQssSource,
  formatNativeUiDocument,
  getNativeUiCompletions,
  getNativeUiHover,
  nativeWgpuQssFeatureNames,
  nativeWgpuQuiComponentNames,
} from '../src/compiler/index'

const EXPECTED_NATIVE_WGPU_QUI_COMPONENTS = [
  'Audio',
  'Backdrop',
  'Box',
  'Button',
  'Canvas',
  'Checkbox',
  'Column',
  'Divider',
  'Embed',
  'Fragment',
  'Grid',
  'Image',
  'Label',
  'Layer',
  'Panel',
  'Progress',
  'Radio',
  'RichText',
  'Row',
  'SafeArea',
  'Scroll',
  'Spacer',
  'Span',
  'Stack',
  'Table',
  'TableCell',
  'TableRow',
  'Text',
  'TextArea',
  'TextField',
  'Video',
]

const EXPECTED_NATIVE_WGPU_QSS_FEATURES = [
  'align-content',
  'align-items',
  'align-self',
  'animation',
  'animation-delay',
  'animation-direction',
  'animation-duration',
  'animation-fill-mode',
  'animation-iteration-count',
  'animation-name',
  'animation-play-state',
  'animation-timing-function',
  'aspect-ratio',
  'backdrop-filter',
  'background',
  'background-color',
  'background-image',
  'background-position',
  'background-repeat',
  'background-size',
  'border',
  'border-bottom',
  'border-bottom-color',
  'border-bottom-left-radius',
  'border-bottom-right-radius',
  'border-bottom-width',
  'border-color',
  'border-image',
  'border-image-repeat',
  'border-image-slice',
  'border-image-source',
  'border-image-width',
  'border-left',
  'border-left-color',
  'border-left-width',
  'border-radius',
  'border-right',
  'border-right-color',
  'border-right-width',
  'border-style',
  'border-top',
  'border-top-color',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-top-width',
  'border-width',
  'bottom',
  'box-shadow',
  'box-sizing',
  'color',
  'column-gap',
  'cursor',
  'display',
  'filter',
  'flex',
  'flex-basis',
  'flex-direction',
  'flex-grow',
  'flex-shrink',
  'flex-wrap',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'gap',
  'grid-auto-columns',
  'grid-auto-flow',
  'grid-auto-rows',
  'grid-column',
  'grid-column-end',
  'grid-column-start',
  'grid-row',
  'grid-row-end',
  'grid-row-start',
  'grid-template-columns',
  'grid-template-rows',
  'height',
  'inset',
  'justify-content',
  'justify-items',
  'justify-self',
  'left',
  'letter-spacing',
  'line-height',
  'margin',
  'margin-bottom',
  'margin-left',
  'margin-right',
  'margin-top',
  'max-height',
  'max-width',
  'min-height',
  'min-width',
  'object-fit',
  'object-position',
  'opacity',
  'overflow',
  'padding',
  'padding-bottom',
  'padding-left',
  'padding-right',
  'padding-top',
  'place-content',
  'place-items',
  'place-self',
  'pointer-events',
  'position',
  'right',
  'rotate',
  'row-gap',
  'scale',
  'scroll-padding',
  'scroll-padding-bottom',
  'scroll-padding-left',
  'scroll-padding-right',
  'scroll-padding-top',
  'text-align',
  'text-decoration',
  'text-overflow',
  'text-shadow',
  'text-transform',
  'top',
  'transform',
  'transform-origin',
  'transition',
  'transition-delay',
  'transition-duration',
  'transition-property',
  'transition-timing-function',
  'translate',
  'visibility',
  'white-space',
  'width',
  'z-index',
]

function sorted(values: readonly string[]): string[] {
  return [...values].sort()
}

describe('@quajs/quaui/compiler', () => {
  it('exposes native-wgpu QUI and QSS capability feature lists', () => {
    expect(sorted(nativeWgpuQuiComponentNames())).toEqual(EXPECTED_NATIVE_WGPU_QUI_COMPONENTS)
    expect(sorted(nativeWgpuQssFeatureNames())).toEqual(EXPECTED_NATIVE_WGPU_QSS_FEATURES)
    expect(nativeWgpuQuiComponentNames()).not.toEqual(expect.arrayContaining(['Dialog', 'Drawer']))
    expect(nativeWgpuQssFeatureNames()).not.toEqual(expect.arrayContaining([
      'clip-path',
      'text-wrap',
    ]))
  })

  it('rejects browser-only QSS selectors and values', () => {
    const document = analyzeQssSource(`
Button:nth-child(2) {
  background-image: url("https://example.test/panel.png");
}
`)

    expect(document.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'QSS_UNSUPPORTED_SELECTOR' }),
      expect.objectContaining({ code: 'QSS_UNSUPPORTED_VALUE' }),
    ]))
  })

  it('detects document kind by language id or file path', () => {
    expect(analyzeNativeUiDocument('Button { color: #fff; }', { languageId: 'qua-style' }).kind).toBe('qss')
    expect(analyzeNativeUiDocument('Button { color: #fff; }', { filePath: 'menu.qss' }).kind).toBe('qss')
  })

  it('formats native UI documents idempotently enough for LSP formatting', () => {
    const formattedQui = formatNativeUiDocument('Stack{color:#fff;}', {
      filePath: 'menu.qss',
      format: { insertFinalNewline: true },
    })
    const formattedQss = formatNativeUiDocument('Button{color:#fff;}', {
      filePath: 'menu.qss',
      format: { insertFinalNewline: true },
    })

    expect(formattedQui).toContain('Stack {')
    expect(formattedQui.endsWith('\n')).toBe(true)
    expect(formattedQss).toBe('Button {\n  color: #fff;\n}\n')
  })

  it('returns completions and hover metadata from the shared registry', () => {
    // QSS property completions inside a rule block
    const src = 'Button { '
    const completions = getNativeUiCompletions(src, src.length, { filePath: 'menu.qss' })
    const hover = getNativeUiHover('Button {}', 1, { filePath: 'menu.qss' })

    // 'color' is a p0 property that must always appear in Button rule completions
    expect(completions.some(item => item.label === 'color')).toBe(true)
    expect(hover?.contents).toContain('Button')
  })

  it('returns QSS value completions and hovers from property metadata', () => {
    const backgroundSize = 'Panel { background-size:  }'
    const backgroundImage = 'Panel { background-image:  }'
    const backgroundPosition = 'Panel { background-position:  }'
    const boxSizing = 'Panel { box-sizing:  }'
    const gap = 'Row { gap:  }'
    const alignItems = 'Row { align-items:  }'
    const justifyContent = 'Row { justify-content:  }'
    const margin = 'Button { margin:  }'
    const objectFit = 'Image { object-fit:  }'
    const objectPosition = 'Image { object-position:  }'
    const pointerEvents = 'Button { pointer-events:  }'
    const position = 'Button { position:  }'
    const textAlign = 'Text { text-align:  }'
    const textOverflow = 'Text { text-overflow:  }'
    const textTransform = 'Text { text-transform:  }'
    const hoverSource = 'Panel { background-size: contain; }'

    expect(getNativeUiCompletions(backgroundSize, backgroundSize.indexOf(' }'), { filePath: 'menu.qss' }).map(item => item.label))
      .toEqual(expect.arrayContaining(['cover', 'contain', 'fill', 'none', 'scale-down']))
    expect(getNativeUiCompletions(backgroundImage, backgroundImage.indexOf(' }'), { filePath: 'menu.qss' }))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({
          label: 'asset("...")',
          insertText: 'asset("$1")',
          kind: 'value',
        }),
      ]))
    expect(getNativeUiCompletions(backgroundPosition, backgroundPosition.indexOf(' }'), { filePath: 'menu.qss' }).map(item => item.label))
      .toEqual(expect.arrayContaining(['left top', 'center', 'right bottom', '50% 50%']))
    expect(getNativeUiCompletions(boxSizing, boxSizing.indexOf(' }'), { filePath: 'menu.qss' }).map(item => item.label))
      .toEqual(expect.arrayContaining(['border-box', 'content-box']))
    expect(getNativeUiCompletions(gap, gap.indexOf(' }'), { filePath: 'menu.qss' }).map(item => item.label))
      .toEqual(expect.arrayContaining(['8px', '12px', '16px']))
    expect(getNativeUiCompletions(alignItems, alignItems.indexOf(' }'), { filePath: 'menu.qss' }).map(item => item.label))
      .toEqual(expect.arrayContaining(['flex-start', 'center', 'flex-end']))
    expect(getNativeUiCompletions(justifyContent, justifyContent.indexOf(' }'), { filePath: 'menu.qss' }).map(item => item.label))
      .toEqual(expect.arrayContaining(['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly']))
    expect(getNativeUiCompletions(margin, margin.indexOf(' }'), { filePath: 'menu.qss' }).map(item => item.label))
      .toEqual(expect.arrayContaining(['8px', '12px', '16px']))
    expect(getNativeUiCompletions(objectFit, objectFit.indexOf(' }'), { filePath: 'menu.qss' }).map(item => item.label))
      .toEqual(expect.arrayContaining(['cover', 'contain', 'scale-down']))
    expect(getNativeUiCompletions(objectPosition, objectPosition.indexOf(' }'), { filePath: 'menu.qss' }).map(item => item.label))
      .toEqual(expect.arrayContaining(['left top', 'center', 'right bottom', '50% 50%']))
    expect(getNativeUiCompletions(pointerEvents, pointerEvents.indexOf(' }'), { filePath: 'menu.qss' }).map(item => item.label))
      .toEqual(expect.arrayContaining(['auto', 'none']))
    expect(getNativeUiCompletions(position, position.indexOf(' }'), { filePath: 'menu.qss' }).map(item => item.label))
      .toEqual(expect.arrayContaining(['relative', 'absolute']))
    expect(getNativeUiCompletions(textAlign, textAlign.indexOf(' }'), { filePath: 'menu.qss' }).map(item => item.label))
      .toEqual(expect.arrayContaining(['left', 'center', 'right', 'justify']))
    expect(getNativeUiCompletions(textOverflow, textOverflow.indexOf(' }'), { filePath: 'menu.qss' }).map(item => item.label))
      .toEqual(expect.arrayContaining(['clip', 'ellipsis']))
    expect(getNativeUiCompletions(textTransform, textTransform.indexOf(' }'), { filePath: 'menu.qss' }).map(item => item.label))
      .toEqual(expect.arrayContaining(['none', 'uppercase', 'lowercase', 'capitalize']))

    const hover = getNativeUiHover(hoverSource, hoverSource.indexOf('contain') + 2, { filePath: 'menu.qss' })
    expect(hover?.contents).toContain('contain')
    expect(hover?.contents).toContain('background-size')
    expect(hover?.contents).toContain('Native wgpu: supported')
  })
})
