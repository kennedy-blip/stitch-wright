import { EngineError, ceilDiv, roundDiv } from './mathx.js';

const EASE_LIMIT_MM = 1200;

export const gaugeFromSwatch = (count, spanMm) => roundDiv(count * 10000, spanMm);

export const countFromMeasure = (measureMm, per10cm100) => roundDiv(measureMm * per10cm100, 10000);

export function roundToRepeat(n, min, multiple) {
  if (multiple < 2) throw new EngineError('REPEAT_MULTIPLE_INVALID', 'A repeat needs a multiple of at least 2 stitches.');
  return n <= min ? min : min + ceilDiv(n - min, multiple) * multiple;
}

export function finishedMm(bodyMm, easeMm) {
  const finished = bodyMm + easeMm;
  if (finished <= 0) throw new EngineError('MEASURE_NON_POSITIVE', 'Body plus ease must be more than 0 mm.');
  if (Math.abs(easeMm) > EASE_LIMIT_MM) throw new EngineError('MEASURE_EASE_RANGE', 'Ease must stay between -1200 and 1200 mm.');
  return finished;
}

export function gradeMeasurements(baseMm, stepMm, sizes) {
  if (sizes < 1) throw new EngineError('GRADE_SIZE_COUNT', 'Grading needs at least one size.');
  if (stepMm < 0) throw new EngineError('GRADE_STEP_NEGATIVE', 'The step between sizes cannot be negative.');
  return Array.from({ length: sizes }, (_, i) => baseMm + stepMm * i);
}

export const reconcileGauge = (targetStitches, patternGauge100, yourGauge100) =>
  roundDiv(targetStitches * yourGauge100, patternGauge100);

export const finishedWidthMm = (stitches, gauge100) => roundDiv(stitches * 10000, gauge100);

export function measurementResult(measurement, gauge, repeat) {
  const finished = finishedMm(measurement.bodyMm, measurement.easeMm);
  const onStitches = measurement.axis === 'stitch';
  const raw = countFromMeasure(finished, onStitches ? gauge.sts100 : gauge.rows100);
  const legal = measurement.applyRepeat && onStitches && repeat;
  return { finished, raw, final: legal ? roundToRepeat(raw, repeat.min, repeat.multiple) : raw };
}
