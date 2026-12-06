/** Desktop host configuration, shared with Rust WindowOptions. Units are logical pixels. */
export interface WindowSize { width: number, height: number }
export interface WindowOptions {
  mode?: 'windowed' | 'fullscreen' | 'headless'
  sizeBasis?: 'client' | 'outer'
  title?: string
  size?: WindowSize
  minSize?: WindowSize
  maxSize?: WindowSize
  position?: { x: number, y: number }
  decorations?: boolean
  transparent?: boolean
  cornerRadius?: number
  alwaysOnTop?: boolean
  resizable?: boolean
  maximizable?: boolean
  minimizable?: boolean
  closable?: boolean
}

export function floatingWindow(size: WindowSize): WindowOptions {
  return { size, alwaysOnTop: true, decorations: false, resizable: false, maximizable: false, minimizable: false }
}

export function resolveWindowOptions(options: WindowOptions = {}) {
  const defaults = {
    title: 'QuaUI', mode: 'windowed' as const, sizeBasis: 'client' as const, size: { width: 800, height: 600 },
    decorations: true, transparent: false, cornerRadius: 0, alwaysOnTop: false,
    resizable: true, maximizable: true, minimizable: true, closable: true,
  }
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('expected a window options object')
  const optional = ['minSize', 'maxSize', 'position']
  const fields = Object.entries(options).filter(([key, value]) => {
    if (!Object.hasOwn(defaults, key) && !optional.includes(key)) throw new TypeError(`unknown window option: ${key}`)
    return value !== undefined && !(value === null && optional.includes(key))
  })
  const config = { ...defaults, ...Object.fromEntries(fields) as WindowOptions }
  if (config.mode !== 'headless' && config.mode !== 'windowed' && config.mode !== 'fullscreen') throw new TypeError('invalid window mode')
  if (config.sizeBasis !== 'client' && config.sizeBasis !== 'outer') throw new TypeError('invalid window size basis')
  for (const [key, value] of Object.entries(defaults)) {
    if (typeof config[key as keyof typeof defaults] !== typeof value) throw new TypeError(`invalid window option: ${key}`)
  }
  for (const size of [config.size, config.minSize, config.maxSize]) {
    if (size === undefined) continue
    if (!size || Object.keys(size).some(key => key !== 'width' && key !== 'height')
      || !(Number.isFinite(size.width) && size.width > 0 && Number.isFinite(size.height) && size.height > 0))
      throw new RangeError('window dimensions must be positive finite logical pixels')
  }
  for (const axis of ['width', 'height'] as const) {
    if (config.size[axis] < (config.minSize?.[axis] ?? 0) || config.size[axis] > (config.maxSize?.[axis] ?? Infinity))
      throw new RangeError('window size must be within minSize and maxSize')
  }
  if (config.position !== undefined && (!config.position || Object.keys(config.position).some(key => key !== 'x' && key !== 'y')
    || !Number.isFinite(config.position.x) || !Number.isFinite(config.position.y)))
    throw new RangeError('window position must be finite')
  if (!Number.isFinite(config.cornerRadius) || config.cornerRadius < 0)
    throw new RangeError('cornerRadius must be finite and non-negative')
  if (config.mode !== 'headless' && config.decorations && config.cornerRadius > 0)
    throw new RangeError('custom window corners require decorations: false')
  return config
}

export interface WindowMessage<M> { from: symbol, payload: M }

/** Addresses are scoped to a live registration. The host delivers messages on its own event loop. */
export class WindowRegistry<S, M> {
  private windows = new Map<symbol, { state: S, inbox: WindowMessage<M>[] }>()

  open(state: S): symbol {
    const key = Symbol()
    this.windows.set(key, { state, inbox: [] })
    return key
  }

  get(key: symbol): S | undefined { return this.windows.get(key)?.state }
  get size(): number { return this.windows.size }

  *entries(): IterableIterator<[symbol, S]> {
    for (const [key, entry] of this.windows) yield [key, entry.state]
  }

  post(from: symbol, to: symbol, payload: M): boolean {
    const recipient = this.windows.get(to)
    if (!recipient || !this.windows.has(from)) return false
    recipient.inbox.push({ from, payload })
    return true
  }

  takeMessages(key: symbol): WindowMessage<M>[] | undefined {
    return this.windows.get(key)?.inbox.splice(0)
  }

  close(key: symbol): S | undefined {
    const entry = this.windows.get(key)
    this.windows.delete(key)
    return entry?.state
  }
}
