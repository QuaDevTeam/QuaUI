import type { QuiActionCallback, QuiActionPayload } from '../../jsx/types.js'
import type { NativeUiSurfaceIntentProjection } from '../model/types.js'

export interface CreateQuiActionsOptions {
  /** Optional scope identifier prefixed into generated action keys (e.g. surface id). */
  scope?: string
}

export interface QuiActionsBinder {
  /** Bind a TSX callback for a node and slot, returning a pure JSON intent projection. */
  bind(nodeId: string, slot: string, callback: QuiActionCallback): NativeUiSurfaceIntentProjection
  /** Dispatch a ui/intent action to its bound callback. Returns false if unbound. */
  dispatch(action: string, payload?: QuiActionPayload): boolean | Promise<boolean>
  /** Check whether a generated action key is currently bound. */
  has(action: string): boolean
  /** Clear all bound callbacks (for instance on surface unmount). */
  clear(): void
  /** Number of currently bound callbacks. */
  readonly size: number
}

const SAFE_SEGMENT_PATTERN = /^[A-Za-z0-9_-]+$/
const MAX_SEGMENT_LENGTH = 48

function hashSegment(input: string): string {
  // Keep long and non-ASCII identifiers short enough for native dispatch.
  let hash = 0x811C9DC5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(36)
}

function sanitizeSegment(raw: string, fallback: string): string {
  const trimmed = raw.trim()
  if (!trimmed)
    return fallback
  if (SAFE_SEGMENT_PATTERN.test(trimmed) && trimmed.length <= MAX_SEGMENT_LENGTH)
    return trimmed
  const cleaned = trimmed
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, MAX_SEGMENT_LENGTH - 9)
  const suffix = hashSegment(trimmed)
  return cleaned ? `${cleaned}_${suffix}` : `${fallback}_${suffix}`
}

/**
 * Create a logic-layer callback registry for QuaUI TSX compilation.
 *
 * Callbacks stay strictly on the logic layer and are lowered during
 * `compileQuiTsxProjection(tree, { actions })` into deterministic pure-JSON
 * `{ event: 'ui/intent', action: 'cb.<scope>.<nodeId>.<slot>' }` projections
 * that pass Rust wgpu dispatch-identifier validation without crossing the
 * renderer boundary as functions.
 */
export function createQuiActions(options: CreateQuiActionsOptions = {}): QuiActionsBinder {
  const scopeSegment = sanitizeSegment(options.scope ?? 'default', 'default')
  const handlers = new Map<string, { nodeId: string, slot: string, callback: QuiActionCallback }>()

  return {
    bind(nodeId: string, slot: string, callback: QuiActionCallback): NativeUiSurfaceIntentProjection {
      const nodeSegment = sanitizeSegment(nodeId, 'node')
      const slotSegment = sanitizeSegment(slot, 'action')
      const action = `cb.${scopeSegment}.${nodeSegment}.${slotSegment}`
      const prior = handlers.get(action)
      if (prior && (prior.nodeId !== nodeId || prior.slot !== slot))
        throw new Error(`Ambiguous QuaUI action "${action}" for nodes "${prior.nodeId}" and "${nodeId}".`)
      handlers.set(action, { nodeId, slot, callback })
      return {
        event: 'ui/intent',
        action,
      }
    },

    dispatch(action: string, payload: QuiActionPayload = {}): boolean | Promise<boolean> {
      const callback = handlers.get(action)?.callback
      if (!callback)
        return false
      const result = callback({
        event: payload.event ?? 'ui/intent',
        action: payload.action ?? action,
        ...(payload.nodeId !== undefined ? { nodeId: payload.nodeId } : {}),
        ...(payload.surfaceKey !== undefined ? { surfaceKey: payload.surfaceKey } : {}),
        ...(payload.choiceId !== undefined ? { choiceId: payload.choiceId } : {}),
        ...(payload.metadata !== undefined ? { metadata: payload.metadata } : {}),
      })
      if (result !== null && typeof result === 'object' && typeof (result as PromiseLike<void>).then === 'function')
        return Promise.resolve(result).then(() => true)
      return true
    },

    has(action: string): boolean {
      return handlers.has(action)
    },

    clear(): void {
      handlers.clear()
    },

    get size(): number {
      return handlers.size
    },
  }
}
