import type { QuiIntent } from './types.js'

export function makeIntent(
  event: QuiIntent['event'],
  action?: string,
  choiceId?: string,
  metadata?: QuiIntent['metadata'],
): QuiIntent {
  return { __quiIntent: true, event, action, choiceId, metadata }
}

/** A named application action with optional serializable parameters. */
export function action(name: string, metadata?: QuiIntent['metadata']): QuiIntent {
  return makeIntent('ui/intent', name, undefined, metadata)
}

/**
 * Actions for the `ui` namespace (screen / overlay navigation).
 * Pass the result to onClick, onDismiss or a control option.
 *
 * The navigation target travels in `metadata.arg0`: the canonical payload
 * fields `action` / `choiceId` / `elementId` are reserved and any metadata key
 * colliding with them is dropped by the native renderer bridge.
 */
export const ui = {
  open: (target: string): QuiIntent =>
    makeIntent('ui/intent', 'open', undefined, { arg0: target }),

  close: (target: string): QuiIntent =>
    makeIntent('ui/intent', 'close', undefined, { arg0: target }),

  block: (target: string): QuiIntent =>
    makeIntent('ui/intent', 'block', undefined, { arg0: target }),

  back: (): QuiIntent =>
    makeIntent('ui/intent', 'back'),

  toggle: (target: string): QuiIntent =>
    makeIntent('ui/intent', 'toggle', undefined, { arg0: target }),

  confirm: (target: string): QuiIntent =>
    makeIntent('ui/intent', 'confirm', undefined, { arg0: target }),
} as const

/** Type-guard to distinguish QuiIntent objects from other values. */
export function isQuiIntent(value: unknown): value is QuiIntent {
  return (
    typeof value === 'object'
    && value !== null
    && (value as QuiIntent).__quiIntent === true
  )
}
