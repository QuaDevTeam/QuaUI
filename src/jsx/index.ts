// Public API for @quajs/quaui
// Import components and action helpers; the JSX runtime is resolved
// automatically via tsconfig "jsxImportSource": "@quajs/quaui".

export {
  Audio,
  Backdrop,
  Box,
  Button,
  Column,
  Divider,
  Grid,
  Image,
  Layer,
  Panel,
  RichText,
  Row,
  SafeArea,
  Scroll,
  Select,
  Slider,
  Spacer,
  Stack,
  Switch,
  Text,
  Video,
} from './components.js'

export { action, isQuiIntent, makeIntent, ui } from './intents.js'

// Fragment is exported for explicit <Fragment> usage; the JSX transform also
// resolves it automatically from the runtime.
export { Fragment } from './jsx-runtime.js'

export type {
  ActionBinding,
  AudioProps,
  BackdropProps,
  BoxProps,
  ButtonProps,
  ColumnProps,
  ContainerProps,
  DividerProps,
  GridProps,
  ImageProps,
  LayerProps,
  PanelProps,
  LayerShader,
  QuiBaseProps,
  QuiChildren,
  QuiControlOption,
  QuiIntent,
  QuiNode,
  QuiNodeKind,
  RichTextProps,
  RowProps,
  SafeAreaProps,
  ScrollProps,
  SelectProps,
  SliderProps,
  SpacerProps,
  StackProps,
  SwitchProps,
  TextProps,
  UiStyle,
  VideoProps,
} from './types.js'
