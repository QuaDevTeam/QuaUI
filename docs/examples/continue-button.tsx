import { Button, type UiStyle } from '@quajs/quaui';
import { compileQuiTsxProjection } from '@quajs/quaui/runtime';

const primary = {
  width: 152, height: 48, borderRadius: 12, fontSize: 18,
  backgroundColor: '#a34161', color: '#ffffff',
  ':hover': { backgroundColor: '#85344f' },
  ':active': { backgroundColor: '#69223a' },
  ':focus-visible': { backgroundColor: '#573361' },
} satisfies UiStyle;

const tree = <Button id="next" onClick="advance" style={primary}>Continue →</Button>;
export const surface = compileQuiTsxProjection(tree);
