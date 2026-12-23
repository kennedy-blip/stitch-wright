import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, test } from 'vitest';
import { blankChart, getChart, listCharts, saveChart } from '../src/db/charts.js';
import { openMemory, openVault } from '../src/db/open.js';
import { blankPattern, deletePattern, getPattern, listPatterns, savePattern } from '../src/db/patterns.js';
import { listRevisions, pruneRevisions } from '../src/db/revisions.js';
import { STORE_NAMES } from '../src/db/schema.js';
import { blankYarn, drawMetres, listYarn, saveYarn } from '../src/db/yarn.js';

const draft = blankPattern({ name: ' Fern Hat ', gauge: { sts100: 2200, rows100: 3000 }, startStitches: 96 });

describe.each([
  ['IndexedDB', () => openVault({ factory: new IDBFactory() })],
  ['temporary memory', async () => openMemory()]
])('%s vault', (_, open) => {
  let vault;
  beforeEach(async () => { vault = await open(); });

  test('has exactly the five stores', () => {
    expect([...vault.storeNames].sort()).toEqual([...STORE_NAMES].sort());
    expect(vault.version).toBe(2);
  });

  test('saving counts revisions and keeps a snapshot of each', async () => {
    const first = await savePattern(vault, draft);
    const second = await savePattern(vault, { ...first, startStitches: 100 });
    expect([first.rev, second.rev, second.name, second.nameLower]).toEqual([1, 2, 'Fern Hat', 'fern hat']);
    expect(await getPattern(vault, first.id)).toEqual(second);
    expect((await listRevisions(vault, 'pattern', first.id)).map(({ snapshot }) => snapshot.startStitches).sort()).toEqual([100, 96]);
    expect(await pruneRevisions(vault, 1)).toBe(1);
  });

  test('deleting a pattern keeps its charts and unlinks them', async () => {
    const { id } = await savePattern(vault, draft);
    const chart = await saveChart(vault, blankChart({ name: 'Crown', columns: 8, rowCount: 4, startStitches: 8, patternId: id }));
    expect(await deletePattern(vault, id)).toBe(1);
    expect(await listPatterns(vault)).toEqual([]);
    expect(await getChart(vault, chart.id)).toMatchObject({ patternId: null, rev: 2 });
    expect(await listCharts(vault)).toEqual([expect.objectContaining({ rowCount: 4, columns: 8 })]);
  });

  test('drawing metres changes every lot or none', async () => {
    const add = (dyeLot, metresTotal) => saveYarn(vault, { ...blankYarn(), colourway: 'Slate', dyeLot, grams: 100, metresTotal });
    const [a, b] = [await add('A', 700), await add('B', 600)];
    await drawMetres(vault, [{ id: a.id, metres: 700 }, { id: b.id, metres: 100 }], 'Planned');
    await expect(drawMetres(vault, [{ id: b.id, metres: 50 }, { id: a.id, metres: 1 }], 'Too much')).rejects.toMatchObject({ code: 'YARN_METRES_RANGE' });
    const used = Object.fromEntries((await listYarn(vault)).map((lot) => [lot.dyeLot, lot.metresUsed]));
    expect(used).toEqual({ A: 700, B: 100 });
  });
});
