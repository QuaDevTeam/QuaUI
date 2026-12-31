// Authoring shortcuts. Hosts receive ordinary nodes, including for hit testing,
// keyboard focus and backdrop dismissal. See native/src/author/overlays.rs.
import type { NativeUiSurfaceRect as Rect } from '../compiler/model/surface.js'
import { Backdrop, Panel, Stack } from './components.js'
import type { ActionBinding, PanelProps, QuiNode, StackProps, UiStyle } from './types.js'

interface OverlayProps extends Pick<PanelProps, 'children' | 'class' | 'style'>,
  Pick<StackProps, 'show' | 'role' | 'ariaLabel' | 'onKeyDown'> {
  id: string
  /** Current logical stage size. Mount as a sibling of the page. */
  stage: Pick<Rect, 'width' | 'height'>
  /** The application closes the layer in response to this intent. */
  onDismiss: ActionBinding
  backdropStyle?: UiStyle
  zIndex?: number
}

export interface DialogProps extends OverlayProps {
  width: number
  height: number
}

export interface PopupProps extends DialogProps {
  /** A client rect in stage coordinates. A point opens a context menu. */
  anchor: Pick<Rect, 'x' | 'y'> & Partial<Pick<Rect, 'width' | 'height'>>
}

export interface DrawerProps extends OverlayProps {
  side: 'left' | 'right' | 'top' | 'bottom'
  /** Width on the left/right, height on the top/bottom. */
  size: number
}

const length = (n: number) => Number.isFinite(n) ? Math.max(0, n) : 0

function overlay(props: OverlayProps, place: (w: number, h: number) => Rect, dim = true): QuiNode {
  const { id, stage, onDismiss, onKeyDown, show, role = 'dialog', ariaLabel, zIndex = 1 } = props
  const width = length(stage.width), height = length(stage.height)
  return Stack({
    id, x: 0, y: 0, width, height, modal: true, show, role, ariaLabel, onKeyDown,
    style: { zIndex },
    children: [
      Backdrop({
        id: `${id}-backdrop`, x: 0, y: 0, width, height, onDismiss,
        style: { cursor: 'default', ...(dim && { backgroundColor: '#00000066' }), ...props.backdropStyle },
      }),
      Panel({
        id: `${id}-panel`, ...place(width, height), class: props.class, children: props.children,
        style: { boxSizing: 'border-box', overflow: 'hidden', zIndex: 0, backgroundColor: '#24262b', ...props.style },
      }),
    ],
  })
}

/** A centered modal dialog. Put autoFocus on its initial control. */
export function Dialog(props: DialogProps): QuiNode {
  return overlay(props, (w, h) => {
    const width = Math.min(length(props.width), w), height = Math.min(length(props.height), h)
    return { x: (w - width) / 2, y: (h - height) / 2, width, height }
  })
}

/** A modal drawer flush with a stage edge. */
export function Drawer(props: DrawerProps): QuiNode {
  return overlay(props, (w, h) => {
    const { side } = props
    const vertical = side === 'left' || side === 'right'
    const width = vertical ? Math.min(length(props.size), w) : w
    const height = vertical ? h : Math.min(length(props.size), h)
    return { x: side === 'right' ? w - width : 0, y: side === 'bottom' ? h - height : 0, width, height }
  })
}

/** A light-dismiss popup. Prefer below the anchor, flip above, then clamp. */
export function Popup(props: PopupProps): QuiNode {
  return overlay(props, (w, h) => {
    const { anchor } = props
    const width = Math.min(length(props.width), w), height = Math.min(length(props.height), h)
    const x = Math.min(length(anchor.x), w - width)
    const top = Number.isFinite(anchor.y) ? anchor.y : 0
    const below = top + length(anchor.height ?? 0)
    const y = below + height <= h || h - below >= top ? below : top - height
    return { x, y: Math.max(0, Math.min(y, h - height)), width, height }
  }, false)
}
