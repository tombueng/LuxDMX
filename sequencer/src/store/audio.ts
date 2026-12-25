// Big files kept in this browser (IndexedDB): songs for the timeline, 3D models for the stage. They
// are megabytes; the show file only names them. A show opened on another computer asks again.
const DB = 'luxdmx-audio', STORE = 'songs', MODELS = 'models';

function open(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = () => { for (const s of [STORE, MODELS]) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
    r.onblocked = () => fail(new Error('another tab holds an older version of the song store'));
  });
}
// (a song is megabytes: a full disk throws its write away at the commit, and then only `abort`
// fires; waiting for `complete` or `error` alone never ended)
async function put(store: string, key: string, blob: Blob) {
  const db = await open();
  try {
    await new Promise<void>((ok, fail) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).put(blob, key);
      tx.oncomplete = () => ok();
      tx.onerror = () => fail(tx.error);
      tx.onabort = () => fail(tx.error ?? new Error('The browser threw it away (is the disk full?)'));
    });
  } finally { db.close(); }
}
async function get(store: string, key: string): Promise<Blob | undefined> {
  const db = await open();
  try {
    return await new Promise<Blob | undefined>((ok, fail) => { const r = db.transaction(store).objectStore(store).get(key); r.onsuccess = () => ok(r.result as Blob | undefined); r.onerror = () => fail(r.error); });
  } finally { db.close(); }
}
export const putSong = (key: string, blob: Blob) => put(STORE, key, blob);
export const getSong = (key: string) => get(STORE, key);
// the keys of every song kept (which songs of a set have their music here)
export async function songKeys(): Promise<Set<string>> {
  const db = await open();
  try {
    return await new Promise((ok, fail) => { const r = db.transaction(STORE).objectStore(STORE).getAllKeys(); r.onsuccess = () => ok(new Set(r.result.map(String))); r.onerror = () => fail(r.error); });
  } finally { db.close(); }
}
// every song kept, by key, with its size in bytes (Shows: how much the songs take; Free up space)
export async function songSizes(): Promise<Map<string, number>> {
  const db = await open();
  try {
    return await new Promise((ok, fail) => {
      const out = new Map<string, number>(), r = db.transaction(STORE).objectStore(STORE).openCursor();
      r.onsuccess = () => { const c = r.result; if (!c) { ok(out); return; } out.set(String(c.key), (c.value as Blob | undefined)?.size ?? 0); c.continue(); };
      r.onerror = () => fail(r.error);
    });
  } finally { db.close(); }
}
export async function deleteSongs(keys: string[]): Promise<void> {
  if (!keys.length) return;
  const db = await open();
  try {
    await new Promise<void>((ok, fail) => {
      const tx = db.transaction(STORE, 'readwrite'), st = tx.objectStore(STORE);
      for (const k of keys) st.delete(k);
      tx.oncomplete = () => ok(); tx.onerror = () => fail(tx.error); tx.onabort = () => fail(tx.error);
    });
  } finally { db.close(); }
}

// A song is kept under what it is, not what its file is called (R33-1): two pieces whose files are
// both "Track 1.mp3" were one stored recording, and piece 3 started with piece 17's music. The key is
// a fingerprint of the bytes: the same recording twice (a piece danced again, the same file loaded
// into two songs) is kept once, two different ones never share. SHA-256 where the browser has it (a
// secure page: https, localhost); on a plain-http address a fingerprint of our own (cyrb53 twice
// over the bytes, with the length). Keys from before (`<show>:<file name>`) still open (isContentKey).
export const isContentKey = (k: string | undefined) => !!k && /^(sha256|h53)-/.test(k);
export async function contentKey(data: ArrayBuffer | Blob): Promise<string> {
  const buf = data instanceof Blob ? await data.arrayBuffer() : data;
  try {
    if (globalThis.crypto?.subtle) {
      const h = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
      return `sha256-${[...h.subarray(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
    }
  } catch { /* not here: our own below */ }
  return `h53-${buf.byteLength.toString(36)}-${cyrb53(new Uint8Array(buf), 1)}${cyrb53(new Uint8Array(buf), 2)}`;
}
function cyrb53(b: Uint8Array, seed: number): string {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < b.length; i++) { const c = b[i]; h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36).padStart(11, '0');
}
export const putModel = (key: string, blob: Blob) => put(MODELS, key, blob);
export const getModel = (key: string) => get(MODELS, key);
