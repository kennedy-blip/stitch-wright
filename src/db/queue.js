import { newId } from './schema.js';
import { putState } from './state.js';

const SEED_CEILING = 4500;
const SEED_ORDER = ['patterns', 'charts', 'yarn', 'revisions'];

async function addOperation(tx, resource, kind, record) {
  const operationId = newId();
  await putState(tx, `queue:${operationId}`, { operationId, resource, kind, record, queuedAt: Date.now(), attempts: 0, nextAt: 0, lastError: null });
}

export async function enqueue(tx, resource, kind, record) {
  if ((await tx.get('vaultState', 'sync:config'))?.value.enabled) await addOperation(tx, resource, kind, record);
}

export const listQueue = (vault) => vault.run(['vaultState'], 'readonly', async (tx) =>
  (await tx.prefix('vaultState', 'queue:')).map(({ value }) => value).sort((a, b) => a.queuedAt - b.queuedAt));

export const queueLength = (vault) => vault.run(['vaultState'], 'readonly', async (tx) =>
  (await tx.prefixKeys('vaultState', 'queue:')).length);

export const confirmOperation = (vault, operationId) =>
  vault.run(['vaultState'], 'readwrite', (tx) => tx.delete('vaultState', `queue:${operationId}`));

export const deferOperation = (vault, operationId, delayMs, lastError) => vault.run(['vaultState'], 'readwrite', async (tx) => {
  const entry = await tx.get('vaultState', `queue:${operationId}`);
  if (!entry) return;
  const { value } = entry;
  await tx.put('vaultState', { ...entry, value: { ...value, attempts: value.attempts + 1, nextAt: Date.now() + delayMs, lastError } });
});

export const seedQueue = (vault) => vault.run([...SEED_ORDER, 'vaultState'], 'readwrite', async (tx) => {
  const config = await tx.get('vaultState', 'sync:config');
  const seed = config?.value.seed;
  if (!config?.value.enabled || !seed || seed.done) return 0;
  let room = SEED_CEILING - (await tx.count('vaultState'));
  let added = 0;
  let { resource, after } = seed;
  while (resource && room > 0) {
    const pending = (await tx.keys(resource)).filter((key) => key > after).sort();
    for (const key of pending.slice(0, room)) {
      await addOperation(tx, resource, 'put', await tx.get(resource, key));
      after = key;
      room -= 1;
      added += 1;
    }
    if (room <= 0) break;
    resource = SEED_ORDER[SEED_ORDER.indexOf(resource) + 1];
    after = '';
  }
  await tx.put('vaultState', { ...config, value: { ...config.value, seed: resource ? { resource, after, done: false } : { done: true } } });
  return added;
});

export const freshSeed = () => ({ resource: SEED_ORDER[0], after: '', done: false });
