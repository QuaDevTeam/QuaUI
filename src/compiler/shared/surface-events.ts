import type { NativeUiSurfaceEventsProjection } from '../model/surface.js'

/** The event names of `NativeUiSurfaceEventsProjection`, in wire order. */
export const nativeUiSurfaceEvents = ['keyDown', 'pointerDown', 'pointerUp', 'pointerMove', 'pointerEnter', 'pointerLeave', 'scroll'] as const satisfies readonly (keyof NativeUiSurfaceEventsProjection)[]
