import { EngineError, ceilDiv, clamp, floorDiv } from './mathx.js';

function runsOf(values, key) {
  const runs = [];
  for (const value of values) {
    const last = runs.at(-1);
    if (last && last[key] === value) last.count += 1;
    else runs.push({ [key]: value, count: 1 });
  }
  return runs;
}

export function scheduleShaping({ delta, rows, perRowMax, edgeRows }) {
  if (delta <= 0) throw new EngineError('SHAPING_DELTA_ZERO', 'Enter at least 1 stitch to add or remove.');
  if (perRowMax < 1 || perRowMax > 4) throw new EngineError('SHAPING_PER_ROW_MAX', 'The per-row cap must be between 1 and 4.');
  if (rows < 1) throw new EngineError('SHAPING_ROWS_INVALID', 'Shaping needs at least 1 row.');
  const shapingRows = ceilDiv(delta, perRowMax);
  if (shapingRows > rows) {
    throw new EngineError('SHAPING_ROWS_INSUFFICIENT', `This change needs ${shapingRows} shaping rows but only ${rows} are available.`);
  }
  const edge = clamp(edgeRows, 0, floorDiv(rows - shapingRows, 2));
  const extra = rows - 2 * edge - shapingRows;
  const base = floorDiv(delta, shapingRows);
  const remainder = delta % shapingRows;
  const steps = (i, total, parts) => floorDiv((i + 1) * total, parts) - floorDiv(i * total, parts);
  const events = [];
  let row = edge;
  for (let i = 0; i < shapingRows; i += 1) {
    row += 1 + steps(i, extra, shapingRows + 1);
    events.push([row, base + (steps(i, remainder, shapingRows) > 0 ? 1 : 0)]);
  }
  return {
    totalDelta: delta,
    shapingRows,
    edgeUsed: edge,
    events,
    deltaRuns: runsOf(events.map(([, amount]) => amount), 'delta'),
    gapRuns: runsOf(events.slice(1).map(([at], i) => at - events[i][0]), 'gap')
  };
}
