import { EngineError } from '../engine/mathx.js';
import { validateChart } from '../engine/ledger.js';

export const DB_NAME = 'stitch-wright';
export const DB_VERSION = 2;

export const STORES = {
  patterns: { keyPath: 'id', indexes: { by_kind: 'kind', by_updatedAt: 'updatedAt', by_name: 'nameLower' } },
  charts: { keyPath: 'id', indexes: { by_patternId: 'patternId', by_updatedAt: 'updatedAt' } },
  yarn: { keyPath: 'id', indexes: { by_colourway: 'colourwayLower', by_updatedAt: 'updatedAt' } },
  revisions: { keyPath: 'id', indexes: { by_resource: ['resource', 'resourceId'], by_createdAt: 'createdAt' } },
  vaultState: { keyPath: 'key', indexes: {} }
};
export const STORE_NAMES = Object.keys(STORES);

export const LIMITS = {
  patterns: 2000,
  charts: 6000,
  yarn: 2000,
  revisions: 5000,
  vaultState: 5000,
  revisionsPerResource: 60,
  measurements: 24,
  shaping: 120
};

export const RESOURCE_OF = { patterns: 'pattern', charts: 'chart', yarn: 'yarn' };

export const fail = (code, message) => { throw new EngineError(code, message); };

export function newId() {
  if (globalThis.crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const id = (value, label) => (UUID.test(value) ? value : fail('FIELD_ID', `${label} is not a valid id.`));
const text = (value, max, label) =>
  (typeof value === 'string' && value.length <= max ? value : fail('FIELD_TEXT', `${label} must be text of at most ${max} characters.`));
const int = (value, lo, hi, label) =>
  (Number.isSafeInteger(value) && value >= lo && value <= hi ? value : fail('FIELD_RANGE', `${label} must be a whole number from ${lo} to ${hi}.`));
const oneOf = (value, options, label) => (options.includes(value) ? value : fail('FIELD_OPTION', `${label} must be ${options.join(' or ')}.`));
const list = (value, max, label, code = 'FIELD_LIST') =>
  (Array.isArray(value) && value.length <= max ? value : fail(code, `${label} can hold at most ${max} entries.`));

const repeat = (value, label) => (value == null ? null : {
  min: int(value.min, 0, 200, `${label} minimum`),
  multiple: int(value.multiple, 2, 60, `${label} multiple`)
});
const tags = (value) => list(value ?? [], 24, 'Tags').map((tag) => text(tag, 40, 'A tag'));
const stamps = (record) => ({
  rev: int(record.rev, 1, Number.MAX_SAFE_INTEGER, 'Revision number'),
  createdAt: int(record.createdAt, 0, Number.MAX_SAFE_INTEGER, 'Created time'),
  updatedAt: int(record.updatedAt, 0, Number.MAX_SAFE_INTEGER, 'Updated time')
});

const BLOCKING = new Set(['CHART_EMPTY', 'CHART_TOO_MANY_ROWS', 'CHART_TOO_MANY_COLS', 'CHART_TOO_LARGE', 'CHART_ROW_WIDTH_MISMATCH', 'CHART_UNKNOWN_SYMBOL']);

export const NORMALISE = {
  patterns: (p) => ({
    id: id(p.id, 'Pattern id'),
    kind: oneOf(p.kind, ['pattern', 'swatch'], 'Kind'),
    name: text(p.name, 120, 'Name').trim() || fail('NAME_REQUIRED', 'Enter a pattern name.'),
    nameLower: p.name.trim().toLowerCase(),
    garment: text(p.garment, 80, 'Garment'),
    sizeName: text(p.sizeName, 40, 'Size'),
    gauge: {
      sts100: int(p.gauge?.sts100, 100, 12000, 'Stitch gauge (hundredths per 10 cm)'),
      rows100: int(p.gauge?.rows100, 100, 12000, 'Row gauge (hundredths per 10 cm)')
    },
    startStitches: int(p.startStitches, 1, 2000, 'Start stitches'),
    repeat: repeat(p.repeat, 'Repeat'),
    measurements: list(p.measurements, LIMITS.measurements, 'Measurements', 'PATTERN_MEASUREMENT_LIMIT').map((m) => ({
      key: text(m.key, 60, 'Measurement key'),
      label: text(m.label, 80, 'Measurement label'),
      bodyMm: int(m.bodyMm, 0, 10000, 'Body measurement in mm'),
      easeMm: int(m.easeMm, -1200, 1200, 'Ease in mm'),
      axis: oneOf(m.axis, ['stitch', 'row'], 'Axis'),
      applyRepeat: Boolean(m.applyRepeat)
    })),
    shaping: list(p.shaping, LIMITS.shaping, 'Shaping lines', 'PATTERN_SHAPING_LIMIT').map((s) => ({
      id: id(s.id, 'Shaping line id'),
      label: text(s.label, 80, 'Shaping label'),
      kind: oneOf(s.kind, ['increase', 'decrease'], 'Shaping kind'),
      delta: int(s.delta, 0, 2000, 'Stitch change'),
      rows: int(s.rows, 0, 5000, 'Shaping rows'),
      perRowMax: int(s.perRowMax, 1, 4, 'Per-row cap'),
      edgeRows: int(s.edgeRows, 0, 12, 'Edge rows')
    })),
    swatch: p.swatch == null ? null : {
      stitches: int(p.swatch.stitches, 1, 2000, 'Swatch stitches'),
      spanMm: int(p.swatch.spanMm, 1, 5000, 'Stitch span in mm'),
      rows: int(p.swatch.rows, 1, 2000, 'Swatch rows'),
      rowSpanMm: int(p.swatch.rowSpanMm, 1, 5000, 'Row span in mm')
    },
    notes: text(p.notes, 20000, 'Notes'),
    tags: tags(p.tags),
    ...stamps(p)
  }),
  charts: (c) => {
    const rows = list(c.rows, Infinity, 'Rows').map((row) => list(row, Infinity, 'A row'));
    const problem = validateChart(rows).find(({ code }) => BLOCKING.has(code));
    if (problem) fail(problem.code, problem.message);
    return {
      id: id(c.id, 'Chart id'),
      patternId: c.patternId == null ? null : id(c.patternId, 'Linked pattern id'),
      name: text(c.name, 120, 'Name').trim() || fail('NAME_REQUIRED', 'Enter a chart name.'),
      firstRowSide: oneOf(c.firstRowSide, ['RS', 'WS'], 'First row side'),
      startStitches: int(c.startStitches, 0, 2000, 'Start stitches'),
      rows,
      repeatCols: repeat(c.repeatCols, 'Repeat markers'),
      notes: text(c.notes, 20000, 'Notes'),
      ...stamps(c)
    };
  },
  yarn: (y) => {
    const metresTotal = int(y.metresTotal, 0, 1000000, 'Total metres');
    if (!Number.isSafeInteger(y.metresUsed) || y.metresUsed < 0 || y.metresUsed > metresTotal) {
      fail('YARN_METRES_RANGE', `Metres used must be a whole number from 0 to ${metresTotal}.`);
    }
    return {
      id: id(y.id, 'Yarn id'),
      brand: text(y.brand, 80, 'Brand'),
      line: text(y.line, 80, 'Line'),
      colourway: text(y.colourway, 80, 'Colourway').trim() || fail('NAME_REQUIRED', 'Enter a colourway.'),
      colourwayLower: y.colourway.trim().toLowerCase(),
      dyeLot: text(y.dyeLot, 40, 'Dye lot').trim(),
      weightClass: text(y.weightClass, 40, 'Weight class'),
      grams: int(y.grams, 0, 1000000, 'Grams'),
      metresTotal,
      metresUsed: y.metresUsed,
      needleHint: text(y.needleHint, 40, 'Needle hint'),
      notes: text(y.notes, 20000, 'Notes'),
      tags: tags(y.tags),
      ...stamps(y)
    };
  },
  revisions: (r) => {
    const store = Object.keys(RESOURCE_OF).find((name) => RESOURCE_OF[name] === r.resource) ?? fail('FIELD_OPTION', 'Unknown revision resource.');
    const snapshot = NORMALISE[store](r.snapshot);
    return {
      id: id(r.id, 'Revision id'),
      resource: r.resource,
      resourceId: id(r.resourceId, 'Revision record id'),
      label: text(r.label, 120, 'Revision label'),
      snapshot,
      byteSize: byteSize(snapshot),
      createdAt: int(r.createdAt, 0, Number.MAX_SAFE_INTEGER, 'Created time')
    };
  },
  vaultState: (s) => ({
    key: /^(queue:|pref:|sync:cursor:)[\w:.-]{1,80}$|^(vault:meta|sync:config|sync:token)$/.test(s.key) ? s.key : fail('FIELD_KEY', 'Unknown settings key.'),
    value: s.value,
    updatedAt: int(s.updatedAt, 0, Number.MAX_SAFE_INTEGER, 'Updated time')
  })
};

export const byteSize = (value) => new TextEncoder().encode(JSON.stringify(value)).length;
