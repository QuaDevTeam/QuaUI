import type { NativeUiSurfaceIntentProjection as Intent, NativeUiSurfaceNodeProjection as Node } from '../model/surface.js'

export type LifecyclePhase = 'mount' | 'update' | 'unmount'
export type LifecycleBindings = Partial<Record<LifecyclePhase, Intent>>

function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>
  const keys = Object.keys(left).filter(key => left[key] !== undefined)
  return keys.length === Object.keys(right).filter(key => right[key] !== undefined).length
    && keys.every(key => Object.hasOwn(right, key) && equal(left[key], right[key]))
}

function hasBindings(node: Node): boolean {
  return !!node.lifecycle || !!node.children?.some(hasBindings)
}

function visit(node: Node, enter?: (node: Node) => void, leave?: (node: Node) => void) {
  enter?.(node)
  for (const child of node.children ?? []) visit(child, enter, leave)
  leave?.(node)
}

function sameComponent(a: Node, b: Node | undefined): boolean {
  return a.kind === b?.kind && a.control?.kind === b.control?.kind
}

function notify(intents: Intent[], node: Node, phase: LifecyclePhase) {
  const intent = node.lifecycle?.[phase]
  if (intent) intents.push({ ...intent, metadata: { ...intent.metadata, nodeId: node.id, phase } })
}

function componentType(node: Node): string {
  return node.control ? `${node.kind}/${node.control.kind}` : node.kind
}

// Copy the serializable fields of a projection, including reactive proxies supplied by a host.
function copyValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(copyValue)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copyValue(item)]))
}

/** Changes to one committed, immutable surface. Paint and asset refreshes do not advance it. */
export function nativeUiLifecycleIntents(next?: Node, previous?: Node): Intent[] {
  const intents: Intent[] = []
  if (next === previous || (!(next && hasBindings(next)) && !(previous && hasBindings(previous)))) return intents
  const before = new Map<string, Node>(), after = new Map<string, Node>()
  if (next) visit(next, node => after.set(node.id, node))
  if (previous) visit(previous, node => before.set(node.id, node), node => {
    if (!sameComponent(node, after.get(node.id))) notify(intents, node, 'unmount')
  })
  if (next) visit(next, node => {
    const old = before.get(node.id)
    if (!sameComponent(node, old)) notify(intents, node, 'mount')
    else if (node.lifecycle?.update && !equal(node, old)) notify(intents, node, 'update')
  })
  return intents
}

/** One instance per independently presented surface. Dispatches reentrant commits in FIFO order. */
export class SurfaceLifecycle {
  private root?: Node
  // Unobserved screens retain identities only, for a hook added on a later commit.
  private readonly unobserved = new Map<string, string>()
  private revision = 0
  private disposed = false
  private delivering = false
  private pending: Intent[] = []

  constructor(private readonly dispatch: (intent: Intent) => void) {}

  /** Await a scene build, then commit only if it is still the latest build. */
  begin(): (root: Node) => void {
    const revision = ++this.revision
    return root => { if (revision === this.revision) this.commit(root) }
  }

  /** Adopt a surface. `after` follows its lifecycle intents, as focus changes do. */
  commit(root?: Node, after: readonly Intent[] = []): void {
    if (this.disposed) return
    this.revision++
    const observed = !!root && hasBindings(root)
    let intents: Intent[]
    if (observed && this.unobserved.size) {
      intents = []
      visit(root, node => {
        if (node.lifecycle)
          notify(intents, node, this.unobserved.get(node.id) === componentType(node) ? 'update' : 'mount')
      })
    }
    else intents = observed || this.root ? nativeUiLifecycleIntents(root, this.root) : []
    this.unobserved.clear()
    if (root && !observed) visit(root, node => { this.unobserved.set(node.id, componentType(node)) })
    // Callers can mutate their projection between commits or from inside a callback.
    this.root = observed ? copyValue(root) as Node : undefined
    this.deliver([...intents, ...after])
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    const intents = nativeUiLifecycleIntents(undefined, this.root)
    this.root = undefined
    this.unobserved.clear()
    this.deliver(intents)
  }

  private deliver(intents: readonly Intent[]) {
    if (!intents.length) return
    for (const intent of intents) this.pending.push(intent)
    if (this.delivering) return
    this.delivering = true
    const errors: unknown[] = []
    try {
      for (let index = 0; index < this.pending.length; index++) {
        try { this.dispatch(this.pending[index]) }
        catch (error) { errors.push(error) }
      }
    }
    finally {
      this.pending.length = 0
      this.delivering = false
    }
    if (errors.length === 1) throw errors[0]
    if (errors.length > 1) throw new AggregateError(errors, 'component lifecycle callbacks failed')
  }
}
