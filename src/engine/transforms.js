import { sizeErrors } from './ledger.js';
import { EngineError, isInt } from './mathx.js';
import { TABLE, flip } from './symbols.js';

function mirrorRow(cells, row) {
  const r = cells.toReversed();
  const out = [];
  let i = 0;
  while (i < r.length) {
    let j = i;
    while (r[j] === 'OO') j += 1;
    const span = TABLE.get(r[j])?.span ?? 1;
    if (j > i && span !== j - i + 1) {
      throw new EngineError('CHART_MIRROR_ORPHAN_COVERED', `Row ${row} has a covered cell that belongs to no cable.`, { row });
    }
    if (j === i && span > 1) {
      throw new EngineError('CHART_MIRROR_ORPHAN_CABLE', `Row ${row} has a cable without its covered cells.`, { row });
    }
    out.push(flip(r[j]), ...Array(j - i).fill('OO'));
    i = j + 1;
  }
  return out;
}

export const mirrorChart = (rows) => rows.map((cells, index) => mirrorRow(cells, index + 1));

function requireTiles(times) {
  if (!isInt(times) || times < 1 || times > 12) throw new EngineError('TILE_FACTOR_RANGE', 'Tile between 1 and 12 times.');
}

function guardSize(rows) {
  const error = sizeErrors(rows).find(({ code }) => code !== 'CHART_EMPTY');
  if (error) throw new EngineError(error.code, error.message);
  return rows;
}

export function tileChart(rows, timesX) {
  requireTiles(timesX);
  return guardSize(rows.map((cells) => Array.from({ length: timesX }, () => cells).flat()));
}

export function tileChartVertical(rows, timesY) {
  requireTiles(timesY);
  return guardSize(Array.from({ length: timesY }, () => rows.map((cells) => [...cells])).flat());
}
