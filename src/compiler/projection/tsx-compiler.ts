import type { LayerShader, QuiActionCallback, QuiNode as JsxNode } from '../../jsx/types.js'
import { CanvasBuilder, MAX_LAYER_SHADER_DATA_LEN } from '../../jsx/canvas.js'
import { isQuiIntent } from '../../jsx/intents.js'
import type { TextPart } from '../../jsx/text.js'
import type { QuiActionsBinder } from '../shared/actions.js'
import type {
  NativePackageProvenance,
  NativeQssDocument,
  NativeQssResolvedStyle,
  NativeQuiAstNode,
  NativeQuiProp,
  NativeUiRange,
  NativeUiSurfaceControlOptionProjection,
  NativeUiSurfaceControlProjection,
  NativeUiSurfaceDragProjection,
  NativeUiSurfaceIntentProjection,
  NativeUiSurfaceNodeKind,
  NativeUiSurfaceNodeProjection,
  NativeUiSurfaceProjection,
  NativeUiSurfaceRect,
  NativeUiSurfaceTextRunProjection,
  NativeUiSurfaceTextRunStyle,
  NativeUiSurfaceVideoProjection,
} from '../model/types.js'
import type { NativeUiCompilerSurfaceNodeProjection } from './layout.js'
import { parseNativeQssBackgroundPosition, parseNativeQssObjectFit } from '../qss/style/values.js'
import { imageLoadingFromProp, isSafeNativeAssetType, isSafePackageAssetName } from '../shared/assets.js'
import { sanitizeCanvasProjection } from '../shared/canvas.js'
import { nativeUiSurfaceEvents } from '../shared/surface-events.js'
import {
  nativeQssContentBounds,
  stripNativeQssCompilerLayout,
} from './layout.js'
import { pruneSurfaceNode, ZERO_RECT } from './node-helpers.js'
import { isSafeEmbedSrc, isSafeEmbedType, sanitizeEmbedProps } from './node-values.js'
import { animatesStackingContext } from '../shared/animation.js'
import { prepareStylesheet, resolveStyleForNodeWithCascade, type NativeQuiPartOwner, type ProjectionStylesheet } from './selectors.js'
import { layoutTsxNode, memoizeRelayout, type TsxLayoutConstraint } from './intrinsic.js'
import { placeNode, transformRect } from './flow.js'
import { resolveSticky } from './sticky.js'
import { gridArea, nestCells, resizeHandle, resizeHandleStyle, rowBox, tableFromNode, type TableRowPlace } from './table.js'
import { DEFAULT_FONT_SIZE, estimateTextSize, type NativeUiTextMeasure } from './text-measure.js'

// Custom JSX factories may also supply a component kind for fallback projection.
export interface QuiNode extends Omit<JsxNode, 'kind' | 'children'> {
  readonly kind: string
  readonly children: readonly QuiNode[]
}

// ─── Helpers ────────────────────────────────────────────────────────────────

const EMPTY_RANGE: NativeUiRange = {
  start: { line: 0, character: 0 },
  end: { line: 0, character: 0 },
}

function layerShaders(value: unknown): LayerShader[] | undefined {
  if (value === undefined)
    return undefined
  if (!Array.isArray(value))
    throw new TypeError('shaders must be an array of WGSL layer effects')
  return value.map((shader) => {
    if (!shader || typeof shader.wgsl !== 'string' || !shader.wgsl.trim() || shader.wgsl.length > 65536
      || (shader.progress !== undefined && !Number.isFinite(shader.progress))
      || (shader.params !== undefined && (!Array.isArray(shader.params) || shader.params.length !== 4 || !shader.params.every(Number.isFinite)))
      || (shader.data !== undefined && (!Array.isArray(shader.data) || shader.data.length > MAX_LAYER_SHADER_DATA_LEN || !shader.data.every(Number.isFinite))))
      throw new TypeError('Invalid layer shader source, progress, params or data')
    return {
      wgsl: shader.wgsl,
      ...(shader.progress !== undefined ? { progress: shader.progress } : {}),
      ...(shader.params ? { params: [...shader.params] as [number, number, number, number] } : {}),
      ...(shader.data?.length ? { data: [...shader.data] } : {}),
    }
  })
}

function canvasFromProps(props: Readonly<Record<string, unknown>>) {
  const base = props.canvas !== undefined ? sanitizeCanvasProjection(props.canvas) : undefined
  const rawViewBox = props.viewBox ?? base?.viewBox
  const rawRevision = props.revision ?? base?.revision
  const baseCommands = props.commands !== undefined ? props.commands : base?.commands

  if (typeof props.draw === 'function') {
    const builder = new CanvasBuilder()
    if (rawViewBox && typeof rawViewBox === 'object') {
      const vb = rawViewBox as NativeUiSurfaceRect
      builder.viewBox(vb.x, vb.y, vb.width, vb.height)
    }
    if (typeof rawRevision === 'number')
      builder.revision(rawRevision)
    if (Array.isArray(baseCommands)) {
      for (const cmd of baseCommands)
        builder.command(cmd)
    }
    ;(props.draw as (canvas: CanvasBuilder) => void)(builder)
    return sanitizeCanvasProjection(builder.build())
  }

  return sanitizeCanvasProjection({
    ...(rawViewBox !== undefined ? { viewBox: rawViewBox } : {}),
    ...(rawRevision !== undefined ? { revision: rawRevision } : {}),
    commands: baseCommands ?? [],
  })
}

function makePropEntry(name: string, value: string): NativeQuiProp {
  return { name, value, nameRange: EMPTY_RANGE, valueRange: EMPTY_RANGE, range: EMPTY_RANGE }
}

const BOOLEAN_HTML_ATTRS = new Set([
  'disabled', 'checked', 'indeterminate', 'selected', 'open', 'autoplay', 'loop', 'looped', 'muted',
])

/**
 * Build a NativeQuiAstNode adapter for QSS selector matching, exposing id and
 * primitive props so `[attr]`, `:enabled`, `:indeterminate`, etc. match cleanly.
 */
function makeAstAdapter(node: QuiNode): NativeQuiAstNode {
  const props: NativeQuiProp[] = []
  if (node.id)
    props.push(makePropEntry('id', node.id))
  for (const [key, raw] of Object.entries(node.props)) {
    if (key === 'id' || key === 'class' || key === 'style' || key === 'children' || raw === undefined || raw === null)
      continue
    if (typeof raw === 'boolean') {
      if (BOOLEAN_HTML_ATTRS.has(key)) {
        if (raw)
          props.push(makePropEntry(key, 'true'))
      }
      else {
        props.push(makePropEntry(key, String(raw)))
      }
    }
    else if (typeof raw === 'string' || typeof raw === 'number') {
      props.push(makePropEntry(key, String(raw)))
    }
  }
  return {
    name: node.kind,
    classes: node.classes as string[],
    kind: 'component',
    props,
    actions: [],
    children: [],
    nameRange: EMPTY_RANGE,
    range: EMPTY_RANGE,
  }
}

function isResolvableAction(action: unknown): boolean {
  return (typeof action === 'string' && action.length > 0)
    || isQuiIntent(action)
    || typeof action === 'function'
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

// A length fits Rust's u32. The largest JS array index is one less.
const isUint32 = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0xffff_ffff
const isArrayIndex = (value: unknown): value is number => isUint32(value) && value < 0xffff_ffff

/** A Slider without options moves over numbers. */
const isNumberSlider = (props: Readonly<Record<string, unknown>>) => props.options === undefined && typeof props.value === 'number'

interface QuiRawControlOption { label: string, intent: unknown }

function hasValidControlOptions(raw: unknown, onChange: unknown): raw is string[] | QuiRawControlOption[] {
  if (!Array.isArray(raw) || !raw.length) return false
  const shared = onChange !== undefined
  if (shared && !isResolvableAction(onChange)) return false
  for (const item of raw) {
    if (shared ? typeof item !== 'string'
      : !item || typeof item.label !== 'string' || !isResolvableAction(item.intent))
      return false
  }
  return true
}

function sliderParts(props: Readonly<Record<string, unknown>>) {
  const parts = (typeof props.parts === 'object' && props.parts !== null) ? props.parts as Record<string, string> : {}
  return {
    progress: parts.progress ?? 'slider-progress',
    thumb: parts.thumb ?? 'slider-thumb',
    ...(parts.thumbHalo ? { thumbHalo: parts.thumbHalo } : {}),
    value: parts.value ?? 'slider-value',
  }
}

/** The default parts belong to this select. Explicit IDs remain addressable. */
function selectPartId(owner: string, part: 'value' | 'chevron', requested: string, other?: string) {
  const fallback = `${owner}:select-${part}`
  if (requested && requested !== `select-${part}` && requested !== owner && requested !== other)
    return requested
  return fallback === other ? `${fallback}:1` : fallback
}

function partOwnerForControlProps(
  kind: string,
  props: Readonly<Record<string, unknown>>,
): NativeQuiPartOwner | undefined {
  if (kind !== 'Slider' && kind !== 'Switch' && kind !== 'Select')
    return undefined
  if (!(kind === 'Slider' && isNumberSlider(props)) && (!isArrayIndex(props.selectedIndex) || !hasValidControlOptions(props.options, props.onChange)))
    return undefined
  const parts = (typeof props.parts === 'object' && props.parts !== null)
    ? props.parts as Record<string, string>
    : {}
  if (kind === 'Slider') {
    return {
      component: 'Slider',
      parts: sliderParts(props),
    }
  }
  if (kind === 'Switch') {
    return {
      component: 'Switch',
      parts: {
        track: parts.track ?? 'switch-track',
        thumb: parts.thumb ?? 'switch-thumb',
        value: parts.value ?? 'switch-value',
      },
    }
  }
  return {
    component: 'Select',
    parts: {
      value: parts.value ?? 'select-value',
      chevron: parts.chevron ?? 'select-chevron',
    },
  }
}

function normaliseQssDocs(qss: CompileQuiTsxProjectionOptions['qss']): readonly NativeQssDocument[] {
  if (!qss)
    return []
  return Array.isArray(qss) ? qss : [qss as NativeQssDocument]
}

function provenanceFromOptions(options: CompileQuiTsxProjectionOptions): NativePackageProvenance | undefined {
  if (!options.contentPackageId && !options.requiredRuntimePackages?.length)
    return undefined
  return {
    contentPackageId: options.contentPackageId,
    // deduplicate, preserving first-seen order (mirrors compileNativeUiSurfaceProjection)
    requiredRuntimePackages: options.requiredRuntimePackages
      ? [...new Set(options.requiredRuntimePackages)]
      : undefined,
  }
}

// Composite widgets lower to painted parts and a semantic control descriptor,
// and tables and lists to ordinary layout nodes with roles.
function projectedSurfaceKind(kind: string, text?: unknown): NativeUiSurfaceNodeKind {
  if (kind === 'FilePicker') return 'Button'
  if (kind === 'Table') return 'Grid'
  if (kind === 'TableRow') return 'Row'
  if (kind === 'List') return 'Scroll'
  if (kind === 'ListItem' || kind === 'TableCell') return text ? 'Text' : 'Box'
  if (kind === 'Slider' || kind === 'Switch' || kind === 'Select')
    return 'Box'
  return kind as NativeUiSurfaceNodeKind
}

// A passive Panel inside an activation target paints normally and lets its
// owner take the click. Stop at nested controls and independent hit targets.
function passThroughDecoration(node: NativeUiSurfaceNodeProjection) {
  if (node.modal || node.intent || node.control || node.labelFor || node.events || node.drag
    || node.kind === 'Button' || node.kind === 'Scroll' || node.kind === 'Backdrop') return
  if (node.kind === 'Panel') node.pointerEventsNone = true
  node.children?.forEach(passThroughDecoration)
}

function intentFromAction(
  action: unknown,
  nodeId: string,
  slot: string,
  actions?: QuiActionsBinder,
): NativeUiSurfaceIntentProjection | undefined {
  if (typeof action === 'function') {
    if (!actions) {
      throw new TypeError(
        `Action callback on node "${nodeId}" (${slot}) requires compileQuiTsxProjection({ actions }) from createQuiActions()`,
      )
    }
    return actions.bind(nodeId, slot, action as QuiActionCallback)
  }
  if (typeof action === 'string' && action.length > 0)
    return { event: 'ui/intent', action }
  if (!isQuiIntent(action))
    return undefined
  return {
    event: action.event,
    ...(action.action !== undefined ? { action: action.action } : {}),
    ...(action.choiceId !== undefined ? { choiceId: action.choiceId } : {}),
    ...(action.metadata ? { metadata: action.metadata } : {}),
  }
}

function assetFromProps(props: Readonly<Record<string, unknown>>, defaultType: string) {
  const assetName = props.src
  const assetType = typeof props.assetType === 'string' && props.assetType ? props.assetType : defaultType
  return typeof assetName === 'string' && isSafePackageAssetName(assetName) && isSafeNativeAssetType(assetType)
    ? { assetName, assetType } : undefined
}

function mediaFromProps(props: Readonly<Record<string, unknown>>, kind: 'audio' | 'video'): NativeUiSurfaceVideoProjection | undefined {
  const asset = assetFromProps(props, kind)
  if (!asset)
    return undefined
  const { volume, playbackRate } = props
  const objectFit = kind === 'video' && typeof props.objectFit === 'string' ? parseNativeQssObjectFit(props.objectFit) : undefined
  return {
    ...asset,
    ...(props.autoplay === true ? { autoplay: true } : {}),
    ...(props.looped === true || props.loop === true ? { looped: true } : {}),
    ...(props.muted === true ? { muted: true } : {}),
    ...(typeof volume === 'number' && volume >= 0 && volume <= 1 ? { volume } : {}),
    ...(typeof playbackRate === 'number' && Number.isFinite(playbackRate) && playbackRate > 0 && playbackRate <= 16 && playbackRate !== 1 ? { playbackRate } : {}),
    ...(objectFit ? { objectFit } : {}),
  }
}

function controlOptionsFromProps(
  { options, onChange }: Readonly<Record<string, unknown>>,
  nodeId: string,
  actions?: QuiActionsBinder,
): NativeUiSurfaceControlOptionProjection[] | undefined {
  if (!hasValidControlOptions(options, onChange)) return undefined
  // Bind once per control. The existing option intents carry the selected index
  // to every host without changing how hosts dispatch individual choices.
  const change = intentFromAction(onChange, nodeId, 'change', actions)
  return options.map((item, selectedIndex) => typeof item === 'string'
    ? { label: item, intent: { ...change!, metadata: { ...change?.metadata, selectedIndex } } }
    : { label: item.label, intent: intentFromAction(item.intent, nodeId, `option_${selectedIndex}`, actions)! })
}

type TextFieldControl = Extract<NativeUiSurfaceControlProjection, { kind: 'textField' }>
const nativeUiTextFieldTypes = ['password', 'number', 'email', 'search', 'tel', 'url'] as const satisfies readonly TextFieldControl['type'][]

function textFieldFromQuiProps(
  props: Readonly<Record<string, unknown>>,
  multiline: boolean,
  nodeId: string,
  actions?: QuiActionsBinder,
): NativeUiSurfaceControlProjection {
  const { placeholder, maxLength } = props
  const type = !multiline && nativeUiTextFieldTypes.includes(props.type as never) ? props.type as NonNullable<TextFieldControl['type']> : undefined
  const change = intentFromAction(props.onChange, nodeId, 'change', actions)
  const submit = multiline ? undefined : intentFromAction(props.onSubmit, nodeId, 'submit', actions)
  return {
    kind: 'textField',
    value: typeof props.value === 'string' ? props.value : '',
    ...(typeof placeholder === 'string' && placeholder ? { placeholder } : {}),
    ...(type && !(type === 'password' && props.passwordVisible === true) ? { type } : {}),
    ...(props.readOnly === true ? { readOnly: true as const } : {}),
    ...(type === 'number'
      ? {
          ...(finite(props.min) ? { min: props.min } : {}),
          ...(finite(props.max) ? { max: props.max } : {}),
          ...(finite(props.step) && props.step >= 0 ? { step: props.step } : {}),
        }
      : {}),
    ...(isUint32(maxLength) ? { maxLength } : {}),
    ...(multiline ? { multiline: true as const } : {}),
    ...(change ? { change } : {}),
    ...(submit ? { submit } : {}),
  }
}

/** Base form tags carry their state in a control, like the matching HTML input. */
function baseControlFromQuiProps(
  kind: string,
  props: Readonly<Record<string, unknown>>,
  nodeId: string,
  actions?: QuiActionsBinder,
): NativeUiSurfaceControlProjection | undefined {
  const change = intentFromAction(props.onChange, nodeId, 'change', actions)
  const checked = props.checked === true
  if (kind === 'FilePicker') {
    const accept = typeof props.accept === 'string' ? props.accept.trim() : ''
    const cancel = intentFromAction(props.onCancel, nodeId, 'cancel', actions)
    return {
      kind: 'file',
      ...(accept ? { accept } : {}),
      ...(props.multiple === true ? { multiple: true } : {}),
      ...(change ? { change } : {}),
      ...(cancel ? { cancel } : {}),
    }
  }
  if (kind === 'Checkbox')
    return { kind: 'checkbox', checked, ...(props.indeterminate === true ? { indeterminate: true as const } : {}), ...(change ? { change } : {}) }
  if (kind === 'Radio') {
    const name = typeof props.name === 'string' && props.name ? props.name : undefined
    return { kind: 'radio', checked, ...(name ? { name } : {}), ...(change ? { change } : {}) }
  }
  if (kind === 'Progress') {
    const max = finite(props.max) && props.max > 0 ? props.max : 1
    const value = finite(props.value) ? props.value : undefined
    return { kind: 'progress', max, ...(value !== undefined ? { value } : {}) }
  }
  return undefined
}

/** `onKeyDown`, `onPointerDown`, … become the node's keyboard, pointer, scroll and focus intents. */
function bindingNames<K extends string>(names: readonly K[]) {
  return names.map(name => [name, `on${name[0].toUpperCase()}${name.slice(1)}`] as const)
}

/** A size changes along one axis. */
function dragFromProps({ drag }: Readonly<Record<string, unknown>>): NativeUiSurfaceDragProjection | undefined {
  if (typeof drag !== 'object' || !drag) return undefined
  const { axis, data, size } = drag as { axis?: unknown, data?: unknown, size?: { value?: unknown, min?: unknown, max?: unknown } }
  const sized = finite(size?.value)
    ? { value: size.value, ...(finite(size.min) ? { min: size.min } : {}), ...(finite(size.max) ? { max: size.max } : {}) }
    : undefined
  return {
    ...(axis === 'x' || axis === 'y' ? { axis } : sized ? { axis: 'x' as const } : {}),
    ...(typeof data === 'string' ? { data } : {}),
    ...(sized ? { size: sized } : {}),
  }
}

const eventProps = bindingNames(nativeUiSurfaceEvents)
const accessibilityProps = ['alt', 'ariaLabel', 'ariaPressed', 'ariaExpanded', 'ariaSelected', 'ariaLevel', 'ariaSort', 'ariaRowCount', 'ariaRowIndex', 'ariaPosInSet', 'ariaSetSize', 'disabled'] as const
const lifecycleProps = bindingNames(['mount', 'update', 'unmount'] as const)

function bindingsFromProps<K extends string>(
  props: Readonly<Record<string, unknown>>,
  names: readonly (readonly [K, string])[],
  nodeId: string,
  slotPrefix: string,
  actions?: QuiActionsBinder,
) {
  let events: Partial<Record<K, NativeUiSurfaceIntentProjection>> | undefined
  for (const [name, prop] of names) {
    const intent = intentFromAction(props[prop], nodeId, `${slotPrefix}_${name}`, actions)
    if (intent) {
      events ??= {}
      events[name] = intent
    }
  }
  return events
}

function controlFromQuiProps(
  kind: string,
  props: Readonly<Record<string, unknown>>,
  nodeId: string,
  actions?: QuiActionsBinder,
): NativeUiSurfaceControlProjection | undefined {
  if (kind === 'TextField' || kind === 'TextArea')
    return textFieldFromQuiProps(props, kind === 'TextArea', nodeId, actions)
  if (kind === 'Checkbox' || kind === 'Radio' || kind === 'Progress' || kind === 'FilePicker')
    return baseControlFromQuiProps(kind, props, nodeId, actions)
  if (kind === 'Slider' && isNumberSlider(props)) {
    const min = finite(props.min) ? props.min : 0
    const change = intentFromAction(props.onChange, nodeId, 'change', actions)
    const commit = intentFromAction(props.onCommit, nodeId, 'commit', actions)
    return {
      kind: 'range',
      selectedIndex: 0,
      options: [],
      parts: sliderParts(props),
      scale: {
        value: finite(props.value) ? props.value : min,
        min,
        max: finite(props.max) ? props.max : 100,
        step: finite(props.step) && props.step >= 0 ? props.step : 1,
      },
      ...(change ? { change } : {}),
      ...(commit ? { commit } : {}),
    }
  }
  const { selectedIndex } = props
  if (!isArrayIndex(selectedIndex))
    return undefined
  const options = controlOptionsFromProps(props, nodeId, actions)
  if (!options || options.length === 0)
    return undefined
  const parts = (typeof props.parts === 'object' && props.parts !== null)
    ? props.parts as Record<string, string>
    : {}

  if (kind === 'Slider') {
    return {
      kind: 'range',
      selectedIndex,
      options,
      parts: sliderParts(props),
    }
  }
  if (kind === 'Switch') {
    return {
      kind: 'switch',
      selectedIndex,
      options,
      parts: {
        track: parts.track ?? 'switch-track',
        thumb: parts.thumb ?? 'switch-thumb',
        value: parts.value ?? 'switch-value',
      },
    }
  }
  if (kind === 'Select') {
    return {
      kind: 'select',
      selectedIndex,
      options,
      parts: {
        value: parts.value ?? 'select-value',
        chevron: parts.chevron ?? 'select-chevron',
      },
    }
  }
  return undefined
}

/** Mirror of projection.ts — adjusts radial circle gradient radius for non-square bounds. */
function resolveGradientGeometry(
  style: NativeQssResolvedStyle,
  bounds: NativeUiSurfaceRect,
): NativeQssResolvedStyle {
  const gradient = style.backgroundGradient
  if (gradient?.kind !== 'radial' || gradient.shape !== 'circle')
    return style
  const centerX = gradient.centerX ?? 0.5
  const centerY = gradient.centerY ?? 0.5
  const aspect = bounds.width > 0 && bounds.height > 0 ? bounds.height / bounds.width : 1
  const h = Math.max(centerX, 1 - centerX)
  const v = Math.max(centerY, 1 - centerY) * aspect
  // sqrt rather than Math.hypot, so Rust computes the same bits.
  return { ...style, backgroundGradient: { ...gradient, radius: Math.sqrt(h * h + v * v) } }
}

/** The gradients of a row for the size its table gave it. */
function paintRow(row: NativeUiCompilerSurfaceNodeProjection): NativeUiCompilerSurfaceNodeProjection {
  const { box } = row.intrinsic!
  return {
    ...row,
    ...(row.style ? { style: resolveGradientGeometry(row.style, box) } : {}),
    ...(row.stateStyles
      ? { stateStyles: Object.fromEntries(Object.entries(row.stateStyles).map(([state, variant]) =>
          [state, variant && { ...variant, ...(variant.style ? { style: resolveGradientGeometry(variant.style, box) } : {}) }])) }
      : {}),
  }
}

// ─── Public API ─────────────────────────────────────────────────────────────

export interface CompileQuiTsxProjectionOptions {
  qss?: NativeQssDocument | readonly NativeQssDocument[]
  contentPackageId?: string
  requiredRuntimePackages?: readonly string[]
  rootId?: string
  /**
   * Measures Text, Button and Label content without an explicit size. Pass
   * `createDomTextMeasure()` from `@quajs/quaui/web` in a browser, or the
   * host's font measurement. Defaults to `estimateTextSize`.
   */
  measureText?: NativeUiTextMeasure
  /**
   * Lay out in a stage of this logical size, like Rust `compile_in`. The root
   * fills its width and percentages resolve against it. Without a viewport
   * the root takes its own size or shrinks to fit, like Rust `compile`.
   */
  viewport?: { width: number, height: number }
  /**
   * Logic-layer action callback binder created via `createQuiActions()`.
   * Required when any TSX prop supplies a function callback as an `ActionBinding`.
   */
  actions?: QuiActionsBinder
}

/**
 * Convert a QuiNode tree (from @quajs/quaui JSX runtime) into a
 * NativeUiSurfaceProjection consumed by the Rust wgpu renderer.
 * Equivalent to compileNativeUiSurfaceProjection but for the TSX path.
 */
interface TsxCascadeContext {
  partOwners: readonly NativeQuiPartOwner[]
  viewport?: { width: number, height: number }
  parentFontSize?: number
  rootFontSize?: number
  variables?: ReadonlyMap<string, string>
}

export function compileQuiTsxProjection(
  root: QuiNode | null,
  options: CompileQuiTsxProjectionOptions = {},
): NativeUiSurfaceProjection {
  if (!root)
    return {}

  const sheet = prepareStylesheet(normaliseQssDocs(options.qss))
  const provenance = provenanceFromOptions(options)
  const state: TsxTraversalState = {
    fallbackCounter: 0,
    measureText: options.measureText ?? estimateTextSize,
    actions: options.actions,
  }
  const viewport = options.viewport
  const rootConstraint: TsxLayoutConstraint = viewport
    ? { availableWidth: viewport.width, percentBase: viewport, fillWidth: viewport.width }
    : {}
  const stage = viewport && { x: 0, y: 0, width: viewport.width, height: viewport.height }
  const initialCascade: TsxCascadeContext = { partOwners: [], viewport }
  // Roots have no parent to place them, so apply their offsets and transforms here.
  const nodes = surfaceNodesFromQuiChildren([root], [], sheet, provenance, state, stage, rootConstraint, initialCascade)
    .map(node => node.intrinsic ? placeNode(node, node.intrinsic.box) : node)
  for (const node of nodes) resolveSticky(node)

  if (nodes.length === 0)
    return {}
  if (nodes.length === 1 && !options.rootId)
    return { root: stripNativeQssCompilerLayout(nodes[0]) }

  return {
    root: stripNativeQssCompilerLayout(pruneSurfaceNode({
      id: options.rootId ?? 'root',
      kind: 'Fragment',
      bounds: { ...ZERO_RECT },
      visible: true,
      ...(provenance ? { provenance } : {}),
      children: nodes,
    }) as NativeUiCompilerSurfaceNodeProjection),
  }
}

// ─── Tree traversal ──────────────────────────────────────────────────────────

interface TsxTraversalState {
  /** Per-compile counter for idless nodes, so fallback ids stay unique. */
  fallbackCounter: number
  measureText: NativeUiTextMeasure
  actions?: QuiActionsBinder
}

const RUN_STYLE = ['backgroundColor', 'color', 'fontFamily', 'fontSize', 'fontStyle', 'fontWeight', 'letterSpacing', 'lineHeight', 'textDecoration', 'textTransform'] as const
const SELECT_TEXT_STYLE = RUN_STYLE.filter(key => key !== 'backgroundColor')
const RUN_STATE_STYLE = ['backgroundColor', 'color', 'textDecoration'] as const

function pickStyle(style: NativeQssResolvedStyle, keys: readonly (typeof RUN_STYLE)[number][]): NativeUiSurfaceTextRunStyle | undefined {
  const entries = keys.flatMap(key => style[key] === undefined ? [] : [[key, style[key]]])
  return entries.length ? Object.fromEntries(entries) : undefined
}

/** The runs of a text element, unless its spans add nothing to its plain text. */
function runsFromQuiNode(
  node: QuiNode,
  /** Whether input reaches the text. */
  enabled: boolean,
  lineHeightRatio: number | undefined,
  ancestors: readonly NativeQuiAstNode[],
  sheet: ProjectionStylesheet,
  state: TsxTraversalState,
  cascade: TsxCascadeContext,
): NativeUiSurfaceTextRunProjection[] | undefined {
  const runs: NativeUiSurfaceTextRunProjection[] = []
  for (const part of node.props.runs as readonly TextPart[]) {
    if (typeof part !== 'string') {
      const { props } = part
      const disabled = props.disabled === true
      const { resolved } = resolveStyleForNodeWithCascade({
        node: makeAstAdapter(part),
        ancestors,
        disabled,
        partOwners: cascade.partOwners,
        viewport: cascade.viewport,
        parentFontSize: cascade.parentFontSize,
        rootFontSize: cascade.rootFontSize,
        variables: cascade.variables,
      }, sheet, props.style)
      if (lineHeightRatio !== undefined && resolved.style.fontSize !== undefined)
        resolved.style.lineHeight ??= lineHeightRatio * resolved.style.fontSize
      if (props.onClick !== undefined && (node.kind === 'Button' || node.kind === 'Label' || node.kind === 'FilePicker'))
        throw new TypeError(`${node.kind}${node.id ? ` "${node.id}"` : ''} is one target, so a Span in it cannot have onClick`)
      const id = part.id
        || (part.key !== null && part.key !== undefined ? `Span:${String(part.key)}`
          : props.onClick !== undefined ? `Span:${++state.fallbackCounter}` : undefined)
      const intent = id === undefined || disabled || !enabled || resolved.interactive === false
        ? undefined
        : intentFromAction(props.onClick, id, 'click', state.actions)
      const style = pickStyle(resolved.style, RUN_STYLE)
      const stateStyles = Object.entries(resolved.stateStyles ?? {}).flatMap(([name, { style }]) => {
        const paint = pickStyle(style, RUN_STATE_STYLE)
        return paint ? [[name, paint]] : []
      })
      const accessibility = {
        ...(typeof props.ariaLabel === 'string' ? { label: props.ariaLabel } : {}),
        ...(disabled ? { disabled } : {}),
      }
      const details = {
        ...(style ? { style } : {}),
        ...(id !== undefined ? { id } : {}),
        ...(typeof props.role === 'string' && props.role !== 'link' ? { role: props.role } : {}),
        ...(intent ? { intent } : {}),
        ...(Object.keys(accessibility).length ? { accessibility } : {}),
        ...(stateStyles.length ? { stateStyles: Object.fromEntries(stateStyles) } : {}),
      }
      if (Object.keys(details).length) {
        runs.push({ text: props.text as string, ...details })
        continue
      }
    }
    const text = typeof part === 'string' ? part : part.props.text as string
    const last = runs.at(-1)
    if (last && Object.keys(last).length === 1) last.text += text
    else runs.push({ text })
  }
  return runs.some(run => Object.keys(run).length > 1) ? runs : undefined
}

function surfaceNodesFromQuiChildren(
  children: readonly QuiNode[],
  ancestors: readonly NativeQuiAstNode[],
  sheet: ProjectionStylesheet,
  provenance: NativePackageProvenance | undefined,
  state: TsxTraversalState,
  parentBounds: NativeUiSurfaceRect | undefined,
  constraint: TsxLayoutConstraint = {},
  cascade: TsxCascadeContext = { partOwners: [] },
): NativeUiCompilerSurfaceNodeProjection[] {
  return children.flatMap(child =>
    surfaceNodeFromQuiNode(child, ancestors, sheet, provenance, state, parentBounds, constraint, cascade))
}

function surfaceNodeFromQuiNode(
  node: QuiNode,
  ancestors: readonly NativeQuiAstNode[],
  sheet: ProjectionStylesheet,
  provenance: NativePackageProvenance | undefined,
  state: TsxTraversalState,
  parentBounds: NativeUiSurfaceRect | undefined,
  constraint: TsxLayoutConstraint = {},
  cascade: TsxCascadeContext = { partOwners: [] },
): NativeUiCompilerSurfaceNodeProjection[] {
  if (node.kind === 'Span')
    throw new TypeError(`Span${node.id ? ` "${node.id}"` : ''} must be inside a Text, Label or Button`)
  if (node.kind === 'Fragment')
    return surfaceNodesFromQuiChildren(node.children, ancestors, sheet, provenance, state, parentBounds, constraint, cascade)
  if ((node.kind === 'TableRow' && !constraint.tableRow) || (node.kind === 'TableCell' && constraint.header === undefined))
    throw new TypeError(`${node.kind}${node.id ? ` "${node.id}"` : ''} must be inside a ${node.kind === 'TableRow' ? 'Table' : 'TableRow'}`)
  // Fallback ids of this subtree start here; a relayout replays them.
  const counterStart = state.fallbackCounter

  const astAdapter = makeAstAdapter(node)
  const indeterminate = (node.kind === 'Checkbox' && node.props.indeterminate === true)
    || (node.kind === 'Progress' && !finite(node.props.value))
  const { resolved: ownStyle, variables: nodeVariables, effectiveFontSize, lineHeightRatio } = resolveStyleForNodeWithCascade({
    node: astAdapter,
    ancestors,
    disabled: node.props.disabled === true,
    checked: (node.kind === 'Checkbox' || node.kind === 'Radio') && node.props.checked === true,
    indeterminate,
    selected: node.props.selected === true || node.props['aria-selected'] === true || node.props.ariaSelected === true,
    open: node.props.open === true || node.props['aria-expanded'] === true || node.props.ariaExpanded === true,
    partOwners: cascade.partOwners,
    viewport: cascade.viewport,
    parentFontSize: cascade.parentFontSize,
    rootFontSize: cascade.rootFontSize,
    variables: cascade.variables,
  }, sheet, node.props.style)
  const resolvedStyle = constraint.resizes === undefined ? ownStyle : resizeHandleStyle(ownStyle)
  const rootFontSize = ancestors.length === 0
    ? (resolvedStyle.style?.fontSize ?? DEFAULT_FONT_SIZE)
    : (cascade.rootFontSize ?? DEFAULT_FONT_SIZE)
  const owner = partOwnerForControlProps(node.kind, node.props)
  const childCascade: TsxCascadeContext = {
    partOwners: owner ? [...cascade.partOwners, owner] : cascade.partOwners,
    viewport: cascade.viewport,
    parentFontSize: effectiveFontSize,
    rootFontSize,
    variables: nodeVariables,
  }
  const transform = resolvedStyle.layout?.transform
  const childAncestors = [...ancestors, astAdapter]
  const runs = node.props.runs && typeof node.props.text === 'string'
    ? runsFromQuiNode(node, node.props.disabled !== true && resolvedStyle.interactive !== false, lineHeightRatio, childAncestors, sheet, state, childCascade)
    : undefined
  // CSS layout gives the untransformed box; the parent places it and applies
  // the relative offset and transforms (see flow.ts placeNode).
  const surfaceKind = projectedSurfaceKind(node.kind, node.props.text)
  const table = node.kind === 'Table' ? tableFromNode(node, resolvedStyle.layout) : undefined
  const row = constraint.tableRow && rowBox(resolvedStyle.bounds, resolvedStyle.layout, node.props.height)
  const visible = (typeof node.props.show === 'boolean' ? node.props.show : undefined) ?? resolvedStyle.visible ?? true
  const compileChildren = (paddingBox: NativeUiSurfaceRect, childConstraint: TsxLayoutConstraint) => {
    const compile = (children: readonly QuiNode[], constraint: TsxLayoutConstraint, box = paddingBox) =>
      surfaceNodesFromQuiChildren(children, childAncestors, sheet, provenance, state, box, constraint, childCascade)
    if (constraint.tableRow) {
      const { cells, constraint: cellConstraint, line, paddingBox: box, row } = constraint.tableRow
      const header = node.props.header === true
      for (const { node: cell, column, span } of row.cells) {
        const area = { ...cellConstraint, header, gridArea: gridArea(line, column, span) }
        const [item] = compile([cell], area, box)
        cells.push(item)
        if (cell.props.onResize !== undefined)
          cells.push(...compile([resizeHandle(cell, item)], { ...area, header: undefined, resizes: column - 1 }, box))
      }
      // A row that is not displayed takes its cells with it.
      if (!visible && resolvedStyle.layout?.displayNone) {
        for (const cell of cells) {
          cell.visible = false
          cell.compilerLayout = { ...cell.compilerLayout, displayNone: true }
        }
      }
      return []
    }
    if (!table) return compile(node.children, childConstraint)
    let line = 1
    return table.rows.flatMap((row) => {
      const tableRow: TableRowPlace = { row, line, paddingBox, constraint: childConstraint, cells: [] }
      const [item] = compile([row.node], { ...childConstraint, tableRow, gridArea: gridArea(line, 1, table.columns) })
      if (item.visible || !item.compilerLayout?.displayNone) line++
      return [item, ...tableRow.cells]
    })
  }
  const laid = layoutTsxNode({
    kind: node.kind,
    projectedKind: surfaceKind,
    props: row ? {} : node.props,
    resolved: row ? row.resolved : resolvedStyle.bounds,
    layout: row?.layout ?? table?.layout ?? resolvedStyle.layout,
    style: resolvedStyle.style,
    parentBounds,
    constraint,
    measure: state.measureText,
    text: typeof node.props.text === 'string' ? node.props.text : undefined,
    runs,
    transform,
    stateTransforms: resolvedStyle.stateStyles
      && Object.fromEntries(Object.entries(resolvedStyle.stateStyles).map(([name, ss]) => [name, ss?.layout?.transform])),
    children: compileChildren,
  })
  const untransformedBounds = laid.bounds
  const bounds = untransformedBounds
  const children = table ? nestCells(laid.children).map(paintRow) : laid.children

  const props = node.props
  const opacity = typeof props.opacity === 'number' ? props.opacity : undefined
  // scrollX/scrollY replaced the legacy 'scroll-x'/'scroll-y' kebab props
  const scrollOffsetX = typeof props.scrollX === 'number' ? (props.scrollX as number) : undefined
  const scrollOffsetY = typeof props.scrollY === 'number' ? (props.scrollY as number) : undefined
  const text = typeof props.text === 'string' ? props.text : undefined
  const image = node.kind === 'Image' ? assetFromProps(props, 'images') : undefined
  const imageLoading = image && imageLoadingFromProp(props.loading)
  const video = node.kind === 'Video' ? mediaFromProps(props, 'video') : undefined
  const audio = node.kind === 'Audio' ? mediaFromProps(props, 'audio') : undefined
  const canvas = node.kind === 'Canvas' ? canvasFromProps(props) : undefined
  let embed: NativeUiCompilerSurfaceNodeProjection['embed']
  if (node.kind === 'Embed') {
    const nodeLabel = typeof node.id === 'string' && node.id ? node.id : 'Embed'
    let rawType: string | undefined
    if (props.type !== undefined) {
      rawType = typeof props.type === 'string' ? props.type.trim() : ''
      if (!rawType || !isSafeEmbedType(rawType))
        throw new TypeError(`Embed node "${nodeLabel}" requires a safe non-empty type identifier`)
    }
    let rawSrc: string | undefined
    if (props.src !== undefined) {
      rawSrc = typeof props.src === 'string' ? props.src.trim() : ''
      if (!rawSrc || !isSafeEmbedSrc(rawSrc))
        throw new TypeError(`Embed node "${nodeLabel}" requires a safe package-relative src reference`)
    }
    const embedProps = sanitizeEmbedProps(props.props)
    embed = {
      ...(rawType ? { type: rawType } : {}),
      ...(rawSrc ? { src: rawSrc } : {}),
      ...(embedProps ? { props: embedProps } : {}),
    }
  }
  if (node.kind === 'Image' || node.kind === 'Video' || node.kind === 'Embed') {
    const fit = typeof props.objectFit === 'string' ? parseNativeQssObjectFit(props.objectFit) : undefined
    const position = typeof props.objectPosition === 'string' ? parseNativeQssBackgroundPosition(props.objectPosition) : undefined
    if (fit) resolvedStyle.style.objectFit = fit
    if (position) resolvedStyle.style.objectPosition = position
  }
  // Explicit id wins, then the JSX key, then a per-compile counter — two
  // idless same-kind siblings must never share a fallback id, because the
  // Rust facade rejects duplicate ids within a frame.
  const id = typeof node.id === 'string' && node.id
    ? node.id
    : node.key !== null && node.key !== undefined
      ? `${node.kind}:${String(node.key)}`
      : `${node.kind}:${++state.fallbackCounter}`
  // Button uses onClick, Backdrop uses onDismiss; accept either
  // Any kind may take an activation intent, as in the Rust builder.
  const activationAction = props.onClick ?? props.onDismiss
  const activationSlot = props.onClick !== undefined ? 'click' : 'dismiss'
  const intent = props.disabled === true || resolvedStyle.interactive === false
    ? undefined
    : intentFromAction(activationAction, id, activationSlot, state.actions)
  const events = props.disabled === true || resolvedStyle.interactive === false
    ? undefined
    : bindingsFromProps(props, eventProps, id, 'event', state.actions)
  if (constraint.resizes !== undefined && events?.drag)
    events.drag = { ...events.drag, metadata: { ...events.drag.metadata, column: constraint.resizes } }
  const drag = props.disabled === true || resolvedStyle.interactive === false ? undefined : dragFromProps(props)
  const lifecycle = bindingsFromProps(props, lifecycleProps, id, 'lifecycle', state.actions)
  const control = controlFromQuiProps(node.kind, node.props, id, state.actions)

  const style = resolveGradientGeometry(laid.style ?? resolvedStyle.style ?? {}, bounds)
  // A childless select gets ordinary Text parts after sizing. They never
  // contribute to the intrinsic size or take a fallback ID from a sibling.
  if (control?.kind === 'select' && !children.length && !text && !runs) {
    const { parts, options, selectedIndex } = control
    parts.value = selectPartId(id, 'value', parts.value)
    parts.chevron = selectPartId(id, 'chevron', parts.chevron, parts.value)
    const box = nativeQssContentBounds(bounds, style)
    const size = Math.min(box.width, box.height, style.fontSize && style.fontSize > 0 ? style.fontSize : DEFAULT_FONT_SIZE)
    const width = box.width - size
    const part = (name: 'value' | 'chevron', text: string, rect: NativeUiSurfaceRect) => {
      const [child] = surfaceNodeFromQuiNode({
        kind: 'Text', id: parts[name], classes: [], props: { text, part: name }, children: [],
      }, childAncestors, sheet, provenance, state, box, { width: rect.width, height: rect.height }, childCascade)
      const label = name === 'value'
      child.clipChildren = true
      child.style = {
        ...pickStyle(style, SELECT_TEXT_STYLE),
        textShadow: style.textShadow, textAlign: label ? style.textAlign : 'center',
        lineHeight: box.height || style.lineHeight,
        whiteSpace: 'nowrap', textOverflow: label ? 'ellipsis' : 'clip',
        ...child.style,
      }
      return placeNode(child, rect)
    }
    children.push(
      part('value', options[selectedIndex]?.label ?? '', { ...box, width }),
      part('chevron', '▾', { ...box, x: box.x + width, width: size }),
    )
  }
  const stateStyles = resolvedStyle.stateStyles && Object.fromEntries(
    Object.entries(resolvedStyle.stateStyles).map(([stateName, ss]) => {
      const stateBounds = transformRect(untransformedBounds, ss?.layout?.transform)
      const mergedStateStyle = laid.style?.padding && !ss?.style?.padding
        ? { ...ss?.style, padding: laid.style.padding }
        : (ss?.style ?? {})
      return [stateName, {
        ...(ss?.animations ? { animations: ss.animations } : {}),
        bounds: stateBounds,
        style: resolveGradientGeometry(mergedStateStyle, untransformedBounds),
      }]
    }),
  )
  const role = typeof props.role === 'string' ? props.role
    : node.kind === 'Table' ? 'table'
      : node.kind === 'TableRow' ? 'row'
        : node.kind === 'TableCell' ? constraint.header ? 'columnheader' : 'cell' : undefined
  const columnSpan = node.kind === 'TableCell' && Number.isInteger(props.colSpan) && Number(props.colSpan) > 1 ? Number(props.colSpan) : undefined
  const surfaceNode: NativeUiCompilerSurfaceNodeProjection = {
    id,
    kind: surfaceKind,
    ...(node.kind === 'Label' && typeof props.labelFor === 'string' && props.labelFor ? { labelFor: props.labelFor } : {}),
    ...(props.shaders !== undefined ? { shaders: layerShaders(props.shaders) } : {}),
    ...(role !== undefined ? { role } : {}),
    ...(props.autoFocus === true ? { autoFocus: true as const } : {}),
    ...(resolvedStyle.interactive === false ? { pointerEventsNone: true as const } : {}),
    ...(props.modal === true ? { modal: true as const } : {}),
    ...(columnSpan || accessibilityProps.some(name => props[name] !== undefined)
      ? { accessibility: {
          ...(typeof props.alt === 'string' ? { label: props.alt } : {}),
          ...(typeof props.ariaLabel === 'string' ? { label: props.ariaLabel } : {}),
          ...(typeof props.ariaPressed === 'boolean' ? { pressed: props.ariaPressed } : {}),
          ...(typeof props.ariaExpanded === 'boolean' ? { expanded: props.ariaExpanded } : {}),
          ...(typeof props.ariaSelected === 'boolean' ? { selected: props.ariaSelected } : {}),
          ...(isUint32(props.ariaLevel) && props.ariaLevel > 0 ? { level: props.ariaLevel } : {}),
          ...(props.ariaSort === 'ascending' || props.ariaSort === 'descending' || props.ariaSort === 'other' ? { sort: props.ariaSort } : {}),
          ...(isUint32(props.ariaRowCount) ? { rowCount: props.ariaRowCount } : {}),
          ...(isUint32(props.ariaRowIndex) && props.ariaRowIndex > 0 ? { rowIndex: props.ariaRowIndex } : {}),
          ...(isUint32(props.ariaPosInSet) && props.ariaPosInSet > 0 ? { posInSet: props.ariaPosInSet } : {}),
          ...(isUint32(props.ariaSetSize) && props.ariaSetSize > 0 ? { setSize: props.ariaSetSize } : {}),
          ...(columnSpan ? { colSpan: columnSpan } : {}),
          ...(typeof props.disabled === 'boolean' ? { disabled: props.disabled } : {}),
        } }
      : {}),
    bounds,
    visible,
    ...(resolvedStyle.clipChildren !== undefined ? { clipChildren: resolvedStyle.clipChildren } : {}),
    ...(resolvedStyle.zIndex !== undefined ? { zIndex: resolvedStyle.zIndex } : {}),
    ...(resolvedStyle.zIndex === 0 || resolvedStyle.layout?.transform || resolvedStyle.style?.rotateDeg !== undefined || animatesStackingContext({ animations: resolvedStyle.animations, stateStyles }) ? { stackingContext: true } : {}),
    ...(opacity !== undefined ? { opacity } : {}),
    ...(scrollOffsetX !== undefined ? { scrollOffsetX } : {}),
    ...(scrollOffsetY !== undefined ? { scrollOffsetY } : {}),
    ...(text ? { text } : {}),
    ...(runs ? { runs } : {}),
    ...(image ? { image } : {}),
    ...(imageLoading ? { imageLoading } : {}),
    ...(video ? { video } : {}),
    ...(audio ? { audio } : {}),
    ...(intent ? { intent } : {}),
    ...(events ? { events } : {}),
    ...(drag ? { drag } : {}),
    ...(lifecycle ? { lifecycle } : {}),
    ...(control ? { control } : {}),
    ...(canvas ? { canvas } : {}),
    ...(embed ? { embed } : {}),
    ...(Object.keys(style).length ? { style } : {}),
    ...(stateStyles ? { stateStyles } : {}),
    ...(resolvedStyle.animations ? { animations: resolvedStyle.animations } : {}),
    ...(resolvedStyle.transitions?.length ? { transitions: resolvedStyle.transitions } : {}),
    compilerLayout: laid.layout ?? resolvedStyle.layout,
    ...(provenance ? { provenance } : {}),
    ...(children.length ? { children } : {}),
  }

  if (intent || control || surfaceNode.labelFor || surfaceKind === 'Button')
    children.forEach(passThroughDecoration)
  if (row) {
    // The cells are items of their own, so an imposed size only changes the box.
    surfaceNode.intrinsic = { ...laid.intrinsic, tableRow: true }
    return [surfaceNode]
  }
  surfaceNode.intrinsic = {
    ...laid.intrinsic,
    ...(constraint.resizes !== undefined ? { resizes: constraint.resizes } : {}),
    relayout: memoizeRelayout(({ width, height, parentBounds: box }) => {
      const resume = state.fallbackCounter
      state.fallbackCounter = counterStart
      const [again] = surfaceNodeFromQuiNode(node, ancestors, sheet, provenance, state, box ?? parentBounds,
        { ...constraint, fillWidth: undefined, width, height }, cascade)
      state.fallbackCounter = resume
      return again
    }),
  }
  return [surfaceNode]
}
