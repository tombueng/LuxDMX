// Which kind of port plays a universe, and lights on the wrong one (R39-4) or on none (R39-7).
import { describe, expect, it } from 'vitest';
import { boxUnis, firstDmx, misplaced, pixelRun, someNames, uniRanges, unplayed, wrongPort } from './portCheck';
import { emptyShow } from './format';
import { modeOf, typeMap } from './library';
import { pixelShape } from './library';
import type { Fixture, Show } from './types';

// the box of review 39: DMX outputs on 0 and 1, a pixel port from 10 over 24 universes
const BOX = { state: 'ready', outputs: [{ en: true, uni: 0 }, { en: true, uni: 1 }], pixels: Array.from({ length: 24 }, (_, k) => 10 + k) };

function rig(): Show {
  const s = emptyShow();
  s.fixtureTypes.push(pixelShape('w32', 'Wall 32x16', { kind: 'matrix', cols: 32, rows: 16, zigzag: true }));
  s.fixtures.push(
    { id: 'par', name: 'PAR', typeId: 'gen-drgb', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as Fixture,
    { id: 'wall', name: 'Wall', typeId: 'w32', mode: '', universe: 0, address: 1, x: 0.5, y: 0.9 } as Fixture,
    { id: 'strip', name: 'Strip', typeId: 'gen-strip170', mode: '', universe: 10, address: 1, x: 0.5, y: 0.9 } as Fixture,
    { id: 'lost', name: 'Head', typeId: 'gen-mover8', mode: '', universe: 12, address: 1, x: 0.5, y: 0.2 } as Fixture,
  );
  return s;
}
const lookups = (s: Show) => { const t = typeMap(s); return { mode: (f: Fixture) => modeOf(t.get(f.typeId), f.mode), type: (f: Fixture) => t.get(f.typeId) }; };

describe('which kind of port plays a universe', () => {
  it('a ready box that says its ports; none that says: nothing to check against', () => {
    const u = boxUnis([BOX])!;
    expect([...u.dmx]).toEqual([0, 1]);
    expect(u.pixel.has(10) && u.pixel.has(33) && !u.pixel.has(34)).toBe(true);
    expect(boxUnis([{ ...BOX, state: 'lost' }])).toBeNull();
    expect(boxUnis([{ state: 'ready', outputs: [], pixels: [] }])).toBeNull();
    expect(boxUnis([])).toBeNull();
    expect(firstDmx(u)).toBe(0);
  });
  it('a pixel light goes on the first free run of the pixel port that fits it', () => {
    const u = boxUnis([BOX])!, taken = new Set(Array.from({ length: 20 }, (_, k) => 10 + k));     // 20 strips on 10..29
    const free = (x: number, n: number) => { for (let k = 0; k < n; k++) if (taken.has(x + k)) return false; return true; };
    expect(pixelRun(u, 4, free)).toBe(30);           // the 32x16 wall: 30..33
    expect(pixelRun(u, 5, free)).toBeUndefined();     // no room for five
    expect(pixelRun(u, 1, () => true)).toBe(10);
  });
  it('lights on the wrong kind of port: pixel data on a DMX output, a DMX light where only LEDs listen', () => {
    const s = rig(), { mode, type } = lookups(s), u = boxUnis([BOX]);
    const m = misplaced(s.fixtures, mode, type, u);
    expect(m).toEqual([
      { id: 'wall', name: 'Wall', unis: [0, 1], pixel: true },
      { id: 'lost', name: 'Head', unis: [12], pixel: false },
    ]);
    // (not here tonight: left out; no box saying: nothing)
    s.fixtures[1].absent = true;
    expect(misplaced(s.fixtures, mode, type, u).map((x) => x.id)).toEqual(['lost']);
    expect(misplaced(s.fixtures, mode, type, null)).toEqual([]);
    expect(wrongPort(true, [0, 1, 2, 3], u)).toEqual([0, 1]);
    expect(wrongPort(false, [10], u)).toEqual([10]);
    expect(wrongPort(false, [0], u)).toEqual([]);
  });
  it('every light on a universe nobody plays, by name', () => {
    const s = emptyShow();
    for (let i = 0; i < 512; i++) s.fixtures.push({ id: `h${i}`, name: `Head ${i + 1}`, typeId: 'gen-mover16', mode: '', universe: Math.floor(i / 42), address: 1 + (i % 42) * 12, x: 0.5, y: 0.5 } as Fixture);
    const { mode } = lookups(s), r = unplayed(s.fixtures, mode, (x) => x <= 1);
    expect(r.unis).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(r.lights.length).toBe(512 - 84);
    expect(uniRanges(r.unis)).toBe('2 to 12');
    expect(someNames(r.lights.map((f) => f.name))).toBe('Head 85, Head 86, Head 87 and 425 more');
  });
  it('universes and names as people read them', () => {
    expect(uniRanges([3, 0, 1, 2, 7, 9, 10])).toBe('0 to 3, 7, 9, 10');
    expect(uniRanges([20, 21])).toBe('20, 21');
    expect(someNames(['A', 'B', 'C', 'D'])).toBe('A, B, C, D');
  });
});
