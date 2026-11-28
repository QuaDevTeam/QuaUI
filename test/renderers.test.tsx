// @vitest-environment happy-dom
/** @jsxImportSource @quajs/quaui */
import { Button, Panel, ui } from '@quajs/quaui'
import { jsxDEV } from '@quajs/quaui/jsx-dev-runtime'
import { analyzeQssSource, compileQuiTsxProjection } from '@quajs/quaui/runtime'
import { renderSceneSurface } from '@quajs/quaui/scene'
import { createDomSurface } from '@quajs/quaui/web'
import { expect, it, vi } from 'vitest'

it('renders the same styled TSX button through DOM and scene host entries', async () => {
  const markup = <Panel id="panel" width={160} height={96}>
    <Button id="accept" class="primary" onClick={ui.confirm('accept')}>Accept</Button>
  </Panel>
  const qss = analyzeQssSource('Button.primary { left: 12px; top: 8px; width: 80px; height: 32px; color: #123456; }')
  expect(qss.diagnostics).toEqual([])
  const root = compileQuiTsxProjection(markup, { qss }).root!
  const onIntent = vi.fn()
  const container = document.createElement('div')
  const surface = createDomSurface({ container, onIntent })
  surface.update(root)
  const button = container.querySelector('button')!
  expect([button.textContent, button.style.left, button.style.width]).toEqual(['Accept', '12px', '80px'])
  button.click()
  expect(onIntent).toHaveBeenCalledWith(root.children![0]!.intent)

  const nodes = {
    createNode: (_kind: string, { name }: { name?: string }) => name!,
    setNodeTransform: vi.fn(),
    setNodeText: vi.fn(),
    setNodeSprite: vi.fn(),
  }
  await renderSceneSurface(root, 'host', { nodes })
  expect(nodes.setNodeTransform).toHaveBeenCalledWith('accept', expect.objectContaining({ x: 12, y: 8, width: 80, height: 32 }))
  expect(nodes.setNodeText).toHaveBeenCalledWith('accept', 'Accept', expect.objectContaining({ color: '#123456' }))
  surface.dispose()
  expect(container.children).toHaveLength(0)
  expect(jsxDEV('Text', { id: 'dev' })?.id).toBe('dev')
})
