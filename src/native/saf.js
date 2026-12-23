import { fromBase64, toBase64 } from '../sync/crypto.js';
import { FileBridge, nativeFiles } from './bridge.js';

export const CHUNK = 256 * 1024;

function join(chunks) {
  const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

async function pickNative(mimeTypes) {
  const { token, name, size } = await FileBridge.beginImport({ mimeTypes });
  try {
    const chunks = [];
    for (;;) {
      const { base64, done } = await FileBridge.readChunk({ token, maxBytes: CHUNK });
      if (base64) chunks.push(fromBase64(base64));
      if (done) return { name, size, bytes: join(chunks) };
    }
  } finally {
    await FileBridge.finishImport({ token });
  }
}

const pickWeb = (accept) => new Promise((resolve, reject) => {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept });
  input.addEventListener('cancel', () => resolve(null));
  input.addEventListener('change', async () => {
    try {
      const [file] = input.files;
      const chunks = [];
      for (let at = 0; at < file.size; at += CHUNK) chunks.push(new Uint8Array(await file.slice(at, at + CHUNK).arrayBuffer()));
      resolve({ name: file.name, size: file.size, bytes: join(chunks) });
    } catch (error) {
      reject(error);
    }
  });
  input.click();
});

export async function pickFile({ accept, mimeTypes }) {
  if (!nativeFiles()) return pickWeb(accept);
  try {
    return await pickNative(mimeTypes);
  } catch (error) {
    if (error.code === 'CANCELLED') return null;
    throw error;
  }
}

async function saveNative(name, mime, slices) {
  const { token } = await FileBridge.beginExport({ name, mime });
  try {
    for (const slice of slices) await FileBridge.writeChunk({ token, base64: toBase64(slice) });
    await FileBridge.finishExport({ token });
    return true;
  } catch (error) {
    await FileBridge.cancelExport({ token });
    throw error;
  }
}

export async function saveFile(name, mime, content) {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  const slices = Array.from({ length: Math.ceil(bytes.length / CHUNK) }, (_, i) => bytes.subarray(i * CHUNK, (i + 1) * CHUNK));
  if (nativeFiles()) {
    try {
      return await saveNative(name, mime, slices);
    } catch (error) {
      if (error.code === 'CANCELLED') return false;
      throw error;
    }
  }
  const url = URL.createObjectURL(new Blob(slices, { type: mime }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return true;
}
