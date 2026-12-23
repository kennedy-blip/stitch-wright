import { EngineError, roundDiv } from './mathx.js';

export const YARN_FACTORS = Object.freeze({ stockinette: 26, garter: 30, rib: 34, cable: 40, lace: 18, colourwork: 34 });

export function estimateMetres(totalStitches, family, safetyBps) {
  if (!Object.hasOwn(YARN_FACTORS, family)) throw new EngineError('YARN_FAMILY_UNKNOWN', 'Choose a stitch family from the factors table.');
  if (safetyBps < 0 || safetyBps > 5000) throw new EngineError('YARN_SAFETY_RANGE', 'The safety margin must be between 0 and 50 percent.');
  const base = roundDiv(totalStitches * YARN_FACTORS[family], 1000);
  return { base, withSafety: base + roundDiv(base * safetyBps, 10000) };
}

export const totalStitchesForChart = (ledger) => ledger.rows.reduce((sum, { consumes }) => sum + consumes, 0);

function compareText(a, b) {
  const left = Array.from(a, (char) => char.codePointAt(0));
  const right = Array.from(b, (char) => char.codePointAt(0));
  const at = left.findIndex((point, i) => point !== right[i]);
  return at < 0 ? left.length - right.length : left[at] - (right[at] ?? -1);
}

const byRemaining = (a, b) => b.metresRemaining - a.metresRemaining;
const byLot = (a, b) => compareText(a.colourwayLower, b.colourwayLower) || compareText(a.dyeLot, b.dyeLot);
const totalOf = (lots) => lots.reduce((sum, lot) => sum + lot.metresRemaining, 0);

function drawFrom(lots, needMetres) {
  const allocations = [];
  let left = needMetres;
  for (const { id, metresRemaining } of lots) {
    if (left <= 0) break;
    const metres = Math.min(left, metresRemaining);
    allocations.push({ id, metres });
    left -= metres;
  }
  return [allocations, left];
}

export function allocateYarn(needMetres, lots, targetColourwayLower = null) {
  if (needMetres <= 0) throw new EngineError('YARN_NEED_RANGE', 'Enter the metres the project needs.');
  const stocked = lots.filter((lot) => lot.metresRemaining > 0);
  if (!stocked.length) throw new EngineError('YARN_NO_STOCK', 'No lot has metres remaining.');
  const matching = targetColourwayLower ? stocked.filter((lot) => lot.colourwayLower === targetColourwayLower) : [];
  const colourwayMatched = matching.length > 0;
  const result = (code, allocations, shortage, dyeLotMixed) => ({ code, allocations, shortage, colourwayMatched, dyeLotMixed });

  const ranked = (colourwayMatched ? matching : stocked).toSorted((a, b) => byRemaining(a, b) || byLot(a, b) || compareText(a.id, b.id));
  if (ranked[0].metresRemaining >= needMetres) {
    return result('OK_SINGLE_LOT', [{ id: ranked[0].id, metres: needMetres }], 0, false);
  }

  const byKey = new Map();
  for (const lot of ranked) {
    const key = JSON.stringify([lot.colourwayLower, lot.dyeLot]);
    byKey.set(key, [...(byKey.get(key) ?? []), lot]);
  }
  const groups = [...byKey.values()];
  const best = groups.toSorted((a, b) => totalOf(b) - totalOf(a) || byLot(a[0], b[0]))[0];
  if (totalOf(best) >= needMetres) {
    const ordered = best.toSorted((a, b) => byRemaining(a, b) || compareText(a.id, b.id));
    return result('OK_SAME_DYE_LOT', drawFrom(ordered, needMetres)[0], 0, false);
  }

  const [allocations, shortage] = drawFrom(ranked, needMetres);
  const pairs = new Set(ranked.slice(0, allocations.length).map((lot) => JSON.stringify([lot.colourwayLower, lot.dyeLot])));
  return result(shortage > 0 ? 'SHORT' : 'OK_MIXED_DYE_LOTS', allocations, shortage, pairs.size > 1);
}
