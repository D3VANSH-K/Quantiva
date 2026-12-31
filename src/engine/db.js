/** Tiny zero-dependency IndexedDB store for shops, event slips, save points & settings. */

const DB_NAME = 'quantiva-store';
const DB_VERSION = 1;
const STORES = ['shops', 'events', 'savepoints', 'meta'];

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) {
          const opts = name === 'meta' ? { keyPath: 'key' } : { keyPath: 'id' };
          const os = db.createObjectStore(name, opts);
          if (name === 'events' || name === 'savepoints') {
            os.createIndex('byShop', 'shopId', { unique: false });
          }
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function run(storeName, mode, fn) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = fn(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

export const idb = {
  getAll: (store) => run(store, 'readonly', (os) => os.getAll()),
  get: (store, key) => run(store, 'readonly', (os) => os.get(key)),
  put: (store, value) => run(store, 'readwrite', (os) => os.put(value)),
  del: (store, key) => run(store, 'readwrite', (os) => os.delete(key)),
  getByIndex: (store, indexName, value) =>
    run(store, 'readonly', (os) => os.index(indexName).getAll(value)),
  clear: (store) => run(store, 'readwrite', (os) => os.clear()),
};

export async function getMeta(key, fallback = null) {
  const row = await idb.get('meta', key).catch(() => null);
  return row ? row.value : fallback;
}

export async function setMeta(key, value) {
  await idb.put('meta', { key, value });
}

export async function deleteShopRecords(shopId) {
  await idb.del('shops', shopId);
  const events = await idb.getByIndex('events', 'byShop', shopId);
  for (const ev of events) await idb.del('events', ev.id);
  const cps = await idb.getByIndex('savepoints', 'byShop', shopId);
  for (const cp of cps) await idb.del('savepoints', cp.id);
}
