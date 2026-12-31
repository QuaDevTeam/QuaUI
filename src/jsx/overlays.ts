// Authoring shortcuts. Hosts receive ordinary nodes, including for hit testing,
// keyboard focus and backdrop dismissal. See native/src/author/overlays.rs.
import type { NativeUiSurfaceRect as Rect } from '../compiler/model/surface.js'
import { Backdrop, Panel, Stack } from './components.js'
import { flattenChildren } from './jsx-runtime.js'
import type { ActionBinding, BackdropProps, PanelProps, QuiChildren, QuiNode, StackProps, UiStyle } from './types.js'

type PartProps<T> = Omit<T, 'id' | 'x' | 'y' | 'width' | 'height' | 'children'>

/** Common props and events apply to the modal Stack. `class` and `style` style the panel. */
export interface OverlayProps extends Omit<StackProps, 'x' | 'y' | 'width' | 'height' | 'modal'> {
  id: string
  /** Current logical stage size. Mount as a sibling of the page. */
  stage: Pick<Rect, 'width' | 'height'>
  /** The application closes the layer in response to this intent. */
  onDismiss: ActionBinding
  /** Optional layout inside the hit-tested panel. Slots follow its own children. */
  container?: QuiNode | null
  /** In document order: header, close button, children, footer. */
  header?: QuiChildren
  /** Supply a button or an icon. An explicit onClick takes precedence over onDismiss. */
  closeButton?: QuiNode | null | false
  footer?: QuiChildren
  /** Panel props override the corresponding `class` and `style` defaults. */
  panel?: PartProps<PanelProps>
  /** Override `backdropStyle` or the backdrop's click and default Escape action. */
  backdrop?: PartProps<BackdropProps>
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

function overlay({
  id, stage, onDismiss, role = 'dialog', zIndex = 1, class: panelClass, style,
  panel, backdrop, backdropStyle, container, header, closeButton, children, footer, ...layer
}: OverlayProps, place: (w: number, h: number) => Rect): QuiNode {
  const width = length(stage.width), height = length(stage.height)
  // Slot nodes can be shared across overlays. Keep the original nodes intact.
  const close = closeButton && closeButton.props.onClick == null && closeButton.props.onDismiss == null
    ? { ...closeButton, props: { ...closeButton.props, onClick: onDismiss } }
    : closeButton
  const slots = [header, close, children, footer]
  const content = container ? { ...container, children: [...container.children, ...flattenChildren(slots)] } : slots
  return Stack({
    ...layer, id, x: 0, y: 0, width, height, modal: true, role,
    style: { zIndex },
    children: [
      Backdrop({
        ...backdrop, id: `${id}-backdrop`, x: 0, y: 0, width, height, children: undefined,
        onDismiss: backdrop?.onDismiss ?? onDismiss,
        style: { cursor: 'default', ...backdropStyle, ...backdrop?.style },
      }),
      Panel({
        ...panel, id: `${id}-panel`, ...place(width, height), children: content,
        class: panel?.class ?? panelClass,
        style: { boxSizing: 'border-box', overflow: 'hidden', zIndex: 0, ...style, ...panel?.style },
      }),
    ],
  })
}

/** A centered modal dialog. Put autoFocus on its initial control. */
export function Dialog({ width: panelWidth, height: panelHeight, ...props }: DialogProps): QuiNode {
  return overlay(props, (w, h) => {
    const width = Math.min(length(panelWidth), w), height = Math.min(length(panelHeight), h)
    return { x: (w - width) / 2, y: (h - height) / 2, width, height }
  })
}

/** A modal drawer flush with a stage edge. */
export function Drawer({ side, size, ...props }: DrawerProps): QuiNode {
  return overlay(props, (w, h) => {
    const vertical = side === 'left' || side === 'right'
    const width = vertical ? Math.min(length(size), w) : w
    const height = vertical ? h : Math.min(length(size), h)
    return { x: side === 'right' ? w - width : 0, y: side === 'bottom' ? h - height : 0, width, height }
  })
}

/** A light-dismiss popup. Prefer below the anchor, flip above, then clamp. */
export function Popup({ anchor, width: panelWidth, height: panelHeight, ...props }: PopupProps): QuiNode {
  return overlay(props, (w, h) => {
    const width = Math.min(length(panelWidth), w), height = Math.min(length(panelHeight), h)
    const x = Math.min(length(anchor.x), w - width)
    const top = Number.isFinite(anchor.y) ? anchor.y : 0
    const below = top + length(anchor.height ?? 0)
    const y = below + height <= h || h - below >= top ? below : top - height
    return { x, y: Math.max(0, Math.min(y, h - height)), width, height }
  })
}
