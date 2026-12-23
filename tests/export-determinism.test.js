import { expect, test } from 'vitest';
import { compareChecksum } from '../src/apk/verify.js';
import { sha256Hex } from '../src/apk/checksum.js';
import { exportChartJson, importChartJson } from '../src/export/chartJson.js';
import { chartSvg } from '../src/export/svg.js';
import { fileSlug, instructionsText } from '../src/export/text.js';
import { qrSvg } from '../src/qr/qr-svg.js';
import { loadQrCases } from '../scripts/parity.mjs';

const chart = {
  id: 'ignored', rev: 9, createdAt: 1, updatedAt: 2, patternId: null, name: 'Fj\u00f6rd & "Mitt"', firstRowSide: 'RS', startStitches: 6,
  rows: [['K', 'C2L', 'OO', 'P', 'YO', 'K2T'], ['P', 'P', 'P', 'P', 'X', 'P']], repeatCols: { min: 2, multiple: 2 }, notes: 'na\u00efve'
};
const FORMATS = { text: (value) => instructionsText(value, 1), svg: chartSvg, json: exportChartJson };

test.each(Object.entries(FORMATS))('%s is ASCII, ends with one newline and never varies', (_, write) => {
  const output = write(chart);
  expect(output).toMatch(/^[\n\x20-\x7e]*[^\n]\n$/);
  expect(write({ ...structuredClone(chart), id: 'other', rev: 1, createdAt: 5, updatedAt: 6 })).toBe(output);
});

test('the written file', () => {
  expect(instructionsText(chart).split('\n')).toEqual([
    'Fjord & "Mitt"', 'Stitches on the needle before row 1: 6', '', 'Row 1 (RS): k2tog, yo, p1, c2l, k1.', 'Row 2 (WS): p5.', ''
  ]);
});

test('SVG cells have stable ids and the title is escaped', () => {
  const svg = new DOMParser().parseFromString(chartSvg(chart), 'image/svg+xml');
  expect(svg.querySelector('parsererror')).toBeNull();
  expect(svg.querySelector('title').textContent).toBe(chart.name);
  expect(svg.querySelectorAll('[id^="sw-r"]')).toHaveLength(12);
  expect(svg.querySelector('#sw-r2-c6')).toBeTruthy();
});

test('chart JSON has sorted keys and comes back the same', () => {
  const json = exportChartJson(chart);
  const keys = Object.keys(JSON.parse(json));
  expect(keys).toEqual([...keys].sort());
  expect(json).toContain('\n  "app": "stitch-wright"');
  expect(exportChartJson(importChartJson(json))).toBe(json);
  expect(() => importChartJson('{"app":"other"}')).toThrow(/not a STITCH-WRIGHT chart/);
});

test('file names are safe', () => {
  expect([fileSlug('Fj\u00f6rd / Mitt #2'), fileSlug('***')]).toEqual(['fjord-mitt-2', 'chart']);
});

test.each(loadQrCases())('QR $id', ({ expected, actual }) => {
  expect(actual).toBe(expected.sha256);
});

test('QR text that does not fit is refused', () => {
  expect(() => qrSvg('x'.repeat(5000))).toThrow();
});

test('checksums compare against real references only', async () => {
  const bytes = new TextEncoder().encode('abc');
  const known = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  expect(await sha256Hex(bytes)).toBe(known);
  expect(await compareChecksum(bytes, [known])).toBe('Matches verified report');
  expect(await compareChecksum(bytes, ['0'.repeat(64)])).toBe('Does not match');
  expect(await compareChecksum(bytes, [])).toBe('No verified reference checksum available');
});
