import { fail } from '../db/schema.js';

export const SCHEMA_VERSION = 2;
export const MAX_ENTRY_BYTES = 10 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 25 * 1024 * 1024;

export const DATA_FILES = {
  patterns: 'data/patterns.json',
  charts: 'data/charts.json',
  yarn: 'data/yarn.json',
  revisions: 'data/revisions.json',
  vaultState: 'data/vault-state.json'
};
const EXPECTED = new Set(['manifest.json', ...Object.values(DATA_FILES)]);

export const portableKey = (key) => !/^(queue|draft):/.test(key) && key !== 'sync:token' && key !== 'vault:meta';

export function createEntryGuard() {
  const seen = new Set();
  let total = 0;
  return ({ name, originalSize }) => {
    if (name.includes('\0') || name.includes('\\')) fail('BACKUP_PATH', 'The archive has a file name with a forbidden character.');
    if (/^([/~]|[a-z]:)/i.test(name) || name.split('/').includes('..')) fail('BACKUP_PATH', 'The archive has a file path that leaves the backup folder.');
    if (seen.has(name)) fail('BACKUP_DUPLICATE', `The archive lists ${name} twice.`);
    if (!EXPECTED.has(name)) fail('BACKUP_UNEXPECTED', `The archive has an unexpected file: ${name.slice(0, 60)}.`);
    seen.add(name);
    total += originalSize;
    if (originalSize > MAX_ENTRY_BYTES) fail('BACKUP_ENTRY_SIZE', `${name} is larger than 10 MiB.`);
    if (total > MAX_TOTAL_BYTES) fail('BACKUP_TOTAL_SIZE', 'The archive expands to more than 25 MiB.');
    return true;
  };
}

export function checkManifest(manifest, names) {
  if (manifest?.app !== 'stitch-wright') fail('BACKUP_MANIFEST', 'This is not a STITCH-WRIGHT backup.');
  if (manifest.schemaVersion !== SCHEMA_VERSION) fail('BACKUP_VERSION', `This backup uses schema ${manifest.schemaVersion}; this app reads schema 2.`);
  const listed = (Array.isArray(manifest.files) ? manifest.files : []).map(({ path }) => path).sort();
  const present = names.filter((name) => name !== 'manifest.json').sort();
  if (listed.length !== Object.keys(DATA_FILES).length || listed.join() !== present.join()) {
    fail('BACKUP_MANIFEST', 'The backup manifest does not match the files in the archive.');
  }
}
