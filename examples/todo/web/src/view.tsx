import { action, Backdrop, Button, Checkbox, Column, Label, Progress, Row, Scroll, Select, Span, Stack, Text, TextField, type UiStyle } from '@quajs/quaui'
import { compileQuiTsxProjection } from '@quajs/quaui/runtime'
import { allDone, filters, listed, MAX_TITLE, remaining, sorts, type Sort, type Todo, type Todos } from './model.js'

/** The stage shared with the Rust version and the parity fixture, in logical pixels. */
export const WIDTH = 480
export const HEIGHT = 640
export const MIN_WIDTH = 240
export const MIN_HEIGHT = 256

const HEADER = 40, ENTRY = 44, FILTERS = 36, FOOTER = 36, PROGRESS = 6
const ROW = 52, ROW_GAP = 6, ITEM_INSET = 8, SORT = 136
const MENU = 160, MENU_ROW = 36, MENU_PADDING = 6

const PAPER = '#f6f1ec', CARD = '#ffffff', ROW_BG = '#faf6f8', INK = '#3b2a33', MUTED = '#8a7480'
const FAINT = '#b3a1aa', DONE = '#a8979f', LINE = '#eadfe4', CHECK = '#cdbcc4', CHIP = '#efe6ea'
const CHIP_HOVER = '#e6d9df', DANGER = '#f6e8ee', ACCENT = '#a34161', ACCENT_HOVER = '#85344f'
const ACCENT_ACTIVE = '#69223a', ACCENT_FOCUS = '#573361'

/** Surface paint is not inherited, so every text element names the font stack. */
const typeFace = { fontFamily: '"Avenir Next", "Segoe UI", "Helvetica Neue", Arial' } satisfies UiStyle

/** Fade between interaction states and between checked and unchecked. */
const eased = { transition: 'background-color 120ms ease-out, border-color 120ms ease-out' } satisfies UiStyle

/** A pill-shaped secondary button. */
const chip = {
  ...typeFace, ...eased, height: 36, borderRadius: 18, backgroundColor: CHIP,
  fontSize: 14, fontWeight: 600, textAlign: 'center',
  ':hover': { backgroundColor: CHIP_HOVER },
  ':focus-visible': { backgroundColor: CHIP_HOVER },
} satisfies UiStyle

const dimmed = (disabled: boolean) => disabled ? { opacity: 0.45 } : {}

/** Describe the app. Every box has a definite size, so TSX and Rust resolve identical geometry. */
export function todoView(todos: Todos, stageWidth = WIDTH, stageHeight = HEIGHT) {
  const width = Math.max(stageWidth, MIN_WIDTH)
  const height = Math.max(stageHeight, MIN_HEIGHT)
  const padding = width < 360 || height < 480 ? 12 : 24
  // Keep one full task and both list insets visible at minimum height.
  const short = height < 296
  const paddingY = short ? 8 : padding
  const gap = short ? 4 : height < 480 ? 8 : 16
  const headerHeight = short ? 36 : HEADER
  const entryHeight = short ? 36 : ENTRY
  const content = width - 2 * padding
  const filterWidth = Math.min(84, Math.floor((content - 16) / 3))
  const sortRoom = content - 3 * filterWidth - 24
  const addWidth = width < 360 ? 64 : 96
  const fieldWidth = content - addWidth - 8
  const clearWidth = width < 360 ? 128 : 150
  const list = height - 2 * paddingY - headerHeight - entryHeight - FILTERS - FOOTER - PROGRESS - 5 * gap
  const emptyDraft = !todos.draft.trim()
  const left = remaining(todos)
  const done = todos.items.length - left
  const visible = listed(todos)
  const filtered = todos.filter !== 'all' && todos.items.length > 0
  const inner = content - 2

  return <Column id="todo-app" style={{ width, height, boxSizing: 'border-box', padding: `${paddingY}px ${padding}px`, gap, backgroundColor: PAPER }}>
    <Row id="header" style={{ width: content, height: headerHeight, justifyContent: 'space-between', alignItems: 'center' }}>
      <Text id="title" style={{ ...typeFace, width: content - 128, height: headerHeight, fontSize: content < 240 ? 24 : 28, fontWeight: 700, lineHeight: headerHeight, color: INK }}>Todos</Text>
      <Button id="toggle-all" onClick="toggle-all" disabled={!todos.items.length}
        style={{ ...chip, width: 128, color: ACCENT, ...dimmed(!todos.items.length) }}>
        {allDone(todos) ? 'Reopen all' : 'Complete all'}
      </Button>
    </Row>

    <Row id="entry" style={{ width: content, height: entryHeight, gap: 8 }}>
      <TextField id="draft" value={todos.draft} placeholder={fieldWidth < 214 ? 'New task' : 'What needs to be done?'} maxLength={MAX_TITLE}
        onChange="draft" onSubmit="add" style={{
          ...typeFace, width: fieldWidth, height: entryHeight, boxSizing: 'border-box', padding: '0 14px',
          borderWidth: 1, borderStyle: 'solid', borderColor: LINE, borderRadius: 10,
          backgroundColor: CARD, fontSize: 16, color: INK,
          ':focus': { borderColor: ACCENT },
        }} />
      <Button id="add" onClick="add" disabled={emptyDraft} style={{
        ...typeFace, ...eased, width: addWidth, height: entryHeight, borderRadius: 10, backgroundColor: ACCENT, color: '#ffffff',
        fontSize: 16, fontWeight: 600, textAlign: 'center',
        ':hover': { backgroundColor: ACCENT_HOVER },
        ':active': { backgroundColor: ACCENT_ACTIVE },
        ':focus-visible': { backgroundColor: ACCENT_FOCUS },
        ...dimmed(emptyDraft),
      }}>Add</Button>
    </Row>

    <Row id="filters" style={{ width: content, height: FILTERS, gap: 8 }}>
      {filters.map(([key, label]) => {
        const selected = key === todos.filter
        return <Button id={`filter-${key}`} onClick={action('filter', { filter: key })} ariaPressed={selected} style={{
          ...chip, width: filterWidth,
          ...(selected
            ? { backgroundColor: INK, color: '#ffffff', ':hover': { backgroundColor: INK }, ':focus-visible': { backgroundColor: ACCENT_FOCUS } }
            : { color: MUTED }),
        }}>{label}</Button>
      })}
      {/* Narrow stages have no room for the order. */}
      {sortRoom >= SORT && sortBy(todos.sort, sortRoom - SORT)}
    </Row>

    <Progress id="progress" value={done} max={Math.max(1, todos.items.length)} ariaLabel={`${done} of ${todos.items.length} done`}
      style={{ width: content, height: PROGRESS, borderRadius: 3, backgroundColor: CHIP, color: ACCENT }} />

    <Scroll id="list" style={{ width: content, height: list, boxSizing: 'border-box', borderWidth: 1, borderStyle: 'solid', borderColor: LINE, borderRadius: 14, backgroundColor: CARD }}>
      {visible.length
        ? <Column id="items" style={{
            position: 'absolute', left: ITEM_INSET, top: ITEM_INSET, gap: ROW_GAP,
            width: inner - 2 * ITEM_INSET, height: visible.length * ROW + (visible.length - 1) * ROW_GAP + ITEM_INSET,
          }}>{visible.map(todo => item(todos, todo, inner - 2 * ITEM_INSET))}</Column>
        : <Text id="empty" style={{ ...typeFace, position: 'absolute', left: 0, top: 0, width: inner, height: list - 2, fontSize: filtered && content < 264 ? 12 : 15, lineHeight: list - 2, textAlign: 'center', color: FAINT }}>
            {todos.filter === 'done' ? 'No completed tasks yet.' : todos.filter === 'active' && todos.items.length ? 'All caught up.' : content < 264 ? 'Nothing to do yet.' : 'Nothing to do yet. Add a task above.'}
            {/* Say how to get back when the filter is what hides the tasks. */}
            {filtered && <>{' '}<Span id="show-all" onClick={action('filter', { filter: 'all' })}
              style={{ fontWeight: 600, textDecoration: 'underline', color: ACCENT, ':hover': { color: ACCENT_HOVER } }}>Show all</Span></>}
          </Text>}
    </Scroll>

    <Row id="footer" style={{ width: content, height: FOOTER, justifyContent: 'space-between', alignItems: 'center' }}>
      <Text id="remaining" style={{ ...typeFace, width: content - clearWidth, height: FOOTER, fontSize: width < 360 ? 12 : 14, lineHeight: FOOTER, color: MUTED }}>
        <Span style={{ fontWeight: 700, color: INK }}>{left}</Span>{left === 1 ? ' item left' : ' items left'}
      </Text>
      <Button id="clear-done" onClick="clear-done" disabled={!done} style={{ ...chip, width: clearWidth, fontSize: width < 360 ? 12 : 14, color: ACCENT, ...dimmed(!done) }}>Clear completed</Button>
    </Row>
    {taskMenu(todos, width, height)}
  </Column>
}

/** What can be done with a task, where the pointer asked for it. It also reorders tasks from the keyboard. */
function taskMenu(todos: Todos, width: number, height: number) {
  const { menu } = todos
  const visible = listed(todos)
  const index = visible.findIndex(todo => todo.id === menu?.id)
  if (!menu || index < 0) return null
  const { id, title, done } = visible[index]!
  const fixed = todos.sort !== 'manual'
  const entries = [
    ['menu-toggle', done ? 'Reopen' : 'Complete', action('toggle', { id, checked: !done }), false],
    ['menu-up', 'Move up', action('shift', { id, by: -1 }), fixed || index === 0],
    ['menu-down', 'Move down', action('shift', { id, by: 1 }), fixed || index === visible.length - 1],
    ['menu-remove', 'Delete', action('remove', { id }), false],
  ] as const
  // Keep it on the stage when it opens near an edge.
  const x = Math.max(0, Math.min(menu.x, width - MENU - 8))
  const y = Math.max(0, Math.min(menu.y, height - entries.length * MENU_ROW - 2 * MENU_PADDING - 8))
  return <Stack id="menu-layer" modal onKeyDown="menu-key" x={0} y={0} style={{ width, height }}>
    <Backdrop id="menu-backdrop" onDismiss="close-menu" onContextMenu="close-menu" style={{ width, height }} />
    <Column id="menu" role="menu" ariaLabel={title} x={x} y={y} style={{
      width: MENU, height: entries.length * MENU_ROW + 2 * MENU_PADDING, boxSizing: 'border-box', padding: `${MENU_PADDING}px 0`,
      borderRadius: 10, backgroundColor: CARD, boxShadow: '0 6px 20px #3b2a3340',
    }}>
      {entries.map(([name, label, intent, disabled], index) => <Button id={name} role="menuitem" onClick={intent} disabled={disabled} autoFocus={index === 0} style={{
        ...typeFace, width: MENU, height: MENU_ROW, boxSizing: 'border-box', padding: '0 14px',
        fontSize: 14, textAlign: 'left', color: INK, ...dimmed(disabled),
        ':hover': { backgroundColor: CHIP }, ':focus-visible': { backgroundColor: CHIP_HOVER },
      }}>{label}</Button>)}
    </Column>
  </Stack>
}

/** The order as a drop-down. The browser uses a `<select>` styled after the value; other hosts draw the parts. */
function sortBy(sort: Sort, space: number) {
  const selected = Math.max(0, sorts.findIndex(([key]) => key === sort))
  const line = { ...typeFace, position: 'absolute', top: 0, height: FILTERS, fontSize: 14, lineHeight: FILTERS, color: MUTED } satisfies UiStyle
  return <Select id="sort" selectedIndex={selected} ariaLabel="Order" parts={{ value: 'sort-value', chevron: 'sort-chevron' }}
    options={sorts.map(([key, label]) => ({ label, intent: action('sort', { sort: key }) }))}
    style={{
      ...eased, marginLeft: space, width: SORT, height: FILTERS, borderRadius: 18, backgroundColor: CHIP,
      ':hover': { backgroundColor: CHIP_HOVER }, ':focus-visible': { backgroundColor: CHIP_HOVER },
    }}>
    <Text id="sort-value" style={{ ...line, left: 16, width: SORT - 40, fontWeight: 600 }}>{sorts[selected]![1]}</Text>
    <Text id="sort-chevron" style={{ ...line, left: SORT - 26, width: 14, textAlign: 'center' }}>▾</Text>
  </Select>
}

function item({ drag, sort }: Todos, todo: Todo, width: number) {
  const { id } = todo
  // Only the user's own order can be changed by dragging.
  const movable = sort === 'manual'
  const drops = movable ? { onDragEnter: action('over', { id }), onDragLeave: action('out', { id }), onDrop: action('drop', { id }) } : {}
  return <Row id={`task-${id}`} onContextMenu={action('menu', { id })} {...drops} style={{
    width, height: ROW, boxSizing: 'border-box', padding: '0 12px', gap: 12, alignItems: 'center', borderRadius: 10,
    backgroundColor: drag?.over === id && drag.id !== id ? CHIP_HOVER : ROW_BG, ...dimmed(drag?.id === id),
  }}>
    {/* A handle, so that a finger anywhere else still scrolls the list. */}
    {movable && <Text id={`grip-${id}`} drag={{ data: String(id) }} onDragStart={action('lift', { id })} onDragEnd="put-down" style={{
      ...typeFace, width: 16, height: ROW, fontSize: 16, lineHeight: ROW, textAlign: 'center', color: FAINT,
      cursor: 'grab', ':active': { color: ACCENT, cursor: 'grabbing' },
    }}>≡</Text>}
    {/* A round checkbox: the padding sizes the check, painted in `color`. */}
    <Checkbox id={`toggle-${todo.id}`} checked={todo.done} onChange={action('toggle', { id: todo.id })} style={{
      ...eased, width: 28, height: 28, boxSizing: 'border-box', padding: 6, borderWidth: 2, borderStyle: 'solid',
      borderColor: CHECK, borderRadius: 14, backgroundColor: CARD, color: '#ffffff',
      ':checked': { backgroundColor: ACCENT, borderColor: ACCENT },
      ':hover': { borderColor: ACCENT },
      ':focus-visible': { borderColor: ACCENT_FOCUS },
    }} />
    {/* Clicking the title toggles the task, and names the checkbox for assistive technology. */}
    <Label id={`title-${todo.id}`} for={`toggle-${todo.id}`} style={{
      ...typeFace, width: width - 104 - (movable ? 28 : 0), height: ROW, fontSize: 16, lineHeight: ROW,
      textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: todo.done ? DONE : INK,
      ...(todo.done ? { textDecoration: 'line-through' } : {}),
    }}>{todo.title}</Label>
    <Button id={`remove-${todo.id}`} onClick={action('remove', { id: todo.id })} ariaLabel={`Delete ${todo.title}`} style={{
      ...typeFace, ...eased, width: 28, height: 28, borderRadius: 8, fontSize: 14, textAlign: 'center', color: FAINT,
      ':hover': { backgroundColor: DANGER, color: ACCENT },
      ':focus-visible': { backgroundColor: DANGER, color: ACCENT },
    }}>✕</Button>
  </Row>
}

/** Resolve the next frame for a stage of the given logical size. */
export const todoSurface = (todos: Todos, width = WIDTH, height = HEIGHT) =>
  compileQuiTsxProjection(todoView(todos, width, height))
