import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(import.meta.dirname, '..');

const SKIP = new Set([
  'node_modules', '.git', 'dist', 'coverage', 'test-results', 'playwright-report', 'hub', 'artifacts',
  '__pycache__', '.gradle', '.idea', '.vercel', '.vite', 'capacitor-cordova-android-plugins'
]);
const SKIP_PATHS = new Set(['android/build', 'android/app/build', 'android/app/src/main/assets']);

export function listFiles(root = ROOT, dir = root) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    const path = relative(root, full).split(sep).join('/');
    if (entry.isDirectory()) return SKIP.has(entry.name) || SKIP_PATHS.has(path) ? [] : listFiles(root, full);
    return [path];
  }).sort();
}

const TS_FILE = /(\.(ts|tsx|mts|cts)|(^|\/)tsconfig[^/]*\.json)$/i;
const TS_LANG = /lang\s*=\s*(["'])ts\1/;

export function findTypeScript(root = ROOT, files = listFiles(root)) {
  return files.filter((path) =>
    TS_FILE.test(path) || (/\.(svelte|html)$/.test(path) && TS_LANG.test(readFileSync(join(root, path), 'utf8'))));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const found = findTypeScript();
  if (found.length) {
    console.error(`TypeScript is not allowed in this repository:\n${found.join('\n')}`);
    process.exit(1);
  }
  console.log('TypeScript artifacts: 0');
}
