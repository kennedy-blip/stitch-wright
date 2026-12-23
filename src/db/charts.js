import { MAX_CELLS, MAX_COLS, MAX_ROWS } from '../engine/ledger.js';
import { clamp } from '../engine/mathx.js';
import { removeRecord, saveRecord } from './revisions.js';

export function blankChart({ name, columns, rowCount, startStitches, patternId = null, firstRowSide = 'RS', repeatCols = null }) {
  const width = clamp(columns, 1, MAX_COLS);
  const height = clamp(rowCount, 1, Math.min(MAX_ROWS, Math.floor(MAX_CELLS / width)));
  return {
    patternId,
    name,
    firstRowSide,
    startStitches,
    rows: Array.from({ length: height }, () => Array(width).fill('K')),
    repeatCols,
    notes: ''
  };
}

const summary = ({ rows, ...rest }) => ({ ...rest, rowCount: rows.length, columns: rows[0].length });

export const listCharts = (vault) => vault.run(['charts'], 'readonly', async (tx) => {
  const found = [];
  await tx.each('charts', (record) => found.push(summary(record)));
  return found.sort((a, b) => b.updatedAt - a.updatedAt);
});

export const getChart = (vault, id) => vault.run(['charts'], 'readonly', (tx) => tx.get('charts', id));

export const saveChart = (vault, draft, label, draftKey) =>
  vault.run(['charts', 'revisions', 'vaultState'], 'readwrite', (tx) => saveRecord(tx, 'charts', draft, label, draftKey));

export const deleteChart = (vault, id) =>
  vault.run(['charts', 'revisions', 'vaultState'], 'readwrite', (tx) => removeRecord(tx, 'charts', id));
