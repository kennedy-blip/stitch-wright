import { expect, test } from 'vitest';
import { countFromMeasure, finishedWidthMm, gaugeFromSwatch, measurementResult, reconcileGauge, roundToRepeat } from '../src/engine/index.js';
import { loadCases, runCase } from '../scripts/parity.mjs';

test.each(loadCases('gauge'))('$id', (entry) => {
  expect(runCase(entry)).toEqual(entry.expected);
});

test('published swatch numbers', () => {
  expect(gaugeFromSwatch(24, 101)).toBe(2376);
  expect(countFromMeasure(520, 2376)).toBe(124);
  expect(roundToRepeat(124, 8, 6)).toBe(128);
  expect(reconcileGauge(110, 2200, 2300)).toBe(115);
  expect(finishedWidthMm(110, 2300)).toBe(478);
});

test('a repeat count is the smallest one at or above the raw count', () => {
  for (let raw = 20; raw < 300; raw += 7) {
    const fitted = roundToRepeat(raw, 5, 12);
    expect((fitted - 5) % 12).toBe(0);
    expect(fitted - raw).toBeGreaterThanOrEqual(0);
    expect(fitted - raw).toBeLessThan(12);
  }
});

test('a measurement adds ease and only then fits the repeat', () => {
  const chest = { bodyMm: 480, easeMm: 40, axis: 'stitch', applyRepeat: true };
  expect(measurementResult(chest, { sts100: 2376, rows100: 3000 }, { min: 8, multiple: 6 })).toEqual({ finished: 520, raw: 124, final: 128 });
});
