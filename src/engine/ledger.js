import { TABLE, symbolFor } from './symbols.js';

export const MAX_ROWS = 500;
export const MAX_COLS = 300;
export const MAX_CELLS = 100000;

const issue = (code, row, col, message) => ({ code, row, col, message });

export function sizeErrors(rows) {
  if (!rows.some((cells) => cells.length)) return [issue('CHART_EMPTY', 0, 0, 'The chart has no cells.')];
  const errors = [];
  if (rows.length > MAX_ROWS) {
    errors.push(issue('CHART_TOO_MANY_ROWS', 0, 0, `The chart has ${rows.length} rows; the limit is 500.`));
  }
  const wide = rows.findIndex((cells) => cells.length > MAX_COLS);
  if (wide >= 0) {
    errors.push(issue('CHART_TOO_MANY_COLS', wide + 1, 0, `Row ${wide + 1} has ${rows[wide].length} columns; the limit is 300.`));
  }
  const total = rows.reduce((sum, cells) => sum + cells.length, 0);
  if (total > MAX_CELLS) {
    errors.push(issue('CHART_TOO_LARGE', 0, 0, `The chart has ${total} cells; the limit is 100000.`));
  }
  return errors;
}

export function validateChart(rows) {
  const tooBig = sizeErrors(rows);
  if (tooBig.length) return tooBig;
  const [widths, unknown, bounds, mismatch, orphans] = [[], [], [], [], []];
  const first = rows[0].length;
  rows.forEach((cells, index) => {
    const row = index + 1;
    const width = cells.length;
    if (width !== first) {
      widths.push(issue('CHART_ROW_WIDTH_MISMATCH', row, 0, `Row ${row} has ${width} columns; row 1 has ${first}.`));
    }
    let col = 0;
    while (col < width) {
      const code = cells[col];
      const symbol = TABLE.get(code);
      const at = `Row ${row}, column ${col + 1}: `;
      let covered = 0;
      if (!symbol) unknown.push(issue('CHART_UNKNOWN_SYMBOL', row, col, `${at}unknown symbol ${code}.`));
      else if (code === 'OO') orphans.push(issue('CHART_ORPHAN_COVERED', row, col, `${at}covered cell without a cable.`));
      else if (symbol.span > 1) {
        while (cells[col + 1 + covered] === 'OO') covered += 1;
        const need = symbol.span - 1;
        if (col + symbol.span > width) {
          bounds.push(issue('CHART_SPAN_OUT_OF_BOUNDS', row, col, `${at}${code} needs ${symbol.span} cells and runs past the row.`));
        } else if (covered !== need) {
          mismatch.push(issue('CHART_SPAN_MISMATCH', row, col, `${at}${code} needs ${need} covered cells and has ${covered}.`));
        }
      }
      col += 1 + covered;
    }
  });
  return [...widths, ...unknown, ...bounds, ...mismatch, ...orphans];
}

export function chartLedger(rows, startStitches) {
  const errors = [];
  let before = startStitches;
  const entries = rows.map((cells, i) => {
    let consumes = 0;
    let produces = 0;
    for (const code of cells) {
      const symbol = symbolFor(code);
      consumes += symbol.consumes;
      produces += symbol.produces;
    }
    const index = i + 1;
    if (consumes !== before) {
      const message = `Row ${index} works ${consumes} stitches but ${before} are on the needle.`;
      errors.push({ ...issue('CHART_CONSUMED_MISMATCH', index, 0, message), expected: before, found: consumes });
    }
    const entry = { index, before, consumes, produces, delta: produces - consumes, after: before - consumes + produces };
    before = entry.after;
    return entry;
  });
  return { rows: entries, errors };
}

export function chartVsShaping(ledger, schedule, startStitches, rowsBeforeChart) {
  const sign = schedule.kind === 'decrease' ? -1 : 1;
  const drift = [];
  let cursor = 0;
  let expected = startStitches;
  for (const { index, after } of ledger.rows) {
    while (cursor < schedule.events.length && schedule.events[cursor][0] <= rowsBeforeChart + index) {
      expected += sign * schedule.events[cursor][1];
      cursor += 1;
    }
    if (after !== expected) drift.push({ code: 'CHART_SHAPING_DRIFT', row: index, expected, found: after });
  }
  return drift;
}
