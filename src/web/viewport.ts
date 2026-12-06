/** Size of a single mount, before CSS transforms. Layout uses width and height
 * in CSS pixels. A canvas or texture can use the integral physical dimensions. */
export interface DomViewport {
  readonly width: number
  readonly height: number
  readonly physicalWidth: number
  readonly physicalHeight: number
  readonly devicePixelRatio: number
}

export function observeDomViewport(container: HTMLElement, changed: (viewport: DomViewport) => void): () => void {
  const owner = container.ownerDocument.defaultView
  if (!owner) throw new Error('observing a viewport requires a document with a window')
  const win = owner
  let last: DomViewport | undefined
  let stopped = false
  function publish(width: number, height: number, deviceBox?: ResizeObserverSize) {
    if (stopped) return
    const devicePixelRatio = win.devicePixelRatio || 1
    const vertical = deviceBox && /^(vertical|sideways)/.test(win.getComputedStyle(container).writingMode)
    const physicalWidth = deviceBox ? (vertical ? deviceBox.blockSize : deviceBox.inlineSize) : Math.round(width * devicePixelRatio)
    const physicalHeight = deviceBox ? (vertical ? deviceBox.inlineSize : deviceBox.blockSize) : Math.round(height * devicePixelRatio)
    if (last && width === last.width && height === last.height && physicalWidth === last.physicalWidth
      && physicalHeight === last.physicalHeight && devicePixelRatio === last.devicePixelRatio) return
    last = { width, height, physicalWidth, physicalHeight, devicePixelRatio }
    changed(last)
  }

  // Content-box and device-pixel-content-box can change independently when a
  // fractional CSS edge moves, or a window moves between displays.
  const observe: ResizeObserverCallback = entries => {
    for (const entry of entries) publish(entry.contentRect.width, entry.contentRect.height, entry.devicePixelContentBoxSize?.[0])
  }
  const observer = new win.ResizeObserver(observe)
  observer.observe(container)
  let pixels: ResizeObserver | undefined
  if (win.ResizeObserverEntry && 'devicePixelContentBoxSize' in win.ResizeObserverEntry.prototype) {
    pixels = new win.ResizeObserver(observe)
    pixels.observe(container, { box: 'device-pixel-content-box' })
  }

  let resolution: MediaQueryList
  function watchResolution() {
    resolution = win.matchMedia(`(resolution: ${win.devicePixelRatio || 1}dppx)`)
    resolution.addEventListener('change', densityChanged)
  }
  function densityChanged() {
    resolution.removeEventListener('change', densityChanged)
    if (stopped) return
    watchResolution()
    if (pixels) {
      pixels.unobserve(container)
      pixels.observe(container, { box: 'device-pixel-content-box' })
    }
    else if (last) publish(last.width, last.height)
  }
  watchResolution()
  return () => {
    stopped = true
    observer.disconnect()
    pixels?.disconnect()
    resolution.removeEventListener('change', densityChanged)
  }
}
