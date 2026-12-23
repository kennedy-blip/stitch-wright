import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as engine from '../src/engine/index.js';
import { qrSvg } from '../src/qr/qr-svg.js';
import { ROOT, listFiles } from './check-typescript.mjs';

export const VECTOR_FILES = ['gauge', 'shaping', 'chart', 'written', 'yarn'];
const REPORT = join(ROOT, 'parity-report.json');

export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

const readCases = (file) => JSON.parse(readFileSync(join(ROOT, 'fixtures', file), 'utf8')).cases;

export const loadCases = (name) => readCases(`${name}-vectors.json`);

const callEngine = ({ call, args }) => engine[call](...args.map((arg) => (arg?.call ? callEngine(arg) : arg)));

export function runCase({ input }) {
  try {
    return callEngine(input);
  } catch (error) {
    if (error instanceof engine.EngineError) return { error: error.code };
    throw error;
  }
}

export function loadQrCases() {
  return readCases('qr-golden.json').map((entry) => ({
    ...entry,
    actual: createHash('sha256').update(qrSvg(entry.input.text)).digest('hex')
  }));
}

const lineFor = (file, id, output) => canonical({ file, id, output });

function tally(pairs) {
  const failures = pairs.filter(([, expected, actual]) => expected !== actual);
  for (const [id, expected, actual] of failures.slice(0, 5)) {
    console.error(`Mismatch ${id}\n  expected ${expected}\n  actual   ${actual}`);
  }
  return { cases: pairs.length, passed: pairs.length - failures.length, failed: failures.length };
}

export function runParity({ withPython = false } = {}) {
  const cases = VECTOR_FILES.flatMap((file) => loadCases(file).map((entry) => ({
    key: `${file}/${entry.id}`,
    expected: lineFor(file, entry.id, entry.expected),
    actual: lineFor(file, entry.id, runCase(entry))
  })));
  const qr = loadQrCases().map((entry) => [`qr/${entry.id}`, entry.expected.sha256, entry.actual]);
  const js = tally([...cases.map(({ key, expected, actual }) => [key, expected, actual]), ...qr]);
  let pythonCases = null;
  if (withPython) {
    let lines = null;
    try {
      const output = execFileSync('python3', [join(ROOT, 'engine-py/run_fixtures.py')], { encoding: 'utf8', maxBuffer: 1 << 28 });
      lines = output.trimEnd().split('\n');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      console.error('python3 is not available; Python parity was not run.');
    }
    if (lines) {
      const count = Math.max(lines.length, cases.length);
      pythonCases = tally(Array.from({ length: count }, (_, i) => {
        const wanted = cases[i];
        const agrees = wanted && wanted.expected === wanted.actual ? wanted.expected : `js:${wanted?.actual}`;
        return [`python ${wanted?.key ?? i}`, agrees, lines[i]];
      }));
    }
  }
  return {
    generatedAt: new Date().toISOString(),
    python: pythonCases ? 'ran' : 'not_run',
    js,
    pythonCases,
    vectorsTotal: js.cases,
    allMatched: js.failed === 0 && (pythonCases?.failed ?? 0) === 0
  };
}

export function writeParity(options) {
  const report = runParity(options);
  writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

export function readFreshReport(name, sources) {
  const path = join(ROOT, name);
  if (!existsSync(path)) return null;
  const newest = Math.max(...listFiles().filter((file) => sources.test(file)).map((file) => statSync(join(ROOT, file)).mtimeMs));
  return statSync(path).mtimeMs >= newest ? JSON.parse(readFileSync(path, 'utf8')) : null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const wanted = process.argv.includes('--with-python');
  const report = writeParity({ withPython: wanted });
  console.log(`JavaScript ${report.js.passed}/${report.js.cases}`);
  console.log(report.pythonCases ? `Python ${report.pythonCases.passed}/${report.pythonCases.cases}` : 'Python not_run');
  process.exit(report.allMatched && (!wanted || report.python === 'ran') ? 0 : 1);
}
