import { isForbiddenCodeAsset, isSvgAssetReference, isUnsafePackageAssetReference } from '../../asset-references.js'

export { isSvgAssetReference }

export function isSafeNativeAssetType(value: string): boolean {
  return /^[a-z][a-z0-9-]*$/i.test(value)
}

export function isSafePackageAssetName(value: string): boolean {
  return !isUnsafePackageAssetReference(value)
    && !isForbiddenCodeAsset(value)
}

export function imageLoadingFromProp(value: unknown) {
  const mode = typeof value === 'string' ? value.toLowerCase() : undefined
  return mode === 'eager' || mode === 'lazy' ? mode : undefined
}

/** Preload distance in logical pixels for host-resolved images. */
export const LAZY_IMAGE_MARGIN = 256

export function literalStringValue(value: string | undefined): string | undefined {
  if (!value || value.length < 2)
    return undefined

  const quote = value[0]
  if ((quote !== '"' && quote !== '\'') || value[value.length - 1] !== quote)
    return undefined

  return value.slice(1, -1).trim()
}
