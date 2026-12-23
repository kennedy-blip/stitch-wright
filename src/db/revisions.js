import { enqueue } from './queue.js';
import { LIMITS, NORMALISE, RESOURCE_OF, byteSize, fail, newId } from './schema.js';

export async function trimRevisions(tx, room = 0) {
  const oldestFirst = await tx.keys('revisions', 'by_createdAt');
  await Promise.all(oldestFirst.slice(0, Math.max(0, oldestFirst.length - LIMITS.revisions + room)).map((id) => tx.delete('revisions', id)));
}

export async function trimResource(tx, resource, resourceId, keep) {
  const own = new Set(await tx.keys('revisions', 'by_resource', [resource, resourceId]));
  if (own.size <= keep) return 0;
  const oldestFirst = (await tx.keys('revisions', 'by_createdAt')).filter((id) => own.has(id));
  const extra = oldestFirst.slice(0, oldestFirst.length - keep);
  await Promise.all(extra.map((id) => tx.delete('revisions', id)));
  return extra.length;
}

async function addRevision(tx, store, record, label) {
  const resource = RESOURCE_OF[store];
  await trimResource(tx, resource, record.id, LIMITS.revisionsPerResource - 1);
  await trimRevisions(tx, 1);
  const revision = { id: newId(), resource, resourceId: record.id, label, snapshot: record, byteSize: byteSize(record), createdAt: Date.now() };
  await tx.put('revisions', revision);
  await enqueue(tx, 'revisions', 'put', revision);
}

export async function saveRecord(tx, store, draft, label, draftKey) {
  const existing = draft.id ? await tx.get(store, draft.id) : null;
  if (!existing && (await tx.count(store)) >= LIMITS[store]) {
    fail('STORE_LIMIT', `The vault already holds the limit of ${LIMITS[store]} ${store} records.`);
  }
  const now = Date.now();
  const record = NORMALISE[store]({
    ...draft,
    id: draft.id ?? newId(),
    rev: (existing?.rev ?? 0) + 1,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  });
  await tx.put(store, record);
  await addRevision(tx, store, record, label ?? `Saved rev ${record.rev}`);
  await enqueue(tx, store, 'put', record);
  if (draftKey) await tx.delete('vaultState', draftKey);
  return record;
}

export async function removeRecord(tx, store, id) {
  const existing = await tx.get(store, id);
  if (!existing) return;
  await tx.delete(store, id);
  await enqueue(tx, store, 'delete', { id, rev: existing.rev + 1, updatedAt: Date.now() });
}

export const pruneRevisions = (vault, keep) => vault.run(['revisions'], 'readwrite', async (tx) => {
  const owners = new Map();
  await tx.each('revisions', ({ resource, resourceId }) => owners.set(`${resource}:${resourceId}`, [resource, resourceId]));
  let removed = 0;
  for (const owner of owners.values()) removed += await trimResource(tx, ...owner, keep);
  return removed;
});

export const listRevisions = (vault, resource, resourceId) => vault.run(['revisions'], 'readonly', async (tx) => {
  const keys = await tx.keys('revisions', 'by_resource', [resource, resourceId]);
  return (await Promise.all(keys.map((key) => tx.get('revisions', key)))).sort((a, b) => a.createdAt - b.createdAt);
});
