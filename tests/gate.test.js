import 'fake-indexeddb/auto';
import { get } from 'svelte/store';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { gateState, probeCapabilities } from '../src/native/bridge.js';
import { CHUNK, pickFile, saveFile } from '../src/native/saf.js';
import { boot, gate, vault } from '../src/state/store.js';

const native = vi.hoisted(() => ({ on: false, bridge: {} }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => native.on, isPluginAvailable: () => native.on },
  registerPlugin: () => native.bridge
}));

test.each([
  [true, true, true, 'ACTIVE'],
  [false, true, true, 'SIMULATOR ACTIVE'],
  [true, false, true, 'RESTRICTED'],
  [true, true, false, 'RESTRICTED']
])('WebGL2 %s, crypto %s, IndexedDB %s gives %s', (webgl2, subtle, indexedDb, state) => {
  expect(gateState({ webgl2, subtle, indexedDb })).toBe(state);
});

test('the probe reports a refused WebGL context as missing', () => {
  const refused = { createElement: () => ({ getContext: () => null }) };
  expect(probeCapabilities({ document: refused, crypto: {}, indexedDB: {} })).toMatchObject({ webgl2: false, renderer: null, subtle: false, indexedDb: true });
});

const env = (indexedDB) => ({ crypto: { subtle: {} }, indexedDB });

test('a working database is used', async () => {
  await boot(env(indexedDB));
  expect([get(gate).state, get(vault).persistent]).toEqual(['SIMULATOR ACTIVE', true]);
});

test.each([
  ['missing', undefined],
  ['blocked', { open() { const request = {}; setTimeout(() => { request.error = { name: 'SecurityError' }; request.onerror(); }); return request; } }]
])('%s storage falls back to memory', async (_, factory) => {
  await boot(env(factory));
  expect([get(gate).state, get(vault).persistent]).toEqual(['RESTRICTED', false]);
});

describe('Android file bridge', () => {
  const cancelled = async () => { throw Object.assign(new Error('Cancelled.'), { code: 'CANCELLED' }); };
  const bytes = Uint8Array.from({ length: CHUNK + 10 }, (_, i) => i % 251);
  let written;
  beforeEach(() => {
    native.on = true;
    written = [];
    let at = 0;
    Object.assign(native.bridge, {
      beginImport: async () => ({ token: 't', name: 'a.zip', size: bytes.length }),
      readChunk: async ({ maxBytes }) => {
        const part = bytes.subarray(at, at += maxBytes);
        return { base64: Buffer.from(part).toString('base64'), done: at >= bytes.length };
      },
      finishImport: vi.fn(async () => ({})),
      beginExport: async () => ({ token: 't' }),
      writeChunk: async ({ base64 }) => { written.push(Buffer.from(base64, 'base64')); },
      finishExport: vi.fn(async () => ({})),
      cancelExport: vi.fn(async () => ({}))
    });
    return () => { native.on = false; };
  });

  test('files cross in 256 KiB chunks and are closed', async () => {
    expect((await pickFile({ mimeTypes: [] })).bytes).toEqual(bytes);
    expect(native.bridge.finishImport).toHaveBeenCalledOnce();
    expect(await saveFile('a.zip', 'application/zip', bytes)).toBe(true);
    expect(written.map(({ length }) => length)).toEqual([CHUNK, 10]);
    expect(new Uint8Array(Buffer.concat(written))).toEqual(bytes);
  });

  test('a cancelled picker is not an error; a failed write removes the partial file', async () => {
    Object.assign(native.bridge, { beginImport: cancelled, beginExport: cancelled });
    expect([await pickFile({ mimeTypes: [] }), await saveFile('a', 'b', 'c')]).toEqual([null, false]);
    Object.assign(native.bridge, { beginExport: async () => ({ token: 't' }), writeChunk: async () => { throw new Error('Disk full'); } });
    await expect(saveFile('a', 'b', 'c')).rejects.toThrow('Disk full');
    expect(native.bridge.cancelExport).toHaveBeenCalledOnce();
  });
});
