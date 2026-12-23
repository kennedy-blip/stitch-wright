import { symbolFor } from './symbols.js';

export const sideFor = (rowNumber, firstRowSide) =>
  (rowNumber % 2 === 1) === (firstRowSide === 'RS') ? 'RS' : 'WS';

function emitRow(cells, side) {
  const groups = [];
  for (const code of side === 'RS' ? cells.toReversed() : cells) {
    const symbol = symbolFor(code);
    if (!symbol.written) continue;
    const last = groups.at(-1);
    if (last && symbol.mergeable && last.symbol === symbol) last.count += 1;
    else groups.push({ symbol, count: 1 });
  }
  return groups.map(({ symbol, count }) => symbol.written.replace('{n}', count)).join(', ');
}

export function writtenInstructions(rows, firstRowSide, { startRow = 1 } = {}) {
  return rows.map((cells, index) => {
    const side = sideFor(index + 1, firstRowSide);
    return `Row ${startRow + index} (${side}): ${emitRow(cells, side) || 'no stitches worked'}.`;
  });
}
