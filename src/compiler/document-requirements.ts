import type {
  NativeQssDeclaration,
  NativeQssDocument,
  NativeQuiAstNode,
  NativeQuiDocument,
  NativeQuiProp,
} from './model/types.js'
import { parseNativeQssBackgroundImage } from './qss/style/resolve.js'
import { findNativeQssProperty, findNativeUiComponent } from './registry/index.js'
import { isSafeNativeAssetType, isSafePackageAssetName, literalStringValue } from './shared/assets.js'
import { canProjectNativeUiIntent } from './shared/surface-intents.js'

export function collectNativeUiDocumentRequirements(
  qui: NativeQuiDocument,
  qssDocuments: readonly NativeQssDocument[],
): {
  assetKinds: string[]
  intentEvents: string[]
  qssFeatures: string[]
  quiComponents: string[]
} {
  const assetKinds = new Set<string>()
  const intentEvents = new Set<string>()
  const qssFeatures = new Set<string>()
  const quiComponents = new Set<string>()

  for (const node of qui.tree)
    collectQuiNodeCompatibilityInputs(node, assetKinds, intentEvents, quiComponents)
  for (const document of qssDocuments)
    collectQssCompatibilityInputs(document, assetKinds, qssFeatures)

  return {
    assetKinds: sortedStrings(assetKinds),
    intentEvents: sortedStrings(intentEvents),
    qssFeatures: sortedStrings(qssFeatures),
    quiComponents: sortedStrings(quiComponents),
  }
}

function collectQuiNodeCompatibilityInputs(
  node: NativeQuiAstNode,
  assetKinds: Set<string>,
  intentEvents: Set<string>,
  quiComponents: Set<string>,
): void {
  if (node.kind === 'component') {
    if (findNativeUiComponent(node.name))
      quiComponents.add(node.name)
    if (canProjectNativeUiIntent(node.name)) {
      for (const action of node.actions)
        intentEvents.add(action.event)
    }
    collectQuiAssetKinds(node.props, assetKinds, node.name)
  }
  for (const child of node.children)
    collectQuiNodeCompatibilityInputs(child, assetKinds, intentEvents, quiComponents)
}

function collectQuiAssetKinds(props: readonly NativeQuiProp[], assetKinds: Set<string>, kind: string): void {
  const assetName = props
    .filter(prop => prop.name === 'src' || prop.name === 'image')
    .map(prop => literalStringValue(prop.value))
    .find((value): value is string => !!value && isSafePackageAssetName(value))
  if (!assetName)
    return

  const assetTypeProp = props.find(prop => prop.name === 'asset-type')
  const assetType = literalStringValue(assetTypeProp?.value) || (kind === 'Audio' ? 'audio' : kind === 'Video' ? 'video' : 'images')
  if (isSafeNativeAssetType(assetType))
    assetKinds.add(assetType)
}

function collectQssCompatibilityInputs(
  document: NativeQssDocument,
  assetKinds: Set<string>,
  qssFeatures: Set<string>,
): void {
  const keyframes = document.atRules.flatMap(({ kind, rules }) => kind === 'keyframes' ? rules ?? [] : [])
  for (const rule of [...document.rules, ...keyframes]) {
    for (const declaration of rule.declarations)
      collectQssDeclarationCompatibilityInputs(declaration, assetKinds, qssFeatures)
  }
}

function collectQssDeclarationCompatibilityInputs(
  declaration: NativeQssDeclaration,
  assetKinds: Set<string>,
  qssFeatures: Set<string>,
): void {
  const property = findNativeQssProperty(declaration.name)
  if (property?.nativeWgpu)
    qssFeatures.add(declaration.name)
  if (declaration.name !== 'background-image')
    return

  const backgroundImage = parseNativeQssBackgroundImage(declaration.value)
  if (backgroundImage)
    assetKinds.add(backgroundImage.assetType)
}

function sortedStrings(values: ReadonlySet<string>): string[] {
  return Array.from(values)
    .filter(Boolean)
    .sort()
}
