// R52-3: what's due on a song comes from an index made once per change (not every item read through
// Svelte's proxies every frame). It gives exactly what due() gives, in the same order, and it follows
// every change to the items: a drag, an item added or taken out, a bar made longer.
import { describe, expect, it } from 'vitest';
import { flushSync } from 'svelte';
import { due, dueFrom, dueIndex, type TimelineItem } from '../model/timeline';
import { dueNow, indexesMade } from './dueIndex';

// a made-up song: cues, effect bars (some overlapping, some by hand), a blackout, an "off", a moment,
// placed at random but the same every run
function song(n: number, seed = 7): TimelineItem[] {
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const out: TimelineItem[] = [];
  for (let k = 0; k < n; k++) {
    const at = Math.round(r() * 2400) / 10, p = r();
    const fx = `fx${Math.floor(r() * 4)}`;
    const it: TimelineItem = p < 0.4 ? { id: `i${k}`, at, lane: 'cues', do: { do: 'goto', list: 'L', cue: `c${k}` } } as TimelineItem
      : p < 0.75 ? { id: `i${k}`, at, lane: 'fx', len: Math.round(r() * 300) / 10, do: { do: 'effect', effect: fx, on: true, ...(r() < 0.2 ? { hand: true } : {}) } } as TimelineItem
      : p < 0.82 ? { id: `i${k}`, at, lane: 'fx', do: { do: 'effect', effect: fx, on: false } } as TimelineItem
      : p < 0.9 ? { id: `i${k}`, at, lane: 'bo', do: { do: 'blackout', on: r() < 0.5 } } as TimelineItem
      : p < 0.95 ? { id: `i${k}`, at, lane: 'cues', do: { do: 'off' } } as TimelineItem
      : { id: `i${k}`, at, lane: 'burst', do: { do: 'burst', attr: 'strobe', seconds: 1 } } as TimelineItem;
    out.push(it);
  }
  return out;
}
const ids = (a: TimelineItem[]) => a.map((i) => `${i.id}@${i.at}${i.do.do === 'effect' ? (i.do.on ? '+' : '-') : ''}`);

describe('what is due, from the index (R52-3)', () => {
  it('the same items in the same order as due(), frame by frame and over jumps', () => {
    for (const seed of [1, 7, 42, 1234]) {
      const items = song(300, seed), ix = dueIndex(items);
      // frames of 25 ms over the whole song, and some odd windows (ties on a bar's end, everything)
      for (let t = -1; t < 260; t += 0.025) expect(ids(dueFrom(ix, t, t + 0.025))).toEqual(ids(due(items, t, t + 0.025)));
      for (const [a, b] of [[0, 10], [5, 5], [7, 3], [-5, 1e9], [100, Number.POSITIVE_INFINITY]]) expect(ids(dueFrom(ix, a, b))).toEqual(ids(due(items, a, b)));
    }
  });
  it('an effect bar\'s end comes right after its bar at the same moment, as due() has it', () => {
    const items = [
      { id: 'a', at: 2, lane: 'fx', len: 2, do: { do: 'effect', effect: 'x', on: true } },
      { id: 'b', at: 4, lane: 'cues', do: { do: 'goto', list: 'L', cue: 'c' } },
      { id: 'c', at: 3, lane: 'fx', len: 1, do: { do: 'effect', effect: 'y', on: true } },
    ] as TimelineItem[];
    expect(ids(dueFrom(dueIndex(items), 1, 5))).toEqual(ids(due(items, 1, 5)));
    expect(ids(dueFrom(dueIndex(items), 1, 5))).toEqual(['a@2+', 'c@3+', 'a:end@4-', 'b@4', 'c:end@4-']);
  });
  it('on the live show: made once, then only again when the items change', () => {
    const tl = $state({ items: song(200) });
    const before = indexesMade();
    for (let t = 0; t < 30; t += 0.025) dueNow(tl.items, t, t + 0.025);
    expect(indexesMade() - before).toBe(1);
    // a drag: one item to another time
    const moved = tl.items[10];
    moved.at = 12.345;
    flushSync();
    expect(ids(dueNow(tl.items, 12.3, 12.4))).toEqual(ids(due(tl.items, 12.3, 12.4)));
    expect(dueNow(tl.items, 12.3, 12.4).map((i) => i.id)).toContain(moved.id);
    // added, taken out, a bar made longer
    tl.items.push({ id: 'new', at: 50.5, lane: 'cues', do: { do: 'goto', list: 'L', cue: 'n' } } as TimelineItem);
    expect(dueNow(tl.items, 50, 51).map((i) => i.id)).toContain('new');
    tl.items.splice(tl.items.findIndex((i) => i.id === 'new'), 1);
    expect(dueNow(tl.items, 50, 51).map((i) => i.id)).not.toContain('new');
    const bar = tl.items.find((i) => i.do.do === 'effect' && i.do.on && i.len !== undefined)!;
    bar.len = (bar.len ?? 0) + 0.5;
    for (let t = 0; t < 250; t += 0.5) expect(ids(dueNow(tl.items, t, t + 0.5))).toEqual(ids(due(tl.items, t, t + 0.5)));
    // (the items themselves, as due() gives them: what plays reads their action and id)
    expect(dueNow(tl.items, moved.at - 0.01, moved.at)[0]).toBe(due(tl.items, moved.at - 0.01, moved.at)[0]);
  });
  it('a plain array (a test\'s, a render\'s copy) goes by due() itself: a change to it is never missed', () => {
    const items = song(50);
    expect(ids(dueNow(items, 0, 300))).toEqual(ids(due(items, 0, 300)));
    items[0].at = 299.9;
    expect(ids(dueNow(items, 299, 300))).toEqual(ids(due(items, 299, 300)));
  });
});
