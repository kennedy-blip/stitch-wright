import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));

const files = readdirSync(DIST, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(DIST, join(entry.parentPath, entry.name)).split(sep).join('/'))
  .filter((path) => path !== 'sw.js')
  .sort();
if (!files.includes('index.html')) throw new Error('dist/index.html is missing. Run vite build first.');

const digest = createHash('sha256');
for (const path of files) digest.update(`${path}\0`).update(readFileSync(join(DIST, path)));
const version = digest.digest('hex').slice(0, 16);
const paths = files.map((path) => (path === 'index.html' ? '/' : `/${path}`));

const worker = `const CACHE = 'stitch-wright-${version}';
const PATHS = ${JSON.stringify(paths, null, 2)};

self.addEventListener('install', (event) => {
  const requests = PATHS.map((path) => new Request(path, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  const outdated = (name) => name.startsWith('stitch-wright-') && name !== CACHE;
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter(outdated).map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const path = request.mode === 'navigate' ? '/' : url.pathname;
  if (!PATHS.includes(path)) return;
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(path)).then((hit) => hit || fetch(request)));
});
`;

writeFileSync(join(DIST, 'sw.js'), worker);
console.log(`dist/sw.js caches ${paths.length} files, version ${version}`);
