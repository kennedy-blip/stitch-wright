import { STORES } from './schema.js';

function createStore(db, name) {
  const { keyPath, indexes } = STORES[name];
  const store = db.createObjectStore(name, { keyPath });
  for (const [index, path] of Object.entries(indexes)) store.createIndex(index, path);
}

export function upgradePatternV1(record) {
  const { bodyMm, easeMm, ...rest } = record;
  if (rest.measurements) return rest;
  const main = { key: 'main', label: 'Main measurement', bodyMm: bodyMm || 0, easeMm: easeMm || 0, axis: 'stitch', applyRepeat: false };
  return { ...rest, nameLower: rest.nameLower ?? rest.name.toLowerCase(), measurements: [main], repeat: null };
}

export function applyMigrations(db, tx, oldVersion) {
  if (oldVersion < 1) {
    Object.keys(STORES).forEach((name) => createStore(db, name));
    return;
  }
  if (oldVersion < 2) {
    createStore(db, 'charts');
    const patterns = tx.objectStore('patterns');
    if (!patterns.indexNames.contains('by_name')) patterns.createIndex('by_name', 'nameLower');
    patterns.openCursor().onsuccess = ({ target }) => {
      const cursor = target.result;
      if (!cursor) return;
      cursor.update(upgradePatternV1(cursor.value));
      cursor.continue();
    };
  }
}
