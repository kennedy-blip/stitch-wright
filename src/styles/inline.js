import { cubicOut } from 'svelte/easing';
import { tweened } from 'svelte/motion';
import { motionAllowed } from '../state/prefs.js';

export const setProp = (element, name, value) => element.style.setProperty(name, String(value));

export const clearProp = (element, name) => element.style.removeProperty(name);

// Attachments: `{@attach vars({ '--name': value })}` and `{@attach rise}`.
export const vars = (values) => (element) => {
  for (const [name, value] of Object.entries(values)) setProp(element, name, value);
  return () => Object.keys(values).forEach((name) => clearProp(element, name));
};

export function rise(element) {
  if (!motionAllowed()) return undefined;
  const progress = tweened(0, { duration: 220, easing: cubicOut });
  const stop = progress.subscribe((value) => setProp(element, '--rise', value));
  progress.set(1);
  return stop;
}
