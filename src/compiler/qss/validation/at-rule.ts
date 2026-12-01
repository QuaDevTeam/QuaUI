import type {
  NativeQssAtRule,
  NativeUiDiagnostic,
} from '../../model/types.js'

const MEDIA_CLAUSE_PATTERN = /^\(\s*(?:orientation\s*:\s*(?:landscape|portrait)|(?:min|max)-(?:width|height)\s*:\s*\d+(?:\.\d+)?(?:px|rem|em|vw|vh|vmin|vmax)?)\s*\)$/i
const SUPPORTED_SUPPORTS_PATTERN = /^\s*(?:\(\s*)?(?:renderer\((?:wgpu|preview)\)|native-feature\((?:video|audio-levels|filters|blend-modes|virtualization|focus-navigation)\))(?:\s*\))?\s*$/

export function isValidQssMediaPrelude(prelude: string): boolean {
  const branches = prelude.split(',').map(b => b.trim()).filter(Boolean)
  if (branches.length === 0)
    return false
  for (const branch of branches) {
    const stripped = branch.replace(/^(?:only\s+)?(?:screen|all)\s+and\s+/i, '').trim()
    if (/^(?:only\s+)?(?:screen|all)$/i.test(stripped))
      continue
    const clauses = stripped.split(/\s+and\s+/i).map(c => c.trim()).filter(Boolean)
    if (clauses.length === 0 || !clauses.every(clause => MEDIA_CLAUSE_PATTERN.test(clause)))
      return false
  }
  return true
}

export function validateAtRule(atRule: NativeQssAtRule, diagnostics: NativeUiDiagnostic[]): void {
  if (atRule.kind === 'import' || atRule.kind === 'keyframes') {
    diagnostics.push({
      code: 'QSS_UNSUPPORTED_AT_RULE',
      message: `@${atRule.kind} is not supported by native QSS milestone 1.`,
      range: atRule.range,
      severity: 'error',
      source: 'qss',
    })
    return
  }

  if (!['tokens', 'theme', 'font-face', 'media', 'supports'].includes(atRule.kind)) {
    diagnostics.push({
      code: 'QSS_UNSUPPORTED_AT_RULE',
      message: `@${atRule.kind} is not part of the native QSS subset.`,
      range: atRule.range,
      severity: 'error',
      source: 'qss',
    })
    return
  }

  if (atRule.kind === 'media' && !isValidQssMediaPrelude(atRule.prelude)) {
    diagnostics.push({
      code: 'QSS_UNSUPPORTED_AT_RULE',
      message: 'Native QSS @media supports orientation plus logical min/max width or height clauses.',
      range: atRule.range,
      severity: 'error',
      source: 'qss',
    })
  }

  if (atRule.kind === 'supports' && !SUPPORTED_SUPPORTS_PATTERN.test(atRule.prelude)) {
    diagnostics.push({
      code: 'QSS_UNSUPPORTED_AT_RULE',
      message: 'Native QSS @supports accepts renderer(...) or native-feature(...) gates only.',
      range: atRule.range,
      severity: 'error',
      source: 'qss',
    })
  }

  // Only check raw body on non-rule at-rules (`@font-face`, `@tokens`, `@theme`);
  // `@media` and `@supports` validate their nested declarations individually.
  if (!atRule.rules && /url\s*\(/i.test(atRule.body || '')) {
    diagnostics.push({
      code: 'QSS_UNSUPPORTED_VALUE',
      message: 'Use asset("...") instead of browser url(...) references in native QSS.',
      range: atRule.range,
      severity: 'error',
      source: 'qss',
    })
  }
}
