import { get, writable } from 'svelte/store';
import { readPrefs, writeState } from '../db/state.js';

const number = (lo, hi) => (value) => Number.isFinite(value) && value >= lo && value <= hi;
const option = (...values) => (value) => values.includes(value);
const wide = () => (globalThis.innerWidth ?? 0) >= 900;

export const THEMES = [
  { id: 'obsidian', name: 'Dark Obsidian', detail: 'Cool dark glass.' },
  { id: 'frost', name: 'Daylight Frost', detail: 'Bright frosted glass.' },
  { id: 'amber', name: 'Darkroom Amber', detail: 'Red-led dark palette. A colour choice, not a measured wavelength.' },
  { id: 'eco', name: 'Eco-Glass', detail: 'Decoration capped at 60 FPS with less motion.' }
];

const DEFINITIONS = {
  theme: ['obsidian', option(...THEMES.map(({ id }) => id))],
  preset: [() => (wide() ? 'professional' : 'guided'), option('guided', 'professional', 'chartFocus')],
  role: ['standard', option('standard', 'pro', 'admin')],
  zoom: [100, number(60, 200)],
  underlay: [55, number(0, 100)],
  dockBlur: [14, number(0, 24)],
  fpsCap: [30, number(15, 60)],
  perRowMax: [2, number(1, 4)],
  edgeRows: [4, number(0, 12)],
  safetyPercent: [10, number(0, 25)],
  chartOffsets: [{}, (value) => value !== null && typeof value === 'object']
};

const initial = (fallback) => (typeof fallback === 'function' ? fallback() : fallback);

export const prefs = Object.fromEntries(Object.entries(DEFINITIONS).map(([name, [fallback]]) => [name, writable(initial(fallback))]));

let target = null;
const pending = new Map();
const early = new Set();

export async function loadPrefs(vault) {
  target = null;
  const saved = await readPrefs(vault);
  for (const [name, [fallback, valid]] of Object.entries(DEFINITIONS)) {
    if (!early.has(name)) prefs[name].set(valid(saved[name]) ? saved[name] : initial(fallback));
  }
  target = vault;
  // A choice made while the vault was opening is newer than the stored one.
  for (const name of early) setPref(name, get(prefs[name]));
  early.clear();
}

export function setPref(name, value) {
  if (!DEFINITIONS[name][1](value)) return;
  prefs[name].set(value);
  if (!target) early.add(name);
  clearTimeout(pending.get(name));
  pending.set(name, setTimeout(() => {
    if (target) writeState(target, `pref:${name}`, get(prefs[name])).catch(() => {});
  }, 150));
}

export function dropPrefs() {
  pending.forEach((timer) => clearTimeout(timer));
  early.clear();
  target = null;
}

const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');

export const motionAllowed = () => !reduced?.matches;

export const onMotionChange = (handler) => reduced?.addEventListener?.('change', handler);

export const settle = (store, value, options) => store.set(value, motionAllowed() ? options : { duration: 0, hard: true, instant: true });
