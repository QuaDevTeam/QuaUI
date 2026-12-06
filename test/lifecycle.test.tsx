// @vitest-environment happy-dom
/** @jsxImportSource @quajs/quaui */
import { describe, expect, it } from 'vitest'
import { Box, Button, Embed, Text } from '../src/jsx/index.js'
import { compileQuiTsxProjection, SurfaceLifecycle, type NativeUiSurfaceIntentProjection as Intent } from '../src/compiler/runtime.js'
import { createDomSurface } from '../src/web/surface.js'
import { renderSceneSurface } from '../src/scene/surface.js'

const hooks = { onMount: 'setup', onUpdate: 'update', onUnmount: 'release' }
function tree(value: string, replace = false) {
  return compileQuiTsxProjection(<Box id="root" {...hooks}>
    {replace ? <Button id="item" disabled {...hooks}>{value}</Button> : <Text id="item" {...hooks}>{value}</Text>}
  </Box>).root!
}
const event = (intent: Intent) => [intent.metadata!.nodeId, intent.metadata!.phase].join('/')
describe('committed component lifetimes', () => {
  it('dispatches after DOM reconciliation, including replacement and final cleanup', () => {
    const container = document.createElement('div')
    const events: string[] = []
    const dom = createDomSurface({ container, onIntent(intent) {
      events.push(event(intent))
      if (intent.metadata?.phase === 'mount') expect(container.children.length).toBe(1)
    } })
    dom.update(tree('One'))
    dom.update(tree('One'))
    dom.refreshAssets()
    dom.update(tree('Two'))
    dom.update(tree('Two', true))
    dom.dispose()
    dom.dispose()
    expect(events).toEqual(['root/mount', 'item/mount', 'root/update', 'item/update', 'item/unmount', 'root/update', 'item/mount', 'item/unmount', 'root/unmount'])
    expect(container.children.length).toBe(0)
  })

  it('finishes a committed batch before teardown initiated inside a hook', () => {
    const events: string[] = []
    const dom = createDomSurface({ container: document.createElement('div'), onIntent(intent) {
      events.push(event(intent))
      if (events.length === 1) dom.dispose()
    } })
    dom.update(tree('One'))
    dom.update(tree('Ignored'))
    expect(events).toEqual(['root/mount', 'item/mount', 'item/unmount', 'root/unmount'])
  })

  it('delivers the rest of a teardown when one component callback throws', () => {
    const events: string[] = []
    const lifecycle = new SurfaceLifecycle(intent => {
      events.push(event(intent))
      if (event(intent) === 'item/unmount') throw new Error('item cleanup failed')
    })
    lifecycle.commit(tree('First'))
    expect(() => lifecycle.dispose()).toThrow('item cleanup failed')
    lifecycle.dispose()
    expect(events).toEqual(['root/mount', 'item/mount', 'item/unmount', 'root/unmount'])
  })

  it('releases sibling resources and lifecycle hooks if an embedded host fails on close or unmount', () => {
    const container = document.createElement('div')
    const errors: unknown[] = [], released: string[] = []
    const dom = createDomSurface({ container, onError: error => errors.push(error),
      onIntent: intent => released.push(event(intent)),
      embeds: {
        bad: () => ({ dispose() { throw new Error('embedded player') } }),
        peer: () => ({ dispose() { released.push('peer/disposed') } }),
      },
    })
    dom.update(compileQuiTsxProjection(<Box id="root" onUnmount="closed"><Embed id="bad" /><Embed id="peer" /></Box>).root)
    dom.dispose()
    expect((errors[0] as Error).message).toBe('embedded player')
    expect(released).toEqual(['peer/disposed', 'root/unmount'])
    expect(container.childElementCount).toBe(0)

    const unmountContainer = document.createElement('div')
    const unmounted: string[] = []
    const view = createDomSurface({ container: unmountContainer,
      onIntent: intent => unmounted.push(event(intent)),
      embeds: {
        bad: () => ({ dispose() { throw new Error('embedded unmount') } }),
        peer: () => ({ dispose() { unmounted.push('peer/disposed') } }),
      },
    })
    view.update(compileQuiTsxProjection(<Box id="root" onUnmount="closed"><Embed id="bad" /><Embed id="peer" /></Box>).root)
    expect(() => view.update(undefined)).toThrow('embedded unmount')
    expect(unmounted).toEqual(['peer/disposed', 'root/unmount'])
    expect(unmountContainer.childElementCount).toBe(0)
    view.dispose()
  })

  it('keeps stable component identity across moves and two roots with matching IDs', () => {
    const mounts = [0, 0], unmounts = [0, 0]
    const sessions = [0, 1].map(i => createDomSurface({ container: document.createElement('div'), actions: {
      setup: () => { mounts[i]++ }, release: () => { unmounts[i]++ },
    } }))
    const view = (move: boolean) => {
      const child = <Text id="item" onMount="setup" onUnmount="release">Saved</Text>
      return compileQuiTsxProjection(<Box id="root"><Box id="a">{!move && child}</Box><Box id="b">{move && child}</Box></Box>).root!
    }
    sessions.forEach(s => s.update(view(false)))
    sessions[0].update(view(true))
    sessions[1].update(undefined)
    expect(mounts).toEqual([1, 1])
    expect(unmounts).toEqual([0, 1])
    sessions.forEach(s => s.dispose())
    expect(unmounts).toEqual([1, 1])
  })

  it('compares the committed state even when a host reuses and mutates its tree', () => {
    const events: string[] = []
    const lifecycle = new SurfaceLifecycle(intent => events.push(event(intent)))
    const root = tree('Initial')
    const item = root.children![0]
    const bindings = item.lifecycle
    delete item.lifecycle
    delete root.lifecycle
    lifecycle.commit(root)
    item.lifecycle = bindings
    lifecycle.commit(root)
    item.text = 'Changed'
    lifecycle.commit(root)
    lifecycle.commit(root)
    root.children = []
    lifecycle.commit(root)
    root.children = [item]
    lifecycle.commit(root)
    lifecycle.dispose()
    expect(events).toEqual(['item/update', 'item/update', 'item/unmount', 'item/mount', 'item/unmount'])
  })

  it('replaces a mutated DOM component and ignores input from its retired element', () => {
    const container = document.createElement('div'), actions: string[] = []
    const dom = createDomSurface({ container, onIntent: intent => actions.push(intent.action!) })
    const root = compileQuiTsxProjection(<Button id="first" onClick="tap" onMount="open" onUnmount="end">One</Button>).root!
    dom.update(root)
    const old = container.querySelector('button')!
    root.kind = 'Text'
    dom.update(root)
    expect(container.querySelector('button')).toBeNull()
    old.click()
    root.id = 'next'
    dom.update(root)
    const active = container.firstElementChild
    dom.update(root)
    expect(container.firstElementChild).toBe(active)
    expect(container.childElementCount).toBe(1)
    dom.dispose()
    expect(actions).toEqual(['open', 'end', 'open', 'end', 'open', 'end'])
  })

  it('only delivers hooks for successful current scene builds', async () => {
    const events: string[] = []
    const lifecycle = new SurfaceLifecycle(intent => events.push(event(intent)))
    const nodes = { createNode: () => 1, setNodeTransform() {}, setNodeText() {}, setNodeSprite() {} }
    const stale = lifecycle.begin()
    await renderSceneSurface(tree('One'), 0, { nodes, lifecycle })
    stale(tree('Out of order'))
    await expect(renderSceneSurface(tree('Uncommitted'), 0, {
      nodes, lifecycle, onNode() { throw new Error('host failed') },
    })).rejects.toThrow('host failed')
    await renderSceneSurface(tree('One'), 0, { nodes, lifecycle })
    const pending = lifecycle.begin()
    lifecycle.dispose()
    pending(tree('Too late'))
    expect(events).toEqual(['root/mount', 'item/mount', 'item/unmount', 'root/unmount'])
  })
})
