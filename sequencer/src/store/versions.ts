// Older copies of each show, kept by themselves (R30-3): "cue 14 as it was yesterday". IndexedDB
// `luxdmx-versions` (a database of its own: the shows' database and its upgrades stay as they
// are), two stores like the shows have: `meta` for the list and `data` for the show text, gzip'd
// where the browser can (CompressionStream: a 500 KB play is about 30 KB). Bounded per show:
// at most MAX_PER_SHOW versions and MAX_BYTES_PER_SHOW stored bytes, the oldest go first (pinned
// ones never go: five guests a day editing the house show pushed the morning's out, R32-4).
// Without IndexedDB (a private window that blocks it, the unit tests) they're kept in memory,
// for as long as the page is open, and `memoryOnly` says so.

export type VersionWhy = 'session' | 'timed' | 'hand' | 'replace' | 'renumber' | 'restore' | 'import' | 'house';
export interface VersionMeta {
  id: string;
  show: string;            // the show's id in this browser (as in Shows)
  at: string;              // ISO time it was kept
  why: VersionWhy;
  label?: string;          // a name given by hand, or what it was kept before ("Before going back to Tuesday 14:02")
  name: string;            // the show's name then
  cues: number;
  fixtures: number;
  size: number;            // bytes stored
  sum: string;             // a fingerprint of the text (the same show twice in a row isn't kept twice)
  pinned?: true;           // a pinned one (the house version, R32-4): never goes for the limits below
  by?: string;             // who was on when it was kept ("who's on today", R38-8), when a name was given
  normal?: true;           // the normal one ("Normal Sunday", R38-8): what the start compares the show with; one per show, pinned
}
interface DataRec { id: string; enc: 'gzip' | 'text'; data: ArrayBuffer | string }

export const MAX_PER_SHOW = 40;
export const MAX_BYTES_PER_SHOW = 10_000_000;

const DB = 'luxdmx-versions';
let dbp: Promise<IDBDatabase | null> | null = null;
export let memoryOnly = false;
const mem = { meta: new Map<string, VersionMeta>(), data: new Map<string, DataRec>() };

function db(): Promise<IDBDatabase | null> {
  if (!dbp) dbp = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') { memoryOnly = true; resolve(null); return; }
    let req: IDBOpenDBRequest;
    try { req = indexedDB.open(DB, 1); } catch { memoryOnly = true; resolve(null); return; }
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'id' }).createIndex('show', 'show');
      if (!d.objectStoreNames.contains('data')) d.createObjectStore('data', { keyPath: 'id' });
    };
    req.onsuccess = () => { const d = req.result; d.onversionchange = () => { d.close(); dbp = null; }; resolve(d); };
    req.onerror = () => { memoryOnly = true; resolve(null); };
    req.onblocked = () => { /* an older tab: it lets go on its next save */ };
  });
  return dbp;
}
function done(t: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => { t.oncomplete = () => resolve(); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error ?? new Error('The browser threw the change away')); });
}
const req = <T>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

// (gzip where the browser has it; the text as it is where it hasn't, or it fails)
async function pack(text: string): Promise<ArrayBuffer | null> {
  try {
    if (typeof CompressionStream === 'undefined') return null;
    const s = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    return await new Response(s).arrayBuffer();
  } catch { return null; }
}
async function unpack(r: DataRec): Promise<string> {
  if (r.enc === 'text') return r.data as string;
  const s = new Blob([r.data as ArrayBuffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(s).text();
}

export async function listVersions(show: string): Promise<VersionMeta[]> {
  const d = await db();
  let all: VersionMeta[];
  if (!d) all = [...mem.meta.values()].filter((m) => m.show === show);
  else { const t = d.transaction('meta', 'readonly'); all = await req(t.objectStore('meta').index('show').getAll(show) as IDBRequest<VersionMeta[]>); }
  return all.sort((a, b) => b.at.localeCompare(a.at));
}
// every version kept, of every show (also one whose show is gone): what songs they name (R33-10)
export async function allVersionIds(): Promise<string[]> {
  const d = await db();
  if (!d) return [...mem.meta.keys()];
  return (await req(d.transaction('meta', 'readonly').objectStore('meta').getAllKeys())).map(String);
}
export async function readVersion(id: string): Promise<string | undefined> {
  const d = await db();
  const r = d ? await req(d.transaction('data', 'readonly').objectStore('data').get(id) as IDBRequest<DataRec | undefined>) : mem.data.get(id);
  return r ? unpack(r) : undefined;
}
// Keep this text as a version; the oldest beyond the limits go. Returns what was kept (the newest
// version when it's this very text already); throws when the browser refused it (full).
export async function putVersion(meta: Omit<VersionMeta, 'size'>, text: string): Promise<VersionMeta | undefined> {
  const have = await listVersions(meta.show);
  // (the same text as the newest: that one is the show as it is, nothing new written; it's returned,
  // so "kept as a version" stays true, R38-5)
  if (have[0]?.sum === meta.sum && meta.why !== 'hand' && !meta.pinned) return have[0];
  const gz = await pack(text);
  const rec: DataRec = gz ? { id: meta.id, enc: 'gzip', data: gz } : { id: meta.id, enc: 'text', data: text };
  const m: VersionMeta = { ...meta, size: gz ? gz.byteLength : text.length * 2 };
  // (the oldest past the limits, never the one just kept)
  // (the pinned ones aren't counted and never go)
  const keep = [m, ...have.filter((v) => !v.pinned)], drop: string[] = [];
  let bytes = 0;
  keep.forEach((v, i) => { bytes += v.size; if (i > 0 && !v.pinned && (i >= MAX_PER_SHOW || bytes > MAX_BYTES_PER_SHOW)) drop.push(v.id); });
  const d = await db();
  if (!d) {
    mem.meta.set(m.id, m); mem.data.set(m.id, rec);
    for (const id of drop) { mem.meta.delete(id); mem.data.delete(id); }
    return m;
  }
  const t = d.transaction(['meta', 'data'], 'readwrite');
  t.objectStore('meta').put(m); t.objectStore('data').put(rec);
  for (const id of drop) { t.objectStore('meta').delete(id); t.objectStore('data').delete(id); }
  await done(t);
  return m;
}
// Pin a version (it never goes) or let it go like the others; with a label (the house version's name)
export async function pinVersion(id: string, on: boolean, label?: string): Promise<VersionMeta | undefined> {
  const d = await db();
  const m = d ? await req(d.transaction('meta', 'readonly').objectStore('meta').get(id) as IDBRequest<VersionMeta | undefined>) : mem.meta.get(id);
  if (!m) return undefined;
  const n: VersionMeta = { ...m, ...(label !== undefined ? { label } : {}) };
  // (unpinned, it can go for the limits: so it's not the normal one any more, R38-8)
  if (on) n.pinned = true; else { delete n.pinned; delete n.normal; }
  if (!d) { mem.meta.set(id, n); return n; }
  const t = d.transaction('meta', 'readwrite');
  t.objectStore('meta').put(n);
  await done(t);
  return n;
}
// Change what a version says about itself (its name, who made it); undefined: it's gone
export async function editVersion(id: string, f: (m: VersionMeta) => VersionMeta): Promise<VersionMeta | undefined> {
  const d = await db();
  const m = d ? await req(d.transaction('meta', 'readonly').objectStore('meta').get(id) as IDBRequest<VersionMeta | undefined>) : mem.meta.get(id);
  if (!m) return undefined;
  const n = f({ ...m });
  if (!d) { mem.meta.set(id, n); return n; }
  const t = d.transaction('meta', 'readwrite');
  t.objectStore('meta').put(n);
  await done(t);
  return n;
}
// The normal version of a show (R38-8): this one, pinned and named; no other of the show is any more
export async function setNormal(show: string, id: string, label: string): Promise<VersionMeta | undefined> {
  for (const v of (await listVersions(show)).filter((x) => x.normal && x.id !== id)) await editVersion(v.id, (m) => { delete m.normal; return m; });
  return editVersion(id, (m) => ({ ...m, label, pinned: true, normal: true }));
}
// The one the start compares the show with: the one made the normal one, or else the house version
// of guest mode (the newest of either)
export const normalOf = (list: VersionMeta[]): VersionMeta | undefined => list.find((v) => v.normal) ?? list.find((v) => v.pinned && v.why === 'house');

// (`keep`: one that stays whatever show it's of, the house version guest mode comes back to, R38-3)
export async function deleteVersions(show: string, keep?: string): Promise<void> {
  const ids = (await listVersions(show)).map((v) => v.id).filter((id) => id !== keep);
  const d = await db();
  if (!d) { for (const id of ids) { mem.meta.delete(id); mem.data.delete(id); } return; }
  const t = d.transaction(['meta', 'data'], 'readwrite');
  for (const id of ids) { t.objectStore('meta').delete(id); t.objectStore('data').delete(id); }
  await done(t);
}
// For a backup (R38-6): every pinned version of these shows (the house version, the ones kept by hand)
export async function pinnedOf(shows: string[]): Promise<{ meta: VersionMeta; text: string }[]> {
  const out: { meta: VersionMeta; text: string }[] = [];
  for (const show of shows) for (const m of (await listVersions(show)).filter((v) => v.pinned)) {
    const text = await readVersion(m.id).catch(() => undefined);
    if (text) out.push({ meta: m, text });
  }
  return out;
}
// ...and back: a version from a backup put in as it was (its time, its name, pinned), under the show
// it belongs to here now; one that's here already (its id, or the same text kept at the same time) isn't
// put in twice. True: it went in.
export async function addVersion(meta: VersionMeta, text: string): Promise<boolean> {
  const have = await listVersions(meta.show);
  if (have.some((v) => v.id === meta.id || (v.at === meta.at && v.sum === meta.sum))) return false;
  const gz = await pack(text);
  const rec: DataRec = gz ? { id: meta.id, enc: 'gzip', data: gz } : { id: meta.id, enc: 'text', data: text };
  const m: VersionMeta = { ...meta, size: gz ? gz.byteLength : text.length * 2 };
  const d = await db();
  if (!d) { mem.meta.set(m.id, m); mem.data.set(m.id, rec); return true; }
  const t = d.transaction(['meta', 'data'], 'readwrite');
  t.objectStore('meta').put(m); t.objectStore('data').put(rec);
  await done(t);
  return true;
}

// The store is full (R38-5): the oldest automatic versions of every show go (as it opened, while
// editing, before something big), half of them, never a pinned one or one kept by hand. How many went.
export const AUTOMATIC: VersionWhy[] = ['session', 'timed', 'renumber', 'restore', 'replace', 'import'];
export async function makeRoom(): Promise<number> {
  const d = await db();
  const all = d ? await req(d.transaction('meta', 'readonly').objectStore('meta').getAll() as IDBRequest<VersionMeta[]>) : [...mem.meta.values()];
  const auto = all.filter((v) => !v.pinned && AUTOMATIC.includes(v.why)).sort((a, b) => a.at.localeCompare(b.at));
  const drop = auto.slice(0, Math.ceil(auto.length / 2)).map((v) => v.id);
  if (!drop.length) return 0;
  if (!d) { for (const id of drop) { mem.meta.delete(id); mem.data.delete(id); } return drop.length; }
  const t = d.transaction(['meta', 'data'], 'readwrite');
  for (const id of drop) { t.objectStore('meta').delete(id); t.objectStore('data').delete(id); }
  await done(t);
  return drop.length;
}
// what all versions of a show take in the browser
export const versionsBytes = (list: VersionMeta[]) => list.reduce((n, v) => n + v.size, 0);
