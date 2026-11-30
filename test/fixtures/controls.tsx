/** @jsxImportSource @quajs/quaui */
import { action, Checkbox, Column, Label, Progress, Radio, Row, TextArea, type UiStyle } from '../../src/jsx/index.js'
import { compileQuiTsxProjection } from '../../src/compiler/runtime.js'

// Mirrored by `native/tests/controls.rs`. Base form tags are ordinary boxes:
// the author supplies their whole look, and the mark is painted in `color`.
const box = {
  width: 20, height: 20, boxSizing: 'border-box', padding: 3,
  borderWidth: 2, borderStyle: 'solid', borderColor: '#cdbcc4', borderRadius: 6,
  backgroundColor: '#ffffff', color: '#ffffff',
  ':checked': { backgroundColor: '#a34161', borderColor: '#a34161' },
  ':hover': { borderColor: '#85344f' },
  ':focus-visible': { borderColor: '#573361' },
} satisfies UiStyle

const dot = {
  width: 20, height: 20, boxSizing: 'border-box', padding: 4,
  borderWidth: 2, borderStyle: 'solid', borderColor: '#cdbcc4', borderRadius: 10, color: '#a34161',
  ':checked': { borderColor: '#a34161' },
} satisfies UiStyle

const bar = { width: 224, height: 8, borderRadius: 4, backgroundColor: '#efe6ea', color: '#a34161' } satisfies UiStyle

export const tree = <Column id="form" style={{ width: 240, height: 220, boxSizing: 'border-box', padding: 8, gap: 8 }}>
  <Row id="agree-row" style={{ width: 224, height: 24, gap: 8, alignItems: 'center' }}>
    <Checkbox id="agree" checked onChange={action('agree', { form: 1 })} style={box} />
    <Label id="agree-label" for="agree" style={{ width: 120, height: 24, fontSize: 14, lineHeight: 24, color: '#3b2a33' }}>I agree</Label>
  </Row>
  <Checkbox id="some" checked={false} indeterminate onChange="some" style={box} />
  <Checkbox id="locked" checked disabled onChange="locked" style={box} />
  <Row id="sizes" style={{ width: 224, height: 20, gap: 8 }}>
    <Radio id="small" name="size" checked={false} onChange={action('size', { size: 's' })} style={dot} />
    <Radio id="large" name="size" checked onChange={action('size', { size: 'l' })} style={dot} />
  </Row>
  <Progress id="upload" value={3} max={4} style={bar} />
  <Progress id="pending" style={bar} />
  <TextArea id="notes" value={'Line one\nLine two'} placeholder="Notes" maxLength={500} onChange="notes"
    style={{ width: 224, height: 48, boxSizing: 'border-box', padding: 6, fontSize: 14 }} />
</Column>

export const compiled = compileQuiTsxProjection(tree)
