// R44-8: Show it off on an odd rig (two moving heads, a pixel bar, no band): the stage changed twice
// in 64 s and the heads never moved. Busy: a look every few bars and the heads moving on every part
// but the intro and the outro; the same every time (deterministic); the DJ's looks move and chase.
import { describe, expect, it } from 'vitest';
import { lightSong, looksFor, movesOf } from './lightSong';
import { djLooks } from './looks';
import { emptyShow } from '../model/format';
import { sectionStarts, BAR_S, DEMO_SECONDS, DEMO_BPM } from '../timeline/beat';
import type { Show } from '../model/types';
import type { Timeline } from '../model/timeline';

function rig(): Show {
  const s = emptyShow();
  s.fixtures = [
    { id: 'h1', name: 'Head 1', typeId: 'gen-wash', mode: '', universe: 0, address: 1, x: 0.2, y: 0.2 },
    { id: 'h2', name: 'Head 2', typeId: 'gen-wash', mode: '', universe: 0, address: 20, x: 0.8, y: 0.2 },
    { id: 'b', name: 'Bar', typeId: 'gen-bar12', mode: '', universe: 0, address: 40, x: 0.5, y: 0.3 },
    { id: 'p', name: 'PAR', typeId: 'gen-drgbw', mode: '', universe: 0, address: 100, x: 0.5, y: 0.1 },
  ] as Show['fixtures'];
  return s;
}
const caps = (id: string) => ({ color: true, position: id.startsWith('h'), cct: false, light: true, cells: id === 'b' });
const demo: Timeline = { duration: DEMO_SECONDS, bpm: DEMO_BPM, items: [], demo: true, sections: sectionStarts().map((x) => ({ name: x.name, at: x.at, energy: x.energy })) } as Timeline;

describe('Show it off is busy (R44-8)', () => {
  const s = rig(), { list, effects } = djLooks(s, caps, (p) => `${p}${Math.random().toString(36).slice(2, 6)}`);
  s.cueLists = [list]; s.effects = effects;
  const looks = looksFor(s, list, 4);
  it('the DJ looks: the heads move in them (an effect on the heads), a chase runs on the bar', () => {
    expect(looks.length).toBeGreaterThan(3);
    const onHeads = effects.filter((e) => e.fixtures?.includes('h1'));
    expect(onHeads.length).toBeGreaterThan(0);
    expect(effects.some((e) => e.fixtures?.includes('b'))).toBe(true);
  });
  it('from just before the first drop: a change at least every 4 bars (about 8 s), the heads moving', () => {
    const lit = lightSong(demo, list.id, looks, movesOf(s), 0, false, true);
    const drop = sectionStarts().find((x) => /drop/i.test(x.name))!, from = drop.at - 2 * BAR_S;
    const changes = lit.items.filter((i) => i.lane.startsWith('list:') && i.at >= from && i.at < from + 64);
    expect(changes.length).toBeGreaterThanOrEqual(8);
    const moves = lit.items.filter((i) => i.lane === 'fx' && i.at <= from + 10 && i.at + (i.len ?? 0) > from + 10);
    expect(moves.length).toBeGreaterThan(0);
    // the plain way (a song lit for an evening) is as it was: far fewer
    const plain = lightSong(demo, list.id, looks, movesOf(s), 0, false, false).items.filter((i) => i.lane.startsWith('list:') && i.at >= from && i.at < from + 64);
    expect(plain.length).toBeLessThan(changes.length);
  });
  it('the same every time', () => {
    const a = JSON.stringify(lightSong(demo, list.id, looks, movesOf(s), 0, false, true));
    expect(JSON.stringify(lightSong(demo, list.id, looks, movesOf(s), 0, false, true))).toBe(a);
  });
});
