/** @jsxImportSource @quajs/quaui */
// Focus sequences. test/focus.test.tsx replays them on SurfaceFocus and
// native/tests/focus.rs on quaui::focus::Focus. The expectations are written
// by hand, so neither language is the reference for the other.
import type { NativeUiSurfaceNodeProjection as Node } from '../../src/compiler/runtime.js'
import type { QuiChildren } from '../../src/jsx/index.js'
import { Backdrop, Box, Button, Checkbox, Column, Embed, Label, List, ListItem, Panel, Progress, Radio, Scroll, Span, Stack, Text, TextField } from '../../src/jsx/index.js'
import { compileQuiTsxProjection } from '../../src/compiler/runtime.js'

const report = (id: string) => ({ onFocus: `+${id}`, onBlur: `-${id}` })
const Item = ({ id, ...rest }: { id: string, disabled?: boolean, autoFocus?: boolean, show?: boolean }) =>
  <Button id={id} onClick={id} {...report(id)} {...rest}>{id}</Button>
const Page = ({ children, over }: { children?: QuiChildren, over?: QuiChildren }) => (
  <Stack id="root" style={{ width: 400, height: 300 }}>
    <Column id="page">{children}</Column>
    {over}
  </Stack>
)
const Dialog = ({ id, children }: { id: string, children?: QuiChildren }) => (
  <Stack id={id} modal role="dialog" onKeyDown={`${id}-key`}>
    <Backdrop id={`${id}-backdrop`} onDismiss="dismiss" />
    <Panel id={`${id}-panel`} style={{ width: 200, height: 120 }}>{children}</Panel>
  </Stack>
)
const Ask = () => <Dialog id="ask"><Item id="no" autoFocus /><Item id="yes" /></Dialog>
const Plain = () => <Dialog id="ask"><Text id="message">Wait</Text><Item id="no" /><Item id="yes" /></Dialog>
const Sure = () => <Dialog id="sure"><Item id="really" autoFocus /></Dialog>
const surface = (tree: Parameters<typeof compileQuiTsxProjection>[0]): Node => compileQuiTsxProjection(tree).root!

export const surfaces: Record<string, Node> = {
  // Everything that is and is not a stop.
  form: surface(
    <Page>
      <Column id="form" onKeyDown="form-key">
        <Item id="save" />
        <Text id="title">Title</Text>
        <TextField id="name" value="Ada" style={{ width: 120, height: 24 }} {...report('name')} />
        <Item id="locked" disabled />
        <Radio id="small" name="size" checked={false} onChange="size" />
        <Radio id="medium" name="size" checked onChange="size" />
        <Radio id="large" name="size" checked={false} onChange="size" />
        <Progress id="progress" value={0.5} />
        <Box id="hidden" show={false}><Item id="unseen" /></Box>
        <Embed id="map" type="map" />
        <Scroll id="log"><Box id="card" onClick="card"><Text id="label">Card</Text></Box></Scroll>
      </Column>
    </Page>,
  ),
  page: surface(<Page><Item id="open" /><Item id="more" /></Page>),
  pageDisabled: surface(<Page><Item id="open" disabled /><Item id="more" /></Page>),
  pageHidden: surface(<Page><Item id="open" show={false} /><Item id="more" /></Page>),
  pageWithoutOpen: surface(<Page><Item id="more" /></Page>),
  // The same id is a new component here.
  pageReplaced: surface(<Page><TextField id="open" value="" {...report('open')} /><Item id="more" /></Page>),
  replacementAuto: surface(<Page><TextField id="open" value="" autoFocus {...report('open')} /></Page>),
  pageAuto: surface(<Page><Item id="open" /><Item id="more" autoFocus /></Page>),
  pageAutoHidden: surface(<Page><Item id="open" /><Item id="more" autoFocus show={false} /></Page>),
  dialog: surface(<Page over={<Ask />}><Item id="open" /><Item id="more" /></Page>),
  noLongerModal: surface(<Page over={<Stack id="ask"><Item id="no" /></Stack>}><Item id="open" /></Page>),
  dialogWithoutNo: surface(<Page over={<Dialog id="ask"><Item id="yes" /></Dialog>}><Item id="open" /><Item id="more" /></Page>),
  dialogWithoutOpen: surface(<Page over={<Ask />}><Item id="more" /></Page>),
  dialogPageAuto: surface(<Page over={<Plain />}><Item id="open" /><Item id="extra" autoFocus /></Page>),
  plainDialog: surface(<Page over={<Plain />}><Item id="open" /><Item id="more" /></Page>),
  nested: surface(<Page over={[<Ask />, <Sure />]}><Item id="open" /><Item id="more" /></Page>),
  nestedOnly: surface(<Page over={<Sure />}><Item id="open" /><Item id="more" /></Page>),
  raised: surface(<Page over={[<Stack id="raised" style={{ zIndex: 2 }}><Ask /></Stack>, <Sure />]}><Item id="open" /><Item id="more" /></Page>),
  escape: surface(
    <Stack id="root" onKeyDown="outside">
      <Stack id="confirm" modal>
        <Backdrop id="back" onDismiss="close" />
        <Backdrop id="blocked" disabled onDismiss="disabled" />
        <Backdrop id="hidden" show={false} onDismiss="hidden" />
        <Box id="keys" onKeyDown="inner-key">
          <Backdrop id="nested-back" onDismiss="nested" />
          <Item id="custom" />
        </Box>
        <Item id="ordinary" />
      </Stack>
    </Stack>,
  ),
  noBackdrop: surface(<Stack id="outer" modal><Backdrop id="outer-back" onDismiss="outer-close" /><Stack id="inner" modal><Item id="inside" /></Stack></Stack>),
  labels: surface(
    <Column id="labels">
      <Label id="caption" for="field">Name</Label>
      <TextField id="field" value="readable" readOnly {...report('field')} />
      <Label id="toggle" for="check">Enabled</Label>
      <Checkbox id="check" checked={false} onChange="check" {...report('check')} />
      <Label id="blocked" for="locked">Locked</Label>
      <TextField id="locked" value="" disabled />
      <Label id="self" for="self">Ignore</Label>
    </Column>,
  ),
  // Links follow their text, in reading order.
  links: surface(
    <Page>
      <Item id="open" />
      <Text id="note" onKeyDown="note-key">
        See <Span id="docs" onClick="docs">docs</Span>, <Span id="off" onClick="off" disabled>off</Span> or <Span id="help" onClick="help">help</Span>
      </Text>
      <Item id="more" />
    </Page>,
  ),
  linksHidden: surface(<Page><Item id="open" /><Text id="note" show={false}>See <Span id="docs" onClick="docs">docs</Span></Text><Item id="more" /></Page>),
  splitter: surface(<Page><Box id="card" drag={{ data: 'card' }} onDrag="carry" /><Box id="split" drag={{ size: { value: 10 } }} onDrag="resize" /></Page>),
  hud: surface(<Page><Item id="menu" /><Item id="skip" /></Page>),
  overlay: surface(<Page over={<Ask />} />),
  rows: surface(
    <List id="log"><List id="feed" {...report('feed')}>
      <ListItem id="row" onClick="select">Row</ListItem>
      <ListItem id="details"><Item id="edit" /></ListItem>
    </List></List>,
  ),
  newRows: surface(<List id="log"><List id="feed" {...report('feed')}><ListItem id="next" onClick="select">Next</ListItem></List></List>),
  emptyList: surface(<List id="log" />),
}

/** Show a surface, several with prefixes, or none. Otherwise report input. */
type Action
  = | { show: string | Record<string, string> | null }
    | { focus: string | null }
    | { press: string | null }
    | { step: 'next' | 'previous' }
    | { keyboard: boolean }
    | { release: true }

export type Step = Action & {
  /** What must hold afterwards. A field left out is not checked. */
  current?: string | null
  holder?: string | null
  scope?: string | null
  visible?: boolean
  order?: string[]
  /** The node and action that receive keys. */
  key?: [string, string] | null
  /** Backdrop action for an otherwise unhandled Escape. */
  dismiss?: [string, string] | null
  /** Intents by action, with `!` when focus shows its ring. Omitted means none. */
  sent?: string[]
}

export const sequences: Record<string, Step[]> = {
  'unmounted rows return focus to the nearest retained list viewport': [
    { show: 'rows' },
    { focus: 'edit', sent: ['+edit!'] },
    { show: 'newRows', current: 'feed', holder: 'feed', sent: ['+feed!'] },
    { show: 'newRows', current: 'feed' },
    { step: 'next', current: 'next', sent: ['-feed'] },
    { show: 'emptyList', current: 'log' },
    { show: 'rows' },
    { press: 'row', current: 'row' },
    { show: 'newRows', current: 'feed', visible: false, sent: ['+feed'] },
  ],
  'list fallback respects release, scope, autofocus and changes of role': [
    { show: 'rows' }, { focus: 'row' }, { release: true },
    { show: 'newRows', current: null, holder: null },
    { show: 'rows' }, { focus: 'row' },
    { show: 'form', current: null },
    { focus: 'card' }, { show: 'emptyList', current: null },
    { show: { 'a/': 'rows' } }, { focus: 'a/row' },
    { show: { 'a/': 'newRows', 'b/': 'plainDialog' }, current: null, holder: 'b/ask' },
    { show: { 'a/': 'rows' } }, { focus: 'a/row' },
    { show: { 'a/': 'newRows', 'b/': 'pageAuto' }, current: 'b/more', sent: ['+more!'] },
  ],
  'labels focus enabled controls in their own surface, including read-only fields': [
    { show: { 'form/': 'labels' }, order: ['form/field', 'form/check'], dismiss: null },
    { press: 'form/caption', current: 'form/field', visible: true, sent: ['+field!'] },
    { press: 'form/toggle', current: 'form/check', visible: false, sent: ['-field', '+check'] },
    { press: 'form/blocked', current: null, sent: ['-check'] },
    { press: 'form/self', current: null },
    { step: 'previous', current: 'form/check', sent: ['+check!'] },
  ],
  'Escape uses only a direct enabled backdrop and yields to a handler inside the modal': [
    { show: 'escape', holder: 'confirm', key: null, dismiss: ['back', 'close'] },
    { focus: 'custom', key: ['keys', 'inner-key'], dismiss: null, sent: ['+custom!'] },
    { focus: 'ordinary', key: null, dismiss: ['back', 'close'], sent: ['-custom', '+ordinary!'] },
    { release: true, holder: null, dismiss: null, sent: ['-ordinary'] },
    { show: 'noBackdrop', scope: 'inner', dismiss: null },
    { show: 'dialog', scope: 'ask', key: ['ask', 'ask-key'], dismiss: null, sent: ['+no!'] },
  ],
  'the front dialog follows the current paint order and remembers its last focus': [
    { show: 'page' },
    { focus: 'open', sent: ['+open!'] },
    { show: 'dialog', sent: ['-open', '+no!'] },
    { step: 'next', current: 'yes', sent: ['-no', '+yes!'] },
    { show: 'nested', current: 'really', sent: ['-yes', '+really!'] },
    { show: 'raised', scope: 'ask', current: 'yes', order: ['no', 'yes'], sent: ['-really', '+yes!'] },
    { show: 'nested', scope: 'sure', current: 'really', sent: ['-yes', '+really!'] },
    { show: 'nestedOnly', scope: 'sure', current: 'really' },
    { show: 'nested', scope: 'sure', current: 'really' },
    { show: 'page', current: 'open', sent: ['+open!'] },
  ],
  'a replacement is a new focus target and cannot inherit a covered opener': [
    { show: 'page' },
    { focus: 'open', sent: ['+open!'] },
    { show: 'replacementAuto', current: 'open', sent: ['+open!'] },
    { show: 'page', current: null },
    { focus: 'open', sent: ['+open!'] },
    { show: 'dialog', sent: ['-open', '+no!'] },
    { show: 'pageReplaced', current: null, holder: null },
  ],
  'turning off modal restores focus even when its contents stay mounted': [
    { show: 'page' },
    { focus: 'open', sent: ['+open!'] },
    { show: 'dialog', sent: ['-open', '+no!'] },
    { show: 'noLongerModal', scope: null, current: 'open', sent: ['-no', '+open!'] },
  ],
  'stops follow document order and wrap': [
    { show: 'form', current: null, holder: null, key: null, order: ['form', 'save', 'name', 'medium', 'log', 'card'] },
    { step: 'next', current: 'form', visible: true },
    { step: 'next', current: 'save', sent: ['+save!'], key: ['form', 'form-key'] },
    { step: 'next', current: 'name', sent: ['-save', '+name!'] },
    { step: 'next', current: 'medium', sent: ['-name'] },
    { step: 'next', current: 'log' },
    { step: 'next', current: 'card' },
    { step: 'next', current: 'form' },
    { step: 'previous', current: 'card' },
  ],
  'an unselected radio leaves its group in either direction': [
    { show: 'form' },
    { focus: 'small', current: 'small' },
    { step: 'next', current: 'log' },
    { focus: 'large', current: 'large' },
    { step: 'previous', current: 'name', sent: ['+name!'] },
  ],
  'a press focuses the nearest stop': [
    { show: 'form' },
    { press: 'label', current: 'card', visible: false },
    { press: 'locked', current: 'form' },
    { press: 'name', current: 'name', visible: true, sent: ['+name!'] },
    { press: 'save', current: 'save', visible: false, sent: ['-name', '+save'] },
    { keyboard: true, current: 'save', visible: true },
    { press: 'save', current: 'save', visible: true },
    { press: null, current: null, holder: null, key: null, sent: ['-save'] },
  ],
  'nodes that cannot take focus change nothing': [
    { show: 'form' },
    { focus: 'save', sent: ['+save!'] },
    { focus: 'locked', current: 'save' },
    { focus: 'unseen', current: 'save' },
    { focus: 'title', current: 'save' },
    { focus: 'missing', current: 'save' },
    { focus: 'map', current: 'map', sent: ['-save'] },
    { focus: null, current: null, holder: null },
  ],
  'autoFocus applies when a node is first shown': [
    { show: 'pageAutoHidden', current: null },
    { show: 'pageAuto', current: 'more', sent: ['+more!'] },
    { focus: 'open', sent: ['-more', '+open!'] },
    { show: 'pageAuto', current: 'open' },
    { show: 'page', current: 'open' },
    { show: 'pageAuto', current: 'open' },
    { show: null, current: null, holder: null },
    { show: 'pageAuto', current: 'more', sent: ['+more!'] },
  ],
  'a hidden node reports blur, a removed, disabled or replaced one does not': [
    { show: 'page' },
    { focus: 'open', sent: ['+open!'] },
    { show: 'pageHidden', current: null, holder: null, sent: ['-open'] },
    { show: 'page', current: null },
    { focus: 'open', sent: ['+open!'] },
    { show: 'pageDisabled', current: null },
    { show: 'page' },
    { focus: 'open', sent: ['+open!'] },
    { show: 'pageWithoutOpen', current: null },
    { show: 'page' },
    { focus: 'open', sent: ['+open!'] },
    { show: 'pageReplaced', current: null },
  ],
  'a modal keeps focus and gives it back': [
    { show: 'page' },
    { press: 'open', sent: ['+open'] },
    { show: 'dialog', current: 'no', scope: 'ask', visible: false, order: ['no', 'yes'], key: ['ask', 'ask-key'], sent: ['-open', '+no'] },
    { step: 'next', current: 'yes', visible: true, sent: ['-no', '+yes!'] },
    { step: 'next', current: 'no', sent: ['-yes', '+no!'] },
    { step: 'previous', current: 'yes', sent: ['-no', '+yes!'] },
    { focus: 'more', current: 'yes' },
    { press: 'more', current: 'yes' },
    { press: null, current: 'yes' },
    { press: 'ask-backdrop', current: null, holder: 'ask', visible: false, key: ['ask', 'ask-key'], sent: ['-yes'] },
    { step: 'previous', current: 'yes', sent: ['+yes!'] },
    { show: 'page', current: 'open', scope: null, sent: ['+open!'] },
  ],
  'a modal without autoFocus focuses its container': [
    { show: 'plainDialog', current: null, holder: 'ask', scope: 'ask', visible: false },
    { step: 'next', current: 'no', sent: ['+no!'] },
    { focus: null, current: null, holder: 'ask', sent: ['-no'] },
    { step: 'previous', current: 'yes', sent: ['+yes!'] },
    { show: 'page', current: null, holder: null },
  ],
  'losing the focused node inside a modal falls back to its container': [
    { show: 'dialog', current: 'no', sent: ['+no!'] },
    { show: 'dialogWithoutNo', current: null, holder: 'ask' },
  ],
  'autoFocus behind a modal is ignored': [
    { show: 'plainDialog', holder: 'ask' },
    { show: 'dialogPageAuto', current: null, holder: 'ask' },
  ],
  'nested modals return one level at a time': [
    { show: 'page' },
    { focus: 'more', sent: ['+more!'] },
    { show: 'dialog', current: 'no', sent: ['-more', '+no!'] },
    { step: 'next', current: 'yes', sent: ['-no', '+yes!'] },
    { show: 'nested', current: 'really', scope: 'sure', order: ['really'], sent: ['-yes', '+really!'] },
    { show: 'dialog', current: 'yes', scope: 'ask', sent: ['+yes!'] },
    { show: 'page', current: 'more', scope: null, sent: ['+more!'] },
  ],
  'nested modals closed together return to the first opener': [
    { show: 'page' },
    { focus: 'more', sent: ['+more!'] },
    { show: 'dialog', sent: ['-more', '+no!'] },
    { show: 'nested', sent: ['-no', '+really!'] },
    { show: 'page', current: 'more', sent: ['+more!'] },
  ],
  'a modal that outlives the one below returns past it': [
    { show: 'page' },
    { focus: 'open', sent: ['+open!'] },
    { show: 'dialog', sent: ['-open', '+no!'] },
    { show: 'nested', sent: ['-no', '+really!'] },
    { show: 'nestedOnly', current: 'really', scope: 'sure' },
    { show: 'page', current: 'open', sent: ['+open!'] },
  ],
  'a modal that replaces another returns to its opener': [
    { show: 'page' },
    { focus: 'open', sent: ['+open!'] },
    { show: 'dialog', sent: ['-open', '+no!'] },
    { show: 'nestedOnly', current: 'really', sent: ['+really!'] },
    { show: 'page', current: 'open', sent: ['+open!'] },
  ],
  'an opener that is gone gets nothing back': [
    { show: 'page' },
    { focus: 'open', sent: ['+open!'] },
    { show: 'dialog', sent: ['-open', '+no!'] },
    { show: 'dialogWithoutOpen', current: 'no' },
    { show: 'pageWithoutOpen', current: null, holder: null },
  ],
  'focus that left the surface is not taken back': [
    { show: 'page' },
    { focus: 'open', sent: ['+open!'] },
    { show: 'dialog', sent: ['-open', '+no!'] },
    { release: true, current: null, holder: null, scope: 'ask', key: null, sent: ['-no'] },
    { show: 'dialogWithoutNo', current: null, holder: null },
    { show: 'page', current: null, holder: null },
  ],
  'links in a text are stops of their own': [
    { show: 'links', order: ['open', 'note', 'docs', 'help', 'more'] },
    { focus: 'open', sent: ['+open!'] },
    { step: 'next', current: 'note', sent: ['-open'] },
    { step: 'next', current: 'docs', visible: true, key: ['note', 'note-key'] },
    { step: 'next', current: 'help' },
    { press: 'docs', current: 'docs', visible: false },
    { focus: 'off', current: 'docs' },
    { show: 'linksHidden', current: null, order: ['open', 'more'] },
  ],
  'a size that keys change is a stop': [
    { show: 'splitter', order: ['split'] },
    { press: 'split', current: 'split', visible: false },
  ],
  'surfaces shown together share one focus': [
    { show: { 'hud/': 'hud' }, order: ['hud/menu', 'hud/skip'] },
    { focus: 'hud/skip', sent: ['+skip!'] },
    { show: { 'hud/': 'hud', 'pause/': 'overlay' }, current: 'pause/no', scope: 'pause/ask', order: ['pause/no', 'pause/yes'], key: ['pause/ask', 'ask-key'], sent: ['-skip', '+no!'] },
    { press: 'hud/menu', current: 'pause/no' },
    { show: { 'hud/': 'hud' }, current: 'hud/skip', sent: ['+skip!'] },
  ],
}
