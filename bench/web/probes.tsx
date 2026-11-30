/** @jsxImportSource @quajs/quaui */
// Small layouts that exercise one layout feature each, authored with features
// both TSX and Rust express. `bench/tests/probes.rs` builds the same trees in
// Rust and lists which ones resolve different geometry.
import { Box, Column, Grid, Row, Scroll, Stack, Text } from '@quajs/quaui'

const b = (style: Record<string, unknown>) => <Box style={style as never} />

export const probes: Record<string, () => unknown> = {
  'grow': () => <Row id="probe" style={{ width: 300, height: 40 }}>
    {b({ width: 50, height: 40 })}{b({ flexGrow: 1, height: 40 })}{b({ width: 50, height: 40 })}
  </Row>,
  'grow-basis-0': () => <Row id="probe" style={{ width: 300, height: 40 }}>
    {b({ flexGrow: 1, flexBasis: 0, width: 100, height: 40 })}{b({ flexGrow: 1, flexBasis: 0, height: 40 })}
  </Row>,
  'grow-max': () => <Row id="probe" style={{ width: 300, height: 40 }}>
    {b({ flexGrow: 1, maxWidth: 80, height: 40 })}{b({ flexGrow: 1, height: 40 })}
  </Row>,
  'shrink': () => <Row id="probe" style={{ width: 100, height: 20 }}>
    {b({ width: 80, height: 20 })}{b({ width: 80, height: 20 })}
  </Row>,
  'shrink-min': () => <Row id="probe" style={{ width: 100, height: 20 }}>
    {b({ width: 80, minWidth: 70, height: 20 })}{b({ width: 80, height: 20 })}
  </Row>,
  'shrink-none': () => <Row id="probe" style={{ width: 100, height: 20 }}>
    {b({ width: 80, flexShrink: 0, height: 20 })}{b({ width: 80, height: 20 })}
  </Row>,
  'justify-between': () => <Row id="probe" style={{ width: 300, height: 40, justifyContent: 'space-between' }}>
    {b({ width: 50, height: 40 })}{b({ width: 50, height: 40 })}{b({ width: 50, height: 40 })}
  </Row>,
  'justify-around': () => <Row id="probe" style={{ width: 300, height: 40, justifyContent: 'space-around' }}>
    {b({ width: 50, height: 40 })}{b({ width: 50, height: 40 })}
  </Row>,
  'justify-center-gap': () => <Row id="probe" style={{ width: 300, height: 40, justifyContent: 'center', gap: 10 }}>
    {b({ width: 50, height: 40 })}{b({ width: 50, height: 40 })}
  </Row>,
  'align-end': () => <Row id="probe" style={{ width: 300, height: 100, alignItems: 'flex-end' }}>
    {b({ width: 50, height: 20 })}{b({ width: 50, height: 40 })}
  </Row>,
  'stretch-column': () => <Column id="probe" style={{ width: 200, height: 100 }}>{b({ height: 20 })}</Column>,
  'stretch-row': () => <Row id="probe" style={{ width: 200, height: 100 }}>{b({ width: 20 })}</Row>,
  'content-column': () => <Column id="probe" style={{ width: 200, gap: 4 }}>
    {b({ width: 200, height: 20 })}{b({ width: 200, height: 20 })}{b({ width: 200, height: 20 })}
  </Column>,
  'content-row-in-column': () => <Column id="probe" style={{ width: 300, height: 200 }}>
    <Row style={{ gap: 10 }}>{b({ width: 40, height: 30 })}{b({ width: 40, height: 30 })}</Row>
  </Column>,
  'margins': () => <Column id="probe" style={{ width: 300, height: 200 }}>
    {b({ width: 100, height: 20, margin: 10 })}{b({ width: 100, height: 20, marginLeft: 30 })}
  </Column>,
  'padding-border-content-box': () => <Column id="probe" style={{ width: 300, height: 200 }}>
    {b({ width: 100, height: 40, padding: 10, borderWidth: 2, borderStyle: 'solid' })}
  </Column>,
  'border-box': () => <Column id="probe" style={{ width: 300, height: 200 }}>
    {b({ width: 100, height: 40, padding: 10, boxSizing: 'border-box' })}
  </Column>,
  'absolute-right-bottom': () => <Box id="probe" style={{ width: 300, height: 200 }}>
    {b({ position: 'absolute', right: 10, bottom: 20, width: 50, height: 30 })}
  </Box>,
  'absolute-left-right': () => <Box id="probe" style={{ width: 300, height: 200 }}>
    {b({ position: 'absolute', left: 10, right: 10, top: 0, height: 20 })}
  </Box>,
  'scroll-flow': () => <Scroll id="probe" style={{ width: 200, height: 100 }}>
    {b({ width: 200, height: 50 })}{b({ width: 200, height: 50 })}{b({ width: 200, height: 50 })}
  </Scroll>,
  'display-none': () => <Row id="probe" style={{ width: 300, height: 40 }}>
    {b({ width: 50, height: 40, display: 'none' })}{b({ width: 50, height: 40 })}
  </Row>,
  'nested-grow-stretch': () => <Row id="probe" style={{ width: 300, height: 40 }}>
    {b({ width: 50, height: 40 })}<Column style={{ flexGrow: 1, height: 40 }}>{b({ height: 10 })}</Column>
  </Row>,
  'wrap': () => <Row id="probe" style={{ width: 100, height: 60, flexWrap: 'wrap' }}>
    {b({ width: 40, height: 20 })}{b({ width: 40, height: 20 })}{b({ width: 40, height: 20 })}
  </Row>,
  'percent-width': () => <Row id="probe" style={{ width: 300, height: 40 }}>
    {b({ width: '50%', height: 40 })}{b({ flexGrow: 1, height: 40 })}
  </Row>,
  'grid-2-cols': () => <Grid id="probe" columns={2} gap={10} style={{ width: 210, height: 100 }}>
    {b({})}{b({})}{b({})}
  </Grid>,
  'margin-auto': () => <Row id="probe" style={{ width: 300, height: 40 }}>{b({ width: 50, height: 40, marginLeft: 'auto' })}</Row>,
  'block-flow-collapse': () => <Box id="probe" style={{ width: 200 }}>
    {b({ height: 20, marginBottom: 10 })}{b({ height: 20, marginTop: 15 })}
  </Box>,
  'min-height-column': () => <Column id="probe" style={{ width: 100, minHeight: 80 }}>{b({ width: 100, height: 20 })}</Column>,
  'stack-overlay': () => <Stack id="probe" style={{ width: 100, height: 100 }}>
    {b({ width: 50, height: 50 })}{b({ width: 30, height: 30 })}
  </Stack>,
  'text-auto-width': () => <Row id="probe" style={{ width: 300, height: 40, alignItems: 'center' }}>
    <Text style={{ fontSize: 16 }}>Hello world</Text>{b({ width: 20, height: 20 })}
  </Row>,
}
