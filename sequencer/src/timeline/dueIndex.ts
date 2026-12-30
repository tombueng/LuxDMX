// What's due on a song, every frame, without reading all its items through Svelte's proxies (R52-3:
// due() walked the demo's 529 items through them every frame, and sorted a copy of them all each
// time an effect bar ended). The index (model/timeline.ts dueIndex: plain times, sorted, each with
// its item) is made in a derived value: Svelte knows exactly which items, times and lengths it read, so any change
// to them (a drag, an undo, an item added) makes it again on the next read, and a frame with nothing
// changed only compares version numbers. One per items array, for as long as that array lives.
//
// (Svelte's own `derived` and `get`, with no owner, as app/showText.ts does and for the same reason:
// a `$derived` made while some effect runs goes with that effect and then keeps its old value.)
// A plain array (not the live show's: a test's, a render's copy) has nothing to watch: due() then.
import { derived, get, untrack } from 'svelte/internal/client';
import { due, dueFrom, dueIndex, type DueIndex, type TimelineItem } from '../model/timeline';

interface Signal { parent: unknown; deps?: unknown[] | null }
const memo = new WeakMap<TimelineItem[], Signal | null>();
let made = 0;
// (the tests: how many indexes were made)
export const indexesMade = () => made;

function indexFor(items: TimelineItem[]): DueIndex | null {
  let d = memo.get(items);
  if (d === null) return null;
  if (!d) {
    d = (derived as (f: () => DueIndex) => Signal)(() => { made++; return dueIndex(items); });
    d.parent = null;
  }
  const ix = untrack(() => (get as (s: Signal) => DueIndex)(d!));
  // (nothing read through a proxy: not the live show's array)
  if (!memo.has(items)) memo.set(items, d.deps?.length ? d : null);
  return memo.get(items) ? ix : null;
}
// what due(items, from, to) gives, from the index
export function dueNow(items: TimelineItem[], from: number, to: number): TimelineItem[] {
  if (to <= from) return [];
  const ix = indexFor(items);
  return ix ? dueFrom(ix, from, to) : due(items, from, to);
}
