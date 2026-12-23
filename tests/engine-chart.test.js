import { expect, test } from 'vitest';
import { paintCell } from '../src/components/WorkspaceChart.svelte';
import { chartLedger, mirrorChart, tileChart, tileChartVertical, validateChart } from '../src/engine/index.js';
import { loadCases, runCase } from '../scripts/parity.mjs';

test.each(loadCases('chart'))('$id', (entry) => {
  expect(runCase(entry)).toEqual(entry.expected);
});

const cable = ['K', 'C4L', 'OO', 'OO', 'OO', 'K2T'];

test('mirror reverses the cells, flips cables only, and undoes itself', () => {
  expect(mirrorChart([cable])).toEqual([['K2T', 'C4R', 'OO', 'OO', 'OO', 'K']]);
  expect(mirrorChart(mirrorChart([cable]))).toEqual([cable]);
});

test('tiling repeats columns or rows', () => {
  expect(tileChart([cable], 2)).toEqual([[...cable, ...cable]]);
  expect(tileChartVertical([cable, ['K']], 2)).toEqual([cable, ['K'], cable, ['K']]);
});

test('painting refuses a cable that does not fit and leaves the rows alone', () => {
  const rows = [cable];
  expect(paintCell(rows, { row: 0, col: 4 }, 'C4L').refused).toMatch(/needs 4 cells, and only 2 are left/);
  expect(paintCell(rows, { row: 0, col: 2 }, 'C4L').refused).toMatch(/Another cable covers column 3/);
  expect(rows).toEqual([cable]);
});

test('painting over part of a cable clears the rest of it', () => {
  const { rows } = paintCell([cable], { row: 0, col: 3 }, 'P');
  expect(rows).toEqual([['K', 'K', 'K', 'P', 'K', 'K2T']]);
  expect(validateChart(rows)).toEqual([]);
});

test('a row that uses more stitches than it is given is reported', () => {
  const { errors } = chartLedger([['K', 'K2T'], ['K', 'K', 'K']], 3);
  expect(errors).toEqual([expect.objectContaining({ row: 2 })]);
});
