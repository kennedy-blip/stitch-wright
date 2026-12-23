import { expect, test } from 'vitest';
import { blankChart, saveChart } from '../src/db/charts.js';
import { openMemory } from '../src/db/open.js';
import { blankPattern, blankShaping, savePattern } from '../src/db/patterns.js';
import { listRevisions } from '../src/db/revisions.js';
import { LIMITS } from '../src/db/schema.js';
import { putState } from '../src/db/state.js';
import { blankYarn, saveYarn } from '../src/db/yarn.js';

const pattern = (over) => blankPattern({ name: 'Edge', gauge: { sts100: 2200, rows100: 3000 }, startStitches: 10, ...over });
const chart = (over) => ({ ...blankChart({ name: 'Edge', columns: 4, rowCount: 2, startStitches: 4 }), ...over });
const measurement = (key) => ({ key: `m${key}`, label: '', bodyMm: 1, easeMm: 0, axis: 'row', applyRepeat: false });
const shaping = () => ({ ...blankShaping(2, 4), delta: 1, rows: 10 });

test.each([
  ['a missing name', savePattern, pattern({ name: '  ' }), 'NAME_REQUIRED'],
  ['a missing gauge', savePattern, pattern({ gauge: { sts100: null, rows100: 3000 } }), 'FIELD_RANGE'],
  ['25 measurements', savePattern, pattern({ measurements: Array.from({ length: 25 }, (_, i) => measurement(i)) }), 'PATTERN_MEASUREMENT_LIMIT'],
  ['121 shaping lines', savePattern, pattern({ shaping: Array.from({ length: 121 }, shaping) }), 'PATTERN_SHAPING_LIMIT'],
  ['501 rows', saveChart, chart({ rows: Array.from({ length: 501 }, () => ['K']) }), 'CHART_TOO_MANY_ROWS'],
  ['301 columns', saveChart, chart({ rows: [Array(301).fill('K')] }), 'CHART_TOO_MANY_COLS'],
  ['uneven rows', saveChart, chart({ rows: [['K'], ['K', 'K']] }), 'CHART_ROW_WIDTH_MISMATCH'],
  ['an unknown symbol', saveChart, chart({ rows: [['ZZ']] }), 'CHART_UNKNOWN_SYMBOL'],
  ['more used than owned', saveYarn, { ...blankYarn(), colourway: 'Moss', grams: 50, metresTotal: 10, metresUsed: 11 }, 'YARN_METRES_RANGE']
])('refuses %s', async (_, save, draft, code) => {
  await expect(save(openMemory(), draft)).rejects.toMatchObject({ code });
});

test('a full store refuses new records but still updates old ones', async () => {
  const vault = openMemory();
  const kept = await savePattern(vault, pattern());
  await vault.run(['patterns'], 'readwrite', async (tx) => {
    for (let i = 1; i < LIMITS.patterns; i += 1) await tx.put('patterns', { ...kept, id: `filler-${i}` });
  });
  await expect(savePattern(vault, pattern())).rejects.toMatchObject({ code: 'STORE_LIMIT' });
  expect((await savePattern(vault, kept)).rev).toBe(2);
});

test('one record keeps its newest 60 revisions', async () => {
  const vault = openMemory();
  let saved = pattern();
  for (let i = 0; i < 63; i += 1) saved = await savePattern(vault, saved);
  const revs = (await listRevisions(vault, 'pattern', saved.id)).map(({ snapshot }) => snapshot.rev).sort((a, b) => a - b);
  expect(revs).toHaveLength(LIMITS.revisionsPerResource);
  expect(revs.at(-1)).toBe(63);
});

test('the settings store stops at its limit', async () => {
  await expect(openMemory().run(['vaultState'], 'readwrite', async (tx) => {
    for (let i = 0; i <= LIMITS.vaultState; i += 1) await putState(tx, `queue:${i}`, i);
  })).rejects.toMatchObject({ code: 'VAULT_STATE_LIMIT' });
});
