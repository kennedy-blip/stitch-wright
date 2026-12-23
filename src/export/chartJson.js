import { NORMALISE, fail, newId } from '../db/schema.js';

const FIELDS = ['name', 'firstRowSide', 'startStitches', 'rows', 'repeatCols', 'notes'];

const sorted = (value) => {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]));
  return value;
};

export function exportChartJson(chart) {
  const body = { app: 'stitch-wright', format: 'chart', schemaVersion: 2, ...Object.fromEntries(FIELDS.map((key) => [key, chart[key] ?? null])) };
  const json = JSON.stringify(sorted(body), null, 2).replace(/[\u007f-\uffff]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return `${json}\n`;
}

export function importChartJson(text) {
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    fail('CHART_FILE', 'The file is not valid JSON.');
  }
  if (body?.app !== 'stitch-wright' || body.format !== 'chart' || body.schemaVersion !== 2) fail('CHART_FILE', 'The file is not a STITCH-WRIGHT chart.');
  const checked = NORMALISE.charts({ ...body, id: newId(), patternId: null, rev: 1, createdAt: 0, updatedAt: 0 });
  return { patternId: null, ...Object.fromEntries(FIELDS.map((key) => [key, checked[key]])) };
}
