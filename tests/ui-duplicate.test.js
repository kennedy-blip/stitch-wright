import 'fake-indexeddb/auto';
import { beforeEach, expect, test, vi } from 'vitest';

let native = true;
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => native, isPluginAvailable: () => native },
  registerPlugin: () => ({ addListener() {} })
}));

async function openApp() {
  vi.resetModules();
  document.body.innerHTML = '';
  const { mount } = await import('svelte');
  const { get } = await import('svelte/store');
  const store = await import('../src/state/store.js');
  mount((await import('../src/App.svelte')).default, { target: document.body });
  await vi.waitFor(() => expect(get(store.sync)).toBeTruthy());
  await new Promise((resolve) => setTimeout(resolve, 60));
  const value = (name) => get(store[name]);
  return { ...store, value };
}

beforeEach(async () => {
  native = true;
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  const app = await openApp();
  await app.value('vault').destroy();
});

test('the pattern list duplicates a saved pattern', async () => {
  const app = await openApp();
  await app.startPattern({ name: 'Fern Hat', gauge: { sts100: 2200, rows100: 3000 }, startStitches: 96 });
  await app.commit('pattern');
  await app.openRecord('pattern', null);

  const button = document.querySelector('[data-pattern-list] button[aria-label="Duplicate Fern Hat"]');
  expect(button).toBeTruthy();
  button.click();

  await vi.waitFor(() => expect(app.value('pattern')).toMatchObject({ name: 'Fern Hat (copy)' }));
  expect(app.value('patterns').map(({ name }) => name).sort()).toEqual(['Fern Hat', 'Fern Hat (copy)']);
});
