/** @jsxImportSource @quajs/quaui */
// Layout semantics both authors share. native/tests/layout.rs builds the same
// trees with the Rust builder and must resolve identical surfaces. Each case
// follows CSS as Chromium and Taffy implement it.
import { Box, Column, Grid, Panel, Row, Scroll, Slider, Stack, Text } from '../../src/jsx/index.js'
import { compileQuiTsxProjection } from '../../src/compiler/runtime.js'

const t = (value: string) => <Text style={{ fontSize: 20 }}>{value}</Text>
const b = (style: Record<string, string | number>) => <Box style={style} />

export const trees = {
  blockFlow: (
    <Box style={{ width: 200, padding: 4 }}>
      {t('a')}
      {b({ height: 20 })}
      {b({ width: 50, height: 10, margin: '0 auto' })}
    </Box>
  ),
  blockSiblingMargins: <Box style={{ width: 100 }}>{b({ height: 10, marginBottom: 8 })}{b({ height: 10, marginTop: 12 })}</Box>,
  blockParentMargin: <Box style={{ width: 100 }}><Box style={{ width: 100 }}>{b({ height: 10, marginTop: 6 })}</Box></Box>,
  relativeOffset: <Row style={{ width: 200, height: 20 }}>{b({ width: 30, height: 10, left: 5, top: 3 })}{b({ width: 30, height: 10 })}</Row>,
  autoMarginRow: <Row style={{ width: 200, height: 20 }}>{b({ width: 30, height: 10, marginLeft: 'auto' })}{b({ width: 30, height: 10 })}</Row>,
  growStopsAtMax: <Row style={{ width: 300, height: 40 }}>{b({ flexGrow: 1, maxWidth: 80, height: 40 })}{b({ flexGrow: 1, height: 40 })}</Row>,
  shrinkStopsAtMin: <Row style={{ width: 100, height: 20 }}>{b({ width: 80, minWidth: 70, height: 20 })}{b({ width: 80, height: 20 })}</Row>,
  ownLimits: <Column style={{ width: 100 }}>{b({ minHeight: 30 })}{b({ maxWidth: 40, height: 5 })}</Column>,
  wrapLines: (
    <Row style={{ width: 100, flexWrap: 'wrap', gap: 4 }}>
      {b({ width: 40, height: 10 })}{b({ width: 40, height: 12 })}{b({ width: 40, height: 10 })}
    </Row>
  ),
  wrapStretchesLines: <Row style={{ width: 100, height: 100, flexWrap: 'wrap' }}>{b({ width: 60 })}{b({ width: 60, height: 10 })}</Row>,
  wrapCentersInLines: (
    <Row style={{ width: 100, height: 100, flexWrap: 'wrap', alignItems: 'center' }}>
      {b({ width: 60, height: 20 })}{b({ width: 60, height: 10 })}
    </Row>
  ),
  gridColumns: (
    <Grid columns={3} gap={10} style={{ width: 200 }}>
      {b({ height: 20 })}{b({ height: 30 })}{b({ height: 10 })}{b({ height: 5 })}
    </Grid>
  ),
  gridSizesToContent: (
    <Grid style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
      {b({ width: 30, height: 10 })}{b({ width: 50, height: 20 })}{b({ width: 10, height: 10 })}
    </Grid>
  ),
  gridOneColumn: <Grid style={{ width: 100 }}>{b({ height: 10 })}{b({ height: 20 })}</Grid>,
  gridRows: (
    <Grid columns={2} rows={2} style={{ width: 100, height: 100 }}>
      <Box />{b({ height: 10 })}<Box />
    </Grid>
  ),
  gridAlignSelf: <Grid columns={2} style={{ width: 100, height: 40 }}>{b({ width: 10, height: 10, alignSelf: 'center' })}<Box /></Grid>,
  percentSizes: <Row style={{ width: 200, height: 50 }}>{b({ width: '25%', height: '50%' })}{b({ width: 10, height: 10 })}</Row>,
  percentAbsolute: (
    <Box style={{ width: 200, height: 100 }}>
      {b({ position: 'absolute', left: '10%', top: '50%', width: '25%', height: 10 })}
    </Box>
  ),
  stackOverlays: <Stack style={{ width: 100 }}>{b({ height: 10 })}{b({ width: 30, height: 20 })}</Stack>,
  stagePosition: (
    <Box style={{ width: 300, height: 200 }}>
      <Panel x={50} y={40} width={100} height={60}>
        <Box x={60} y={50} width={10} height={10} />
        {b({ height: 5 })}
      </Panel>
    </Box>
  ),
  fixedPosition: (
    <Box style={{ width: 300, height: 200 }}>
      <Panel style={{ position: 'fixed', left: 50, top: 40, width: 100, height: 60 }}>
        {b({ position: 'fixed', left: 60, top: 50, width: 10, height: 10 })}
        {b({ height: 5 })}
      </Panel>
    </Box>
  ),
  transforms: (
    <Row style={{ width: 100, height: 20 }}>
      {b({ width: 10, height: 10, transform: 'scale(2)', transformOrigin: 'left top', ':hover': { translate: '3px 4px' } } as never)}
      {b({ width: 10, height: 10 })}
    </Row>
  ),
  rotateKeepsStackingContext: b({ width: 10, height: 10, transform: 'rotate(45deg)', zIndex: 2 }),
  emptyBoxTakesPadding: <Column style={{ width: 100 }}>{b({ padding: 4 })}</Column>,
  scrollStacksBlocks: <Scroll style={{ width: 100, height: 30 }}>{b({ height: 20 })}{b({ height: 20, marginTop: 4 })}</Scroll>,
  compositeFallbackId: <Row style={{ width: 100, height: 20 }}><Slider selectedIndex={0} options={[{ label: 'Low', intent: 'low' }, { label: 'High', intent: 'high' }]} /></Row>,
}

export const viewportTrees = {
  viewportFillsWidth: <Column>{t('a')}</Column>,
  viewportPercent: b({ width: '50%', height: '25%' }),
}

export const compiled = {
  ...Object.fromEntries(Object.entries(trees).map(([name, tree]) => [name, compileQuiTsxProjection(tree)])),
  ...Object.fromEntries(Object.entries(viewportTrees).map(([name, tree]) =>
    [name, compileQuiTsxProjection(tree, { viewport: { width: 300, height: 200 } })])),
}
