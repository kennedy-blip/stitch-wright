import { describe, expect, test } from 'vitest';
import { CABLES, SYMBOL_KEYS, keyLabel, resolveShortcut } from '../src/a11y/shortcuts.js';
import { SYMBOLS } from '../src/engine/index.js';

const press = (key, over = {}, context = {}) => resolveShortcut({ key, target: document.body, ...over }, { workspace: 'chart', ...context });

describe('everywhere', () => {
  test.each([
    ['1', { type: 'workspace', id: 'patterns' }], ['5', { type: 'workspace', id: 'inspector' }],
    ['.', { type: 'preview' }], ['s', { type: 'commit' }], ['z', { type: 'undo' }], ['a', null]
  ])('Ctrl+%s and Cmd+%s', (key, expected) => {
    expect(press(key, { ctrlKey: true }, { workspace: 'stash' })).toEqual(expected);
    expect(press(key, { metaKey: true })).toEqual(expected);
  });

  test('Ctrl+Shift+Z redoes and Escape always works', () => {
    expect(press('Z', { ctrlKey: true, shiftKey: true })).toEqual({ type: 'redo' });
    expect(press('Escape', { target: document.createElement('input') })).toEqual({ type: 'escape' });
  });

  test.each(['input', 'textarea', 'select'])('nothing fires while typing in %s', (tag) => {
    const target = document.createElement(tag);
    expect([press('k', { target }), press('s', { target, ctrlKey: true }), press('Delete', { target })]).toEqual([null, null, null]);
  });
});

describe('chart', () => {
  test.each(Object.entries({ k: 'K', p: 'P', y: 'YO', t: 'K2T', s: 'SSK', f: 'KFB', l: 'M1L', r: 'M1R', b: 'BO', m: 'MRK', x: 'X', i: 'SLF', I: 'SLB', K: 'KB', P: 'PB', T: 'P2T', S: 'SSP', F: 'K3T' }))('%s picks %s', (key, code) => {
    expect(press(key)).toEqual({ type: 'symbol', code });
  });

  test('every paintable symbol has a key', () => {
    const paintable = SYMBOLS.map(({ code }) => code).filter((code) => code !== 'OO');
    expect([...Object.values(SYMBOL_KEYS), ...CABLES].sort()).toEqual(paintable.sort());
    expect([keyLabel('KB'), keyLabel('K'), keyLabel('C3L')]).toEqual(['Shift+K', 'k', 'o']);
  });

  test('o cycles cables and both delete keys clear', () => {
    expect([press('o'), press('Delete'), press('Backspace')].map(({ type }) => type)).toEqual(['cable', 'clear', 'clear']);
  });

  test('chart keys stay quiet elsewhere and under a drawer', () => {
    expect(press('k', {}, { workspace: 'gauge' })).toBeNull();
    expect(press('k', {}, { layered: true })).toBeNull();
  });

  test('Space on a button presses the button', () => {
    expect(press(' ', { target: document.createElement('button') })).toBeNull();
    expect(press(' ')).toEqual({ type: 'paint' });
  });
});
