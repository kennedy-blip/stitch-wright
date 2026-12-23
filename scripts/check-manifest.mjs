import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, listFiles } from './check-typescript.mjs';

const problems = [];
const read = (path) => (existsSync(join(ROOT, path)) ? readFileSync(join(ROOT, path), 'utf8') : (problems.push(`${path} is missing.`), ''));

// Android: every source set may ask only for what is listed here.
const ALLOWED = { main: [], sync: ['android.permission.INTERNET'] };
const manifests = listFiles().filter((path) => /^android\/app\/src\/[^/]+\/AndroidManifest\.xml$/.test(path));
for (const path of manifests) {
  const set = path.split('/')[3];
  const tags = read(path).replace(/<!--[\s\S]*?-->/g, '').match(/<(uses-permission|permission)\b[^>]*>/g) ?? [];
  const asked = tags.filter((tag) => !tag.includes('tools:node="remove"')).map((tag) => /android:name="([^"]+)"/.exec(tag)?.[1]);
  if (asked.join() !== (ALLOWED[set] ?? []).join()) problems.push(`${path} asks for ${asked.join(', ') || 'nothing'}; expected ${ALLOWED[set]?.join(', ') || 'nothing'}.`);
}
for (const set of Object.keys(ALLOWED)) read(`android/app/src/${set}/AndroidManifest.xml`);

// Web app manifest: the fields an install needs, with icons that exist.
const web = JSON.parse(read('public/manifest.webmanifest') || '{}');
for (const field of ['name', 'short_name', 'start_url', 'display', 'background_color', 'theme_color']) {
  if (!web[field]) problems.push(`manifest.webmanifest has no ${field}.`);
}
if (!web.icons?.some(({ purpose }) => purpose?.includes('maskable'))) problems.push('manifest.webmanifest has no maskable icon.');
for (const { src } of web.icons ?? []) read(join('public', src));

for (const problem of problems) console.error(problem);
console.log(problems.length ? 'Manifest check FAILED' : 'Manifest check passed: offline asks for nothing, sync asks for INTERNET only');
process.exit(problems.length ? 1 : 0);
