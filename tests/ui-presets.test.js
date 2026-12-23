import 'fake-indexeddb/auto';
import { render, screen, waitFor } from '@testing-library/svelte';
import { get } from 'svelte/store';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import App from '../src/App.svelte';
import { blankChart } from '../src/db/charts.js';
import { blankMeasurement } from '../src/db/patterns.js';
import { openMemory } from '../src/db/open.js';
import { readPrefs, writeState } from '../src/db/state.js';
import { loadPrefs, prefs, setPref } from '../src/state/prefs.js';
import { can } from '../src/state/role.js';
import { startChart, startPattern, vault } from '../src/state/store.js';

const query = (selector) => document.querySelector(selector);

beforeAll(async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  render(App);
  await waitFor(() => expect(get(vault)).toBeTruthy());
  await startChart(blankChart({ name: 'Cuff', columns: 6, rowCount: 4, startStitches: 6 }));
  await waitFor(() => expect(query('[data-chart-grid]')).toBeTruthy());
});

describe.each([
  ['guided', { steps: true, side: true, ledger: 'Show the numbers' }],
  ['professional', { steps: false, side: true, ledger: null }],
  ['chartFocus', { steps: false, side: false, ledger: null }]
])('%s', (preset, { steps, side, ledger }) => {
  test('shapes the chart studio', async () => {
    setPref('role', 'pro');
    setPref('preset', preset);
    await waitFor(() => expect(query('.app').dataset.preset).toBe(preset));
    expect(Boolean(query('[data-panel="pattern-side"]'))).toBe(side);
    expect(Boolean(screen.queryByText(/^Step 1: /))).toBe(steps);
    expect(screen.queryByText('Show the numbers')?.textContent.trim() ?? null).toBe(ledger);
    expect(query('[data-chart-grid]')).toBeTruthy();
  });
});

test('roles add capabilities in order', () => {
  const all = ['ledgerRows', 'writtenOptions', 'grading', 'inspector', 'sync', 'pruning', 'reset'];
  const counts = ['standard', 'pro', 'admin'].map((role) => all.filter((name) => can(role, name)).length);
  expect(counts).toEqual([0, 3, 7]);
});

test('a choice made while the vault opens beats the stored one', async () => {
  const slow = openMemory();
  await writeState(slow, 'pref:theme', 'frost');
  await writeState(slow, 'pref:zoom', 140);
  const loading = loadPrefs(slow);
  setPref('theme', 'amber');
  await loading;
  expect([get(prefs.theme), get(prefs.zoom)]).toEqual(['amber', 140]);
  await waitFor(async () => expect((await readPrefs(slow)).theme).toBe('amber'));
  setPref('theme', 'obsidian');
  setPref('zoom', 100);
});

test('a wrong preference value is ignored', () => {
  setPref('zoom', 500);
  setPref('theme', 'neon');
  expect([get(prefs.zoom), get(prefs.theme)]).toEqual([100, 'obsidian']);
});

test('grading appears for Pro and not for Standard', async () => {
  setPref('role', 'standard');
  await startPattern({ name: 'Yoke', startStitches: 90, gauge: { sts100: 2200, rows100: 3000 }, measurements: [{ ...blankMeasurement(), bodyMm: 900 }] });
  await waitFor(() => expect(query('[data-pattern-editor]')).toBeTruthy());
  expect(screen.queryByText('Grade sizes')).toBeNull();
  setPref('role', 'pro');
  expect(await screen.findByText('Grade sizes')).toBeTruthy();
});
