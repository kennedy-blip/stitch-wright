import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { get } from 'svelte/store';
import { expect, test, vi } from 'vitest';
import App from '../src/App.svelte';
import { blankChart } from '../src/db/charts.js';
import { chart, cursor, edit, startChart, undoStacks, vault } from '../src/state/store.js';

test('the preview toggle keeps the mounted app, the draft and the undo history', async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  render(App);
  await waitFor(() => expect(get(vault)).toBeTruthy());
  await startChart(blankChart({ name: 'Cuff', columns: 6, rowCount: 4, startStitches: 6 }));
  const grid = await waitFor(() => {
    const found = document.querySelector('[data-chart-grid]');
    expect(found).toBeTruthy();
    return found;
  });
  edit('chart', { notes: 'half-written' }, 'Edit notes');
  cursor.set({ row: 2, col: 3 });
  const app = document.querySelector('.app');

  for (const [name, text] of [['Mobile APK Frame Preview', true], ['Desktop', false]]) {
    await fireEvent.click(screen.getByRole('button', { name }));
    expect(screen.getByRole('button', { name }).getAttribute('aria-pressed')).toBe('true');
    expect(Boolean(screen.queryByText('Preview - no native permissions are granted here.'))).toBe(text);
    expect(document.querySelector('.app')).toBe(app);
    expect(document.querySelector('[data-chart-grid]')).toBe(grid);
    expect(get(chart).notes).toBe('half-written');
    expect(get(cursor)).toEqual({ row: 2, col: 3 });
    expect(get(undoStacks.chart).undo).toBe(1);
  }
});
