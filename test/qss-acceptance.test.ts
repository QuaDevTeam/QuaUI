import type { NativeQssResolvedNodeStyle } from '../src/compiler/index'
import { describe, expect, it } from 'vitest'
import {
  analyzeQssSource,
  nativeQssProperties,
  resolveNativeQssDeclarations,
} from '../src/compiler/index'

interface QssAcceptanceCase {
  expected: NativeQssResolvedNodeStyle
  invalidDeclaration: string
  validDeclarations: readonly string[]
}

const qssAcceptanceCases: Record<string, QssAcceptanceCase> = {
  'align-content': {
    validDeclarations: ['align-content: space-between'],
    invalidDeclaration: 'align-content: baseline',
    expected: { layout: { alignContent: 'space-between' }, style: {} },
  },
  'align-items': {
    validDeclarations: ['align-items: flex-end'],
    invalidDeclaration: 'align-items: baseline',
    expected: { layout: { alignItems: 'flex-end' }, style: {} },
  },
  'align-self': {
    validDeclarations: ['align-self: center'],
    invalidDeclaration: 'align-self: baseline',
    expected: { layout: { alignSelf: 'center' }, style: {} },
  },
  'animation': {
    validDeclarations: ['animation: 200ms ease-in 1 pulse, infinite alternate-reverse both paused spin 1.5s steps(4, jump-start) -50ms, none'],
    invalidDeclaration: 'animation: spin 1s 2s 3s',
    expected: {
      style: {},
      animationTimings: [
        { name: 'pulse', durationMs: 200, easing: 'ease-in' },
        { name: 'spin', durationMs: 1500, easing: 'steps(4, start)', delayMs: -50, iterations: 'infinite', direction: 'alternate-reverse', fill: 'both', paused: true },
      ],
    },
  },
  'animation-name': {
    validDeclarations: ['animation-name: a, b', 'animation-duration: 1s'],
    invalidDeclaration: 'animation-name: 1a',
    expected: { style: {}, animationTimings: [{ name: 'a', durationMs: 1000, easing: 'ease' }, { name: 'b', durationMs: 1000, easing: 'ease' }] },
  },
  'animation-duration': {
    validDeclarations: ['animation-name: a, b, c', 'animation-duration: 90s, 20ms'],
    invalidDeclaration: 'animation-duration: -1s',
    expected: {
      style: {},
      animationTimings: [{ name: 'a', durationMs: 90000, easing: 'ease' }, { name: 'b', durationMs: 20, easing: 'ease' }, { name: 'c', durationMs: 90000, easing: 'ease' }],
    },
  },
  'animation-timing-function': {
    validDeclarations: ['animation: a 1s', 'animation-timing-function: step-end'],
    invalidDeclaration: 'animation-timing-function: steps(1, jump-none)',
    expected: { style: {}, animationTimings: [{ name: 'a', durationMs: 1000, easing: 'steps(1)' }] },
  },
  'animation-delay': {
    validDeclarations: ['animation: a 1s', 'animation-delay: -250ms'],
    invalidDeclaration: 'animation-delay: 1',
    expected: { style: {}, animationTimings: [{ name: 'a', durationMs: 1000, easing: 'ease', delayMs: -250 }] },
  },
  'animation-iteration-count': {
    validDeclarations: ['animation: a 1s', 'animation-iteration-count: 2.5'],
    invalidDeclaration: 'animation-iteration-count: -1',
    expected: { style: {}, animationTimings: [{ name: 'a', durationMs: 1000, easing: 'ease', iterations: 2.5 }] },
  },
  'animation-direction': {
    validDeclarations: ['animation: a 1s reverse', 'animation-direction: alternate'],
    invalidDeclaration: 'animation-direction: backwards',
    expected: { style: {}, animationTimings: [{ name: 'a', durationMs: 1000, easing: 'ease', direction: 'alternate' }] },
  },
  'animation-fill-mode': {
    validDeclarations: ['animation: a 1s', 'animation-fill-mode: forwards'],
    invalidDeclaration: 'animation-fill-mode: reverse',
    expected: { style: {}, animationTimings: [{ name: 'a', durationMs: 1000, easing: 'ease', fill: 'forwards' }] },
  },
  'animation-play-state': {
    validDeclarations: ['animation-play-state: paused', 'animation-name: a'],
    invalidDeclaration: 'animation-play-state: stopped',
    expected: { style: {}, animationTimings: [{ name: 'a', durationMs: 0, easing: 'ease', paused: true }] },
  },
  'aspect-ratio': {
    validDeclarations: ['aspect-ratio: 16 / 9'],
    invalidDeclaration: 'aspect-ratio: 16 / 0',
    expected: { layout: { aspectRatio: 16 / 9 }, style: {} },
  },
  'background': {
    validDeclarations: ['background: #10141f'],
    invalidDeclaration: 'background: bogus-token',
    expected: { style: { backgroundColor: '#10141f' } },
  },
  'background-repeat': {
    validDeclarations: ['background-repeat: repeat-x'],
    invalidDeclaration: 'background-repeat: round',
    expected: { style: { backgroundRepeat: 'repeat-x' } },
  },
  'border': {
    validDeclarations: ['border: 2px solid #5ac8fa'],
    invalidDeclaration: 'border: 2px dotted #5ac8fa',
    expected: { style: { borderColor: '#5ac8fa', borderStyle: 'solid', borderWidth: 2 } },
  },
  'border-top': {
    validDeclarations: ['border-top: 1px solid #5ac8fa'],
    invalidDeclaration: 'border-top: 1px groove #5ac8fa',
    expected: { style: { borderStyle: 'solid', borderTopColor: '#5ac8fa', borderTopWidth: 1, borderWidth: 0 } },
  },
  'border-right': {
    validDeclarations: ['border-right: 1px solid #5ac8fa'],
    invalidDeclaration: 'border-right: 1px groove #5ac8fa',
    expected: { style: { borderRightColor: '#5ac8fa', borderRightWidth: 1, borderStyle: 'solid', borderWidth: 0 } },
  },
  'border-bottom': {
    validDeclarations: ['border-bottom: 2px dashed #5ac8fa'],
    invalidDeclaration: 'border-bottom: 2px ridge #5ac8fa',
    expected: { style: { borderBottomColor: '#5ac8fa', borderBottomWidth: 2, borderStyle: 'dashed', borderWidth: 0 } },
  },
  'border-left': {
    validDeclarations: ['border-left: 1px solid #5ac8fa'],
    invalidDeclaration: 'border-left: 1px groove #5ac8fa',
    expected: { style: { borderLeftColor: '#5ac8fa', borderLeftWidth: 1, borderStyle: 'solid', borderWidth: 0 } },
  },
  'border-image': {
    validDeclarations: ['border-image: none', 'border-image: asset("ui/panel.png") 8 fill / 12px repeat'],
    invalidDeclaration: 'border-image: panel.png 8',
    expected: {
      style: {
        borderImage: {
          fill: true,
          repeat: 'repeat',
          slice: { top: 8, right: 8, bottom: 8, left: 8 },
          source: { assetName: 'ui/panel.png', assetType: 'images' },
          width: { top: 12, right: 12, bottom: 12, left: 12 },
        },
      },
    },
  },
  'flex': {
    validDeclarations: ['flex: 1'],
    invalidDeclaration: 'flex: -1',
    expected: { layout: { flexBasis: 0, flexGrow: 1, flexShrink: 1 }, style: {} },
  },
  'flex-direction': {
    validDeclarations: ['flex-direction: column-reverse'],
    invalidDeclaration: 'flex-direction: inline',
    expected: { layout: { flexDirection: 'column-reverse' }, style: {} },
  },
  'grid-auto-columns': {
    validDeclarations: ['grid-auto-columns: 80px'],
    invalidDeclaration: 'grid-auto-columns: -10px',
    expected: { layout: { gridAutoColumns: { kind: 'px', value: 80 } }, style: {} },
  },
  'grid-auto-flow': {
    validDeclarations: ['grid-auto-flow: row dense'],
    invalidDeclaration: 'grid-auto-flow: stack',
    expected: { layout: { gridAutoFlow: 'row dense' }, style: {} },
  },
  'grid-auto-rows': {
    validDeclarations: ['grid-auto-rows: minmax(40px, auto)'],
    invalidDeclaration: 'grid-auto-rows: minmax(1fr, 80px)',
    expected: {
      layout: {
        gridAutoRows: { kind: 'minmax', min: { kind: 'px', value: 40 }, max: { kind: 'auto' } },
      },
      style: {},
    },
  },
  'grid-column': {
    validDeclarations: ['grid-column: 1 / span 2'],
    invalidDeclaration: 'grid-column: span 2 / span 2',
    expected: {
      layout: {
        gridColumn: { start: { kind: 'line', value: 1 }, end: { kind: 'span', value: 2 } },
      },
      style: {},
    },
  },
  'grid-column-start': {
    validDeclarations: ['grid-column-start: 2'],
    invalidDeclaration: 'grid-column-start: 0',
    expected: {
      layout: {
        gridColumn: { start: { kind: 'line', value: 2 }, end: { kind: 'auto' } },
      },
      style: {},
    },
  },
  'grid-column-end': {
    validDeclarations: ['grid-column-end: span 3'],
    invalidDeclaration: 'grid-column-end: span 0',
    expected: {
      layout: {
        gridColumn: { start: { kind: 'auto' }, end: { kind: 'span', value: 3 } },
      },
      style: {},
    },
  },
  'grid-row': {
    validDeclarations: ['grid-row: 2 / 4'],
    invalidDeclaration: 'grid-row: 0 / 2',
    expected: {
      layout: {
        gridRow: { start: { kind: 'line', value: 2 }, end: { kind: 'line', value: 4 } },
      },
      style: {},
    },
  },
  'grid-row-start': {
    validDeclarations: ['grid-row-start: 1'],
    invalidDeclaration: 'grid-row-start: 0',
    expected: {
      layout: {
        gridRow: { start: { kind: 'line', value: 1 }, end: { kind: 'auto' } },
      },
      style: {},
    },
  },
  'grid-row-end': {
    validDeclarations: ['grid-row-end: -1'],
    invalidDeclaration: 'grid-row-end: 0',
    expected: {
      layout: {
        gridRow: { start: { kind: 'auto' }, end: { kind: 'line', value: -1 } },
      },
      style: {},
    },
  },
  'justify-items': {
    validDeclarations: ['justify-items: center'],
    invalidDeclaration: 'justify-items: space-between',
    expected: { layout: { justifyItems: 'center' }, style: {} },
  },
  'justify-self': {
    validDeclarations: ['justify-self: end'],
    invalidDeclaration: 'justify-self: space-around',
    expected: { layout: { justifySelf: 'end' }, style: {} },
  },
  'place-content': {
    validDeclarations: ['place-content: center space-between'],
    invalidDeclaration: 'place-content: invalid',
    expected: { layout: { alignContent: 'center', justifyContent: 'space-between' }, style: {} },
  },
  'place-items': {
    validDeclarations: ['place-items: center end'],
    invalidDeclaration: 'place-items: space-between',
    expected: { layout: { alignItems: 'center', justifyItems: 'end' }, style: {} },
  },
  'place-self': {
    validDeclarations: ['place-self: stretch start'],
    invalidDeclaration: 'place-self: space-evenly',
    expected: { layout: { alignSelf: 'stretch', justifySelf: 'start' }, style: {} },
  },
  'rotate': {
    validDeclarations: ['rotate: 45deg'],
    invalidDeclaration: 'rotate: 45px',
    expected: {
      layout: {
        transform: {
          originX: 0.5,
          originY: 0.5,
          rotateDeg: 45,
          scaleX: 1,
          scaleY: 1,
          translateX: 0,
          translateY: 0,
        },
      },
      style: { rotateDeg: 45 },
    },
  },
  'transition-property': {
    validDeclarations: ['transition-property: opacity, rotate', 'transition-duration: 200ms'],
    invalidDeclaration: 'transition-property: width',
    expected: {
      style: {},
      transitions: [
        { durationMs: 200, easing: 'ease', property: 'opacity' },
        { durationMs: 200, easing: 'ease', property: 'rotate' },
      ],
    },
  },
  'transition-duration': {
    validDeclarations: ['transition-property: opacity', 'transition-duration: 250ms'],
    invalidDeclaration: 'transition-duration: -1s',
    expected: {
      style: {},
      transitions: [{ durationMs: 250, easing: 'ease', property: 'opacity' }],
    },
  },
  'transition-timing-function': {
    validDeclarations: ['transition-property: opacity', 'transition-duration: 200ms', 'transition-timing-function: ease-in-out'],
    invalidDeclaration: 'transition-timing-function: bounce',
    expected: {
      style: {},
      transitions: [{ durationMs: 200, easing: 'ease-in-out', property: 'opacity' }],
    },
  },
  'transition-delay': {
    validDeclarations: ['transition-property: opacity', 'transition-duration: 200ms', 'transition-delay: 50ms'],
    invalidDeclaration: 'transition-delay: 50',
    expected: {
      style: {},
      transitions: [{ delayMs: 50, durationMs: 200, easing: 'ease', property: 'opacity' }],
    },
  },
  'flex-grow': {
    validDeclarations: ['flex-grow: 1'],
    invalidDeclaration: 'flex-grow: -1',
    expected: { layout: { flexGrow: 1 }, style: {} },
  },
  'flex-shrink': {
    validDeclarations: ['flex-shrink: 0'],
    invalidDeclaration: 'flex-shrink: -1',
    expected: { layout: { flexShrink: 0 }, style: {} },
  },
  'flex-basis': {
    validDeclarations: ['flex-basis: 80px'],
    invalidDeclaration: 'flex-basis: -4px',
    expected: { layout: { flexBasis: 80 }, style: {} },
  },
  'background-color': {
    validDeclarations: ['background-color: #abcdef'],
    invalidDeclaration: 'background-color: rgb(256, 0, 0)',
    expected: { style: { backgroundColor: '#abcdef' } },
  },
  'background-image': {
    validDeclarations: ['background-image: asset("ui/panel.png", "images")'],
    invalidDeclaration: 'background-image: asset("../escape.png")',
    expected: { style: { backgroundImage: { assetName: 'ui/panel.png', assetType: 'images' } } },
  },
  'background-position': {
    validDeclarations: ['background-position: 25% 75%'],
    invalidDeclaration: 'background-position: 120% center',
    expected: { style: { backgroundPosition: { x: 0.25, y: 0.75 } } },
  },
  'background-size': {
    validDeclarations: ['background-size: scale-down'],
    invalidDeclaration: 'background-size: repeat',
    expected: { style: { backgroundSize: 'scale-down' } },
  },
  'border-color': {
    validDeclarations: ['border-color: rgba(1, 2, 3, 0.4)'],
    invalidDeclaration: 'border-color: rgb(300, 0, 0)',
    expected: { style: { borderColor: 'rgba(1, 2, 3, 0.4)' } },
  },
  'border-top-color': {
    validDeclarations: ['border-top-color: #5ac8fa'],
    invalidDeclaration: 'border-top-color: rgb(300, 0, 0)',
    expected: { style: { borderTopColor: '#5ac8fa' } },
  },
  'border-right-color': {
    validDeclarations: ['border-right-color: #5ac8fa'],
    invalidDeclaration: 'border-right-color: rgb(300, 0, 0)',
    expected: { style: { borderRightColor: '#5ac8fa' } },
  },
  'border-bottom-color': {
    validDeclarations: ['border-bottom-color: rgba(235, 204, 144, 0.42)'],
    invalidDeclaration: 'border-bottom-color: hsl(0, 0, 0)',
    expected: { style: { borderBottomColor: 'rgba(235, 204, 144, 0.42)' } },
  },
  'border-left-color': {
    validDeclarations: ['border-left-color: #5ac8fa'],
    invalidDeclaration: 'border-left-color: rgb(300, 0, 0)',
    expected: { style: { borderLeftColor: '#5ac8fa' } },
  },
  'backdrop-filter': {
    validDeclarations: ['backdrop-filter: blur(32px)'],
    invalidDeclaration: 'backdrop-filter: blur(-4px)',
    expected: { style: { backdropFilter: { blurRadius: 32 } } },
  },
  'border-image-source': {
    validDeclarations: ['border-image-source: asset("ui/panel.png")', 'border-image-source: none'],
    invalidDeclaration: 'border-image-source: panel.png', // missing asset() wrapper
    expected: { style: {} }, // source alone doesn't populate borderImage (slice required)
  },
  'border-image-slice': {
    validDeclarations: [
      'border-image-source: asset("ui/panel.png")',
      'border-image-slice: 8 8 8 8',
    ],
    invalidDeclaration: 'border-image-slice: -1 0 0 0',
    expected: {
      style: {
        borderImage: {
          source: { assetType: 'images', assetName: 'ui/panel.png' },
          slice: { top: 8, right: 8, bottom: 8, left: 8 },
        },
      },
    },
  },
  'border-image-width': {
    validDeclarations: [
      'border-image-source: asset("ui/panel.png")',
      'border-image-slice: 8 8 8 8',
      'border-image-width: 12px',
    ],
    invalidDeclaration: 'border-image-width: -1px',
    expected: {
      style: {
        borderImage: {
          source: { assetType: 'images', assetName: 'ui/panel.png' },
          slice: { top: 8, right: 8, bottom: 8, left: 8 },
          width: { top: 12, right: 12, bottom: 12, left: 12 },
        },
      },
    },
  },
  'border-image-repeat': {
    validDeclarations: [
      'border-image-source: asset("ui/panel.png")',
      'border-image-slice: 8 8 8 8',
      'border-image-repeat: stretch',
    ],
    invalidDeclaration: 'border-image-repeat: none',
    expected: {
      style: {
        borderImage: {
          source: { assetType: 'images', assetName: 'ui/panel.png' },
          slice: { top: 8, right: 8, bottom: 8, left: 8 },
          repeat: 'stretch',
        },
      },
    },
  },
  'border-radius': {
    validDeclarations: ['border-radius: 8px'],
    invalidDeclaration: 'border-radius: -1px',
    expected: { style: { borderRadius: 8 } },
  },
  'border-style': {
    validDeclarations: ['border-style: dashed'],
    invalidDeclaration: 'border-style: dotted',
    expected: { style: { borderStyle: 'dashed', borderWidth: 3 } },
  },
  'border-width': {
    validDeclarations: ['border-width: 2px'],
    invalidDeclaration: 'border-width: -1px',
    expected: { style: { borderWidth: 2, borderStyle: 'none' } },
  },
  'border-top-width': {
    validDeclarations: ['border-top-width: 1px'],
    invalidDeclaration: 'border-top-width: -1px',
    expected: { style: { borderTopWidth: 1, borderStyle: 'none' } },
  },
  'border-right-width': {
    validDeclarations: ['border-right-width: 1px'],
    invalidDeclaration: 'border-right-width: -1px',
    expected: { style: { borderRightWidth: 1, borderStyle: 'none' } },
  },
  'border-bottom-width': {
    validDeclarations: ['border-bottom-width: 1px'],
    invalidDeclaration: 'border-bottom-width: -1px',
    expected: { style: { borderBottomWidth: 1, borderStyle: 'none' } },
  },
  'border-left-width': {
    validDeclarations: ['border-left-width: 1px'],
    invalidDeclaration: 'border-left-width: -1px',
    expected: { style: { borderLeftWidth: 1, borderStyle: 'none' } },
  },
  'bottom': {
    validDeclarations: ['bottom: 12px'],
    invalidDeclaration: 'bottom: bogus',
    expected: { bounds: { bottom: 12 }, style: {} },
  },
  'box-shadow': {
    validDeclarations: ['box-shadow: 0 18px 48px 2px rgba(0,0,0,0.32)'],
    invalidDeclaration: 'box-shadow: 0 4px 12px #000, 0 8px 20px #000',
    expected: {
      style: {
        boxShadow: {
          blurRadius: 48,
          color: 'rgba(0,0,0,0.32)',
          inset: false,
          offsetX: 0,
          offsetY: 18,
          spreadRadius: 2,
        },
      },
    },
  },
  'box-sizing': {
    validDeclarations: ['width: 20px', 'padding: 4px 6px', 'border-width: 1px', 'border-style: solid', 'box-sizing: content-box'],
    invalidDeclaration: 'box-sizing: padding-box',
    expected: {
      bounds: { width: 34 },
      style: {
        borderStyle: 'solid',
        borderWidth: 1,
        padding: { top: 4, right: 6, bottom: 4, left: 6 },
      },
    },
  },
  'color': {
    validDeclarations: ['color: currentColor'],
    invalidDeclaration: 'color: hsl(0, 0, 0)',
    expected: { style: { color: 'currentColor' } },
  },
  'column-gap': {
    validDeclarations: ['column-gap: 16px'],
    invalidDeclaration: 'column-gap: -4px',
    expected: { layout: { columnGap: 16 }, style: {} },
  },
  'cursor': {
    validDeclarations: ['cursor: col-resize'],
    invalidDeclaration: 'cursor: wait',
    expected: { style: { cursor: 'col-resize' } },
  },
  'display': {
    validDeclarations: ['display: none'],
    invalidDeclaration: 'display: table',
    expected: { layout: { displayNone: true }, style: {}, visible: false },
  },
  'filter': {
    validDeclarations: [
      'filter: blur(12px) contrast(1.2)',
      // Must be last so the final value matches `expected`.
      'filter: brightness(46%) saturate(0.88)',
    ],
    invalidDeclaration: 'filter: drop-shadow(2px 2px 4px black)',
    expected: { style: { filter: [{ name: 'brightness', value: 0.46 }, { name: 'saturate', value: 0.88 }] } },
  },
  'font-family': {
    validDeclarations: ['font-family: "Inter", system-ui'],
    invalidDeclaration: 'font-family: ,',
    expected: { style: { fontFamily: ['Inter', 'system-ui'] } },
  },
  'font-size': {
    validDeclarations: ['font-size: 18px'],
    invalidDeclaration: 'font-size: -1px',
    expected: { style: { fontSize: 18 } },
  },
  'font-style': {
    validDeclarations: ['font-style: italic'],
    invalidDeclaration: 'font-style: oblique',
    expected: { style: { fontStyle: 'italic' } },
  },
  'font-weight': {
    validDeclarations: ['font-weight: 600'],
    invalidDeclaration: 'font-weight: heavy',
    expected: { style: { fontWeight: 600 } },
  },
  'gap': {
    validDeclarations: ['gap: 8px 12px'],
    invalidDeclaration: 'gap: 1px 2px 3px',
    expected: { layout: { rowGap: 8, columnGap: 12 }, style: {} },
  },
  'height': {
    validDeclarations: ['height: 48px'],
    invalidDeclaration: 'height: -1px',
    expected: { bounds: { height: 48 }, style: {} },
  },
  'inset': {
    validDeclarations: ['inset: 1px 2px 3px 4px'],
    invalidDeclaration: 'inset: 1px 2px 3px 4px 5px',
    expected: { bounds: { x: 4, y: 1, right: 2, bottom: 3 }, style: {} },
  },
  'justify-content': {
    validDeclarations: ['justify-content: space-evenly'],
    invalidDeclaration: 'justify-content: stretch',
    expected: { layout: { justifyContent: 'space-evenly' }, style: {} },
  },
  'left': {
    validDeclarations: ['left: -12px'],
    invalidDeclaration: 'left: bogus',
    expected: { bounds: { x: -12 }, style: {} },
  },
  'letter-spacing': {
    validDeclarations: ['letter-spacing: normal'],
    invalidDeclaration: 'letter-spacing: auto',
    expected: { style: { letterSpacing: 0 } },
  },
  'line-height': {
    validDeclarations: ['line-height: 1.25'],
    invalidDeclaration: 'line-height: -1',
    expected: { style: { lineHeight: 30 } },
  },
  'margin': {
    validDeclarations: ['margin: 2px 4px 6px 8px'],
    invalidDeclaration: 'margin: 1px 2px 3px 4px 5px',
    expected: { layout: { margin: { top: 2, right: 4, bottom: 6, left: 8 } }, style: {} },
  },
  'margin-bottom': {
    validDeclarations: ['margin-bottom: 7px'],
    invalidDeclaration: 'margin-bottom: bogus',
    expected: { layout: { margin: { top: 0, right: 0, bottom: 7, left: 0 } }, style: {} },
  },
  'margin-left': {
    validDeclarations: ['margin-left: 7px'],
    invalidDeclaration: 'margin-left: bogus',
    expected: { layout: { margin: { top: 0, right: 0, bottom: 0, left: 7 } }, style: {} },
  },
  'margin-right': {
    validDeclarations: ['margin-right: 7px'],
    invalidDeclaration: 'margin-right: bogus',
    expected: { layout: { margin: { top: 0, right: 7, bottom: 0, left: 0 } }, style: {} },
  },
  'margin-top': {
    validDeclarations: ['margin-top: 7px'],
    invalidDeclaration: 'margin-top: bogus',
    expected: { layout: { margin: { top: 7, right: 0, bottom: 0, left: 0 } }, style: {} },
  },
  'max-height': {
    validDeclarations: ['height: 80px', 'max-height: 40px'],
    invalidDeclaration: 'max-height: -1px',
    expected: { bounds: { height: 40 }, layout: { maxHeight: 40 }, style: {} },
  },
  'max-width': {
    validDeclarations: ['width: 80px', 'max-width: 40px'],
    invalidDeclaration: 'max-width: -1px',
    expected: { bounds: { width: 40 }, layout: { maxWidth: 40 }, style: {} },
  },
  'min-height': {
    validDeclarations: ['height: 10px', 'min-height: 20px'],
    invalidDeclaration: 'min-height: -1px',
    expected: { bounds: { height: 20 }, layout: { minHeight: 20 }, style: {} },
  },
  'min-width': {
    validDeclarations: ['width: 10px', 'min-width: 20px'],
    invalidDeclaration: 'min-width: -1px',
    expected: { bounds: { width: 20 }, layout: { minWidth: 20 }, style: {} },
  },
  'border-top-left-radius': {
    validDeclarations: ['border-top-left-radius: 6px'],
    invalidDeclaration: 'border-top-left-radius: -1px',
    expected: { style: { borderTopLeftRadius: 6 } },
  },
  'border-top-right-radius': {
    validDeclarations: ['border-top-right-radius: 6px'],
    invalidDeclaration: 'border-top-right-radius: -1px',
    expected: { style: { borderTopRightRadius: 6 } },
  },
  'border-bottom-right-radius': {
    validDeclarations: ['border-bottom-right-radius: 6px'],
    invalidDeclaration: 'border-bottom-right-radius: -1px',
    expected: { style: { borderBottomRightRadius: 6 } },
  },
  'border-bottom-left-radius': {
    validDeclarations: ['border-bottom-left-radius: 6px'],
    invalidDeclaration: 'border-bottom-left-radius: -1px',
    expected: { style: { borderBottomLeftRadius: 6 } },
  },
  'flex-wrap': {
    validDeclarations: ['flex-wrap: wrap'],
    invalidDeclaration: 'flex-wrap: balance',
    expected: { layout: { flexWrap: 'wrap' }, style: {} },
  },
  'grid-template-columns': {
    validDeclarations: ['grid-template-columns: repeat(3, 1fr)'],
    invalidDeclaration: 'grid-template-columns: repeat(0, 1fr)',
    expected: { layout: { gridColumns: 3 }, style: {} },
  },
  'grid-template-rows': {
    validDeclarations: ['grid-template-rows: 1fr 1fr'],
    invalidDeclaration: 'grid-template-rows: repeat(0, 1fr)',
    expected: { layout: { gridRows: 2 }, style: {} },
  },
  'object-fit': {
    validDeclarations: ['object-fit: contain'],
    invalidDeclaration: 'object-fit: stretch',
    expected: { style: { objectFit: 'contain' } },
  },
  'object-position': {
    validDeclarations: ['object-position: right top'],
    invalidDeclaration: 'object-position: 120% center',
    expected: { style: { objectPosition: { x: 1, y: 0 } } },
  },
  'opacity': {
    validDeclarations: ['opacity: 1.4'],
    invalidDeclaration: 'opacity: none',
    expected: { style: { opacity: 1 } },
  },
  'overflow': {
    validDeclarations: ['overflow: hidden'],
    invalidDeclaration: 'overflow: paged',
    expected: { clipChildren: true, style: {} },
  },
  'padding': {
    validDeclarations: ['padding: 1px 2px 3px 4px'],
    invalidDeclaration: 'padding: 1px 2px 3px 4px 5px',
    expected: { style: { padding: { top: 1, right: 2, bottom: 3, left: 4 } } },
  },
  'padding-bottom': {
    validDeclarations: ['padding-bottom: 7px'],
    invalidDeclaration: 'padding-bottom: -1px',
    expected: { style: { padding: { top: 0, right: 0, bottom: 7, left: 0 } } },
  },
  'padding-left': {
    validDeclarations: ['padding-left: 7px'],
    invalidDeclaration: 'padding-left: -1px',
    expected: { style: { padding: { top: 0, right: 0, bottom: 0, left: 7 } } },
  },
  'padding-right': {
    validDeclarations: ['padding-right: 7px'],
    invalidDeclaration: 'padding-right: -1px',
    expected: { style: { padding: { top: 0, right: 7, bottom: 0, left: 0 } } },
  },
  'padding-top': {
    validDeclarations: ['padding-top: 7px'],
    invalidDeclaration: 'padding-top: -1px',
    expected: { style: { padding: { top: 7, right: 0, bottom: 0, left: 0 } } },
  },
  'pointer-events': {
    validDeclarations: ['pointer-events: none'],
    invalidDeclaration: 'pointer-events: disabled',
    expected: { interactive: false, style: {} },
  },
  'position': {
    validDeclarations: ['position: absolute'],
    invalidDeclaration: 'position: floating',
    expected: { layout: { position: 'absolute' }, style: {} },
  },
  'right': {
    validDeclarations: ['right: 10px'],
    invalidDeclaration: 'right: bogus',
    expected: { bounds: { right: 10 }, style: {} },
  },
  'row-gap': {
    validDeclarations: ['row-gap: 8px'],
    invalidDeclaration: 'row-gap: -1px',
    expected: { layout: { rowGap: 8 }, style: {} },
  },
  'scroll-padding': {
    validDeclarations: ['scroll-padding: 1px 2px 3px'],
    invalidDeclaration: 'scroll-padding: 10%',
    expected: { style: { scrollPadding: { top: 1, right: 2, bottom: 3, left: 2 } } },
  },
  'scroll-padding-bottom': {
    validDeclarations: ['scroll-padding-bottom: 7px'],
    invalidDeclaration: 'scroll-padding-bottom: auto',
    expected: { style: { scrollPadding: { top: 0, right: 0, bottom: 7, left: 0 } } },
  },
  'scroll-padding-left': {
    validDeclarations: ['scroll-padding-left: 7px'],
    invalidDeclaration: 'scroll-padding-left: auto',
    expected: { style: { scrollPadding: { top: 0, right: 0, bottom: 0, left: 7 } } },
  },
  'scroll-padding-right': {
    validDeclarations: ['scroll-padding-right: 7px'],
    invalidDeclaration: 'scroll-padding-right: auto',
    expected: { style: { scrollPadding: { top: 0, right: 7, bottom: 0, left: 0 } } },
  },
  'scroll-padding-top': {
    validDeclarations: ['scroll-padding-top: 7px'],
    invalidDeclaration: 'scroll-padding-top: auto',
    expected: { style: { scrollPadding: { top: 7, right: 0, bottom: 0, left: 0 } } },
  },
  'text-align': {
    validDeclarations: ['text-align: justify'],
    invalidDeclaration: 'text-align: start',
    expected: { style: { textAlign: 'justify' } },
  },
  'text-decoration': {
    validDeclarations: ['text-decoration: underline'],
    invalidDeclaration: 'text-decoration: blink',
    expected: { style: { textDecoration: 'underline' } },
  },
  'text-overflow': {
    validDeclarations: ['text-overflow: ellipsis'],
    invalidDeclaration: 'text-overflow: fade',
    expected: { style: { textOverflow: 'ellipsis' } },
  },
  'text-shadow': {
    validDeclarations: ['text-shadow: 0 2px 10px rgba(0,0,0,0.72)'],
    invalidDeclaration: 'text-shadow: 0 2px 8px #000, 0 4px 16px #000',
    expected: {
      style: {
        textShadow: {
          blurRadius: 10,
          color: 'rgba(0,0,0,0.72)',
          inset: false,
          offsetX: 0,
          offsetY: 2,
          spreadRadius: 0,
        },
      },
    },
  },
  'text-transform': {
    validDeclarations: ['text-transform: uppercase'],
    invalidDeclaration: 'text-transform: titlecase',
    expected: { style: { textTransform: 'uppercase' } },
  },
  'transform': {
    validDeclarations: [
      // The turned translation moves the box along its own axes.
      'transform: rotate(90deg) translate(12px, -4px) scale(1.5, 0.5)',
    ],
    invalidDeclaration: 'transform: skew(10deg)',
    expected: {
      layout: {
        transform: {
          originX: 0.5,
          originY: 0.5,
          rotateDeg: 90,
          scaleX: 1.5,
          scaleY: 0.5,
          translateX: 4,
          translateY: 12,
        },
      },
      style: { rotateDeg: 90, scale: { x: 1.5, y: 0.5 } },
    },
  },
  'transform-origin': {
    validDeclarations: ['transform-origin: right bottom'],
    invalidDeclaration: 'transform-origin: 120% center',
    expected: {
      layout: {
        transform: {
          originX: 1,
          originY: 1,
          scaleX: 1,
          scaleY: 1,
          translateX: 0,
          translateY: 0,
        },
      },
      style: { transformOrigin: { x: 1, y: 1 } },
    },
  },
  'transition': {
    validDeclarations: [
      // cubic-bezier strings must parse — put them before the expected entry
      // so the last declaration wins and matches `expected`.
      'transition: transform 220ms cubic-bezier(0.19, 1, 0.22, 1)',
      'transition: transform 180ms ease-out, background-color 0.16s ease',
    ],
    invalidDeclaration: 'transition: transform 8s spring',
    expected: {
      style: {},
      transitions: [
        { durationMs: 180, easing: 'ease-out', property: 'transform' },
        { durationMs: 160, easing: 'ease', property: 'background-color' },
      ],
    },
  },
  'translate': {
    validDeclarations: ['translate: 10px -3px'],
    invalidDeclaration: 'translate: 1px 2px 3px',
    expected: {
      layout: {
        transform: {
          originX: 0.5,
          originY: 0.5,
          scaleX: 1,
          scaleY: 1,
          translateX: 10,
          translateY: -3,
        },
      },
      style: {},
    },
  },
  'scale': {
    validDeclarations: ['scale: 1.25 0.75'],
    invalidDeclaration: 'scale: -1',
    expected: {
      layout: {
        transform: {
          originX: 0.5,
          originY: 0.5,
          scaleX: 1.25,
          scaleY: 0.75,
          translateX: 0,
          translateY: 0,
        },
      },
      style: { scale: { x: 1.25, y: 0.75 } },
    },
  },
  'top': {
    validDeclarations: ['top: -4px'],
    invalidDeclaration: 'top: bogus',
    expected: { bounds: { y: -4 }, style: {} },
  },
  'visibility': {
    validDeclarations: ['visibility: hidden'],
    invalidDeclaration: 'visibility: collapse',
    expected: { style: {}, visible: false },
  },
  'white-space': {
    validDeclarations: ['white-space: pre-wrap'],
    invalidDeclaration: 'white-space: preserve',
    expected: { style: { whiteSpace: 'pre-wrap' } },
  },
  'width': {
    validDeclarations: ['width: 180px'],
    invalidDeclaration: 'width: -4px',
    expected: { bounds: { width: 180 }, style: {} },
  },
  'z-index': {
    validDeclarations: ['z-index: 12'],
    invalidDeclaration: 'z-index: 1.5',
    expected: { style: {}, zIndex: 12 },
  },
}

describe('@quajs/quaui/compiler QSS acceptance matrix', () => {
  it('warns about a transform that would skew the box, and paints it without the skew', () => {
    const { diagnostics, rules } = analyzeQssSource('#a { transform: scale(2, 1) rotate(45deg); } #b { transform: scale(2, 1) rotate(90deg) scale(3) rotate(45deg) } #c { transform: rotate(45deg) scale(2, 1) }')
    expect(diagnostics).toMatchObject([{ code: 'QSS_APPROXIMATE_VALUE', severity: 'warning' }, { code: 'QSS_APPROXIMATE_VALUE', severity: 'warning' }])
    expect(rules.map(rule => resolveNativeQssDeclarations(rule.declarations).style)).toEqual([
      { rotateDeg: 45, scale: { x: 1.5, y: 1.5 } },
      { rotateDeg: 135, scale: { x: 4.5, y: 4.5 } },
      { rotateDeg: 45, scale: { x: 2, y: 1 } },
    ])
  })

  it('keeps native-wgpu registry features covered by acceptance fixtures', () => {
    const nativeWgpuProperties = nativeQssProperties
      .filter(property => property.nativeWgpu)
      .map(property => property.name)
      .sort()

    expect(Object.keys(qssAcceptanceCases).sort()).toEqual(nativeWgpuProperties)
  })

  it.each(Object.entries(qssAcceptanceCases))('accepts and resolves %s', (property, acceptance) => {
    expect(acceptance.validDeclarations.some(declaration => declaration.startsWith(`${property}:`))).toBe(true)

    const document = analyzeQssSource(sourceFor(acceptance.validDeclarations))

    expect(document.diagnostics).toEqual([])
    expect(resolveNativeQssDeclarations(document.rules[0].declarations)).toEqual(acceptance.expected)
  })

  it.each(Object.entries(qssAcceptanceCases))('diagnoses and omits invalid %s values', (_property, acceptance) => {
    const document = analyzeQssSource(sourceFor([acceptance.invalidDeclaration]))

    expect(document.diagnostics).toEqual([
      expect.objectContaining({ code: 'QSS_INVALID_VALUE' }),
    ])
    expect(resolveNativeQssDeclarations(document.rules[0].declarations)).toEqual({ style: {} })
  })
})

function sourceFor(declarations: readonly string[]): string {
  return `Button {\n${declarations.map(declaration => `  ${declaration};`).join('\n')}\n}\n`
}
