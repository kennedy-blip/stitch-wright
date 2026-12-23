import { expect, test } from 'vitest';
import { writtenInstructions } from '../src/engine/index.js';
import { loadCases, runCase } from '../scripts/parity.mjs';

test.each(loadCases('written'))('$id', (entry) => {
  expect(runCase(entry)).toEqual(entry.expected);
});

const row = ['K', 'K', 'P', 'C4L', 'OO', 'OO', 'OO', 'MRK', 'K'];

test('right-side rows read right to left', () => {
  expect(writtenInstructions([row], 'RS')).toEqual(['Row 1 (RS): k1, pm, c4l, p1, k2.']);
});

test('a later start row renumbers the rows; the side still follows the chart', () => {
  expect(writtenInstructions([row, row], 'RS', { startRow: 12 }).map((line) => line.split(':')[0])).toEqual(['Row 12 (RS)', 'Row 13 (WS)']);
});
