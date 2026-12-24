import type { NativeUiSurfaceEventsProjection } from '../model/surface.js'

/** The event names of `NativeUiSurfaceEventsProjection`, in wire order. */
export const nativeUiSurfaceEvents = ['keyDown', 'pointerDown', 'pointerUp', 'pointerMove', 'pointerEnter', 'pointerLeave', 'scroll', 'focus', 'blur', 'wheel', 'contextMenu', 'doubleClick', 'dragStart', 'drag', 'dragEnd', 'dragEnter', 'dragLeave', 'drop'] as const satisfies readonly (keyof NativeUiSurfaceEventsProjection)[]
