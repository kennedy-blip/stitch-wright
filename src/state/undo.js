import { writable } from 'svelte/store';

const MERGE_MS = 900;

export function createUndo(limit = 200) {
  const state = writable({ undo: 0, redo: 0, label: '' });
  let past = [];
  let future = [];
  const publish = () => state.set({ undo: past.length, redo: future.length, label: past.at(-1)?.label ?? '' });
  const move = (from, to, side) => {
    const step = from.pop();
    if (!step) return null;
    to.push({ ...step, at: 0 });
    publish();
    return step[side];
  };
  return {
    subscribe: state.subscribe,
    push({ label, before, after, merge = null }) {
      const last = past.at(-1);
      const now = Date.now();
      if (merge && last?.merge === merge && (merge.startsWith('stroke') || now - last.at < MERGE_MS)) Object.assign(last, { after, at: now });
      else past.push({ label, before, after, merge, at: now });
      if (past.length > limit) past = past.slice(-limit);
      future = [];
      publish();
    },
    undo: () => move(past, future, 'before'),
    redo: () => move(future, past, 'after'),
    clear() {
      past = [];
      future = [];
      publish();
    }
  };
}
