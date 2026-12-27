import { derived, get, writable } from 'svelte/store';
import { announce } from '../a11y/focus.js';
import { deleteChart, getChart, listCharts, saveChart } from '../db/charts.js';
import { openMemory, openVault } from '../db/open.js';
import { blankPattern, copyPattern, deletePattern, getPattern, listPatterns, savePattern } from '../db/patterns.js';
import { listYarn } from '../db/yarn.js';
import { EngineError } from '../engine/mathx.js';
import { chartLedger, validateChart } from '../engine/ledger.js';
import { gateState, probeCapabilities } from '../native/bridge.js';
import { createSync } from '../sync/client.js';
import { loadPrefs, prefs, setPref } from './prefs.js';
import { createUndo } from './undo.js';

export const vault = writable(null);
export const gate = writable({ state: 'RESTRICTED', capabilities: {}, note: '' });
export const underlayMode = writable('canvas2d');
export const workspace = writable('patterns');
export const drawer = writable(null);
export const dialog = writable(null);
export const preview = writable(false);
export const toasts = writable([]);
export const patterns = writable([]);
export const charts = writable([]);
export const yarn = writable([]);
export const pattern = writable(null);
export const chart = writable(null);
export const dirty = writable({ pattern: false, chart: false });
export const cursor = writable({ row: 0, col: 0 });
export const symbol = writable('K');
export const editing = writable(true);
export const plannedMetres = writable(null);
export const sync = writable(null);
export const undoStacks = { pattern: createUndo(200), chart: createUndo(200) };

export const analysis = derived(chart, ($chart) => {
  if (!$chart) return { errors: [], ledger: null };
  const errors = validateChart($chart.rows);
  try {
    const ledger = chartLedger($chart.rows, $chart.startStitches ?? 0);
    return { errors: [...errors, ...ledger.errors], ledger };
  } catch {
    return { errors, ledger: null };
  }
});

let toastId = 0;
export function toast(text, tone = 'info') {
  const entry = { id: (toastId += 1), text, tone };
  toasts.update((list) => [...list.slice(-2), entry]);
  setTimeout(() => dismissToast(entry.id), tone === 'error' ? 8000 : 4000);
}
export const dismissToast = (id) => toasts.update((list) => list.filter((entry) => entry.id !== id));

export async function attempt(work) {
  try {
    return await work();
  } catch (error) {
    toast(error instanceof EngineError ? error.message : `Something went wrong: ${error.message}`, 'error');
    return undefined;
  }
}

export const confirmAction = (options) => new Promise((resolve) => {
  dialog.set({ confirmLabel: 'Confirm', danger: false, ...options, answer: (value) => { dialog.set(null); resolve(value); } });
});

export function readNumber({ currentTarget }, scale = 1) {
  if (currentTarget.validity?.badInput) return undefined;
  return currentTarget.value === '' ? null : Math.round(Number(currentTarget.value) * scale);
}

export async function refresh() {
  const open = get(vault);
  const [a, b, c] = await Promise.all([listPatterns(open), listCharts(open), listYarn(open)]);
  patterns.set(a);
  charts.set(b);
  yarn.set(c);
}

async function reloadDrafts() {
  await refresh();
  const flags = get(dirty);
  const openPatternId = get(pattern)?.id;
  const openChartId = get(chart)?.id;
  if (openPatternId && !flags.pattern) pattern.set((await getPattern(get(vault), openPatternId)) ?? null);
  if (openChartId && !flags.chart) chart.set((await getChart(get(vault), openChartId)) ?? null);
}

export async function attach(opened) {
  vault.set(opened);
  await loadPrefs(opened);
  await refresh();
  const client = createSync({ vault: opened, onRemote: reloadDrafts });
  if (opened.persistent) await client.load();
  sync.set(client);
}

export async function boot(env = globalThis) {
  const capabilities = probeCapabilities(env);
  let state = gateState(capabilities);
  let note = '';
  let opened = null;
  if (state !== 'RESTRICTED') {
    try {
      opened = await openVault({ factory: env.indexedDB });
    } catch (error) {
      state = 'RESTRICTED';
      note = error.message;
    }
  }
  gate.set({ state, capabilities, note });
  await attach(opened ?? openMemory());
}

const KINDS = {
  pattern: { draft: pattern, save: savePattern, load: getPattern, remove: deletePattern },
  chart: { draft: chart, save: saveChart, load: getChart, remove: deleteChart }
};

const mark = (kind, value) => dirty.update((flags) => ({ ...flags, [kind]: value }));

export function show(kind, record, unsaved = false) {
  KINDS[kind].draft.set(record);
  undoStacks[kind].clear();
  mark(kind, unsaved);
  if (kind === 'chart') cursor.set({ row: 0, col: 0 });
}

export function edit(kind, patch, label, merge = null) {
  const { draft } = KINDS[kind];
  const before = get(draft);
  const after = { ...before, ...patch };
  draft.set(after);
  undoStacks[kind].push({ label, before, after, merge });
  mark(kind, true);
}

export async function commit(kind, { quiet = false } = {}) {
  const { draft, save } = KINDS[kind];
  const current = get(draft);
  if (!current) return null;
  const saved = await save(get(vault), current, undefined, `draft:${kind}`);
  if (get(draft) === current) {
    draft.set(saved);
    mark(kind, false);
  } else if (!current.id) {
    draft.update((value) => ({ ...value, id: saved.id }));
  }
  await refresh();
  get(sync)?.kick();
  if (!quiet) toast(`Saved ${saved.name}, revision ${saved.rev}.`);
  return saved;
}

export async function release(kind) {
  if (!get(dirty)[kind]) return true;
  try {
    await commit(kind, { quiet: true });
    return true;
  } catch (error) {
    return confirmAction({
      title: 'Discard unsaved changes?',
      body: `This ${kind} cannot be saved yet. ${error.message}`,
      confirmLabel: 'Discard changes',
      danger: true
    });
  }
}

export async function openRecord(kind, id) {
  if (get(KINDS[kind].draft)?.id === id && id) return true;
  if (!(await release(kind))) return false;
  show(kind, id ? await KINDS[kind].load(get(vault), id) : null);
  return true;
}

export async function startPattern(over = {}) {
  if (!(await release('pattern'))) return;
  show('pattern', blankPattern(over), true);
  workspace.set('patterns');
  drawer.set(null);
}

export async function startChart(record) {
  if (!(await release('chart'))) return;
  show('chart', await saveChart(get(vault), record));
  await refresh();
  get(sync)?.kick();
  workspace.set('chart');
}

export async function duplicatePattern(id) {
  const saved = await copyPattern(get(vault), id);
  if (!saved) return null;
  await refresh();
  get(sync)?.kick();
  toast(`Duplicated ${saved.name}.`);
  return saved;
}

export async function removeRecord(kind, id, name) {
  const sure = await confirmAction({
    title: `Delete ${name}?`,
    body: kind === 'pattern' ? 'Its charts stay in Chart Studio without a linked pattern.' : 'This removes the chart from this device.',
    confirmLabel: 'Delete',
    danger: true
  });
  if (!sure) return;
  await KINDS[kind].remove(get(vault), id);
  if (get(KINDS[kind].draft)?.id === id) show(kind, null);
  await reloadDrafts();
  get(sync)?.kick();
  toast(`Deleted ${name}.`);
}

export function step(direction) {
  const kind = get(workspace) === 'chart' ? 'chart' : 'pattern';
  const content = undoStacks[kind][direction]();
  if (!content) return;
  const { draft } = KINDS[kind];
  const { id, rev, createdAt, updatedAt } = get(draft);
  draft.set({ ...content, id, rev, createdAt, updatedAt });
  mark(kind, true);
  if (kind === 'chart') {
    const { rows } = content;
    cursor.update(({ row, col }) => ({ row: Math.min(row, rows.length - 1), col: Math.min(col, rows[0].length - 1) }));
  }
  announce(direction === 'undo' ? 'Undone' : 'Redone');
}

export async function commitCurrent() {
  const kind = get(workspace) === 'chart' ? 'chart' : 'pattern';
  if (get(KINDS[kind].draft)) await commit(kind);
}

export const chartOffset = derived([chart, prefs.chartOffsets], ([$chart, $offsets]) => $offsets[$chart?.id] ?? 0);

export const setChartOffset = (rows) => setPref('chartOffsets', { ...get(prefs.chartOffsets), [get(chart).id]: rows });

export async function afterRestore() {
  show('pattern', null);
  show('chart', null);
  get(sync)?.stop();
  await attach(get(vault));
}
