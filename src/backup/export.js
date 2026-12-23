import { strToU8, zipSync } from 'fflate';
import { sha256Hex } from '../apk/checksum.js';
import { STORE_NAMES, fail } from '../db/schema.js';
import { ITERATIONS, deriveKey, encryptBytes, randomBytes, toBase64 } from '../sync/crypto.js';
import { DATA_FILES, MAX_ENTRY_BYTES, MAX_TOTAL_BYTES, SCHEMA_VERSION, portableKey } from './manifest.js';

const FIXED_TIME = new Date(1980, 0, 1);

export const collectVault = (vault) => vault.run(STORE_NAMES, 'readonly', async (tx) => {
  const stores = {};
  for (const name of STORE_NAMES) stores[name] = await tx.all(name);
  stores.vaultState = stores.vaultState.filter(({ key }) => portableKey(key));
  return stores;
});

const encode = (records) => strToU8(`${JSON.stringify(records)}\n`);

function fitRevisions(revisions, room) {
  const newest = revisions.toSorted((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? -1 : 1));
  let used = 3;
  const kept = new Set();
  for (const revision of newest) {
    used += strToU8(JSON.stringify(revision)).length + 1;
    if (used > room) break;
    kept.add(revision.id);
  }
  return revisions.filter(({ id }) => kept.has(id));
}

export async function buildBackup(stores, exportedAt = new Date().toISOString()) {
  const files = Object.fromEntries(['patterns', 'charts', 'yarn', 'vaultState'].map((name) => [name, encode(stores[name])]));
  const core = Object.values(files).reduce((sum, bytes) => sum + bytes.length, 0);
  const tooBig = Object.keys(files).find((name) => files[name].length > MAX_ENTRY_BYTES);
  if (tooBig || core > MAX_TOTAL_BYTES - 65536) {
    fail('BACKUP_TOO_LARGE', `The ${tooBig ?? 'vault'} data is over the restore limit (10 MiB per file, 25 MiB in total). Export charts as JSON and delete some first.`);
  }
  const revisions = fitRevisions(stores.revisions, Math.min(MAX_ENTRY_BYTES, MAX_TOTAL_BYTES - 65536 - core));
  files.revisions = encode(revisions);
  const listed = await Promise.all(STORE_NAMES.map(async (name) =>
    ({ path: DATA_FILES[name], sha256: await sha256Hex(files[name]), bytes: files[name].length })));
  const manifest = {
    app: 'stitch-wright',
    schemaVersion: SCHEMA_VERSION,
    exportedAt,
    counts: Object.fromEntries(STORE_NAMES.map((name) => [name, name === 'revisions' ? revisions.length : stores[name].length])),
    files: listed
  };
  const entries = { 'manifest.json': strToU8(`${JSON.stringify(manifest, null, 2)}\n`) };
  for (const name of STORE_NAMES) entries[DATA_FILES[name]] = files[name];
  const zipped = zipSync(Object.fromEntries(Object.entries(entries).map(([path, bytes]) => [path, [bytes, { mtime: FIXED_TIME, level: 6 }]])));
  return { bytes: zipped, manifest, droppedRevisions: stores.revisions.length - revisions.length };
}

export async function encryptBackup(zipBytes, passphrase) {
  const salt = randomBytes(16);
  const { iv, data } = await encryptBytes(await deriveKey(passphrase, salt), zipBytes);
  const header = {
    format: 'stitch-wright-backup', version: 1, encrypted: true, saltB64: toBase64(salt), ivB64: toBase64(iv), iterations: ITERATIONS
  };
  return strToU8(`${JSON.stringify(header)}\n${toBase64(data)}`);
}
