/** @jsxImportSource @quajs/quaui */
// Layout semantics both authors share. native/tests/layout.rs builds the same
// trees with the Rust builder and must resolve identical surfaces. Each case
// follows CSS as Chromium and Taffy implement it.
import { Box, Button, Column, Dialog, Drawer, FilePicker, Grid, List, ListItem, Panel, Popup, Row, Scroll, Slider, Span, Stack, Text, VirtualList } from '../../src/jsx/index.js'
import { compileQuiTsxProjection } from '../../src/compiler/runtime.js'

const t = (value: string) => <Text style={{ fontSize: 20 }}>{value}</Text>
const b = (style: Record<string, string | number>) => <Box style={style} />
const stage = { width: 300, height: 200 }

export const trees = {
  dialog: (
    <Stack id="root" {...stage}>
      <Dialog id="settings" stage={stage} width={200} height={120} ariaLabel="Settings" style={{ padding: 10 }} onDismiss="cancel">
        <Button id="close" autoFocus onClick="cancel" width={80} height={32}>Close</Button>
      </Dialog>
    </Stack>
  ),
  dialogSlots: (
    <Dialog id="edit" stage={stage} width={220} height={140} onDismiss="cancel"
      style={{ padding: 10, backgroundColor: '#f1f3f4' }} backdropStyle={{ backgroundColor: '#15233166' }}
      container={<Column id="form" style={{ width: '100%', height: '100%', gap: 2 }} />}
      header={<Text id="title" width={100} height={24}>Settings</Text>}
      closeButton={<Button id="dismiss" ariaLabel="Close" width={24} height={24}
        style={{ position: 'absolute', top: 0, right: 0 }}>×</Button>}
      footer={<Button id="save" width={80} height={24} onClick="apply">Save</Button>}>
      <Button id="body" width={100} height={24} onClick="rename" autoFocus>Rename</Button>
    </Dialog>
  ),
  dialogParts: (
    <Dialog id="details" stage={stage} width={200} height={120} onDismiss="close"
      onMount="setup" onUpdate="refresh" onUnmount="cleanup" onPointerEnter="entered"
      style={{ padding: 8, backgroundColor: '#ffffff' }} backdropStyle={{ backgroundColor: '#111111' }}
      panel={{ ariaLabel: 'Details', onPointerDown: 'inside', style: { backgroundColor: '#f1f3f4' } }}
      backdrop={{ onDismiss: 'outside', style: { backgroundColor: '#15233166' } }}
      closeButton={<Button id="exit" width={80} height={24}>Close</Button>}>
      <Button id="back" width={80} height={24} onClick="back">Back</Button>
      <Button id="next" width={80} height={24} onClick="next">Next</Button>
    </Dialog>
  ),
  drawer: (
    <Drawer id="tools" side="right" stage={stage} size={80} onDismiss="hide" zIndex={3} backdropStyle={{ backgroundColor: '#123456' }}
      closeButton={<Box id="cross" ariaLabel="Close" width={24} height={24} onClick="confirm"><Text width={24} height={24}>×</Text></Box>} />
  ),
  popup: (
    <Popup id="menu" stage={stage} anchor={{ x: 265, y: 164, width: 24, height: 28 }} width={120} height={100} onDismiss="hide" role="menu" onKeyDown="navigate" />
  ),
  list: (
    <List width={200} height={60} ariaLabel="Files">
      <ListItem height={22} style={{ paddingLeft: 6 }}>First</ListItem>
      <ListItem><Button id="choose" width={110} height={32} onClick="open">Choose</Button></ListItem>
      <ListItem height={26} onClick="more">More</ListItem>
    </List>
  ),
  listContent: (
    <List width={140}>
      <ListItem><Span style={{ color: '#225588' }}>Hi</Span></ListItem>
      <ListItem />
    </List>
  ),
  hiddenFiles: (
    <Box width={200}>
      <FilePicker id="hidden" width={90} height={32} style={{ display: 'none' }} onChange="pick">Files</FilePicker>
      <Button id="trigger" height={40} onClick="browse">Browse</Button>
      <FilePicker id="reserved" height={32} show={false} onChange="pick">More</FilePicker>
    </Box>
  ),
  virtualList: (
    <VirtualList id="feed" width={200} height={45} scrollY={205} onScroll="scroll"
      itemCount={10000} itemHeight={20} overscan={1}
      renderItem={i => <ListItem style={{ paddingLeft: 4 }} onClick={`open-${i}`}>Row {i}</ListItem>} />
  ),
  virtualEnd: (
    <VirtualList id="files" width={160} height={30} scrollY={240} onScroll="scroll"
      itemCount={5} itemHeight={20} overscan={0}
      renderItem={i => <Button id={`file-${i}`} width={120} height={20} onClick="open">File {i}</Button>} />
  ),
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
      <Box style={{ width: 40, height: 20, padding: 4, scale: 0.5 }}>{b({ width: '50%', height: 6 })}</Box>
      {b({ width: 10, height: 10 })}
    </Row>
  ),
  // `bounds` turns about its own center, wherever the origin puts that.
  transformOrigins: (
    <Row style={{ width: 200, height: 40 }}>
      <Box style={{ 'width': 40, 'height': 20, 'rotate': '90deg', 'transformOrigin': 'left top', ':hover': { rotate: '180deg' }, ':active': { transformOrigin: 'center' } } as never}>{b({ width: 10, height: 6 })}</Box>
      {b({ width: 40, height: 20, transform: 'translate(50%, 5px) scale(2, 0.5) rotate(-90deg)', transformOrigin: '100% 25%' } as never)}
      {b({ width: 40, height: 20, rotate: '450deg', transform: 'scale(0.5)', transformOrigin: 'right' } as never)}
    </Row>
  ),
  // CSS applies `translate`, `rotate` and `scale`, then each function of `transform` in turn.
  transformOrder: (
    <Row style={{ width: 200, height: 40 }}>
      {b({ width: 40, height: 20, transform: 'rotate(90deg) translate(10px, 25%) translateX(-50%)' } as never)}
      {b({ width: 40, height: 20, transform: 'scale(2, 0.5) translate(10px, 4px) rotate(90deg) scaleX(3) translateY(50%)', transformOrigin: 'left top' } as never)}
      {b({ width: 40, height: 20, translate: '5px', rotate: '-90deg', scale: '2 3', transform: 'translate(4px, 1px) rotate(30deg) scale(0.5)' } as never)}
      {b({ 'width': 40, 'height': 20, 'transform': 'rotate(30deg) translate(8px, 6px)', ':hover': { transform: 'none' }, ':active': { translate: '1px 2px' } } as never)}
    </Row>
  ),
  rotateKeepsStackingContext: b({ width: 10, height: 10, transform: 'rotate(45deg)', zIndex: 2 }),
  emptyBoxTakesPadding: <Column style={{ width: 100 }}>{b({ padding: 4 })}</Column>,
  scrollStacksBlocks: <Scroll style={{ width: 100, height: 30 }}>{b({ height: 20 })}{b({ height: 20, marginTop: 4 })}</Scroll>,
  compositeFallbackId: <Row style={{ width: 100, height: 20 }}><Slider selectedIndex={0} options={[{ label: 'Low', intent: 'low' }, { label: 'High', intent: 'high' }]} /></Row>,
  flexDirectionReverse: (
    <Box style={{ width: 120, height: 20, display: 'flex', flexDirection: 'row-reverse', gap: 10 }}>
      {b({ width: 30, height: 20 })}{b({ width: 20, height: 20 })}
    </Box>
  ),
  flexColumnOnBox: (
    <Box style={{ width: 100, display: 'flex', flexDirection: 'column', gap: 6 }}>
      {b({ height: 12 })}{b({ height: 18 })}
    </Box>
  ),
  wrapReverseAlignContent: (
    <Row style={{ width: 100, height: 100, flexWrap: 'wrap-reverse', alignContent: 'space-between' }}>
      {b({ width: 60, height: 20 })}{b({ width: 60, height: 10 })}
    </Row>
  ),
  flexShorthand: (
    <Row style={{ width: 200, height: 20 }}>
      {b({ flex: 1, height: 20 })}{b({ width: 40, flex: 'none', height: 20 })}{b({ width: 20, flex: 'auto', height: 20 })}
    </Row>
  ),
  aspectRatioBox: (
    <Column style={{ width: 160, gap: 4 }}>
      {b({ aspectRatio: '16 / 9' })}
      {b({ width: 80, padding: 10, boxSizing: 'border-box', aspectRatio: '2 / 1' })}
    </Column>
  ),
  negativeMargins: (
    <Row style={{ width: 100, height: 20 }}>
      {b({ width: 40, height: 20 })}{b({ width: 40, height: 20, marginLeft: -10 })}
    </Row>
  ),
  percentPaddingAndMargin: (
    <Box style={{ width: 200 }}>
      {b({ height: 20, padding: '5% 10%', margin: '5% 10%' })}
    </Box>
  ),
  translatePercentCenter: (
    <Box style={{ width: 200, height: 100 }}>
      {b({ position: 'absolute', left: '50%', top: '50%', width: 60, height: 30, translate: '-50% -50%' })}
    </Box>
  ),
  gridMixedTracksAndSpan: (
    <Grid style={{ width: 200, gridTemplateColumns: '50px 1fr 2fr', gridAutoRows: 20, columnGap: 10, rowGap: 6 }}>
      {b({ height: 20 })}
      {b({ gridColumn: 'span 2' })}
      {b({ gridColumn: '1 / -1', width: 80, justifySelf: 'center' })}
    </Grid>
  ),
  gridMinmaxAndDense: (
    <Grid style={{ width: 180, gridTemplateColumns: 'minmax(80px, 1fr) 1fr', gridAutoFlow: 'row dense', gap: 10 }}>
      {b({ gridColumn: 2, height: 16 })}
      {b({ height: 16 })}
    </Grid>
  ),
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
