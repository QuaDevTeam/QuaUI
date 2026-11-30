import type { NativeQssResolvedStyle as Style } from '../compiler/model/types.js'
import type { NativeUiTextMeasure } from '../compiler/projection/text-measure.js'
import { applyQuiStyle } from './style.js'

/** The text properties that change measured size. Box paint is laid out separately. */
const TEXT_KEYS = ['fontFamily', 'fontSize', 'fontStyle', 'fontWeight', 'letterSpacing', 'lineHeight', 'textTransform', 'whiteSpace'] as const

export type DomTextMeasure = NativeUiTextMeasure & {
  /** Remove the hidden measuring element. */
  dispose: () => void
}

/**
 * Measure text with the fonts and CSS the DOM backend paints, for the
 * `measureText` option of `compileQuiTsxProjection`. Results are cached per
 * text, style and width. Load web fonts before compiling, or compile again
 * after `document.fonts.ready`, so measurements use the final faces.
 */
export function createDomTextMeasure(document: Document = globalThis.document): DomTextMeasure {
  let frame: HTMLDivElement | undefined
  let run: HTMLSpanElement | undefined
  const cache = new Map<string, { width: number, height: number }>()

  const measure = ((text: string, style: Style, maxWidth?: number) => {
    const textStyle: Style = {}
    for (const key of TEXT_KEYS) {
      if (style[key] !== undefined)
        (textStyle as Record<string, unknown>)[key] = style[key]
    }
    const key = JSON.stringify([text, textStyle, maxWidth])
    const cached = cache.get(key)
    if (cached)
      return cached
    if (!frame || !run) {
      frame = document.createElement('div')
      run = document.createElement('span')
      frame.setAttribute('aria-hidden', 'true')
      frame.append(run)
      document.body.append(frame)
    }
    // An inline-block in a box of the wrap width shrinks to fit, as a flex
    // item does: never wider than its longest line, never narrower than its
    // longest unbreakable run.
    frame.style.cssText = 'all:initial;position:absolute;left:-100000px;top:0;visibility:hidden;pointer-events:none;contain:layout style;'
      + (maxWidth === undefined ? 'width:max-content;' : `width:${Math.max(0, maxWidth)}px;`)
    // Match the DOM backend's base text style before applying the node's.
    run.style.cssText = 'all:initial;display:inline-block;font-family:"Noto Sans";font-size:24px;'
    applyQuiStyle(run.style, textStyle)
    run.textContent = text
    const rect = run.getBoundingClientRect()
    const size = { width: rect.width, height: rect.height }
    cache.set(key, size)
    return size
  }) as DomTextMeasure
  measure.dispose = () => {
    frame?.remove()
    frame = run = undefined
    cache.clear()
  }
  return measure
}
