/** @jsxImportSource @quajs/quaui */
import { describe, expect, it, vi } from 'vitest'
import {
  Backdrop,
  Box,
  Button,
  Checkbox,
  Column,
  Radio,
  Select,
  Slider,
  Switch,
  TextArea,
  TextField,
  ui,
} from '../src/jsx/index.js'
import { compileQuiTsxProjection, createQuiActions } from '../src/compiler/runtime.js'

const RUST_SAFE_DISPATCH_ACTION = /^[A-Za-z0-9._-]+$/

describe('createQuiActions and TSX callback lowering', () => {
  it('binds one change callback per choice control and sends the requested index', () => {
    const actions = createQuiActions()
    const onChange = vi.fn()
    const props = { selectedIndex: 0, options: ['Low', 'High'] as const, onChange }
    const tree = <Column>
      <Select id="size" {...props} />
      <Switch id="music" {...props} />
      <Slider id="level" {...props} />
    </Column>
    const { root } = compileQuiTsxProjection(tree, { actions })
    expect(actions.size).toBe(3)
    for (const { id, control } of root!.children!) {
      if (!control || !('options' in control) || !control.options) throw new Error(id)
      for (const [selectedIndex, { intent }] of control.options.entries()) {
        expect(intent.action).toBe(`cb.default.${id}.change`)
        expect(actions.dispatch(intent.action!, intent)).toBe(true)
        expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ metadata: { selectedIndex } }))
      }
    }
    expect(onChange).toHaveBeenCalledTimes(6)
  })

  it('lowers Button.onClick, Backdrop.onDismiss, TextField, Checkbox, Radio, Slider, Switch, Select, and node events into pure JSON intents', async () => {
    const calls: Array<{ name: string, payload: unknown }> = []
    const actions = createQuiActions({ scope: 'shop/panel' })

    const tree = (
      <Column id="shop-root" width={600} height={500}>
        <Backdrop id="backdrop" onDismiss={p => calls.push({ name: 'dismiss', payload: p })} />
        <Button id="buy-btn" onClick={p => calls.push({ name: 'buy', payload: p })}>Buy</Button>
        <Button id="static-btn" onClick={ui.close()}>Close</Button>
        <Button id="disabled-btn" disabled onClick={() => calls.push({ name: 'disabled', payload: null })}>Disabled</Button>
        <TextField
          id="name-input"
          value="Hero"
          onChange={p => calls.push({ name: 'text-change', payload: p.metadata })}
          onSubmit={async (p) => {
            await Promise.resolve()
            calls.push({ name: 'text-submit', payload: p.metadata })
          }}
        />
        <TextArea
          id="bio-input"
          value="Lines"
          onChange={p => calls.push({ name: 'bio-change', payload: p.metadata })}
        />
        <Checkbox
          id="opt-in"
          checked={false}
          onChange={p => calls.push({ name: 'check', payload: p.metadata })}
        />
        <Radio
          id="radio-a"
          name="tier"
          checked={true}
          onChange={p => calls.push({ name: 'radio', payload: p.metadata })}
        />
        <Slider
          id="volume-slider"
          selectedIndex={0}
          options={[
            { label: 'Low', intent: () => calls.push({ name: 'vol-low', payload: null }) },
            { label: 'High', intent: () => calls.push({ name: 'vol-high', payload: null }) },
          ]}
        />
        <Switch
          id="auto-switch"
          selectedIndex={1}
          options={[
            { label: 'Off', intent: () => calls.push({ name: 'auto-off', payload: null }) },
            { label: 'On', intent: () => calls.push({ name: 'auto-on', payload: null }) },
          ]}
        />
        <Select
          id="lang-select"
          selectedIndex={0}
          options={[
            { label: 'EN', intent: () => calls.push({ name: 'lang-en', payload: null }) },
            { label: 'ZH', intent: () => calls.push({ name: 'lang-zh', payload: null }) },
          ]}
        />
        <Box
          id="canvas-hit"
          onPointerMove={p => calls.push({ name: 'move', payload: p.metadata })}
          onKeyDown={p => calls.push({ name: 'key', payload: p.metadata })}
        />
      </Column>
    )

    const projection = compileQuiTsxProjection(tree, { actions })
    // Projection must be 100% pure JSON serializable (no functions leak across the pipeline).
    const cloned = JSON.parse(JSON.stringify(projection))
    const children = cloned.root.children
    const byId = new Map<string, any>(children.map((node: any) => [node.id, node]))

    const buyAction = byId.get('buy-btn').intent.action
    const dismissAction = byId.get('backdrop').intent.action
    const textChangeAction = byId.get('name-input').control.change.action
    const textSubmitAction = byId.get('name-input').control.submit.action
    const bioChangeAction = byId.get('bio-input').control.change.action
    const checkAction = byId.get('opt-in').control.change.action
    const radioAction = byId.get('radio-a').control.change.action
    const sliderHighAction = byId.get('volume-slider').control.options[1].intent.action
    const switchOffAction = byId.get('auto-switch').control.options[0].intent.action
    const selectZhAction = byId.get('lang-select').control.options[1].intent.action
    const moveAction = byId.get('canvas-hit').events.pointerMove.action
    const keyAction = byId.get('canvas-hit').events.keyDown.action

    for (const key of [
      buyAction,
      dismissAction,
      textChangeAction,
      textSubmitAction,
      bioChangeAction,
      checkAction,
      radioAction,
      sliderHighAction,
      switchOffAction,
      selectZhAction,
      moveAction,
      keyAction,
    ]) {
      expect(typeof key).toBe('string')
      expect(key).toMatch(RUST_SAFE_DISPATCH_ACTION)
      expect(key).not.toContain(':')
      expect(key).not.toContain('/')
      expect(actions.has(key)).toBe(true)
    }

    expect(byId.get('static-btn').intent).toMatchObject({ event: 'ui/intent', action: 'close' })
    expect(byId.get('disabled-btn').intent).toBeUndefined()

    expect(actions.dispatch(dismissAction, { surfaceKey: 'runtime/pkg/shop' })).toBe(true)
    expect(actions.dispatch(buyAction, { nodeId: 'buy-btn' })).toBe(true)
    expect(actions.dispatch(textChangeAction, { metadata: { value: 'Heroine' } })).toBe(true)
    await expect(actions.dispatch(textSubmitAction, { metadata: { value: 'Heroine' } })).resolves.toBe(true)
    expect(actions.dispatch(bioChangeAction, { metadata: { value: 'Updated' } })).toBe(true)
    expect(actions.dispatch(checkAction, { metadata: { checked: true } })).toBe(true)
    expect(actions.dispatch(radioAction, { metadata: { checked: true } })).toBe(true)
    expect(actions.dispatch(sliderHighAction)).toBe(true)
    expect(actions.dispatch(switchOffAction)).toBe(true)
    expect(actions.dispatch(selectZhAction)).toBe(true)
    expect(actions.dispatch(moveAction, { metadata: { x: 42, y: 17 } })).toBe(true)
    expect(actions.dispatch(keyAction, { metadata: { key: 'Enter', code: 'Enter' } })).toBe(true)
    expect(actions.dispatch('cb.unknown.action')).toBe(false)

    expect(calls.map(c => c.name)).toEqual([
      'dismiss',
      'buy',
      'text-change',
      'text-submit',
      'bio-change',
      'check',
      'radio',
      'vol-high',
      'auto-off',
      'lang-zh',
      'move',
      'key',
    ])
    expect(calls[2].payload).toEqual({ value: 'Heroine' })
    expect(calls[10].payload).toEqual({ x: 42, y: 17 })

    actions.clear()
    expect(actions.size).toBe(0)
    expect(actions.dispatch(buyAction)).toBe(false)
  })

  it('throws a clear TypeError when a function callback is passed without compileQuiTsxProjection({ actions })', () => {
    expect(() => compileQuiTsxProjection(<Button id="b1" onClick={() => {}} >Go</Button>)).toThrow(
      /compileQuiTsxProjection\(\{ actions \}\)/,
    )
  })

  it('produces collision-free, Rust-safe dispatch identifiers for idless siblings and special characters', () => {
    const a = vi.fn()
    const b = vi.fn()
    const c = vi.fn()
    const d = vi.fn()
    const actions = createQuiActions({ scope: 'pkg:a/v1' })

    const projection = compileQuiTsxProjection(
      <Column width={400} height={300}>
        <Button onClick={a}>First</Button>
        <Button onClick={b}>Second</Button>
        <Button id="item:1" onClick={c}>Colon</Button>
        <Button id="item_1" onClick={d}>Underscore</Button>
      </Column>,
      { actions },
    )

    const keys = projection.root!.children!.map(child => child.intent!.action!)
    expect(new Set(keys).size).toBe(4)
    for (const key of keys) {
      expect(key).toMatch(RUST_SAFE_DISPATCH_ACTION)
    }

    actions.dispatch(keys[0])
    actions.dispatch(keys[1])
    actions.dispatch(keys[2])
    actions.dispatch(keys[3])
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)
    expect(c).toHaveBeenCalledTimes(1)
    expect(d).toHaveBeenCalledTimes(1)
    const binder = createQuiActions()
    const first = binder.bind(' item ', 'click', a)
    expect(() => binder.bind('item', 'click', b)).toThrow(/Ambiguous QuaUI action/)
    expect(binder.dispatch(first.action!)).toBe(true)
    expect(a).toHaveBeenCalledTimes(2)
    expect(b).toHaveBeenCalledTimes(1)
  })
})
