import { EngineError } from '../engine/mathx.js';
import { applyMigrations } from './migrate.js';
import { DB_NAME, DB_VERSION, STORES, STORE_NAMES } from './schema.js';

const settled = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const storageError = (error, names) =>
  new EngineError('STORAGE_FAILED', `Storage failed in ${names.join(', ')}: ${error?.name ?? 'transaction aborted'}.`);

const prefixRange = (prefix) => IDBKeyRange.bound(prefix, `${prefix}\uffff`);

function idbAccess(tx) {
  const source = (name, index) => (index ? tx.objectStore(name).index(index) : tx.objectStore(name));
  return {
    get: (name, key) => settled(tx.objectStore(name).get(key)),
    put: (name, record) => settled(tx.objectStore(name).put(record)),
    delete: (name, key) => settled(tx.objectStore(name).delete(key)),
    clear: (name) => settled(tx.objectStore(name).clear()),
    all: (name) => settled(tx.objectStore(name).getAll()),
    count: (name) => settled(tx.objectStore(name).count()),
    keys: (name, index, query) => settled(source(name, index).getAllKeys(query)),
    prefix: (name, prefix) => settled(tx.objectStore(name).getAll(prefixRange(prefix))),
    prefixKeys: (name, prefix) => settled(tx.objectStore(name).getAllKeys(prefixRange(prefix))),
    each: (name, visit) => new Promise((resolve, reject) => {
      const request = tx.objectStore(name).openCursor();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        if (!request.result) return resolve();
        visit(request.result.value);
        return request.result.continue();
      };
    })
  };
}

export async function openVault({ factory = globalThis.indexedDB, name = DB_NAME } = {}) {
  const db = await new Promise((resolve, reject) => {
    const request = factory.open(name, DB_VERSION);
    request.onupgradeneeded = ({ oldVersion }) => applyMigrations(request.result, request.transaction, oldVersion);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(storageError(request.error, [name]));
    request.onblocked = () => reject(new EngineError('STORAGE_BLOCKED', 'Close other STITCH-WRIGHT tabs, then reload.'));
  });
  db.onversionchange = () => db.close();
  return {
    persistent: true,
    name: db.name,
    version: db.version,
    storeNames: [...db.objectStoreNames],
    run: (names, mode, work) => new Promise((resolve, reject) => {
      const tx = db.transaction(names, mode);
      let result;
      let failure;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure instanceof EngineError ? failure : storageError(tx.error ?? failure, names));
      work(idbAccess(tx)).then((value) => { result = value; }, (error) => {
        failure = error;
        try {
          tx.abort();
        } catch {
          reject(error);
        }
      });
    }),
    close: () => db.close(),
    destroy: async () => {
      db.close();
      await new Promise((resolve, reject) => {
        const request = factory.deleteDatabase(name);
        request.onsuccess = resolve;
        request.onerror = () => reject(storageError(request.error, [name]));
        request.onblocked = () => reject(new EngineError('STORAGE_BLOCKED', 'Close other STITCH-WRIGHT tabs, then reset again.'));
      });
    }
  };
}

const order = (a, b) => (JSON.stringify(a) === JSON.stringify(b) ? 0 : a < b ? -1 : 1);

export function openMemory() {
  let data = new Map(STORE_NAMES.map((name) => [name, new Map()]));
  let chain = Promise.resolve();
  const access = (draft) => {
    const values = (name) => [...draft.get(name).values()];
    const starting = (name, prefix) => [...draft.get(name).keys()].filter((key) => key.startsWith(prefix)).sort();
    return {
      get: async (name, key) => structuredClone(draft.get(name).get(key)),
      put: async (name, record) => { draft.get(name).set(record[STORES[name].keyPath], structuredClone(record)); },
      delete: async (name, key) => { draft.get(name).delete(key); },
      clear: async (name) => draft.get(name).clear(),
      all: async (name) => structuredClone(values(name)),
      count: async (name) => draft.get(name).size,
      keys: async (name, index, query) => {
        const path = STORES[name].indexes[index];
        const indexed = (record) => (Array.isArray(path) ? path.map((key) => record[key]) : record[path]);
        return values(name)
          .filter((record) => query === undefined || order(indexed(record), query) === 0)
          .sort((a, b) => order(indexed(a), indexed(b)) || order(a.id, b.id))
          .map((record) => record.id);
      },
      prefix: async (name, prefix) => starting(name, prefix).map((key) => structuredClone(draft.get(name).get(key))),
      prefixKeys: async (name, prefix) => starting(name, prefix),
      each: async (name, visit) => values(name).forEach((record) => visit(structuredClone(record)))
    };
  };
  return {
    persistent: false,
    name: `${DB_NAME} (temporary memory)`,
    version: DB_VERSION,
    storeNames: STORE_NAMES,
    run: (names, mode, work) => {
      const next = chain.then(async () => {
        const draft = new Map(data);
        names.forEach((name) => draft.set(name, new Map(data.get(name))));
        const result = await work(access(draft));
        if (mode === 'readwrite') data = draft;
        return result;
      });
      chain = next.catch(() => {});
      return next;
    },
    close: () => {},
    destroy: async () => { data = new Map(STORE_NAMES.map((name) => [name, new Map()])); }
  };
}
