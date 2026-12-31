import type { FilePickerProps } from '../jsx/types.js'

export interface PickFilesOptions extends Pick<FilePickerProps, 'accept' | 'multiple'> {
  /** Stop waiting for this result. The browser owns the native dialog. */
  signal?: AbortSignal
}

/**
 * Call during user activation, e.g. directly in a button handler. Cancelling
 * returns an empty list. Aborting or starting another chooser rejects the old
 * request. Calling without user activation rejects with NotAllowedError.
 */
export function pickFiles(options: PickFilesOptions = {}): Promise<readonly File[]> {
  return new Promise((resolve, reject) => {
    startFilePicker(document, options, resolve, reject)
  })
}

// A document has one chooser, whether a surface or a standalone request opened it.
const pending = new WeakMap<Document, () => void>()

/** Also used by a mounted FilePicker, which must deliver its intent synchronously. */
export function startFilePicker(
  doc: Document,
  { accept, multiple, signal }: PickFilesOptions,
  picked: (files: readonly File[]) => void,
  failed: (error: unknown) => void,
): (() => void) | undefined {
  if (signal?.aborted) {
    failed(signal.reason)
    return
  }
  const view = doc.defaultView
  if (!view?.navigator.userActivation?.isActive) {
    failed(new DOMException('Open the file chooser from a user gesture.', 'NotAllowedError'))
    return
  }
  // A fresh input reports repeated selections of the same file and adds no Tab stop.
  const input = doc.createElement('input')
  input.type = 'file'
  input.accept = accept ?? ''
  input.multiple = multiple === true
  const release = () => {
    if (pending.get(doc) !== abort) return false
    pending.delete(doc)
    signal?.removeEventListener('abort', abort)
    view.removeEventListener('pagehide', abort)
    input.onchange = input.oncancel = null
    input.value = ''
    return true
  }
  const abort = () => {
    if (release())
      failed(signal?.aborted ? signal.reason : new DOMException('File selection interrupted.', 'AbortError'))
  }
  const finish = (files: File[]) => {
    // Release before invoking user code. It may throw or start another request.
    if (!release()) return
    if (!multiple && files.length > 1) files.length = 1
    picked(Object.freeze(files))
  }
  input.onchange = () => finish(Array.from(input.files ?? []))
  input.oncancel = () => finish([])
  pending.get(doc)?.()
  pending.set(doc, abort)
  signal?.addEventListener('abort', abort)
  view.addEventListener('pagehide', abort)
  try {
    // WebKit's showPicker() can consume activation without opening a detached input.
    input.click()
  }
  catch (error) {
    if (release()) failed(error)
    else throw error
    return
  }
  return pending.get(doc) === abort ? abort : undefined
}
