import type { NativeUiSurfaceIntentProjection as Intent, NativeUiSurfaceProjection } from '@quajs/quaui/runtime'
import { initialTodos, update } from './model.js'
import { HEIGHT, todoSurface, WIDTH } from './view.js'

const intent = (action: string, metadata?: Intent['metadata']): Intent =>
  ({ event: 'ui/intent', action, ...(metadata ? { metadata } : {}) })
const typed = (value: string) => intent('draft', { value })

/** One host report and, optionally, the frame expected after it at a stage size. */
export interface SessionStep {
  intent?: Intent
  stage?: { width: number, height: number }
  surface?: NativeUiSurfaceProjection
}

/**
 * The intents a host would report during a short session. Both apps replay it:
 * the TSX test writes the frames to `examples/todo/fixtures/session.json`, and
 * the Rust test checks that its own frames match them.
 */
export const session: readonly (Omit<SessionStep, 'surface'> & { snapshot?: true })[] = [
  { snapshot: true },
  { intent: typed('Buy oat milk') },
  // Enter reports the field's text with the submit intent.
  { intent: intent('add', { value: 'Buy oat milk' }) },
  { intent: typed('Water the plants') },
  // The Add button uses the draft.
  { intent: intent('add') },
  { intent: typed('  Book the dentist  ') },
  { intent: intent('add', { value: '  Book the dentist  ' }) },
  { intent: intent('add', { value: '   ' }) },
  { intent: intent('toggle', { id: 2, checked: true }) },
  { intent: typed('Call grandma'), snapshot: true },
  // Drag the third task over the first, over nothing, and onto the first.
  { intent: intent('lift', { id: 3 }) },
  { intent: intent('over', { id: 1 }), snapshot: true },
  { intent: intent('out', { id: 1 }) },
  { intent: intent('over', { id: 1 }) },
  { intent: intent('drop', { id: 1, data: '3' }) },
  { intent: intent('put-down') },
  // The menu fits where it opens, then has to move away from the corner.
  { intent: intent('menu', { id: 3, stageX: 200, stageY: 260.5 }), snapshot: true },
  { intent: intent('menu-key', { key: 'Tab' }) },
  { intent: intent('shift', { id: 3, by: 1 }) },
  { intent: intent('menu', { id: 2, stageX: 470, stageY: 630 }), snapshot: true },
  { intent: intent('menu-key', { key: 'Escape' }) },
  { intent: intent('menu', { id: 2, stageX: 10, stageY: 10 }) },
  { intent: intent('close-menu') },
  // Past the end nothing moves.
  { intent: intent('shift', { id: 2, by: 1 }) },
  { intent: intent('sort', { sort: 'newest' }), snapshot: true },
  { intent: intent('sort', { sort: 'open' }), snapshot: true },
  { intent: intent('sort', { sort: 'later' }) },
  { intent: intent('filter', { filter: 'active' }), snapshot: true },
  { intent: intent('filter', { filter: 'done' }), snapshot: true },
  { intent: intent('toggle-all') },
  { intent: intent('filter', { filter: 'all' }) },
  // Minimum, fractional compact and large stages in the same session.
  { stage: { width: 240, height: 256 }, snapshot: true },
  { stage: { width: 300.5, height: 400.25 }, snapshot: true },
  { stage: { width: 720, height: 900 }, snapshot: true },
  { intent: intent('toggle-all') },
  { intent: intent('remove', { id: 1 }) },
  { intent: intent('filter', { filter: 'done' }), snapshot: true },
  { intent: intent('clear-done') },
  { intent: intent('filter', { filter: 'all' }) },
  { intent: intent('clear-done') },
  { intent: intent('toggle-all') },
  { intent: intent('clear-done'), snapshot: true },
]

/** Replay the session and record each snapshot frame. */
export function replaySession(): SessionStep[] {
  let todos = initialTodos()
  let stage = { width: WIDTH, height: HEIGHT }
  return session.map(({ intent, stage: next, snapshot }) => {
    if (intent) todos = update(todos, intent)
    if (next) stage = next
    return {
      ...(intent ? { intent } : {}),
      ...(next ? { stage: next } : {}),
      ...(snapshot ? { surface: todoSurface(todos, stage.width, stage.height) } : {}),
    }
  })
}
