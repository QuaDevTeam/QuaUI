/** The ARIA roles a surface can give a node. The DOM backend outputs only these. */
export const ariaRoles = [
  'alert', 'alertdialog', 'article', 'banner', 'button', 'cell', 'checkbox', 'columnheader', 'combobox',
  'complementary', 'contentinfo', 'dialog', 'feed', 'figure', 'form', 'grid', 'gridcell', 'group', 'heading',
  'img', 'link', 'list', 'listbox', 'listitem', 'log', 'main', 'menu', 'menubar', 'menuitem',
  'menuitemcheckbox', 'menuitemradio', 'meter', 'navigation', 'none', 'note', 'option', 'presentation',
  'progressbar', 'radio', 'radiogroup', 'region', 'row', 'rowgroup', 'rowheader', 'search', 'searchbox',
  'separator', 'status', 'switch', 'tab', 'table', 'tablist', 'tabpanel', 'term', 'textbox', 'timer',
  'toolbar', 'tooltip', 'tree', 'treegrid', 'treeitem',
] as const

export type AriaRole = typeof ariaRoles[number]

const known: ReadonlySet<string> = new Set(ariaRoles)

/** Whether a node's `role` is for assistive technology, not a host's `ui-*` paint hint. */
export function isAriaRole(role: string | undefined): role is AriaRole {
  return role !== undefined && known.has(role)
}
