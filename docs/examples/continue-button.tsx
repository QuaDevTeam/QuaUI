import { Button, type UiStyle } from '@quajs/quaui';
import { compileQuiTsxProjection } from '@quajs/quaui/runtime';

const primary = {
  width: 144, height: 44, boxSizing: 'border-box',
  borderWidth: 1, borderStyle: 'solid',
  borderColor: '#c47f95', borderRadius: 22,
  fontFamily: '"Nunito Variable", Arial', fontSize: 16,
  fontWeight: 750, textAlign: 'center',
  backgroundColor: '#a34161', color: '#ffffff',
  ':hover': { backgroundColor: '#85344f' },
  ':active': { backgroundColor: '#69223a' },
  ':focus-visible': { backgroundColor: '#573361' },
} satisfies UiStyle;

const tree = (
  <Button id="next" onClick="advance" style={primary}>Continue →</Button>
);
export const surface = compileQuiTsxProjection(tree);
