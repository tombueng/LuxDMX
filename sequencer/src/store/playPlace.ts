// Where the show is, kept so it survives a killed browser (R51-1). localStorage is written to disk
// late (Chromium commits it lazily and rate-limits the commits): a browser killed in act 2 came back
// one to three cues behind, or with nothing at all and the Preset as the next GO. This is a small
// IndexedDB record per show, written whenever the play position changes (every GO, Back, jump,
// release, a cue that follows by itself) and asked to reach the disk before it counts
// (`durability: 'strict'`, settled on the transaction's `complete`). A cold start reads it next to
// the localStorage copy and the tab's own and takes the newest (app/resume.svelte.ts).
//
// Its own database (not `luxdmx-sequencer`): no version upgrade of the shows' store waits on it, and
// one that can't be opened costs nothing but the record. Version 1: store `place`, key the show's id.

const DB = 'luxdmx-play', STORE = 'place';
let dbp: Promise<IDBDatabase> | null = null;

// whether this browser has IndexedDB at all (not: whether it works; a read that fails says that)
export const placeKept = () => typeof indexedDB !== 'undefined' && !!indexedDB?.open;

function db(): Promise<IDBDatabase> {
  if (!dbp) dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { const d = req.result; if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE); };
    req.onsuccess = () => { const d = req.result; d.onversionchange = () => { d.close(); dbp = null; }; resolve(d); };
    req.onerror = () => { dbp = null; reject(req.error); };
    req.onblocked = () => { dbp = null; reject(new Error('blocked')); };
  });
  return dbp;
}

export type Place = Record<string, unknown> & { id: string; at: number };

// Writes one at a time, in order; while one is on its way only the newest waiting one goes next
// (a GO and a follow a few ms apart: both are written, the last one last).
let busy = false, waiting: { show: string; rec: Place } | null = null, written = 0;
export const placesWritten = () => written;
export function writePlace(show: string, rec: Place): void {
  if (!placeKept()) return;
  waiting = { show, rec };
  if (!busy) void pump();
}
async function pump() {
  busy = true;
  while (waiting) {
    const w = waiting; waiting = null;
    try {
      const d = await db();
      await new Promise<void>((ok, bad) => {
        // (strict: the browser says complete once it's on the disk, not only handed to the system)
        const t = (d.transaction as (s: string, m: IDBTransactionMode, o?: { durability: string }) => IDBTransaction)(STORE, 'readwrite', { durability: 'strict' });
        t.objectStore(STORE).put(w.rec, w.show);
        t.oncomplete = () => ok();
        t.onerror = () => bad(t.error);
        t.onabort = () => bad(t.error ?? new Error('aborted'));
      });
      written++;
    } catch { /* a full or broken store: the cold start sees an older record or none, and says it can't be sure */ }
  }
  busy = false;
}
// Settled once everything asked for is written (tests, and the page going away)
export async function placeSettled(): Promise<void> {
  for (let i = 0; i < 200 && (busy || waiting); i++) await new Promise((r) => setTimeout(r, 5));
}

// The record for a show: undefined when there is none, 'failed' when the store couldn't be read
// (then nothing is known for sure).
export async function readPlace(show: string): Promise<Place | undefined | 'failed'> {
  if (!placeKept()) return 'failed';
  try {
    const d = await db();
    return await new Promise((ok, bad) => {
      const t = d.transaction(STORE, 'readonly'), r = t.objectStore(STORE).get(show);
      t.oncomplete = () => { const v = r.result as unknown; ok(v && typeof v === 'object' && typeof (v as Place).id === 'string' && typeof (v as Place).at === 'number' ? v as Place : undefined); };
      t.onerror = () => bad(t.error);
      t.onabort = () => bad(t.error);
    });
  } catch { return 'failed'; }
}
export async function forgetPlace(show: string): Promise<void> {
  if (!placeKept()) return;
  try { const d = await db(); await new Promise<void>((ok) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).delete(show); t.oncomplete = () => ok(); t.onerror = () => ok(); t.onabort = () => ok(); }); } catch { /* fine */ }
}
