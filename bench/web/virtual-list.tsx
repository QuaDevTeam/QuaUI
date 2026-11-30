/** @jsxImportSource @quajs/quaui */
// A virtual list written by an application with public primitives only;
// `bench/src/virtual_list.rs` is the same list in Rust. See that file for how
// each primitive maps to GPUI's `uniform_list`.
import { Column, Scroll } from '@quajs/quaui'
import { compileQuiTsxProjection, nativeUiScrollMetrics, type NativeUiSurfaceIntentProjection, type NativeUiSurfaceProjection } from '@quajs/quaui/runtime'
import { CARD, GAP, HEIGHT, LINE, LIST_H, LIST_W, listRow, PAD, PAPER, ROW, ROW_W, WIDTH } from './scenes.js'

export interface VirtualList {
  count: number
  /** The host's offset, from the last scroll intent. */
  scrollY: number
  /** The viewport height from the last compiled surface. */
  viewport: number
  /** Extra rows above and below the viewport. */
  overscan: number
}

export const virtualList = (count: number): VirtualList => ({ count, scrollY: 0, viewport: 0, overscan: 3 })

/** The rows that can appear in the viewport, with overscan. */
export function visibleRange(list: VirtualList): [number, number] {
  const first = Math.floor(list.scrollY / ROW)
  const last = Math.ceil((list.scrollY + list.viewport) / ROW)
  return [Math.min(Math.max(0, first - list.overscan), list.count), Math.min(last + list.overscan, list.count)]
}

export function virtualListView(list: VirtualList) {
  const [first, end] = visibleRange(list)
  const rows = Array.from({ length: end - first }, (_, k) => first + k)
  // The offset is controlled: echoing the reported position keeps the user's
  // scroll; a new value (from `jumpTo`) moves the host.
  return <Column id="app" style={{ width: WIDTH, height: HEIGHT, boxSizing: 'border-box', padding: PAD, gap: GAP, backgroundColor: PAPER }}>
    <Scroll id="list" scrollY={list.scrollY} onScroll="list-scrolled" style={{ width: LIST_W, height: LIST_H, boxSizing: 'border-box', borderWidth: 1, borderStyle: 'solid', borderColor: LINE, borderRadius: 12, backgroundColor: CARD }}>
      <Column id="rows" style={{ position: 'absolute', left: 0, top: 0, width: ROW_W, height: list.count * ROW }}>
        {rows.map(i => listRow(i, { position: 'absolute', left: 0, top: i * ROW }))}
      </Column>
    </Scroll>
  </Column>
}

/** Apply an intent from the host. Returns `false` for other intents. */
export function updateVirtualList(list: VirtualList, intent: NativeUiSurfaceIntentProjection): boolean {
  if (intent.action !== 'list-scrolled')
    return false
  const y = intent.metadata?.scrollY
  if (typeof y === 'number')
    list.scrollY = y
  return true
}

/** Ask the host to show row `index` at the top of the viewport. */
export function jumpTo(list: VirtualList, index: number) {
  list.scrollY = Math.min(index * ROW, Math.max(0, list.count * ROW - list.viewport))
}

/** Compile, reading the viewport height from layout the first time. */
export function virtualListSurface(list: VirtualList): NativeUiSurfaceProjection {
  const surface = compileQuiTsxProjection(virtualListView(list))
  const viewport = nativeUiScrollMetrics(surface, 'list')!.viewport.height
  if (viewport === list.viewport)
    return surface
  list.viewport = viewport
  return compileQuiTsxProjection(virtualListView(list))
}
