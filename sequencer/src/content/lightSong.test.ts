import { describe, expect, it } from 'vitest';
import { lightSong, looksFor, movesOf, partsIn } from './lightSong';
import { litChanged, litWayOf } from './litIds';
import { emptyShow } from '../model/format';
import type { Cue, Show } from '../model/types';
import type { Timeline } from '../model/timeline';

const cue = (id: string, level: number, more: Partial<Cue> = {}): Cue => ({ id, name: id, values: Object.fromEntries(['a', 'b', 'c', 'd'].map((f) => [f, { intensity: level, color: { r: 1, g: 0, b: 0 } }])), fade: 1, advance: { mode: 'manual' }, ...more });
function show(): Show {
  const s = emptyShow();
  s.effects = [{ id: 'mv', name: 'Circle', kind: 'circle', fixtures: ['a'], params: {} }, { id: 'ch', name: 'Chase', kind: 'chase', fixtures: ['a'], params: {} }];
  s.cueLists = [{ id: 'l', name: 'Looks', end: 'stop', cues: [cue('full', 1, { effects: ['ch'] }), cue('dark', 0), cue('low', 0.2), cue('mid', 0.5), cue('high', 0.9), cue('flames', 1, { values: { a: { flame: 1 } } })] }];
  return s;
}
const song: Timeline = { duration: 200, bpm: 120, items: [], sections: [
  { name: 'Intro', at: 0 }, { name: 'Verse 1', at: 16 }, { name: 'Chorus 1', at: 48 }, { name: 'Verse 2', at: 80 }, { name: 'Chorus 2', at: 112 }, { name: 'Break', at: 128 }, { name: 'Chorus 3', at: 144 }, { name: 'Outro', at: 176 }] };

describe('light this song for me', () => {
  const s = show(), looks = looksFor(s, s.cueLists[0], 4);
  const at = (l: ReturnType<typeof lightSong>, t: number) => { const i = l.items.find((x) => x.at === t && x.lane === 'list:l'); return i?.do.do === 'goto' ? i.do.cue : undefined; };
  it('its looks from quiet to big: not the dark one, nothing that fires', () => {
    expect(looks.map((c) => c.id)).toEqual(['low', 'mid', 'high', 'full']);
    expect(movesOf(s).map((e) => e.id)).toEqual(['mv']);
  });
  it('quiet on the intro, the same on each chorus, the biggest on the last, dark at the end', () => {
    const l = lightSong(song, 'l', looks, movesOf(s));
    expect(at(l, 0)).toBe('low');
    expect(at(l, 48)).toBe(at(l, 112));
    expect(['high', 'full']).toContain(at(l, 48));
    expect(at(l, 144)).toBe('full');
    expect(l.items.at(-1)).toMatchObject({ do: { do: 'release', list: 'l' }, at: 196 });
    expect(l.items.filter((i) => i.lane === 'fx').map((i) => [i.at, i.len])).toEqual([[48, 32], [112, 16], [144, 32]]);
    const gotos = l.items.filter((i) => i.do.do === 'goto').map((i) => (i.do as { cue: string }).cue);
    gotos.forEach((c, i) => i && expect(c).not.toBe(gotos[i - 1]));      // (a change is a change)
    expect(new Set(l.items.map((i) => i.id)).size).toBe(l.items.length);
  });
  it('the same every time; another way is another show on the same parts', () => {
    const plain = JSON.stringify(lightSong(song, 'l', looks, [])), others = [1, 2, 3].map((w) => JSON.stringify(lightSong(song, 'l', looks, [], w).items.map((i) => [i.at, i.do])));
    expect(JSON.stringify(lightSong(song, 'l', looks, []))).toBe(plain);
    expect(new Set(others).size).toBeGreaterThan(1);
  });
  it('no parts, no tempo, one look: still something, in order and inside the song', () => {
    for (const t of [{ duration: 180, items: [] }, { duration: 180, bpm: 128, offset: 0.4, items: [] }, { duration: 8, items: [] }] as Timeline[]) {
      const l = lightSong(t, 'l', looks, []);
      expect(partsIn(t).found).toBe(false);
      expect(l.items.length).toBeGreaterThan(1);
      l.items.forEach((x, i) => { expect(x.at).toBeGreaterThanOrEqual(i ? l.items[i - 1].at : 0); expect(x.at).toBeLessThan(t.duration); });
    }
    expect(lightSong(song, 'l', looks.slice(0, 1), []).items).toHaveLength(2);
  });
  it('a blinder look is no quiet one, and one with two of the lights waits for a hand', () => {
    const t = show();
    t.cueLists[0].cues.push({ ...cue('blind', 1), values: { a: { intensity: 1, color: { r: 1, g: 1, b: 1 } } } });
    expect(looksFor(t, t.cueLists[0], 4).map((c) => c.id)).not.toContain('blind');
    t.cueLists[0].cues = t.cueLists[0].cues.filter((c) => c.id === 'low' || c.id === 'blind');         // (nothing else to take: it's the big one)
    expect(looksFor(t, t.cueLists[0], 4).map((c) => c.id)).toEqual(['low', 'blind']);
  });
  it('hard on the chorus, soft on the break; in a set it ends on a quiet look, not in the dark', () => {
    const l = lightSong(song, 'l', looks, [], 0, true), fadeAt = (t: number) => (l.items.find((i) => i.at === t)!.do as { fade?: number }).fade;
    expect([fadeAt(48), fadeAt(128)]).toEqual([0, undefined]);
    expect(l.items.some((i) => i.do.do === 'release')).toBe(false);
    expect(at(l, l.items.at(-1)!.at)).toBe('low');
  });
  it('knows what a hand changed since: moved, stretched, gone', () => {
    const items = lightSong(song, 'l', looks, movesOf(s), 2).items;
    expect([litWayOf(items), litChanged(items)]).toEqual([2, 0]);
    expect(litChanged(items.map((i, k) => (k === 1 ? { ...i, at: i.at + 1 } : i)))).toBe(1);
    expect(litChanged(items.slice(1))).toBe(1);
    expect(litWayOf([])).toBeUndefined();
  });
});
