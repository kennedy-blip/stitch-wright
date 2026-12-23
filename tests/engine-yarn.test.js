import { expect, test } from 'vitest';
import { allocateYarn, estimateMetres } from '../src/engine/index.js';
import { loadCases, runCase } from '../scripts/parity.mjs';

test.each(loadCases('yarn'))('$id', (entry) => {
  expect(runCase(entry)).toEqual(entry.expected);
});

const lots = [['a', 'slate', 'A', 700], ['b', 'slate', 'B', 600], ['c', 'moss', '', 250]]
  .map(([id, colourwayLower, dyeLot, metresRemaining]) => ({ id, colourwayLower, dyeLot, metresRemaining }));

test('estimate with ten percent safety', () => {
  expect(estimateMetres(18000, 'stockinette', 1000)).toEqual({ base: 468, withSafety: 515 });
});

test('no plan draws more than a lot holds, and shortages add up', () => {
  for (const need of [1, 600, 700, 701, 1300, 1550, 9000]) {
    const { code, allocations, shortage } = allocateYarn(need, lots, null);
    const drawn = allocations.reduce((sum, { metres }) => sum + metres, 0);
    expect(drawn + shortage).toBe(need);
    expect(code === 'SHORT').toBe(shortage > 0);
    for (const { id, metres } of allocations) expect(metres).toBeLessThanOrEqual(lots.find((lot) => lot.id === id).metresRemaining);
  }
});
