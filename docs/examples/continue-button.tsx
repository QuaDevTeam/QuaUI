/** @jsxImportSource @quajs/quaui */
import { Button, makeIntent } from '@quajs/quaui';
import { analyzeQssSource, compileQuiTsxProjection } from '@quajs/quaui/runtime';

const qss = analyzeQssSource(`
  Button {
    width: 152px; height: 48px;
    border-radius: 12px; font-size: 18px;
    background-color: #a34161; color: #ffffff;
  }
`);
const tree = <Button id="next" onClick={makeIntent('ui/intent', 'advance')}>Continue →</Button>;

export const surface = compileQuiTsxProjection(tree, { qss });
