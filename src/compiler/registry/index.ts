import type {
  NativeQssPropertyDefinition,
  NativeUiComponentDefinition,
} from '../model/types.js'
import { nativeUiComponents } from './components.js'
import { nativeQssProperties } from './qss.js'

export const QUA_UI_LANGUAGE_ID = 'qua-ui'
export const QUA_STYLE_LANGUAGE_ID = 'qua-style'
export const QUA_UI_FILE_EXTENSIONS = ['.qui'] as const
export const QUA_STYLE_FILE_EXTENSIONS = ['.qss'] as const

export { nativeUiComponents } from './components.js'
export { nativeQuiDirectiveNames } from './directives.js'
export {
  nativeQssProperties,
  nativeQssPseudoStates,
} from './qss.js'

export function findNativeUiComponent(name: string): NativeUiComponentDefinition | undefined {
  return nativeUiComponents.find(component => component.name === name)
}

export function findNativeQssProperty(name: string): NativeQssPropertyDefinition | undefined {
  return nativeQssProperties.find(property => property.name === name)
}

export function nativeWgpuQssFeatureNames(): string[] {
  return nativeQssProperties
    .filter(property => property.nativeWgpu)
    .map(property => property.name)
}

export function nativeWgpuQuiComponentNames(): string[] {
  return nativeUiComponents
    .filter(component => component.kind === 'base')
    .map(component => component.name)
}
