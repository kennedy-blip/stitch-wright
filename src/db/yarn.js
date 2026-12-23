import { removeRecord, saveRecord } from './revisions.js';
import { fail } from './schema.js';

export const blankYarn = () => ({
  brand: '', line: '', colourway: '', dyeLot: '', weightClass: '', grams: null, metresTotal: null, metresUsed: 0, needleHint: '', notes: '', tags: []
});

const WRITE = ['yarn', 'revisions', 'vaultState'];

export const listYarn = (vault) => vault.run(['yarn'], 'readonly', async (tx) =>
  (await tx.all('yarn')).sort((a, b) => b.updatedAt - a.updatedAt));

export const saveYarn = (vault, draft, label) => vault.run(WRITE, 'readwrite', (tx) => saveRecord(tx, 'yarn', draft, label));

export const deleteYarn = (vault, id) => vault.run(WRITE, 'readwrite', (tx) => removeRecord(tx, 'yarn', id));

export const drawMetres = (vault, allocations, label) => vault.run(WRITE, 'readwrite', async (tx) => {
  const saved = [];
  for (const { id, metres } of allocations) {
    const lot = (await tx.get('yarn', id)) ?? fail('YARN_LOT_MISSING', 'A planned lot no longer exists. Plan again.');
    saved.push(await saveRecord(tx, 'yarn', { ...lot, metresUsed: lot.metresUsed + metres }, label));
  }
  return saved;
});

export const lotsForPlan = (records) => records.map(({ id, colourwayLower, dyeLot, metresTotal, metresUsed }) =>
  ({ id, colourwayLower, dyeLot, metresRemaining: metresTotal - metresUsed }));
