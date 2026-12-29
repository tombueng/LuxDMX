// Which record of where the show was a start goes by (R51-1), and whether it can be sure of it.
// Three copies: the tab's own (sessionStorage, a reload of this tab), localStorage (written at once
// but put on the disk late: a killed browser loses its last 20 to 60 s) and the IndexedDB record
// (store/playPlace.ts: written on every change of cue and settled on the disk). The newest wins; a
// cold start that has no durable record, or whose records disagree with the durable one being the
// older, isn't sure: it comes back blind and asks (resume.svelte.ts).

// a list as kept: [id, cue index, level, ...]
export type KeptList = [string, number, ...unknown[]];
export interface Kept { id: string; at: number; lists: KeptList[]; pc?: unknown; [k: string]: unknown }

// where the lists are, in a few characters ("L:4,H:0"): two records agree when this is the same
export const placeKey = (lists: readonly (readonly [string, number, ...unknown[]])[]) => lists.map((l) => `${l[0]}:${l[1]}`).join(',');

export type Picked = { rec: Kept; from: 'tab' | 'local' | 'durable'; cold: boolean; sure: boolean };

// `durable`: this browser keeps the IndexedDB record at all (no IndexedDB: the old way, localStorage
// is all there is and is taken as it is). `idb` 'failed': it couldn't be read (nothing durable known).
// The records passed in are already this show's and recent enough (the caller checks id and age).
export function pickPlace(o: { tab?: Kept | null; local?: Kept | null; idb?: Kept | null | 'failed'; durable: boolean }): Picked | null {
  const idb = o.idb && o.idb !== 'failed' ? o.idb : null;
  // a reload of this tab: its own copy, unless the durable one is clearly newer and somewhere else
  // (a browser that brought the tab back from an old session copy)
  if (o.tab) {
    if (idb && idb.at > o.tab.at + 1500 && placeKey(idb.lists) !== placeKey(o.tab.lists)) return { rec: idb, from: 'durable', cold: true, sure: true };
    return { rec: o.tab, from: 'tab', cold: false, sure: true };
  }
  const local = o.local ?? null;
  if (!o.durable) return local ? { rec: local, from: 'local', cold: true, sure: true } : null;
  if (!local && !idb) return null;
  if (!idb) return { rec: local!, from: 'local', cold: true, sure: false };           // (nothing durable: can't be sure)
  if (!local) return { rec: idb, from: 'durable', cold: true, sure: true };
  const same = placeKey(local.lists) === placeKey(idb.lists);
  // the same place: the newer of the two (localStorage has the song's position and the masters of the
  // last few seconds); another place: the durable one when it's the newer (localStorage lost the last
  // writes), else localStorage, not sure (the durable write didn't happen)
  if (same) return local.at >= idb.at ? { rec: local, from: 'local', cold: true, sure: true } : { rec: idb, from: 'durable', cold: true, sure: true };
  return idb.at >= local.at ? { rec: idb, from: 'durable', cold: true, sure: true } : { rec: local, from: 'local', cold: true, sure: false };
}

// The cues a record names still where it says (the show may be older than the record, or changed
// since): the index of each list's cue by its id when the record kept them. False when a cue it names
// isn't in the show any more (then it isn't sure what's meant).
export function cuesStillThere(rec: Kept, cuesOf: (list: string) => string[] | undefined): boolean {
  const pc = Array.isArray(rec.pc) ? rec.pc : [];
  return rec.lists.every(([id, i], k) => {
    const ids = cuesOf(id);
    if (!ids) return true;                              // (a list gone: left out, as before)
    const want = typeof pc[k] === 'string' ? pc[k] as string : undefined;
    if (!want) return i >= 0 && i < ids.length;
    if (ids[i] === want) return true;
    const j = ids.indexOf(want);
    if (j < 0) return false;
    rec.lists[k] = [id, j, ...rec.lists[k].slice(2)];     // (moved: found by its id)
    return true;
  });
}
