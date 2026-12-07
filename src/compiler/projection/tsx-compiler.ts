import type { LayerShader, QuiNode as JsxNode } from '../../jsx/types.js'
import { CanvasBuilder, MAX_LAYER_SHADER_DATA_LEN } from '../../jsx/canvas.js'
import { isQuiIntent } from '../../jsx/intents.js'
import type {
  NativePackageProvenance,
  NativeQssDocument,
  NativeQssResolvedLayout,
  NativeQssResolvedStyle,
  NativeQuiAstNode,
  NativeQuiProp,
  NativeUiRange,
  NativeUiSurfaceControlOptionProjection,
  NativeUiSurfaceControlProjection,
  NativeUiSurfaceIntentProjection,
  NativeUiSurfaceNodeKind,
  NativeUiSurfaceProjection,
  NativeUiSurfaceRect,
  NativeUiSurfaceVideoProjection,
} from '../model/types.js'
import type { NativeUiCompilerSurfaceNodeProjection } from './layout.js'
import { parseNativeQssBackgroundPosition, parseNativeQssObjectFit } from '../qss/style/values.js'
import { imageLoadingFromProp, isSafeNativeAssetType, isSafePackageAssetName } from '../shared/assets.js'
import { sanitizeCanvasProjection } from '../shared/canvas.js'
import { nativeUiSurfaceEvents } from '../shared/surface-events.js'
import {
  stripNativeQssCompilerLayout,
} from './layout.js'
import { pruneSurfaceNode, ZERO_RECT } from './node-helpers.js'
import { isSafeEmbedSrc, isSafeEmbedType, sanitizeEmbedProps } from './node-values.js'
import { prepareStylesheet, resolveStyleForNodeWithCascade, type NativeQuiPartOwner, type ProjectionStylesheet } from './selectors.js'
import { layoutTsxNode, memoizeRelayout, type TsxLayoutConstraint } from './intrinsic.js'
import { placeNode, transformRect } from './flow.js'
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

function partOwnerForNode(_node: QuiNode, control: NativeUiSurfaceControlProjection | undefined): NativeQuiPartOwner | undefined {
  if (!control)
    return undefined
  if (control.kind === 'range') {
    return {
      component: 'Slider',
      parts: {
        progress: control.parts.progress,
        thumb: control.parts.thumb,
        ...(control.parts.thumbHalo ? { thumbHalo: control.parts.thumbHalo } : {}),
        value: control.parts.value,
      },
    }
  }
  if (control.kind === 'switch')
    return { component: 'Switch', parts: { ...control.parts } }
  if (control.kind === 'select')
    return { component: 'Select', parts: { ...control.parts } }
  return undefined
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

/** Mirror of projection.ts — applies the resolved QSS transform to a rect. */
function applyResolvedTransform(
  rect: NativeUiSurfaceRect,
  transform: NativeQssResolvedLayout['transform'],
): NativeUiSurfaceRect {
  return transformRect(rect, transform)
}

// Composite widgets lower to painted parts and a semantic control descriptor.
function projectedSurfaceKind(kind: string): NativeUiSurfaceNodeKind {
  if (kind === 'Slider' || kind === 'Switch' || kind === 'Select')
    return 'Box'
  return kind as NativeUiSurfaceNodeKind
}

function intentFromAction(action: unknown): NativeUiSurfaceIntentProjection | undefined {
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

interface QuiRawControlOption { label: string, intent: unknown }

function controlOptionsFromProps(
  raw: unknown,
): NativeUiSurfaceControlOptionProjection[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0)
    return undefined
  const result: NativeUiSurfaceControlOptionProjection[] = []
  for (const item of raw) {
    if (typeof item !== 'object' || item === null)
      return undefined
    const { label, intent } = item as QuiRawControlOption
    if (typeof label !== 'string')
      return undefined
    const resolved = intentFromAction(intent)
    if (!resolved)
      return undefined
    result.push({ label, intent: resolved })
  }
  return result
}

function textFieldFromQuiProps(props: Readonly<Record<string, unknown>>, multiline: boolean): NativeUiSurfaceControlProjection {
  const { placeholder, maxLength } = props
  const change = intentFromAction(props.onChange)
  const submit = multiline ? undefined : intentFromAction(props.onSubmit)
  return {
    kind: 'textField',
    value: typeof props.value === 'string' ? props.value : '',
    ...(typeof placeholder === 'string' && placeholder ? { placeholder } : {}),
    ...(typeof maxLength === 'number' && Number.isInteger(maxLength) && maxLength >= 0 ? { maxLength } : {}),
    ...(multiline ? { multiline: true as const } : {}),
    ...(change ? { change } : {}),
    ...(submit ? { submit } : {}),
  }
}

/** Base form tags carry their state in a control, like the matching HTML input. */
function baseControlFromQuiProps(kind: string, props: Readonly<Record<string, unknown>>): NativeUiSurfaceControlProjection | undefined {
  const change = intentFromAction(props.onChange)
  const checked = props.checked === true
  if (kind === 'Checkbox')
    return { kind: 'checkbox', checked, ...(props.indeterminate === true ? { indeterminate: true as const } : {}), ...(change ? { change } : {}) }
  if (kind === 'Radio') {
    const name = typeof props.name === 'string' && props.name ? props.name : undefined
    return { kind: 'radio', checked, ...(name ? { name } : {}), ...(change ? { change } : {}) }
  }
  if (kind === 'Progress') {
    const max = typeof props.max === 'number' && props.max > 0 && Number.isFinite(props.max) ? props.max : 1
    const value = typeof props.value === 'number' && Number.isFinite(props.value) ? props.value : undefined
    return { kind: 'progress', max, ...(value !== undefined ? { value } : {}) }
  }
  return undefined
}

/** `onKeyDown`, `onPointerDown`, … become the node's keyboard, pointer and scroll intents. */
function bindingNames<K extends string>(names: readonly K[]) {
  return names.map(name => [name, `on${name[0].toUpperCase()}${name.slice(1)}`] as const)
}

const eventProps = bindingNames(nativeUiSurfaceEvents)
const lifecycleProps = bindingNames(['mount', 'update', 'unmount'] as const)

function bindingsFromProps<K extends string>(props: Readonly<Record<string, unknown>>, names: readonly (readonly [K, string])[]) {
  let events: Partial<Record<K, NativeUiSurfaceIntentProjection>> | undefined
  for (const [name, prop] of names) {
    const intent = intentFromAction(props[prop])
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
): NativeUiSurfaceControlProjection | undefined {
  if (kind === 'TextField' || kind === 'TextArea')
    return textFieldFromQuiProps(props, kind === 'TextArea')
  if (kind === 'Checkbox' || kind === 'Radio' || kind === 'Progress')
    return baseControlFromQuiProps(kind, props)
  const selectedIndex = typeof props.selectedIndex === 'number' ? props.selectedIndex : undefined
  if (selectedIndex === undefined)
    return undefined
  const options = controlOptionsFromProps(props.options)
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
      parts: {
        progress: parts.progress ?? 'slider-progress',
        thumb: parts.thumb ?? 'slider-thumb',
        ...(parts.thumbHalo ? { thumbHalo: parts.thumbHalo } : {}),
        value: parts.value ?? 'slider-value',
      },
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
  const state: TsxTraversalState = { fallbackCounter: 0, measureText: options.measureText ?? estimateTextSize }
  const viewport = options.viewport
  const rootConstraint: TsxLayoutConstraint = viewport
    ? { availableWidth: viewport.width, percentBase: viewport, fillWidth: viewport.width }
    : {}
  const stage = viewport && { x: 0, y: 0, width: viewport.width, height: viewport.height }
  const initialCascade: TsxCascadeContext = { partOwners: [], viewport }
  // Roots have no parent to place them, so apply their offsets and transforms here.
  const nodes = surfaceNodesFromQuiChildren([root], [], sheet, provenance, state, stage, rootConstraint, initialCascade)
    .map(node => node.intrinsic ? placeNode(node, node.intrinsic.box) : node)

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
  if (node.kind === 'Fragment')
    return surfaceNodesFromQuiChildren(node.children, ancestors, sheet, provenance, state, parentBounds, constraint, cascade)
  // Fallback ids of this subtree start here; a relayout replays them.
  const counterStart = state.fallbackCounter

  const astAdapter = makeAstAdapter(node)
  const control = controlFromQuiProps(node.kind, node.props)
  const indeterminate = (node.kind === 'Checkbox' && node.props.indeterminate === true)
    || (node.kind === 'Progress' && node.props.value === undefined)
  const { resolved: resolvedStyle, variables: nodeVariables, effectiveFontSize } = resolveStyleForNodeWithCascade({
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
  const rootFontSize = ancestors.length === 0
    ? (resolvedStyle.style?.fontSize ?? DEFAULT_FONT_SIZE)
    : (cascade.rootFontSize ?? DEFAULT_FONT_SIZE)
  const owner = partOwnerForNode(node, control)
  const childCascade: TsxCascadeContext = {
    partOwners: owner ? [...cascade.partOwners, owner] : cascade.partOwners,
    viewport: cascade.viewport,
    parentFontSize: effectiveFontSize,
    rootFontSize,
    variables: nodeVariables,
  }
  const transform = resolvedStyle.layout?.transform
  const childAncestors = [...ancestors, astAdapter]
  // CSS layout gives the untransformed box; the parent places it and applies
  // the relative offset and transforms (see flow.ts placeNode).
  const laid = layoutTsxNode({
    kind: node.kind,
    projectedKind: projectedSurfaceKind(node.kind),
    props: node.props,
    resolved: resolvedStyle.bounds,
    layout: resolvedStyle.layout,
    style: resolvedStyle.style,
    parentBounds,
    constraint,
    measure: state.measureText,
    text: typeof node.props.text === 'string' ? node.props.text : undefined,
    transform,
    stateTransforms: resolvedStyle.stateStyles
      && Object.fromEntries(Object.entries(resolvedStyle.stateStyles).map(([name, ss]) => [name, ss?.layout?.transform])),
    children: (paddingBox, childConstraint) =>
      surfaceNodesFromQuiChildren(node.children, childAncestors, sheet, provenance, state, paddingBox, childConstraint, childCascade),
  })
  const untransformedBounds = laid.bounds
  const bounds = untransformedBounds
  const children = laid.children

  const props = node.props
  const show = typeof props.show === 'boolean' ? props.show : undefined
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
  // Button uses onClick, Backdrop uses onDismiss; accept either
  // Any kind may take an activation intent, as in the Rust builder.
  const intent = props.disabled === true || resolvedStyle.interactive === false
    ? undefined
    : intentFromAction(props.onClick ?? props.onDismiss)
  const events = props.disabled === true || resolvedStyle.interactive === false ? undefined : bindingsFromProps(props, eventProps)
  const lifecycle = bindingsFromProps(props, lifecycleProps)
  // Explicit id wins, then the JSX key, then a per-compile counter — two
  // idless same-kind siblings must never share a fallback id, because the
  // Rust facade rejects duplicate ids within a frame.
  const id = typeof node.id === 'string' && node.id
    ? node.id
    : node.key !== null && node.key !== undefined
      ? `${node.kind}:${String(node.key)}`
      : `${node.kind}:${++state.fallbackCounter}`

  const style = resolveGradientGeometry(laid.style ?? resolvedStyle.style ?? {}, bounds)
  const stateStyles = resolvedStyle.stateStyles && Object.fromEntries(
    Object.entries(resolvedStyle.stateStyles).map(([stateName, ss]) => {
      const stateBounds = applyResolvedTransform(untransformedBounds, ss?.layout?.transform)
      const mergedStateStyle = laid.style?.padding && !ss?.style?.padding
        ? { ...ss?.style, padding: laid.style.padding }
        : (ss?.style ?? {})
      return [stateName, {
        bounds: stateBounds,
        style: resolveGradientGeometry(mergedStateStyle, stateBounds),
      }]
    }),
  )
  const surfaceNode: NativeUiCompilerSurfaceNodeProjection = {
    id,
    kind: projectedSurfaceKind(node.kind),
    ...(node.kind === 'Label' && typeof props.labelFor === 'string' && props.labelFor ? { labelFor: props.labelFor } : {}),
    ...(props.shaders !== undefined ? { shaders: layerShaders(props.shaders) } : {}),
    ...(typeof props.role === 'string' ? { role: props.role } : {}),
    ...(props.alt !== undefined || props.ariaLabel !== undefined || props.ariaPressed !== undefined || props.disabled !== undefined
      ? { accessibility: {
          ...(typeof props.alt === 'string' ? { label: props.alt } : {}),
          ...(typeof props.ariaLabel === 'string' ? { label: props.ariaLabel } : {}),
          ...(typeof props.ariaPressed === 'boolean' ? { pressed: props.ariaPressed } : {}),
          ...(typeof props.disabled === 'boolean' ? { disabled: props.disabled } : {}),
        } }
      : {}),
    bounds,
    visible: show ?? resolvedStyle.visible ?? true,
    ...(resolvedStyle.clipChildren !== undefined ? { clipChildren: resolvedStyle.clipChildren } : {}),
    ...(resolvedStyle.zIndex !== undefined ? { zIndex: resolvedStyle.zIndex } : {}),
    ...(resolvedStyle.zIndex === 0 || resolvedStyle.layout?.transform || resolvedStyle.style?.rotateDeg !== undefined ? { stackingContext: true } : {}),
    ...(opacity !== undefined ? { opacity } : {}),
    ...(scrollOffsetX !== undefined ? { scrollOffsetX } : {}),
    ...(scrollOffsetY !== undefined ? { scrollOffsetY } : {}),
    ...(text ? { text } : {}),
    ...(image ? { image } : {}),
    ...(imageLoading ? { imageLoading } : {}),
    ...(video ? { video } : {}),
    ...(audio ? { audio } : {}),
    ...(intent ? { intent } : {}),
    ...(events ? { events } : {}),
    ...(lifecycle ? { lifecycle } : {}),
    ...(control ? { control } : {}),
    ...(canvas ? { canvas } : {}),
    ...(embed ? { embed } : {}),
    ...(Object.keys(style).length ? { style } : {}),
    ...(stateStyles ? { stateStyles } : {}),
    ...(resolvedStyle.transitions?.length ? { transitions: resolvedStyle.transitions } : {}),
    compilerLayout: laid.layout ?? resolvedStyle.layout,
    ...(provenance ? { provenance } : {}),
    ...(children.length ? { children } : {}),
  }

  surfaceNode.intrinsic = {
    ...laid.intrinsic,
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
