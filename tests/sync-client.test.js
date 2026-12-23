import { get } from 'svelte/store';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { openMemory } from '../src/db/open.js';
import { listQueue } from '../src/db/queue.js';
import { newId } from '../src/db/schema.js';
import { readState } from '../src/db/state.js';
import { blankYarn, deleteYarn, listYarn, saveYarn } from '../src/db/yarn.js';
import { checkSetup, createSync, relayBase } from '../src/sync/client.js';

const setup = { relayUrl: 'https://relay.example/', workspaceId: newId(), token: 't'.repeat(40), passphrase: 'cable needle' };
const lot = (over) => ({ ...blankYarn(), colourway: 'Slate', grams: 100, metresTotal: 200, ...over });
const reply = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers });

function fakeRelay() {
  const operations = [];
  const relay = {
    operations,
    requests: [],
    answer: null,
    async fetchFn(url, init) {
      relay.requests.push({ url, ...init });
      const early = await relay.answer?.(url, init);
      if (early) return early;
      const { pathname, searchParams } = new URL(url);
      const resource = pathname.split('/')[2];
      if (init.method === 'POST') {
        const { operationId, payload } = JSON.parse(init.body);
        const known = operations.some((entry) => entry.operationId === operationId);
        if (!known) operations.push({ seq: operations.length + 1, resource, operationId, payload });
        return reply(known ? 200 : 201, { accepted: true, result: known ? 'duplicate' : 'stored' });
      }
      const page = operations.filter((entry) => entry.resource === resource && entry.seq > Number(searchParams.get('after')));
      return reply(200, { operations: page, nextCursor: page.at(-1)?.seq ?? Number(searchParams.get('after')) });
    }
  };
  return relay;
}

let relay;
let clients;
const device = () => {
  const vault = openMemory();
  const sync = createSync({ vault, fetchFn: relay.fetchFn, random: () => 1 });
  clients.push(sync);
  return { vault, sync, state: () => get(sync.status).state };
};

beforeEach(() => { relay = fakeRelay(); clients = []; });
afterEach(() => clients.forEach((client) => client.stop()));

test('nothing is queued or sent before sync is enabled', async () => {
  const { vault, sync, state } = device();
  await saveYarn(vault, lot());
  await sync.load();
  await sync.cycle();
  expect([state(), await listQueue(vault), relay.requests]).toEqual(['off', [], []]);
});

test('two devices end up with the same records, edits and deletions', async () => {
  const [a, b] = [device(), device()];
  const slate = await saveYarn(a.vault, lot());
  await a.sync.enable(setup);
  await b.sync.enable(setup);
  expect(await listYarn(b.vault)).toEqual([slate]);
  await saveYarn(b.vault, { ...slate, metresUsed: 50 });
  await b.sync.cycle();
  await a.sync.cycle();
  expect((await listYarn(a.vault))[0]).toMatchObject({ metresUsed: 50, rev: 2 });
  await deleteYarn(a.vault, slate.id);
  await a.sync.cycle();
  await b.sync.cycle();
  expect(await listYarn(b.vault)).toEqual([]);
  expect([a.state(), b.state(), (await listQueue(a.vault)).length]).toEqual(['synced', 'synced', 0]);
});

test('the relay sees the token in one header only, and never the passphrase or the record', async () => {
  const { vault, sync } = device();
  await saveYarn(vault, lot({ colourway: 'Hidden heather' }));
  await sync.enable(setup);
  for (const { url, headers, body = '', credentials } of relay.requests) {
    expect(headers.Authorization).toBe(`Bearer ${setup.token}`);
    expect(credentials).toBe('omit');
    expect(url + body).not.toMatch(new RegExp(`${setup.token}|${setup.passphrase}|Hidden`));
  }
  expect(JSON.stringify(await readState(vault, 'sync:config'))).not.toMatch(new RegExp(`${setup.token}|${setup.passphrase}`));
});

test.each([
  ['a server error', () => reply(503, { error: 'BUSY' }, { 'Retry-After': '120' }), 120000, /503 BUSY/],
  ['a dropped connection', () => { throw new TypeError('offline'); }, 2000, /could not be reached/],
  ['a success without the accepted flag', () => reply(200, {}), 2000, /answered 200/]
])('%s keeps the change queued', async (_, answer, wait, message) => {
  const { vault, sync, state } = device();
  await saveYarn(vault, lot());
  relay.answer = answer;
  const before = Date.now();
  await sync.enable(setup);
  const [first, second] = await listQueue(vault);
  expect(state()).toBe('retry');
  expect(first).toMatchObject({ attempts: 1, lastError: expect.stringMatching(message) });
  expect(first.nextAt - before).toBeGreaterThanOrEqual(wait);
  expect(second.attempts).toBe(0);
});

test('a lost reply does not store the change twice', async () => {
  const { vault, sync } = device();
  await sync.enable(setup);
  await saveYarn(vault, lot());
  relay.answer = async (url, init) => {
    if (init.method !== 'POST') return null;
    relay.answer = null;
    await relay.fetchFn(url, init);
    throw new TypeError('connection reset');
  };
  await sync.cycle();
  await vault.run(['vaultState'], 'readwrite', async (tx) => {
    for (const entry of await tx.prefix('vaultState', 'queue:')) await tx.put('vaultState', { ...entry, value: { ...entry.value, nextAt: 0 } });
  });
  await sync.cycle();
  expect([relay.operations.length, await listQueue(vault)]).toEqual([2, []]);
});

test('after a reload the passphrase is asked for again; turning off removes the token', async () => {
  const { vault, sync } = device();
  await sync.enable(setup);
  sync.stop();
  const reopened = createSync({ vault, fetchFn: relay.fetchFn });
  clients.push(reopened);
  await reopened.load();
  expect(get(reopened.status).state).toBe('locked');
  await expect(reopened.unlock('wrong')).rejects.toMatchObject({ code: 'SYNC_PASSPHRASE' });
  await reopened.unlock(setup.passphrase);
  expect(get(reopened.status).state).toBe('synced');
  await reopened.disable();
  expect([await readState(vault, 'sync:token'), get(reopened.status).state]).toEqual([null, 'off']);
});

test('setup is checked first', () => {
  expect([relayBase('https://relay.example/x/'), relayBase('http://127.0.0.1:8787')]).toEqual(['https://relay.example/x', 'http://127.0.0.1:8787']);
  for (const relayUrl of ['relay', 'http://relay.example', 'https://a:b@relay.example', 'https://relay.example?t=1']) expect(() => checkSetup({ ...setup, relayUrl })).toThrow();
  expect(() => checkSetup({ ...setup, token: 'short' })).toThrow(/32 characters/);
});
