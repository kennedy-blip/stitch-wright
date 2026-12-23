import { IDBFactory } from 'fake-indexeddb';
import { expect, test } from 'vitest';
import { listCharts } from '../src/db/charts.js';
import { openVault } from '../src/db/open.js';
import { getPattern, savePattern } from '../src/db/patterns.js';
import { DB_NAME, STORES, newId } from '../src/db/schema.js';

const old = (over) => ({
  id: newId(), kind: 'pattern', name: 'Old Sock', garment: 'sock', sizeName: 'M', gauge: { sts100: 3000, rows100: 4200 }, startStitches: 64,
  bodyMm: 220, easeMm: -20, shaping: [], swatch: null, notes: '', tags: [], rev: 3, createdAt: 10, updatedAt: 20, ...over
});

const createV1 = (factory, records) => new Promise((resolve, reject) => {
  const request = factory.open(DB_NAME, 1);
  request.onerror = () => reject(request.error);
  request.onupgradeneeded = () => {
    for (const name of ['patterns', 'yarn', 'revisions', 'vaultState']) {
      const store = request.result.createObjectStore(name, { keyPath: STORES[name].keyPath });
      for (const [index, path] of Object.entries(STORES[name].indexes)) {
        if (index !== 'by_name') store.createIndex(index, path);
      }
    }
    for (const record of records) request.transaction.objectStore('patterns').put(record);
  };
  request.onsuccess = () => { request.result.close(); resolve(); };
});

test('version 1 patterns gain a measurement list and stay editable', async () => {
  const factory = new IDBFactory();
  const [sock, plain] = [old(), old({ name: 'No size', bodyMm: undefined, easeMm: undefined })];
  await createV1(factory, [sock, plain]);
  const vault = await openVault({ factory });
  const moved = await getPattern(vault, sock.id);
  expect(moved).not.toHaveProperty('bodyMm');
  expect(moved).toMatchObject({ nameLower: 'old sock', rev: 3, repeat: null, startStitches: 64 });
  expect(moved.measurements).toEqual([expect.objectContaining({ key: 'main', bodyMm: 220, easeMm: -20, axis: 'stitch' })]);
  expect((await getPattern(vault, plain.id)).measurements[0].bodyMm).toBe(0);
  expect(await listCharts(vault)).toEqual([]);
  expect((await savePattern(vault, moved)).rev).toBe(4);
  const byName = await vault.run(['patterns'], 'readonly', (tx) => tx.keys('patterns', 'by_name', 'no size'));
  expect(byName).toEqual([plain.id]);
});

test('opening again changes nothing', async () => {
  const factory = new IDBFactory();
  const sock = old();
  await createV1(factory, [sock]);
  const first = await openVault({ factory });
  const before = await getPattern(first, sock.id);
  first.close();
  expect(await getPattern(await openVault({ factory }), sock.id)).toEqual(before);
});
