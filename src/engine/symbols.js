import { EngineError } from './mathx.js';

const FIELDS = ['code', 'name', 'consumes', 'produces', 'span', 'written', 'mergeable'];

export const SYMBOLS = [
  ['K', 'knit', 1, 1, 1, 'k{n}', true],
  ['P', 'purl', 1, 1, 1, 'p{n}', true],
  ['KB', 'knit through back loop', 1, 1, 1, 'k1tbl', false],
  ['PB', 'purl through back loop', 1, 1, 1, 'p1tbl', false],
  ['YO', 'yarn over', 0, 1, 1, 'yo', false],
  ['K2T', 'knit 2 together', 2, 1, 1, 'k2tog', false],
  ['SSK', 'slip slip knit', 2, 1, 1, 'ssk', false],
  ['P2T', 'purl 2 together', 2, 1, 1, 'p2tog', false],
  ['SSP', 'slip slip purl', 2, 1, 1, 'ssp', false],
  ['K3T', 'knit 3 together', 3, 1, 1, 'k3tog', false],
  ['KFB', 'knit front and back', 1, 2, 1, 'kfb', false],
  ['M1L', 'make 1 left', 0, 1, 1, 'm1l', false],
  ['M1R', 'make 1 right', 0, 1, 1, 'm1r', false],
  ['C2L', 'cable 2 left', 2, 2, 2, 'c2l', false],
  ['C2R', 'cable 2 right', 2, 2, 2, 'c2r', false],
  ['C3L', 'cable 3 left', 3, 3, 3, 'c3l', false],
  ['C3R', 'cable 3 right', 3, 3, 3, 'c3r', false],
  ['C4L', 'cable 4 left', 4, 4, 4, 'c4l', false],
  ['C4R', 'cable 4 right', 4, 4, 4, 'c4r', false],
  ['SLF', 'slip with yarn in front', 1, 1, 1, 'sl{n} wyif', true],
  ['SLB', 'slip with yarn in back', 1, 1, 1, 'sl{n} wyib', true],
  ['BO', 'bind off 1', 1, 0, 1, 'bo{n}', true],
  ['MRK', 'place marker', 0, 0, 1, 'pm', false],
  ['X', 'no stitch', 0, 0, 1, '', false],
  ['OO', 'covered by cable', 0, 0, 1, '', false]
].map((entry) => Object.freeze(Object.fromEntries(FIELDS.map((field, i) => [field, entry[i]]))));

export const TABLE = new Map(SYMBOLS.map((symbol) => [symbol.code, symbol]));

export function symbolFor(code) {
  const symbol = TABLE.get(code);
  if (!symbol) throw new EngineError('CHART_UNKNOWN_SYMBOL', `Unknown symbol ${code}.`);
  return symbol;
}

export const flip = (code) =>
  TABLE.get(code)?.span > 1 ? code.slice(0, 2) + (code[2] === 'L' ? 'R' : 'L') : code;
