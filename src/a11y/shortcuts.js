import { SYMBOLS } from '../engine/symbols.js';

export const WORKSPACES = ['patterns', 'chart', 'gauge', 'stash', 'inspector'];
export const CABLES = SYMBOLS.filter(({ span }) => span > 1).map(({ code }) => code);

export const SYMBOL_KEYS = {
  k: 'K', p: 'P', y: 'YO', t: 'K2T', s: 'SSK', f: 'KFB', l: 'M1L', r: 'M1R', b: 'BO', m: 'MRK', x: 'X', i: 'SLF',
  I: 'SLB', K: 'KB', P: 'PB', T: 'P2T', S: 'SSP', F: 'K3T'
};

const ARROWS = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

export const keyLabel = (code) => {
  const key = Object.keys(SYMBOL_KEYS).find((name) => SYMBOL_KEYS[name] === code);
  if (!key) return CABLES.includes(code) ? 'o' : '';
  return key === key.toUpperCase() ? `Shift+${key}` : key;
};

export const isTyping = (target) => Boolean(target?.closest?.('input, textarea, select, [contenteditable="true"]'));

export function resolveShortcut(event, { workspace, layered = false }) {
  if (event.key === 'Escape') return { type: 'escape' };
  if (isTyping(event.target) || event.altKey) return null;
  if (event.ctrlKey || event.metaKey) {
    const key = event.key.toLowerCase();
    if (/^[1-5]$/.test(key)) return { type: 'workspace', id: WORKSPACES[Number(key) - 1] };
    if (key === '.') return { type: 'preview' };
    if (key === 's') return { type: 'commit' };
    if (key === 'z') return { type: event.shiftKey ? 'redo' : 'undo' };
    return null;
  }
  if (workspace !== 'chart' || layered) return null;
  const onControl = Boolean(event.target?.closest?.('button, a, summary, [role="radio"]'));
  if (ARROWS[event.key]) return onControl ? null : { type: 'move', by: ARROWS[event.key] };
  if (event.key === 'Enter') return onControl ? null : { type: 'palette' };
  if (event.key === ' ') return onControl ? null : { type: 'paint' };
  if (event.key === 'Delete' || event.key === 'Backspace') return { type: 'clear' };
  if (event.key === 'o') return { type: 'cable' };
  return Object.hasOwn(SYMBOL_KEYS, event.key) ? { type: 'symbol', code: SYMBOL_KEYS[event.key] } : null;
}

export const SHORTCUT_HELP = [
  ['Ctrl or Cmd + 1 to 5', 'Patterns, Chart Studio, Gauge Lab, Stash, Inspector'],
  ['Ctrl or Cmd + .', 'Switch Desktop | Mobile APK Frame Preview'],
  ['Ctrl or Cmd + S', 'Save the current chart or pattern'],
  ['Ctrl or Cmd + Z', 'Undo; add Shift to redo'],
  ['Esc', 'Close a drawer or leave the cell editor'],
  ['Arrows', 'Move the chart cursor'],
  ['Space', 'Paint the active symbol at the cursor'],
  ['Enter', 'Jump to the symbol palette'],
  ['Delete or Backspace', 'Clear the cell to no stitch'],
  ['o', 'Cycle the six cables']
];
