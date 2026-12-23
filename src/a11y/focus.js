import { writable } from 'svelte/store';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex="0"]';

export const announcement = writable('');

export const announce = (text) => announcement.set(text);

export function trapFocus(node) {
  const previous = document.activeElement;
  const items = () => [...node.querySelectorAll(FOCUSABLE)].filter((item) => item.offsetParent !== null || item === document.activeElement);
  const onKey = (event) => {
    if (event.key !== 'Tab') return;
    const list = items();
    const edge = event.shiftKey ? list[0] : list.at(-1);
    if (document.activeElement === edge || document.activeElement === node) {
      event.preventDefault();
      (event.shiftKey ? list.at(-1) : list[0])?.focus();
    }
  };
  node.addEventListener('keydown', onKey);
  node.tabIndex = -1;
  (node.querySelector('[data-autofocus]') ?? node).focus({ preventScroll: true });
  return () => {
    node.removeEventListener('keydown', onKey);
    if (previous?.isConnected) previous.focus({ preventScroll: true });
  };
}
