/** @jsxImportSource @quajs/quaui */
import { action, Box, Checkbox, Column, Label, Progress, Radio, Row, Slider, TextArea, TextField, type UiStyle } from '../../src/jsx/index.js'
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

const line = { width: 224, height: 24, fontSize: 14 } satisfies UiStyle

export const tree = <Column id="form" style={{ width: 240, height: 420, boxSizing: 'border-box', padding: 8, gap: 8 }}>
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
  <TextField id="secret" type="password" value="hunter2" placeholder="Password" onChange="secret" onSubmit="sign-in" style={line} />
  <TextField id="amount" type="number" value="1.5" min={0} max={10} step={0.5} onChange="amount" style={line} />
  <TextField id="serial" value="QUA-1" readOnly onChange="serial" onSubmit="copy" style={line} />
  <TextField id="email" type="email" value="" maxLength={64} style={line} />
  <Slider id="volume" value={40} max={200} step={5} onChange={action('volume', { bus: 'music' })} onCommit="volume-save" parts={{ thumb: 'volume-thumb', progress: 'volume-fill' }} style={{ width: 200, height: 20 }}>
    <Box id="volume-fill" style={{ position: 'absolute', left: 0, top: 8, width: '20%', height: 4, backgroundColor: '#a34161' }} />
    <Box id="volume-thumb" style={{ position: 'absolute', left: '20%', top: 2, width: 16, height: 16, marginLeft: -8, backgroundColor: '#3b2a33' }} />
  </Slider>
  <Slider id="balance" value={-0.25} min={-1} max={1} step={0} style={{ width: 200, height: 20 }} />
</Column>

export const compiled = compileQuiTsxProjection(tree)
