const DB_NAME = 'bookmark-manager';
// Bumped 1 -> 2 to add the 'categoryAssignments' store (Stage 4) --
// onupgradeneeded only runs on a version increase, so a user with an
// existing v1 database would never get the new store without this.
const DB_VERSION = 2;
const STORE_NAMES = ['results', 'flags', 'backups', 'settings', 'reviewWorkspace', 'manualVerification', 'categoryAssignments'];

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('results')) db.createObjectStore('results', { keyPath: 'url' });
      if (!db.objectStoreNames.contains('flags')) db.createObjectStore('flags', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('backups')) db.createObjectStore('backups', { keyPath: 'backupId', autoIncrement: true });
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('reviewWorkspace')) db.createObjectStore('reviewWorkspace', { keyPath: 'id', autoIncrement: true });
      if (!db.objectStoreNames.contains('manualVerification')) db.createObjectStore('manualVerification', { keyPath: 'url' });
      // Keyed by bookmark id (NOT url) -- same "stable identifier" rule
      // Stage 2's url/duplicate groups already follow, so a manual category
      // assignment survives a title/URL edit of the same bookmark.
      if (!db.objectStoreNames.contains('categoryAssignments')) db.createObjectStore('categoryAssignments', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore(storeName, mode, fn) {
  const db = await openDb();
  const t = db.transaction(storeName, mode);
  const store = t.objectStore(storeName);
  const result = await fn(store);
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

// Narrow adapter point, same pattern as linktest.js's setHttpProbe: the
// default backend is IndexedDB, which lives inside whichever browser
// happens to open the page — fine for the extension (it's that browser's
// own profile), wrong for the portable utility, where persisted data must
// live beside the executable or in a user-chosen folder, not trapped
// inside one browser's profile a USB drive can't carry along. The portable
// build calls setStorageBackend() once at startup with an implementation
// that relays to the local native backend's on-disk files; every caller
// throughout the app (storage.results.put(), storage.flags.get(), etc.)
// is unchanged either way.
let backend = {
  put: (storeName, record) => withStore(storeName, 'readwrite', (s) => reqToPromise(s.put(record))),
  get: (storeName, key) => withStore(storeName, 'readonly', (s) => reqToPromise(s.get(key))),
  getAll: (storeName) => withStore(storeName, 'readonly', (s) => reqToPromise(s.getAll())),
  delete: (storeName, key) => withStore(storeName, 'readwrite', (s) => reqToPromise(s.delete(key))),
  clear: (storeName) => withStore(storeName, 'readwrite', (s) => reqToPromise(s.clear())),
};

export function setStorageBackend(newBackend) {
  backend = newBackend;
}

function makeStoreApi(storeName) {
  return {
    put: (record) => backend.put(storeName, record),
    get: (key) => backend.get(storeName, key),
    getAll: () => backend.getAll(storeName),
    delete: (key) => backend.delete(storeName, key),
    clear: () => backend.clear(storeName),
  };
}

export const results = makeStoreApi('results');
export const flags = makeStoreApi('flags');
export const backups = makeStoreApi('backups');
export const settings = makeStoreApi('settings');
export const reviewWorkspace = makeStoreApi('reviewWorkspace');
export const manualVerification = makeStoreApi('manualVerification');
export const categoryAssignments = makeStoreApi('categoryAssignments');

export async function getSetting(key, defaultValue) {
  const rec = await settings.get(key);
  return rec ? rec.value : defaultValue;
}

export async function setSetting(key, value) {
  return settings.put({ key, value });
}

export async function getResultsByUrl() {
  const all = await results.getAll();
  const map = {};
  for (const r of all) map[r.url] = r;
  return map;
}

export async function getManualVerificationByUrl() {
  const all = await manualVerification.getAll();
  const map = {};
  for (const m of all) map[m.url] = m;
  return map;
}

export async function getCategoryAssignmentsById() {
  const all = await categoryAssignments.getAll();
  const map = {};
  for (const a of all) map[a.id] = a;
  return map;
}

// `items` is the flat list of {id, parentId, index, title, url} being removed.
export async function createBackup(items, reason) {
  return backups.put({ createdAt: Date.now(), reason, items });
}

export async function clearDbForTests() {
  for (const name of STORE_NAMES) {
    // eslint-disable-next-line no-await-in-loop
    await makeStoreApi(name).clear();
  }
}
