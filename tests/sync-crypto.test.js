import { expect, test } from 'vitest';
import { deriveKey, encryptBytes, fromBase64, randomBytes, toBase64 } from '../src/sync/crypto.js';
import { MAX_DELAY_MS, retryAfterMs, retryDelay } from '../src/sync/backoff.js';
import { aadFor, openEnvelope, sealEnvelope } from '../src/sync/envelope.js';

const salt = randomBytes(16);
const ids = { workspaceId: 'w1', operationId: 'o1' };
const body = { resource: 'yarn', kind: 'put', record: { colourway: 'Heather secret' } };
const key = await deriveKey('passphrase', salt);
const seal = () => sealEnvelope(key, { ...ids, saltB64: toBase64(salt), body });
const open = (payload, over = {}) => openEnvelope(() => key, payload, { ...ids, ...over });

test('an envelope opens again and shows only routing fields', async () => {
  const payload = await seal();
  expect(await open(payload)).toEqual(body);
  expect(Object.keys(JSON.parse(payload)).sort()).toEqual(['ciphertextB64', 'ivB64', 'kdfVersion', 'operationId', 'saltB64', 'v', 'workspaceId']);
  expect(payload).not.toMatch(/Heather|passphrase|yarn/);
});

test('every envelope has its own nonce', async () => {
  const nonces = await Promise.all(Array.from({ length: 20 }, async () => JSON.parse(await seal()).ivB64));
  expect(new Set(nonces).size).toBe(20);
  expect(fromBase64(nonces[0])).toHaveLength(12);
});

test('an envelope is bound to its workspace and operation', async () => {
  expect(aadFor('w1', 'o1')).toBe('stitch-wright|w1|o1|kdfVersion=1');
  const payload = await seal();
  await expect(open(payload, { operationId: 'o2' })).rejects.toMatchObject({ code: 'SYNC_DECRYPT' });
  await expect(open(payload, { workspaceId: 'w2' })).rejects.toMatchObject({ code: 'SYNC_DECRYPT' });
});

test('changed bytes and a wrong passphrase are refused', async () => {
  const envelope = JSON.parse(await seal());
  const bytes = fromBase64(envelope.ciphertextB64);
  bytes[3] ^= 1;
  await expect(open(JSON.stringify({ ...envelope, ciphertextB64: toBase64(bytes) }))).rejects.toMatchObject({ code: 'SYNC_DECRYPT' });
  const other = await deriveKey('Passphrase', salt);
  await expect(openEnvelope(() => other, JSON.stringify(envelope), ids)).rejects.toMatchObject({ code: 'SYNC_DECRYPT' });
});

test('keys cannot be exported', async () => {
  await expect(crypto.subtle.exportKey('raw', key)).rejects.toThrow();
  expect((await encryptBytes(key, new Uint8Array(0))).data).toHaveLength(16);
});

test('retries double, jitter, stop at 15 minutes and respect Retry-After', () => {
  expect([0, 1, 5, 40].map((attempts) => retryDelay(attempts, { random: () => 1 }))).toEqual([2000, 4000, 64000, MAX_DELAY_MS]);
  expect(retryDelay(3, { random: () => 0 })).toBe(8000);
  expect(retryDelay(0, { random: () => 0, retryAfter: 30000 })).toBe(30000);
  expect([retryAfterMs('12'), retryAfterMs(null), retryAfterMs('soon')]).toEqual([12000, 0, 0]);
  expect(retryAfterMs('Thu, 01 Jan 1970 00:01:00 GMT', 20000)).toBe(40000);
});
