import type {
  NativeQssResolvedStyle,
  NativeUiSurfaceNodeProjection,
  NativeUiSurfaceProjection,
} from '../model/types.js'
import { findNativeUiComponent } from '../registry/index.js'
import { isSafeNativeAssetType, isSafePackageAssetName } from '../shared/assets.js'

export interface NativeUiSurfaceProjectionRequirements {
  assetKinds: string[]
  intentEvents: string[]
  projectionFields: string[]
  qssFeatures: string[]
  quiComponents: string[]
}

const QSS_FEATURE_BY_STYLE_FIELD: Record<keyof NativeQssResolvedStyle, string> = {
  backdropFilter: 'backdrop-filter',
  backgroundColor: 'background-color',
  backgroundImage: 'background-image',
  backgroundGradient: 'background-image',
  backgroundPosition: 'background-position',
  backgroundRepeat: 'background-repeat',
  backgroundSize: 'background-size',
  borderColor: 'border-color',
  borderBottomColor: 'border-bottom-color',
  borderLeftColor: 'border-left-color',
  borderRightColor: 'border-right-color',
  borderTopColor: 'border-top-color',
  borderImage: 'border-image-source',
  borderRadius: 'border-radius',
  borderTopLeftRadius: 'border-top-left-radius',
  borderTopRightRadius: 'border-top-right-radius',
  borderBottomRightRadius: 'border-bottom-right-radius',
  borderBottomLeftRadius: 'border-bottom-left-radius',
  borderStyle: 'border-style',
  borderWidth: 'border-width',
  borderBottomWidth: 'border-bottom-width',
  borderLeftWidth: 'border-left-width',
  borderRightWidth: 'border-right-width',
  borderTopWidth: 'border-top-width',
  boxShadow: 'box-shadow',
  color: 'color',
  cursor: 'cursor',
  fontFamily: 'font-family',
  filter: 'filter',
  fontSize: 'font-size',
  fontStyle: 'font-style',
  fontWeight: 'font-weight',
  letterSpacing: 'letter-spacing',
  lineHeight: 'line-height',
  objectFit: 'object-fit',
  objectPosition: 'object-position',
  opacity: 'opacity',
  padding: 'padding',
  rotateDeg: 'transform',
  scale: 'transform',
  scrollPadding: 'scroll-padding',
  transformOrigin: 'transform-origin',
  textAlign: 'text-align',
  textDecoration: 'text-decoration',
  textOverflow: 'text-overflow',
  textTransform: 'text-transform',
  textShadow: 'text-shadow',
  whiteSpace: 'white-space',
}

export function collectNativeUiSurfaceProjectionRequirements(
  projection: NativeUiSurfaceProjection,
): NativeUiSurfaceProjectionRequirements {
  const requirements = createRequirementSets()
  collectNativeUiSurfaceNodeRequirements(projection.root, requirements)
  return {
    assetKinds: sortedStrings(requirements.assetKinds),
    intentEvents: sortedStrings(requirements.intentEvents),
    projectionFields: sortedStrings(requirements.projectionFields),
    qssFeatures: sortedStrings(requirements.qssFeatures),
    quiComponents: sortedStrings(requirements.quiComponents),
  }
}

interface NativeUiSurfaceProjectionRequirementSets {
  assetKinds: Set<string>
  intentEvents: Set<string>
  projectionFields: Set<string>
  qssFeatures: Set<string>
  quiComponents: Set<string>
}

function collectNativeUiSurfaceNodeRequirements(
  node: NativeUiSurfaceNodeProjection | undefined,
  requirements: NativeUiSurfaceProjectionRequirementSets,
): void {
  if (!node)
    return

  if (findNativeUiComponent(node.kind))
    requirements.quiComponents.add(node.kind)
  requirements.projectionFields.add('id')
  requirements.projectionFields.add('kind')
  requirements.projectionFields.add('bounds')
  collectStyleRequirements(node.style, requirements)

  if (node.zIndex !== undefined) {
    requirements.projectionFields.add('zIndex')
    requirements.qssFeatures.add('z-index')
  }
  if (node.clipChildren !== undefined) {
    requirements.projectionFields.add('clipChildren')
    requirements.qssFeatures.add('overflow')
  }
  if (node.visible !== undefined)
    requirements.projectionFields.add('visible')
  if (node.shaders?.length)
    requirements.projectionFields.add('shaders')
  if (node.opacity !== undefined)
    requirements.projectionFields.add('opacity')
  if (node.scrollOffsetX !== undefined)
    requirements.projectionFields.add('scrollOffsetX')
  if (node.scrollOffsetY !== undefined)
    requirements.projectionFields.add('scrollOffsetY')
  if (node.provenance)
    requirements.projectionFields.add('provenance')

  if (node.image) {
    requirements.projectionFields.add('image')
    if (node.imageLoading)
      requirements.projectionFields.add('imageLoading')
    collectAssetKind(node.image, requirements)
  }
  for (const field of ['audio', 'video'] as const) {
    if (node[field]) {
      requirements.projectionFields.add(field)
      collectAssetKind(node[field], requirements)
    }
  }
  if (node.text !== undefined)
    requirements.projectionFields.add('text')
  if (node.canvas)
    requirements.projectionFields.add('canvas')
  if (node.embed)
    requirements.projectionFields.add('embed')
  if (node.intent?.event) {
    requirements.projectionFields.add('intent')
    requirements.intentEvents.add(node.intent.event)
    if (node.intent.choiceId !== undefined)
      requirements.projectionFields.add('choiceId')
  }
  if (node.events) {
    requirements.projectionFields.add('events')
    for (const intent of Object.values(node.events)) {
      if (intent) requirements.intentEvents.add(intent.event)
    }
  }
  if (node.drag)
    requirements.projectionFields.add('drag')
  if (node.lifecycle) {
    requirements.projectionFields.add('lifecycle')
    for (const intent of Object.values(node.lifecycle)) {
      if (intent) requirements.intentEvents.add(intent.event)
    }
  }
  if (node.children?.length)
    requirements.projectionFields.add('children')
  if (node.stateStyles && Object.keys(node.stateStyles).length > 0) {
    requirements.projectionFields.add('stateStyles')
    for (const state of Object.values(node.stateStyles))
      collectStyleRequirements(state?.style, requirements)
  }
  const animations = [node.animations, ...Object.values(node.stateStyles ?? {}).map(state => state?.animations)].flatMap(list => list ?? [])
  if (animations.length) {
    requirements.projectionFields.add('animations')
    requirements.qssFeatures.add('animation')
    for (const { style, translate } of animations.flatMap(({ keyframes }) => keyframes)) {
      collectStyleRequirements(style, requirements)
      if (translate)
        requirements.qssFeatures.add('transform')
    }
  }
  if (node.transitions?.length) {
    requirements.projectionFields.add('transitions')
    requirements.qssFeatures.add('transition')
  }

  for (const child of node.children || [])
    collectNativeUiSurfaceNodeRequirements(child, requirements)
}

function collectStyleRequirements(
  style: NativeQssResolvedStyle | undefined,
  requirements: NativeUiSurfaceProjectionRequirementSets,
): void {
  if (!style)
    return

  requirements.projectionFields.add('style')

  for (const key of Object.keys(style) as Array<keyof NativeQssResolvedStyle>) {
    const feature = QSS_FEATURE_BY_STYLE_FIELD[key]
    if (feature)
      requirements.qssFeatures.add(feature)
  }

  collectAssetKind(style.backgroundImage, requirements)
  if (style.fontFamily?.length)
    requirements.assetKinds.add('fonts')
}

function collectAssetKind(
  image: { assetName: string, assetType: string } | undefined,
  requirements: NativeUiSurfaceProjectionRequirementSets,
): void {
  if (
    image
    && isSafeNativeAssetType(image.assetType)
    && isSafePackageAssetName(image.assetName)
  ) {
    requirements.assetKinds.add(image.assetType)
  }
}

function createRequirementSets(): NativeUiSurfaceProjectionRequirementSets {
  return {
    assetKinds: new Set(),
    intentEvents: new Set(),
    projectionFields: new Set(),
    qssFeatures: new Set(),
    quiComponents: new Set(),
  }
}

function sortedStrings(values: Set<string>): string[] {
  return Array.from(values).sort()
}
