import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { beforeEach, expect, test } from 'vitest';
import { buildBackup, collectVault, encryptBackup } from '../src/backup/export.js';
import { applyBackup, isEncrypted, readBackup } from '../src/backup/import.js';
import { MAX_ENTRY_BYTES, createEntryGuard } from '../src/backup/manifest.js';
import { blankChart, listCharts, saveChart } from '../src/db/charts.js';
import { openMemory } from '../src/db/open.js';
import { blankPattern, listPatterns, savePattern } from '../src/db/patterns.js';
import { putState, readState } from '../src/db/state.js';

const TOKEN = 'token-that-must-never-leave-this-device';
let vault;
let pattern;
let zip;

beforeEach(async () => {
  vault = openMemory();
  pattern = await savePattern(vault, blankPattern({ name: 'Moss Cowl', gauge: { sts100: 1800, rows100: 2600 }, startStitches: 120 }));
  await saveChart(vault, blankChart({ name: 'Moss', columns: 4, rowCount: 2, startStitches: 4, patternId: pattern.id }));
  await vault.run(['vaultState'], 'readwrite', async (tx) => {
    await putState(tx, 'pref:zoom', 120);
    await putState(tx, 'sync:config', { enabled: true, workspaceId: 'w' });
    await putState(tx, 'sync:token', TOKEN);
    await putState(tx, 'queue:one', { note: TOKEN });
  });
  zip = await buildBackup(await collectVault(vault), '2026-01-02T03:04:05.000Z');
});

const repack = (change) => {
  const entries = unzipSync(zip.bytes);
  change(entries);
  return zipSync(entries);
};

test('a backup restores into an empty vault, with sync off and no secrets', async () => {
  expect(zip.manifest).toMatchObject({ exportedAt: '2026-01-02T03:04:05.000Z', counts: { patterns: 1, charts: 1, yarn: 0, revisions: 2 } });
  expect(Object.values(unzipSync(zip.bytes)).map(strFromU8).join()).not.toContain(TOKEN);
  const target = openMemory();
  expect(await applyBackup(target, await readBackup(zip.bytes), 'replace')).toMatchObject({ updated: 0, kept: 0 });
  expect(await listPatterns(target)).toEqual(await listPatterns(vault));
  expect(await listCharts(target)).toEqual(await listCharts(vault));
  expect([await readState(target, 'pref:zoom'), (await readState(target, 'sync:config')).enabled]).toEqual([120, false]);
});

test('the same vault gives the same bytes, dated 1980', async () => {
  const again = await buildBackup(await collectVault(vault), '2026-01-02T03:04:05.000Z');
  expect(again.bytes).toEqual(zip.bytes);
  expect([...zip.bytes.slice(10, 14)]).toEqual([0, 0, 33, 0]);
});

test('merge takes a newer revision and keeps the local copy on a tie', async () => {
  const backup = await readBackup(zip.bytes);
  await savePattern(vault, { ...pattern, name: 'Edited here' });
  await applyBackup(vault, backup, 'merge');
  expect((await listPatterns(vault))[0].name).toBe('Edited here');
  const behind = openMemory();
  await behind.run(['patterns'], 'readwrite', (tx) => tx.put('patterns', { ...pattern, name: 'Same revision' }));
  await applyBackup(behind, backup, 'merge');
  expect((await listPatterns(behind))[0].name).toBe('Same revision');
  const newer = await readBackup((await buildBackup(await collectVault(vault))).bytes);
  expect((await applyBackup(behind, newer, 'merge')).updated).toBe(1);
  expect((await listPatterns(behind))[0]).toMatchObject({ name: 'Edited here', rev: 2 });
});

test('a cancelled restore changes nothing', async () => {
  const signal = AbortSignal.abort();
  await expect(applyBackup(vault, await readBackup(zip.bytes), 'replace', { signal })).rejects.toMatchObject({ code: 'BACKUP_CANCELLED' });
  expect(await listPatterns(vault)).toEqual([pattern]);
});

test('a changed file is reported and cannot be applied', async () => {
  const backup = await readBackup(repack((entries) => { entries['data/yarn.json'] = strToU8('[ ]\n'); }));
  expect(backup.files.filter(({ verified }) => !verified).map(({ path }) => path)).toEqual(['data/yarn.json']);
  await expect(applyBackup(vault, backup, 'merge')).rejects.toMatchObject({ code: 'BACKUP_HASH' });
});

test.each([
  ['an extra file', (entries) => { entries['data/extra.json'] = strToU8('[]'); }, 'BACKUP_UNEXPECTED'],
  ['a path outside the folder', (entries) => { entries['../evil.json'] = strToU8('[]'); }, 'BACKUP_PATH'],
  ['a missing file', (entries) => { delete entries['data/yarn.json']; }, 'BACKUP_MANIFEST'],
  ['no manifest', (entries) => { delete entries['manifest.json']; }, 'BACKUP_MANIFEST']
])('refuses %s', async (_, change, code) => {
  await expect(readBackup(repack(change))).rejects.toMatchObject({ code });
});

test('refuses oversized entries, and files that are not archives', async () => {
  expect(() => createEntryGuard()({ name: 'data/yarn.json', originalSize: MAX_ENTRY_BYTES + 1 })).toThrow(/larger than 10 MiB/);
  await expect(readBackup(strToU8('plain text'))).rejects.toMatchObject({ code: 'BACKUP_ARCHIVE' });
});

test('an encrypted backup needs its passphrase', async () => {
  const sealed = await encryptBackup(zip.bytes, 'fair isle');
  expect([isEncrypted(sealed), isEncrypted(zip.bytes)]).toEqual([true, false]);
  expect(strFromU8(sealed)).not.toContain('fair isle');
  await expect(readBackup(sealed, 'wrong')).rejects.toMatchObject({ code: 'BACKUP_PASSPHRASE' });
  expect((await readBackup(sealed, 'fair isle')).verified).toBe(true);
});
