// Public API for @quajs/quaui
// Import components and action helpers; the JSX runtime is resolved
// automatically via tsconfig "jsxImportSource": "@quajs/quaui".

export {
  Audio,
  Backdrop,
  Box,
  Button,
  Canvas,
  Checkbox,
  Column,
  defineQuiEmbed,
  Divider,
  Embed,
  FilePicker,
  Grid,
  Image,
  Label,
  Layer,
  Panel,
  Progress,
  Radio,
  RichText,
  Row,
  SafeArea,
  Scroll,
  Select,
  Slider,
  Spacer,
  Span,
  Stack,
  Switch,
  Table,
  TableCell,
  TableRow,
  Text,
  TextArea,
  TextField,
  Video,
} from './components.js'
export { List, ListItem, VirtualList } from './list.js'
export type { ListProps, ListItemProps, VirtualListProps } from './list.js'
export { Dialog, Drawer, Popup } from './overlays.js'
export type { DialogProps, DrawerProps, OverlayProps, PopupProps } from './overlays.js'

export {
  CanvasBuilder,
  canvasConicGradient,
  canvasLinearGradient,
  canvasPaint,
  canvasRadialGradient,
  canvasSolid,
  canvasStroke,
  createCanvas,
  createPath,
  MAX_LAYER_SHADER_DATA_LEN,
  PathBuilder,
} from './canvas.js'
export type {
  CanvasArcOptions,
  CanvasPaintInput,
  CanvasStrokeInput,
  CanvasTextOptions,
} from './canvas.js'

export { action, isQuiIntent, makeIntent, ui } from './intents.js'
export type { ImageLoading } from '../compiler/model/surface.js'
export type { AriaRole } from '../compiler/shared/roles.js'

// Fragment is exported for explicit <Fragment> usage; the JSX transform also
// resolves it automatically from the runtime.
export { Fragment } from './jsx-runtime.js'

export type {
  ActionBinding,
  AudioProps,
  BackdropProps,
  BoxProps,
  ButtonProps,
  CanvasProps,
  CheckboxProps,
  ChoiceProps,
  ClickableProps,
  ColumnProps,
  ContainerProps,
  ContentProps,
  ControlProps,
  DividerProps,
  DragOptions,
  EmbedComponentProps,
  EmbedContainerProps,
  EmbedProps,
  FilePickerProps,
  GridProps,
  ImageProps,
  LabelProps,
  LayerProps,
  PanelProps,
  ProgressProps,
  LayerShader,
  QuiActionCallback,
  QuiActionPayload,
  QuiBaseProps,
  QuiChildren,
  QuiControlOption,
  QuiIntent,
  QuiNode,
  QuiNodeKind,
  RadioProps,
  RichTextProps,
  RowProps,
  SafeAreaProps,
  ScrollProps,
  SelectProps,
  SliderProps,
  NumberSliderProps,
  OptionSliderProps,
  SpacerProps,
  SpanProps,
  StackProps,
  SwitchProps,
  TableCellProps,
  TableProps,
  TableRowProps,
  TextAreaProps,
  TextChildren,
  TextFieldProps,
  TextProps,
  UiKeyframes,
  UiStyle,
  VideoProps,
} from './types.js'
