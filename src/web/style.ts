import type { NativeQssBorderImageValue, NativeQssResolvedStyle as Style, NativeQssTransitionValue } from '../compiler/model/types.js'
import { cssTransformOrigin } from '../compiler/shared/space.js'

// Translation is resolved into the box, so it moves its CSS geometry.
const MOVED = { translate: ['left', 'top'], rotate: ['rotate'], transform: ['left', 'top', 'scale', 'rotate'] } as const

/**
 * The CSS `transition` for a node, limited to the properties its author named.
 * While an animation has `placed` the box, moving its CSS geometry would add up
 * with the animation instead of starting no transition.
 */
export function transitionList(transitions: readonly NativeQssTransitionValue[] | undefined, placed = false): string {
  if (!transitions?.length) return 'none'
  return [
    ...transitions.flatMap(({ property, durationMs, easing, delayMs = 0 }) =>
      (property in MOVED ? MOVED[property as keyof typeof MOVED] : [property])
        .map(name => `${name} ${durationMs}ms ${easing} ${delayMs}ms`)),
    ...(placed ? ['left 0s', 'top 0s'] : []),
  ].join(',')
}

/** Slices are source pixels. Without a width, each edge is drawn at its slice size. */
export function borderImageCss({ slice, width = slice, repeat = 'stretch', fill }: NativeQssBorderImageValue, url: string): string {
  const edges = (unit: string, e: typeof slice) => [e.top, e.right, e.bottom, e.left].map(v => `${v}${unit}`).join(' ')
  return `url(${JSON.stringify(url)}) ${edges('', slice)}${fill ? ' fill' : ''} / ${edges('px', width)} ${repeat}`
}

const FILTER_UNITS: Partial<Record<string, string>> = { 'blur': 'px', 'hue-rotate': 'deg' }

/** Only resolved paint is translated here. Layout was already resolved in logical units. */
export function applyQuiStyle(css: Partial<CSSStyleDeclaration>, style: Style) {
  for (const key of ['backgroundColor', 'color', 'borderColor', 'borderStyle', 'fontStyle', 'textAlign', 'textDecoration', 'textOverflow', 'textTransform', 'whiteSpace'] as const) {
    if (style[key] !== undefined)
      css[key] = style[key]!
  }
  for (const key of ['borderWidth', 'borderRadius', 'borderTopWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderRightWidth', 'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius', 'fontSize', 'letterSpacing', 'lineHeight'] as const) {
    if (style[key] !== undefined)
      css[key] = `${style[key]}px`
  }
  if (style.borderStyle && style.borderStyle !== 'none')
    css.borderColor = style.borderColor ?? 'currentcolor'
  for (const key of ['borderTopColor', 'borderBottomColor', 'borderLeftColor', 'borderRightColor'] as const) {
    if (style[key] !== undefined)
      css[key] = style[key]!
  }
  if (style.fontFamily)
    css.fontFamily = style.fontFamily.map(f => JSON.stringify(f)).join(',')
  if (style.fontWeight !== undefined)
    css.fontWeight = String(style.fontWeight)
  if (style.opacity !== undefined)
    css.opacity = String(style.opacity)
  if (style.rotateDeg)
    css.rotate = `${style.rotateDeg}deg`
  if (style.scale)
    css.scale = `${style.scale.x} ${style.scale.y}`
  const origin = cssTransformOrigin(style)
  if (origin)
    css.transformOrigin = origin
  if (style.cursor)
    css.cursor = style.cursor
  if (style.scrollPadding)
    css.scrollPadding = `${style.scrollPadding.top}px ${style.scrollPadding.right}px ${style.scrollPadding.bottom}px ${style.scrollPadding.left}px`
  if (style.padding)
    css.padding = `${style.padding.top}px ${style.padding.right}px ${style.padding.bottom}px ${style.padding.left}px`
  if (style.boxShadow) {
    const s = style.boxShadow
    css.boxShadow = `${s.inset ? 'inset ' : ''}${s.offsetX}px ${s.offsetY}px ${s.blurRadius}px ${s.spreadRadius}px ${s.color}`
  }
  if (style.textShadow) {
    const s = style.textShadow
    css.textShadow = `${s.offsetX}px ${s.offsetY}px ${s.blurRadius}px ${s.color}`
  }
  if (style.backdropFilter)
    css.backdropFilter = `blur(${style.backdropFilter.blurRadius}px)`
  if (style.filter)
    css.filter = style.filter.map(({ name, value }) => `${name}(${value}${FILTER_UNITS[name] ?? ''})`).join(' ') || 'none'
  if (style.backgroundGradient) {
    const g = style.backgroundGradient
    const stops = g.stops.map(stop => `${stop.color} ${stop.position * 100}%`).join(',')
    css.backgroundImage = g.kind === 'linear'
      ? `linear-gradient(${g.angleDegrees ?? 180}deg,${stops})`
      : `radial-gradient(${g.shape || 'ellipse'} at ${(g.centerX ?? 0.5) * 100}% ${(g.centerY ?? 0.5) * 100}%,${stops})`
  }
  if (style.backgroundPosition)
    css.backgroundPosition = `${style.backgroundPosition.x * 100}% ${style.backgroundPosition.y * 100}%`
  if (style.backgroundSize)
    css.backgroundSize = style.backgroundSize === 'fill' ? '100% 100%' : style.backgroundSize === 'none' ? 'auto' : style.backgroundSize
  if (style.backgroundRepeat)
    css.backgroundRepeat = style.backgroundRepeat
  css.objectFit = style.objectFit || 'fill'
  if (style.objectPosition)
    css.objectPosition = `${style.objectPosition.x * 100}% ${style.objectPosition.y * 100}%`
}

/** Preserve authored paint between updates and reset a changed box through the CSSOM. */
export function createBoxPainter(document: Document) {
  const reset = 'all:initial;box-sizing:border-box;position:absolute;display:block;margin:0;padding:0;min-width:0;min-height:0;border:0 solid transparent;outline:none;font-family:"Noto Sans";font-size:24px;color:#fff;pointer-events:none;'
  const painted = new WeakMap<HTMLElement, { key?: string, left: number, top: number, width: number, height: number }>()
  // Control paint, a parent border change, or a host can edit inline styles
  // between updates. Track those edits without serializing the live CSSOM.
  const invalidate = (records: MutationRecord[]) => {
    for (const record of records) {
      const box = painted.get(record.target as HTMLElement)
      if (box) box.key = undefined
    }
  }
  const Observer = document.defaultView?.MutationObserver
  const observer = Observer && new Observer(invalidate)
  return {
    paint(element: HTMLElement, properties: Partial<CSSStyleDeclaration>, left: number, top: number, width: number, height: number) {
      const key = JSON.stringify(properties)
      const previous = painted.get(element)
      if (previous && observer) invalidate(observer.takeRecords())
      if (previous?.key === key && previous.left === left && previous.top === top
        && previous.width === width && previous.height === height)
        return
      // left/top come from arithmetic. Only interpolate numeric extents;
      // untyped surface inputs still go through individual CSSOM setters.
      const positioned = `${reset}left:${left}px;top:${top}px;`
      if (typeof width === 'number' && typeof height === 'number') {
        element.style.cssText = `${positioned}width:${width}px;height:${height}px;`
      }
      else {
        element.style.cssText = positioned
        element.style.width = `${width}px`
        element.style.height = `${height}px`
      }
      Object.assign(element.style, properties)
      if (observer) {
        if (previous) invalidate(observer.takeRecords())
        else observer.observe(element, { attributes: true, attributeFilter: ['style'] })
        painted.set(element, { key, left, top, width, height })
      }
    },
    dispose() {
      observer?.disconnect()
    },
  }
}
