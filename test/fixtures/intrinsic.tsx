/** @jsxImportSource @quajs/quaui */
// Content-sized layouts compiled without a host, so text uses the shared
// estimate. native/tests/intrinsic.rs builds the same trees with the Rust
// builder and must resolve identical surfaces.
import { Box, Button, Column, Row, Scroll, Span, Text } from '../../src/jsx/index.js'
import { compileQuiTsxProjection } from '../../src/compiler/runtime.js'

const t = (value: string) => <Text style={{ fontSize: 20 }}>{value}</Text>

export const trees = {
  columnStretchesAndWraps: <Column style={{ width: 100 }}>{t('Save game now')}</Column>,
  rowShrinksText: <Row style={{ width: 100 }}>{t('Save game now please')}</Row>,
  rowSharesShrink: <Row style={{ width: 100 }}>{t('Save game')}{t('Load slot')}</Row>,
  columnFitsContent: (
    <Column style={{ padding: 4, gap: 2 }}>
      {t('Paused')}
      <Button style={{ paddingLeft: 8, paddingRight: 8, paddingTop: 4, paddingBottom: 4 }}>Continue</Button>
    </Column>
  ),
  rowFitsContent: (
    <Row style={{ gap: 6 }}>
      {t('A')}
      <Button style={{ paddingLeft: 8, paddingRight: 8 }}>Go</Button>
    </Row>
  ),
  rowCentersItems: (
    <Row style={{ width: 200, height: 40, alignItems: 'center' }}>
      {t('Hi')}
      <Box style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, height: 4 }} />
      <Button>OK</Button>
    </Row>
  ),
  rowShrinksNestedColumn: (
    <Row style={{ width: 150 }}>
      <Column>{t('one two three four')}</Column>
      {t('x')}
    </Row>
  ),
  rowKeepsMinContent: <Row style={{ width: 30 }}>{t('abcdefgh ij')}</Row>,
  scrollStacksChildren: <Scroll style={{ width: 100, height: 50 }}>{t('aa')}{t('bb')}{t('cc')}</Scroll>,
  wideCharactersWrap: <Column style={{ width: 45 }}>{t('继续游戏')}</Column>,
  alignSelfAndSpaceEvenly: (
    <Row style={{ width: 220, height: 40, justifyContent: 'space-evenly' }}>
      <Box style={{ width: 20, height: 10, alignSelf: 'center' }} />
      {t('Hi')}
    </Row>
  ),
  flexBasisGrows: (
    <Row style={{ width: 200 }}>
      <Box style={{ flexBasis: 50, flexGrow: 1, height: 10 }} />
      <Box style={{ flexBasis: 30, flexGrow: 1, height: 10 }} />
    </Row>
  ),
  hiddenChildCollapses: (
    <Row style={{ width: 300, height: 40 }}>
      <Box style={{ width: 50, height: 40, display: 'none' }} />
      <Box style={{ width: 50, height: 40 }} />
    </Row>
  ),
  // A bigger font makes its own lines taller, and a run's edge is no place to wrap.
  mixedTextWraps: (
    <Column style={{ width: 110 }}>
      <Text style={{ fontSize: 20 }}>Save <Span style={{ fontSize: 30 }}>game</Span>s <Span style={{ letterSpacing: 2 }}>now</Span> please</Text>
    </Column>
  ),
  mixedTextFitsContent: (
    <Row style={{ gap: 6 }}>
      <Text style={{ fontSize: 20, lineHeight: 24 }}>Level <Span style={{ fontSize: 12, textTransform: 'uppercase' }}>two</Span></Text>
      <Button style={{ paddingLeft: 8, paddingRight: 8 }}>Buy <Span style={{ fontSize: 24 }}>now</Span></Button>
    </Row>
  ),
}

export const compiled = Object.fromEntries(
  Object.entries(trees).map(([name, tree]) => [name, compileQuiTsxProjection(tree)]),
)
