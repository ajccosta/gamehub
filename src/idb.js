// A tiny key-value store in the browser's IndexedDB, for choices this device keeps between visits.
// Every call settles: where IndexedDB is unavailable (private windows, blocked storage) get gives
// `fallback` and set does nothing.
const DB = "gamehub", STORE = "kv";
let opening = null;

function db() {
  return opening ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function run(mode, use) {
  return db().then(d => new Promise((resolve, reject) => {
    const req = use(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

export async function idbGet(key, fallback) {
  try { const v = await run("readonly", s => s.get(key)); return v === undefined ? fallback : v; } catch { return fallback; }
}
export async function idbSet(key, value) {
  try { await run("readwrite", s => s.put(value, key)); } catch {}
}
