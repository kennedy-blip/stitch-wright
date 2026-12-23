import 'fake-indexeddb/auto';
import { unzipSync } from 'fflate';
import { beforeEach, expect, test, vi } from 'vitest';

let native = true;
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => native, isPluginAvailable: () => native },
  registerPlugin: () => ({ addListener() {} })
}));

// Android opens the page again in the same way: every module starts afresh and only the database is left.
async function openApp() {
  vi.resetModules();
  document.body.innerHTML = '';
  const { mount } = await import('svelte');
  const { get } = await import('svelte/store');
  const store = await import('../src/state/store.js');
  const state = await import('../src/db/state.js');
  mount((await import('../src/App.svelte')).default, { target: document.body });
  await vi.waitFor(() => expect(get(store.sync)).toBeTruthy());
  await new Promise((resolve) => setTimeout(resolve, 60));
  const value = (name) => get(store[name]);
  const stored = (kind) => state.readState(value('vault'), `draft:${kind}`);
  return { ...store, value, stored, written: (kind) => vi.waitFor(async () => expect(await stored(kind)).toBeTruthy()) };
}

beforeEach(async () => {
  native = true;
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  const app = await openApp();
  await app.value('vault').destroy();
});

test('Android gets an unsaved pattern and chart back after the page is opened again', async () => {
  const { blankChart } = await import('../src/db/charts.js');
  let app = await openApp();
  await app.startPattern();
  app.edit('pattern', { name: '', notes: 'no name yet' }, 'Edit notes');
  await app.startChart(blankChart({ name: 'Cuff', columns: 6, rowCount: 4, startStitches: 6 }));
  app.edit('chart', { notes: 'half-written' }, 'Edit notes');
  await app.written('pattern');
  await app.written('chart');

  app = await openApp();
  expect(app.value('pattern')).toMatchObject({ name: '', notes: 'no name yet' });
  expect(app.value('chart')).toMatchObject({ name: 'Cuff', rev: 1, notes: 'half-written' });
  expect(app.value('dirty')).toEqual({ pattern: true, chart: true });
  expect(app.value('workspace')).toBe('chart');
});

test('a saved or discarded draft does not come back', async () => {
  let app = await openApp();
  await app.startPattern({ name: 'Pocket Hat', gauge: { sts100: 2200, rows100: 3000 }, startStitches: 96 });
  await app.written('pattern');
  await app.commit('pattern');
  expect(await app.stored('pattern')).toBeNull();
  await app.startPattern();
  await app.written('pattern');
  app.show('pattern', null);
  await vi.waitFor(async () => expect(await app.stored('pattern')).toBeNull());

  app = await openApp();
  expect(app.value('pattern')).toBeNull();
  expect(app.value('patterns').map(({ name }) => name)).toEqual(['Pocket Hat']);
});

test('a save that is refused leaves the kept draft alone', async () => {
  const app = await openApp();
  await app.startPattern({ notes: 'no name yet' });
  await app.written('pattern');
  await expect(app.commit('pattern')).rejects.toThrow();
  expect((await app.stored('pattern')).record.notes).toBe('no name yet');
});

test('a backup leaves drafts out, and a browser tab keeps none', async () => {
  const { buildBackup, collectVault } = await import('../src/backup/export.js');
  let app = await openApp();
  await app.startPattern({ notes: 'private draft' });
  await app.written('pattern');
  const { bytes } = await buildBackup(await collectVault(app.value('vault')));
  expect(new TextDecoder().decode(unzipSync(bytes)['data/vault-state.json'])).not.toContain('draft:');

  native = false;
  app = await openApp();
  expect(app.value('pattern')).toBeNull();
});
