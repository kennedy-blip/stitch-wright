import { statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, findTypeScript, listFiles } from './check-typescript.mjs';

const LANGUAGES = {
  svelte: { target: 46, test: /\.svelte$/ },
  js: { target: 28, test: /\.m?js$/ },
  python: { target: 13, test: /\.py$/ },
  kotlin: { target: 7, test: /\.kt$/ },
  glsl: { target: 3, test: /\.(glsl|vert|frag)$/ },
  css: { target: 3, test: /\.css$/ }
};
const TOLERANCE = 8;
// The shares describe shipped code: tests, scripts and root config files do not count. The language bans below cover every file.
const IGNORED = /^(\.github|docs|fixtures|scripts|tests|e2e)\/|^(engine-py|relay-py)\/tests\/|^[^/]+\.js$|\.(json|md|yml|html)$/;
const FORBIDDEN = /\.(ts|tsx|mts|cts|rs|go|java|swift|rb|php|dart|c|h|cc|cpp|cs|scala|clj|ex|exs|lua|pl|r|jl|zig|sol)$/i;

export function auditSources(root = ROOT) {
  const files = listFiles(root);
  const counted = files.filter((path) => !IGNORED.test(path));
  const bytes = Object.fromEntries(Object.entries(LANGUAGES).map(([name, { test }]) =>
    [name, counted.filter((path) => test.test(path)).reduce((sum, path) => sum + statSync(join(root, path)).size, 0)]));
  const totalBytes = Object.values(bytes).reduce((a, b) => a + b, 0);
  const languages = Object.fromEntries(Object.entries(LANGUAGES).map(([name, { target }]) => {
    const percent = totalBytes ? Math.round((bytes[name] * 10000) / totalBytes) / 100 : 0;
    return [name, { bytes: bytes[name], percent, target, withinTolerance: Math.abs(percent - target) <= TOLERANCE }];
  }));
  const typescriptArtifacts = findTypeScript(root, files);
  const forbiddenFiles = files.filter((path) => FORBIDDEN.test(path));
  const passed = totalBytes > 0 && !typescriptArtifacts.length && !forbiddenFiles.length
    && Object.values(languages).every((entry) => entry.withinTolerance);
  return { tolerance: TOLERANCE, totalBytes, languages, typescriptArtifacts, forbiddenFiles, passed };
}

export function writeAudit(root = ROOT) {
  const report = auditSources(root);
  writeFileSync(join(root, 'source-audit.json'), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const report = writeAudit();
  for (const [name, { bytes, percent, target }] of Object.entries(report.languages)) {
    console.log(`${name.padEnd(8)}${String(bytes).padStart(8)} B  ${percent.toFixed(2).padStart(6)}%  target ${target}%`);
  }
  for (const path of [...report.typescriptArtifacts, ...report.forbiddenFiles]) console.error(`Forbidden file: ${path}`);
  console.log(report.passed ? 'Source audit passed' : 'Source audit FAILED');
  process.exit(report.passed ? 0 : 1);
}
