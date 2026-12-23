import { expect, test } from 'vitest';
import { scheduleShaping } from '../src/engine/index.js';
import { loadCases, runCase } from '../scripts/parity.mjs';

test.each(loadCases('shaping'))('$id', (entry) => {
  expect(runCase(entry)).toEqual(entry.expected);
});

test('20 stitches over 60 rows', () => {
  const { events } = scheduleShaping({ delta: 20, rows: 60, perRowMax: 2, edgeRows: 4 });
  expect(events).toEqual([8, 13, 18, 23, 28, 32, 37, 42, 47, 52].map((row) => [row, 2]));
});

test('every plan works the whole change, in order, within the cap and the edges', () => {
  for (const [delta, rows, perRowMax, edgeRows] of [[1, 1, 1, 0], [17, 44, 2, 4], [33, 40, 1, 2], [80, 21, 4, 0], [7, 300, 3, 12]]) {
    const { events, edgeUsed } = scheduleShaping({ delta, rows, perRowMax, edgeRows });
    const at = events.map(([row]) => row);
    expect(events.reduce((sum, [, count]) => sum + count, 0)).toBe(delta);
    expect(Math.max(...events.map(([, count]) => count))).toBeLessThanOrEqual(perRowMax);
    expect(at).toEqual([...new Set(at)].sort((a, b) => a - b));
    expect(at[0]).toBeGreaterThan(edgeUsed);
    expect(at.at(-1)).toBeLessThanOrEqual(rows - edgeUsed);
  }
});
