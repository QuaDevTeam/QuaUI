/** @jsxImportSource @quajs/quaui */
// The benchmark scenes in TSX. `bench/src/scenes.rs` builds the same trees in
// Rust; `bench/tests/parity.rs` requires equal surfaces.
import { action, Box, Button, Column, Row, Scroll, Text, type UiStyle } from '@quajs/quaui'

export const WIDTH = 960, HEIGHT = 640, PAD = 16, GAP = 12, TOOLBAR = 40, ROW = 44
export const CARD_W = 176, CARD_H = 132, CARDS_PER_ROW = 5
export const PAPER = '#f6f1ec', CARD = '#ffffff', LINE = '#eadfe4', INK = '#3b2a33', CHIP = '#efe6ea'
const CHIP_HOVER = '#e6d9df', ACCENT = '#a34161', ACCENT_HOVER = '#85344f'
const STRIPE = ['#ffffff', '#faf6f8'], AVATARS = ['#a34161', '#2b6cb0', '#2f855a', '#b7791f', '#6b46c1']

export const LIST_H = HEIGHT - 2 * PAD - TOOLBAR - GAP
export const LIST_W = WIDTH - 2 * PAD
export const ROW_W = LIST_W - 2
const TITLE_W = ROW_W - 24 - 24 - 48 - 64 - 4 * 12
const BAR_W = CARD_W - 2 - 24

const barWidth = (row: number, col: number, bar: number) => 40 + (row * 7 + col * 13 + bar * 29) % 110

const chip = (width: number) => ({
  width, height: 28, borderRadius: 6, backgroundColor: CHIP, color: INK, fontSize: 13, textAlign: 'center',
  ':hover': { backgroundColor: CHIP_HOVER },
}) satisfies UiStyle

export function list(rows: number) {
  return <Column id="app" style={{ width: WIDTH, height: HEIGHT, boxSizing: 'border-box', padding: PAD, gap: GAP, backgroundColor: PAPER }}>
    <Row id="toolbar" style={{ width: LIST_W, height: TOOLBAR, gap: 8, alignItems: 'center' }}>
      <Text id="title" style={{ width: LIST_W - 104, height: TOOLBAR, fontSize: 20, lineHeight: TOOLBAR, color: INK }}>Inbox</Text>
      <Button id="refresh" onClick="refresh" style={{
        width: 96, height: 32, borderRadius: 8, backgroundColor: ACCENT, color: '#ffffff', fontSize: 14, textAlign: 'center',
        ':hover': { backgroundColor: ACCENT_HOVER },
      }}>Refresh</Button>
    </Row>
    <Scroll id="list" style={{ width: LIST_W, height: LIST_H, boxSizing: 'border-box', borderWidth: 1, borderStyle: 'solid', borderColor: LINE, borderRadius: 12, backgroundColor: CARD }}>
      <Column id="rows" style={{ position: 'absolute', left: 0, top: 0, width: ROW_W, height: rows * ROW }}>
        {Array.from({ length: rows }, (_, i) => listRow(i))}
      </Column>
    </Scroll>
  </Column>
}

/** One inbox row. `place` adds positioning, as the virtual list does. */
export function listRow(i: number, place: UiStyle = {}) {
  return <Row key={i} style={{ width: ROW_W, height: ROW, boxSizing: 'border-box', padding: '0 12px', gap: 12, alignItems: 'center', backgroundColor: STRIPE[i % 2], ...place }}>
    <Box style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: AVATARS[i % 5] }} />
    <Text style={{ width: TITLE_W, height: ROW, fontSize: 14, lineHeight: ROW, color: INK }}>{`Message ${i}`}</Text>
    <Box style={{ width: 48, height: 20, borderRadius: 10, backgroundColor: CHIP }} />
    <Button key={`open-${i}`} onClick={action('open', { id: i })} style={chip(64)}>Open</Button>
  </Row>
}

export const dashboardHeight = (rows: number) => 2 * PAD + rows * CARD_H + Math.max(0, rows - 1) * GAP

export function dashboard(rows: number) {
  return <Column id="board" style={{ width: WIDTH, height: dashboardHeight(rows), boxSizing: 'border-box', padding: PAD, gap: GAP, backgroundColor: PAPER }}>
    {Array.from({ length: rows }, (_, r) =>
      <Row key={r} style={{ width: LIST_W, height: CARD_H, gap: GAP }}>
        {Array.from({ length: CARDS_PER_ROW }, (_, c) => card(r, c))}
      </Row>)}
  </Column>
}

function card(r: number, c: number) {
  const bar = (b: number) => <Box style={{ width: barWidth(r, c, b), height: 8, borderRadius: 4, backgroundColor: AVATARS[(r + c + b) % 5] }} />
  const small = (label: string, name: string) =>
    <Button key={`${name}-${r}-${c}`} onClick={action(name, { card: `${r}-${c}` })} style={chip(72)}>{label}</Button>
  return <Column key={`${r}-${c}`} style={{
    width: CARD_W, height: CARD_H, boxSizing: 'border-box', borderWidth: 1, borderStyle: 'solid', borderColor: LINE,
    borderRadius: 10, padding: 12, gap: 8, backgroundColor: CARD,
  }}>
    <Text style={{ width: BAR_W, height: 18, fontSize: 13, lineHeight: 18, color: INK }}>{`Card ${r}-${c}`}</Text>
    {bar(0)}{bar(1)}{bar(2)}
    <Row style={{ width: BAR_W, height: 28, gap: 6 }}>{small('Open', 'open')}{small('Hide', 'hide')}</Row>
  </Column>
}
