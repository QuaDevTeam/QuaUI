import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { estimateTextSize, nativeUiNodeTextLayout, nativeUiRunAt, nativeUiTextLayout, type NativeUiSurfaceNodeProjection, type NativeUiSurfaceTextRunProjection } from '../src/compiler/runtime.js'
import { measureTextRuns } from '../src/compiler/shared/text-layout.js'

interface Case {
  name: string
  runs: NativeUiSurfaceTextRunProjection[]
  style?: object
  width?: number
  size: [number, number]
  lines: [number, ...[number, string, number, number][]][]
}
const { cases, style } = JSON.parse(readFileSync(new URL('./fixtures/text-layout.json', import.meta.url), 'utf8')) as { cases: Case[], style: object }

describe('text with several styles', () => {
  it.each(cases)('$name', (test) => {
    const base = { ...style, ...test.style }
    const layout = nativeUiTextLayout(test.runs, base, test.width)
    const lines = new Map<number, unknown[]>()
    for (const { baseline, run, text, x, width } of layout.fragments)
      lines.set(baseline, [...lines.get(baseline) ?? [baseline], [run, text, x, width]])
    expect([...lines.values()]).toEqual(test.lines)
    expect([layout.width, layout.height]).toEqual(test.size)
    expect(measureTextRuns(test.runs, base, test.width, estimateTextSize)).toEqual({ width: layout.width, height: layout.height })
  })

  it('takes the size of the same text without runs', () => {
    for (const text of ['Save game now', 'a  b\n c', '继续 game 游戏', 'one two three four five']) {
      for (const width of [undefined, 0, 55, 90]) {
        for (const whiteSpace of ['normal', 'pre', 'pre-wrap', 'pre-line', 'nowrap'] as const) {
          const base = { fontSize: 20, whiteSpace }
          const runs = [text.slice(0, 4), text.slice(4)].map(text => ({ text }))
          expect(measureTextRuns(runs, base, width, estimateTextSize), JSON.stringify([text, width, whiteSpace])).toEqual(estimateTextSize(text, base, width))
        }
      }
    }
  })

  it('places a node\'s runs in its content box and finds the run at a point', () => {
    const node = { id: 'a', kind: 'Text', visible: true, bounds: { x: 100, y: 50, width: 120, height: 60 }, style: { fontSize: 20, padding: { top: 6, right: 10, bottom: 6, left: 10 } }, text: 'go here', runs: [{ text: 'go ' }, { text: 'here' }] } as NativeUiSurfaceNodeProjection
    const layout = nativeUiNodeTextLayout(node)!
    expect(layout.fragments.map(({ x, top, baseline, height }) => [x, top, baseline, height])).toEqual([[110, 56, 74, 24], [135, 56, 74, 24]])
    expect([nativeUiRunAt(layout, 112, 60), nativeUiRunAt(layout, 140, 79), nativeUiRunAt(layout, 180, 60), nativeUiRunAt(layout, 140, 90)]).toEqual([0, 1, undefined, undefined])
    // A button keeps its label on one line, halfway down.
    const button = (width: number, style?: object) => nativeUiNodeTextLayout({ ...node, kind: 'Button', bounds: { ...node.bounds, width }, style: { ...node.style, ...style } })!.fragments.map(({ x, top }) => [x, top])
    expect(button(40)).toEqual([[110, 68], [135, 68]])
    expect(button(120, { textAlign: 'center' })).toEqual([[127.5, 68], [152.5, 68]])
  })
})
