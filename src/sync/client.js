import { writable } from 'svelte/store';
import { EngineError } from '../engine/mathx.js';
import { confirmOperation, deferOperation, freshSeed, listQueue, queueLength, seedQueue } from '../db/queue.js';
import { trimResource, trimRevisions } from '../db/revisions.js';
import { LIMITS, NORMALISE, fail } from '../db/schema.js';
import { putState, readState } from '../db/state.js';
import { retryAfterMs, retryDelay } from './backoff.js';
import { KDF_VERSION, decryptBytes, deriveKey, encryptBytes, fromBase64, randomBytes, toBase64 } from './crypto.js';
import { openEnvelope, sealEnvelope } from './envelope.js';

const RESOURCES = ['patterns', 'charts', 'yarn', 'revisions'];
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const POLL_MS = 60000;

export function relayBase(text) {
  let url;
  try {
    url = new URL(text);
  } catch {
    fail('SYNC_URL', 'Enter a full relay address, such as https://relay.example.');
  }
  // The published app's content policy refuses http, so a plain local relay works only on the development server.
  const local = import.meta.env.DEV && url.protocol === 'http:' && LOOPBACK.has(url.hostname);
  if (url.protocol !== 'https:' && !local) fail('SYNC_URL', 'The relay address must start with https://.');
  if (url.username || url.password || url.search || url.hash) fail('SYNC_URL', 'Remove credentials, ? and # from the relay address.');
  return url.origin + url.pathname.replace(/\/+$/, '');
}

export function checkSetup({ relayUrl, workspaceId, token, passphrase }) {
  const base = relayBase(relayUrl);
  if (!/^[a-f0-9-]{36}$/.test(workspaceId)) fail('SYNC_WORKSPACE', 'The workspace id must be a lowercase UUID.');
  if (token.length < 32) fail('SYNC_TOKEN', 'The bearer token needs at least 32 characters.');
  if (!passphrase) fail('SYNC_PASSPHRASE', 'Enter a passphrase.');
  return base;
}

const wins = (remote, local) =>
  !local || remote.rev > local.rev || (remote.rev === local.rev && remote.updatedAt > local.updatedAt);

const refusal = (response, body) =>
  (response.status === 401 ? 'The relay refused the bearer token.' : `The relay answered ${response.status}${body?.error ? ` ${body.error}` : ''}.`);

export function createSync({ vault, fetchFn = (...args) => fetch(...args), random = Math.random, onRemote = () => {} }) {
  const status = writable({ state: 'off', message: 'Sync is off.', queued: 0, lastSuccess: null });
  let session = null;
  let timer = null;
  let running = null;
  let failures = 0;
  let pausedUntil = 0;

  const report = (state, message, extra = {}) => status.update((old) => ({ ...old, state, message, ...extra }));

  function keyring(passphrase, seeded = {}) {
    const keys = new Map(Object.entries(seeded));
    return (saltB64) => {
      if (!keys.has(saltB64)) keys.set(saltB64, deriveKey(passphrase, fromBase64(saltB64)));
      return keys.get(saltB64);
    };
  }

  async function call(path, init = {}) {
    const { config, token } = session;
    const response = await fetchFn(config.relayUrl + path, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, 'X-Stitchwright-Workspace': config.workspaceId, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer'
    });
    const body = await response.json().catch(() => null);
    return { response, body };
  }

  async function push() {
    const { config, keyFor } = session;
    for (const entry of await listQueue(vault)) {
      if (!session || entry.nextAt > Date.now()) continue;
      const { operationId, resource, kind, record } = entry;
      let problem = 'The relay could not be reached.';
      let retryAfter = 0;
      let stop = true;
      try {
        const payload = await sealEnvelope(await keyFor(config.saltB64), {
          workspaceId: config.workspaceId, operationId, saltB64: config.saltB64, body: { resource, kind, record }
        });
        const { response, body } = await call(`/v1/${resource}/${config.workspaceId}/operations`, {
          method: 'POST',
          body: JSON.stringify({ operationId, kind, payload })
        });
        if (response.ok && body?.accepted === true && ['stored', 'duplicate'].includes(body.result)) {
          await confirmOperation(vault, operationId);
          continue;
        }
        problem = refusal(response, body);
        retryAfter = retryAfterMs(response.headers.get('Retry-After'));
        stop = ![400, 413].includes(response.status);
      } catch (error) {
        if (error instanceof EngineError) problem = error.message;
      }
      const delay = retryDelay(entry.attempts, { random, retryAfter });
      await deferOperation(vault, operationId, delay, problem);
      if (stop) throw new EngineError('SYNC_RETRY', problem, { delay });
    }
  }

  async function applyPage(resource, changes, cursor) {
    let applied = 0;
    await vault.run([resource, 'revisions', 'vaultState'], 'readwrite', async (tx) => {
      for (const { kind, record } of changes) {
        const local = await tx.get(resource, record.id);
        if (resource === 'revisions' ? local : !wins(record, local)) continue;
        if (kind === 'delete') await tx.delete(resource, record.id);
        else {
          if (!local && resource !== 'revisions' && (await tx.count(resource)) >= LIMITS[resource]) fail('STORE_LIMIT', `The vault is full: ${LIMITS[resource]} ${resource}.`);
          const clean = NORMALISE[resource](record);
          await tx.put(resource, clean);
          if (resource === 'revisions') {
            await trimResource(tx, clean.resource, clean.resourceId, LIMITS.revisionsPerResource);
            await trimRevisions(tx);
          }
        }
        applied += 1;
      }
      await putState(tx, `sync:cursor:${resource}`, cursor);
    });
    return applied;
  }

  async function pull() {
    const { config, keyFor } = session;
    let applied = 0;
    for (const resource of RESOURCES) {
      let cursor = await readState(vault, `sync:cursor:${resource}`, 0);
      for (;;) {
        const { response, body } = await call(`/v1/${resource}/${config.workspaceId}/operations?after=${cursor}&limit=100`);
        if (!response.ok || !Array.isArray(body?.operations)) throw new EngineError('SYNC_RETRY', refusal(response, body));
        if (!body.operations.length) break;
        const changes = await Promise.all(body.operations.map(async ({ operationId, payload }) => {
          const change = await openEnvelope(keyFor, payload, { workspaceId: config.workspaceId, operationId });
          return change.resource === resource ? change : fail('SYNC_DECRYPT', 'A synced change was filed under the wrong resource.');
        }));
        cursor = body.nextCursor;
        applied += await applyPage(resource, changes, cursor);
      }
    }
    return applied;
  }

  function schedule(delay) {
    clearTimeout(timer);
    timer = setTimeout(() => cycle(), delay);
  }

  async function runCycle() {
    if (!session) return;
    report('syncing', 'Syncing with your relay.', { queued: await queueLength(vault) });
    let next = POLL_MS;
    try {
      do await push(); while (await seedQueue(vault));
      const applied = await pull();
      if (applied) await onRemote(applied);
      const waiting = await listQueue(vault);
      failures = 0;
      pausedUntil = 0;
      const blocked = waiting.find((entry) => entry.lastError);
      if (blocked) report('retry', `${waiting.length} changes are waiting: ${blocked.lastError}`, { queued: waiting.length });
      else report('synced', 'Everything is confirmed by your relay.', { queued: waiting.length, lastSuccess: Date.now() });
    } catch (error) {
      const waiting = await listQueue(vault);
      next = error.details?.delay ?? retryDelay(failures, { random });
      failures += 1;
      pausedUntil = Date.now() + next;
      report('retry', error instanceof EngineError ? error.message : 'The relay could not be reached.', { queued: waiting.length });
    }
    if (session) schedule(next);
  }

  function cycle() {
    running ??= runCycle().finally(() => { running = null; });
    return running;
  }

  async function start(config, token, keyFor) {
    session = { config, token, keyFor };
    await cycle();
  }

  return {
    status,
    cycle,
    async load() {
      const config = await readState(vault, 'sync:config');
      if (config?.enabled) report('locked', 'Enter your passphrase to continue syncing.', { queued: await queueLength(vault) });
      return config;
    },
    async enable(setup) {
      const relayUrl = checkSetup(setup);
      const previous = await readState(vault, 'sync:config');
      const salt = randomBytes(16);
      const saltB64 = toBase64(salt);
      const key = await deriveKey(setup.passphrase, salt);
      const { iv, data } = await encryptBytes(key, salt);
      const { workspaceId, token } = setup;
      const config = {
        enabled: true, relayUrl, workspaceId, saltB64, kdfVersion: KDF_VERSION, check: { ivB64: toBase64(iv), dataB64: toBase64(data) }, seed: freshSeed()
      };
      await vault.run(['vaultState'], 'readwrite', async (tx) => {
        await putState(tx, 'sync:config', config);
        await putState(tx, 'sync:token', token);
        if (previous?.relayUrl !== relayUrl || previous?.workspaceId !== workspaceId) {
          for (const resource of RESOURCES) await tx.delete('vaultState', `sync:cursor:${resource}`);
        }
      });
      await seedQueue(vault);
      await start(config, token, keyring(setup.passphrase, { [saltB64]: Promise.resolve(key) }));
    },
    async unlock(passphrase) {
      const config = await readState(vault, 'sync:config');
      const keyFor = keyring(passphrase);
      try {
        await decryptBytes(await keyFor(config.saltB64), fromBase64(config.check.ivB64), fromBase64(config.check.dataB64));
      } catch {
        fail('SYNC_PASSPHRASE', 'That passphrase does not match this vault.');
      }
      await start(config, await readState(vault, 'sync:token'), keyFor);
    },
    async disable() {
      session = null;
      clearTimeout(timer);
      await vault.run(['vaultState'], 'readwrite', async (tx) => {
        const config = (await tx.get('vaultState', 'sync:config'))?.value;
        if (config) await putState(tx, 'sync:config', { ...config, enabled: false });
        await tx.delete('vaultState', 'sync:token');
      });
      report('off', 'Sync is off.', { queued: await queueLength(vault) });
    },
    kick(now = false) {
      if (now) pausedUntil = 0;
      if (session) schedule(Math.max(300, pausedUntil - Date.now()));
    },
    stop() {
      session = null;
      clearTimeout(timer);
    }
  };
}
