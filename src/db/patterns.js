import { removeRecord, saveRecord } from './revisions.js';
import { newId } from './schema.js';

export const blankPattern = (over = {}) => ({
  kind: 'pattern',
  name: '',
  garment: '',
  sizeName: '',
  gauge: { sts100: null, rows100: null },
  startStitches: null,
  repeat: null,
  measurements: [],
  shaping: [],
  swatch: null,
  notes: '',
  tags: [],
  ...over
});

export const blankMeasurement = () => ({ key: newId(), label: '', bodyMm: null, easeMm: 0, axis: 'stitch', applyRepeat: false });

export const blankShaping = (perRowMax, edgeRows) => ({ id: newId(), label: '', kind: 'decrease', delta: null, rows: null, perRowMax, edgeRows });

export const listPatterns = (vault) => vault.run(['patterns'], 'readonly', async (tx) =>
  (await tx.all('patterns')).sort((a, b) => b.updatedAt - a.updatedAt));

export const getPattern = (vault, id) => vault.run(['patterns'], 'readonly', (tx) => tx.get('patterns', id));

export const savePattern = (vault, draft, label, draftKey) =>
  vault.run(['patterns', 'revisions', 'vaultState'], 'readwrite', (tx) => saveRecord(tx, 'patterns', draft, label, draftKey));

export const deletePattern = (vault, id) => vault.run(['patterns', 'charts', 'revisions', 'vaultState'], 'readwrite', async (tx) => {
  const linked = await tx.keys('charts', 'by_patternId', id);
  for (const key of linked) await saveRecord(tx, 'charts', { ...(await tx.get('charts', key)), patternId: null }, 'Pattern deleted');
  await removeRecord(tx, 'patterns', id);
  return linked.length;
});
