import { strFromU8, unzipSync } from 'fflate';
import { sha256Hex } from '../apk/checksum.js';
import { freshSeed } from '../db/queue.js';
import { trimResource, trimRevisions } from '../db/revisions.js';
import { LIMITS, NORMALISE, STORES, STORE_NAMES, fail } from '../db/schema.js';
import { ITERATIONS, decryptBytes, deriveKey, fromBase64 } from '../sync/crypto.js';
import { DATA_FILES, MAX_TOTAL_BYTES, checkManifest, createEntryGuard, portableKey } from './manifest.js';

export const isEncrypted = (bytes) => bytes[0] === 0x7b;

const parse = (bytes, label) => {
  try {
    return JSON.parse(strFromU8(bytes));
  } catch {
    return fail('BACKUP_JSON', `${label} is not valid JSON.`);
  }
};

async function decryptBackup(bytes, passphrase) {
  const split = bytes.indexOf(10);
  const header = parse(bytes.subarray(0, Math.max(0, split)), 'The backup header');
  if (header.format !== 'stitch-wright-backup' || header.version !== 1 || header.iterations !== ITERATIONS) {
    fail('BACKUP_MANIFEST', 'This encrypted file is not a STITCH-WRIGHT backup.');
  }
  if (!passphrase) fail('BACKUP_PASSPHRASE', 'Enter the backup passphrase.');
  try {
    const key = await deriveKey(passphrase, fromBase64(header.saltB64));
    return await decryptBytes(key, fromBase64(header.ivB64), fromBase64(strFromU8(bytes.subarray(split + 1))));
  } catch {
    return fail('BACKUP_PASSPHRASE', 'The passphrase is wrong or the file is damaged.');
  }
}

function readRecords(name, bytes) {
  const records = parse(bytes, DATA_FILES[name]);
  if (!Array.isArray(records)) fail('BACKUP_JSON', `${DATA_FILES[name]} must hold a list.`);
  if (records.length > LIMITS[name]) fail('STORE_LIMIT', `${DATA_FILES[name]} holds more than ${LIMITS[name]} records.`);
  const clean = records.map((record) => NORMALISE[name](record ?? {}));
  const { keyPath } = STORES[name];
  if (new Set(clean.map((record) => record[keyPath])).size !== clean.length) fail('BACKUP_DUPLICATE', `${DATA_FILES[name]} lists a record twice.`);
  if (name === 'vaultState' && !clean.every(({ key }) => portableKey(key))) fail('BACKUP_UNEXPECTED', 'The backup holds sync secrets or queue entries.');
  return clean;
}

export async function readBackup(input, passphrase = '') {
  if (input.length > MAX_TOTAL_BYTES * 1.5) fail('BACKUP_TOTAL_SIZE', 'The file is too large to be a valid backup.');
  const bytes = isEncrypted(input) ? await decryptBackup(input, passphrase) : input;
  let entries;
  try {
    entries = unzipSync(bytes, { filter: createEntryGuard() });
  } catch (error) {
    if (error.code?.startsWith?.('BACKUP')) throw error;
    fail('BACKUP_ARCHIVE', 'The file is not a readable ZIP archive.');
  }
  if (!entries['manifest.json']) fail('BACKUP_MANIFEST', 'The archive has no manifest.json.');
  const manifest = parse(entries['manifest.json'], 'manifest.json');
  checkManifest(manifest, Object.keys(entries));
  const files = await Promise.all(manifest.files.map(async ({ path, sha256, bytes: size }) =>
    ({ path, bytes: entries[path].length, verified: entries[path].length === size && (await sha256Hex(entries[path])) === sha256 })));
  const verified = files.every((file) => file.verified);
  return {
    manifest,
    files,
    verified,
    entryCount: Object.keys(entries).length,
    totalBytes: Object.values(entries).reduce((sum, data) => sum + data.length, 0),
    stores: verified ? Object.fromEntries(STORE_NAMES.map((name) => [name, readRecords(name, entries[DATA_FILES[name]])])) : null
  };
}

export async function applyBackup(vault, backup, mode, { signal } = {}) {
  if (!backup.verified) fail('BACKUP_HASH', 'A file in this backup does not match its checksum, so nothing was imported.');
  const checkpoint = () => { if (signal?.aborted) fail('BACKUP_CANCELLED', 'Import cancelled. Nothing changed.'); };
  const outcome = { added: 0, updated: 0, kept: 0 };
  await vault.run(STORE_NAMES, 'readwrite', async (tx) => {
    const syncing = (await tx.get('vaultState', 'sync:config'))?.value.enabled && mode === 'merge';
    if (mode === 'replace') {
      for (const name of STORE_NAMES) {
        if (name !== 'vaultState') await tx.clear(name);
      }
      for (const key of (await tx.prefixKeys('vaultState', '')).filter((name) => name !== 'vault:meta')) await tx.delete('vaultState', key);
    }
    for (const name of STORE_NAMES) {
      for (const record of backup.stores[name]) {
        checkpoint();
        const local = await tx.get(name, record[STORES[name].keyPath]);
        if (local && !(record.rev > local.rev)) {
          outcome.kept += 1;
          continue;
        }
        outcome[local ? 'updated' : 'added'] += 1;
        const value = record.key === 'sync:config' ? { ...record.value, enabled: false } : record.value;
        await tx.put(name, name === 'vaultState' ? { ...record, value } : record);
      }
      if (name !== 'revisions' && (await tx.count(name)) > LIMITS[name]) fail('STORE_LIMIT', `Merging would exceed the limit of ${LIMITS[name]} ${name} records.`);
    }
    const owners = new Map(backup.stores.revisions.map(({ resource, resourceId }) => [resourceId, resource]));
    for (const [resourceId, resource] of owners) await trimResource(tx, resource, resourceId, LIMITS.revisionsPerResource);
    await trimRevisions(tx);
    if (syncing) {
      const config = await tx.get('vaultState', 'sync:config');
      await tx.put('vaultState', { ...config, value: { ...config.value, seed: freshSeed() } });
    }
    checkpoint();
  });
  return outcome;
}
