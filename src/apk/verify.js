import { sha256Hex } from './checksum.js';

export const BOOTSTRAP_LABEL = 'Bootstrap Package - install the CI build for the native app';
export const BOOTSTRAP_NOTE = 'Not an installable APK.';

export async function compareChecksum(bytes, references) {
  if (!references.length) return 'No verified reference checksum available';
  return references.includes(await sha256Hex(bytes)) ? 'Matches verified report' : 'Does not match';
}

export function mountVerifier(root) {
  const references = JSON.parse(root.dataset.references);
  const input = root.querySelector('input[type="file"]');
  const output = root.querySelector('output');
  input.addEventListener('change', async () => {
    const [file] = input.files;
    if (!file) return;
    output.textContent = 'Computing SHA-256';
    output.textContent = await compareChecksum(new Uint8Array(await file.arrayBuffer()), references);
  });
}

if (globalThis.document) document.querySelectorAll('[data-verify-checksum]').forEach(mountVerifier);
