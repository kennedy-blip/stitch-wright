import { LIMITS, STORE_NAMES, fail } from './schema.js';

export async function putState(tx, key, value) {
  if (!(await tx.get('vaultState', key)) && (await tx.count('vaultState')) >= LIMITS.vaultState) {
    fail('VAULT_STATE_LIMIT', 'The settings store is full (5000 keys). Let the sync queue finish, then try again.');
  }
  await tx.put('vaultState', { key, value, updatedAt: Date.now() });
}

export const readState = (vault, key, fallback = null) =>
  vault.run(['vaultState'], 'readonly', async (tx) => (await tx.get('vaultState', key))?.value ?? fallback);

export const writeState = (vault, key, value) => vault.run(['vaultState'], 'readwrite', (tx) => putState(tx, key, value));

export const removeState = (vault, key) => vault.run(['vaultState'], 'readwrite', (tx) => tx.delete('vaultState', key));

export const readPrefs = (vault) => vault.run(['vaultState'], 'readonly', async (tx) =>
  Object.fromEntries((await tx.prefix('vaultState', 'pref:')).map(({ key, value }) => [key.slice(5), value])));

export const countStores = (vault) => vault.run(STORE_NAMES, 'readonly', async (tx) =>
  Object.fromEntries(await Promise.all(STORE_NAMES.map(async (name) => [name, await tx.count(name)]))));
