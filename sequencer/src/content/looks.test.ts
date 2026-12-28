import { describe, expect, it } from 'vitest';
import { starterLooks } from './looks';
import { emptyShow } from '../model/format';
import { addStandardPresets } from './presets';
import type { Color, Fixture } from '../model/types';

let n = 0;
const id = (p: string) => `${p}${++n}`;
const fx = (i: string, x: number, typeId: string): Fixture => ({ id: i, name: i, typeId, mode: '', universe: 0, address: 1, x, y: 0.5 });

describe('starter looks', () => {
  const show = emptyShow();
  show.fixtures = [fx('p2', 0.9, 'rgb'), fx('p1', 0.1, 'rgb'), fx('d1', 0.5, 'dim'), fx('fog', 0.95, 'fog')];
  addStandardPresets(show);
  const caps = (fid: string) => ({ color: fid.startsWith('p'), position: false, cct: false, light: fid !== 'fog' });
  const { list, effects } = starterLooks(show, caps, id);
  const cue = (name: string) => list.cues.find((c) => c.name === name)!;

  it('makes the moods, the fog machine stays out of them', () => {
    expect(list.cues.map((c) => c.name)).toEqual(['Warm wash', 'Cool wash', 'Sunset', 'Ocean', 'Red and blue', 'Purple haze', 'Forest', 'Every other', 'Low blue', 'Party']);
    expect(Object.keys(cue('Warm wash').values).sort()).toEqual(['d1', 'p1', 'p2']);
  });
  it('a gradient runs left to right on the stage, whatever the patch order', () => {
    const left = cue('Sunset').values.p1.color as Color, right = cue('Sunset').values.p2.color as Color;
    expect(left.g).toBeGreaterThan(right.g);          // orange on the left
    expect(right.b).toBeGreaterThan(left.b);          // magenta on the right
  });
  it('uses the colour presets where there are some, plain dimmers only get a level', () => {
    const red = show.presets.find((p) => p.name === 'Red')!.id;
    expect(cue('Red and blue').values.p1.color).toEqual({ preset: red });
    expect(cue('Sunset').values.d1).toEqual({ intensity: 0.9 });
  });
  it('the party look brings a rainbow on the colour lights', () => {
    expect(cue('Party').effects).toEqual([effects[0].id]);
    expect(effects[0]).toMatchObject({ kind: 'rainbow', fixtures: ['p1', 'p2'] });
  });
});

// R45-6: with moving heads in the rig, a busker gets movement from the start
describe('starter looks with moving heads (R45-6)', () => {
  const show = emptyShow();
  show.fixtures = [fx('p1', 0.1, 'rgb'), fx('h1', 0.3, 'head'), fx('h2', 0.7, 'head'), fx('p2', 0.9, 'rgb')];
  addStandardPresets(show);
  const caps = (fid: string) => ({ color: true, position: fid.startsWith('h'), cct: false, light: true, aim: { stage: { pan: 0.5, tilt: 0.3 }, crowd: { pan: 0.5, tilt: 0.7 } } });
  let k = 0;
  const made = () => starterLooks(show, caps, (p) => `${p}${++k}`);
  const { list, effects } = made();
  const cue = (name: string) => list.cues.find((c) => c.name === name)!;
  const pos = (name: string) => ['h1', 'h2'].map((h) => [cue(name).values[h].pan, cue(name).values[h].tilt]);
  it('the heads point somewhere else across the looks: fanned out, crossed, over the crowd', () => {
    const spots = new Set(list.cues.map((c) => JSON.stringify(['h1', 'h2'].map((h) => [c.values[h].pan, c.values[h].tilt]))));
    expect(spots.size).toBeGreaterThanOrEqual(4);
    const [l, r] = pos('Sunset');
    expect(l[0] as number).toBeLessThan(r[0] as number);                       // fanned out: the left one to the left
    const [cl, cr] = pos('Red and blue');
    expect(cl[0] as number).toBeGreaterThan(cr[0] as number);                  // crossed
    expect(pos('Purple haze')[0][1]).toBeCloseTo(0.7);     // up over the crowd
  });
  it('more than one effect: the heads move in some looks (a sweep, a drift, a circle), the PARs keep still', () => {
    const kinds = effects.map((e) => e.kind);
    expect(kinds).toEqual(expect.arrayContaining(['rainbow', 'pan', 'circle']));
    for (const e of effects.filter((x) => x.kind !== 'rainbow')) expect(e.fixtures).toEqual(['h1', 'h2']);
    expect(cue('Party').effects?.length).toBe(2);
    expect(list.cues.filter((c) => c.effects?.some((id) => effects.find((e) => e.id === id)?.fixtures?.includes('h1'))).length).toBeGreaterThanOrEqual(3);
    // (one effect per move, shared by the looks that use it)
    expect(new Set(effects.map((e) => e.name)).size).toBe(effects.length);
  });
  it('the same rig, the same looks: every time', () => {
    const again = made();
    const strip = (x: unknown) => JSON.stringify(x).replace(/"[cel]\d+"/g, '"id"');
    expect(strip(again.list.cues.map((c) => c.values))).toBe(strip(list.cues.map((c) => c.values)));
    expect(strip(again.effects.map(({ id: _i, ...e }) => e))).toBe(strip(effects.map(({ id: _i, ...e }) => e)));
  });
});

describe('two heads hung on the same spot (R45-6)', () => {
  it('still fan out, by their order in the patch', () => {
    const show = emptyShow();
    show.fixtures = [fx('h1', 0.5, 'head'), fx('h2', 0.5, 'head')];
    addStandardPresets(show);
    const caps = (_: string) => ({ color: true, position: true, cct: false, light: true, aim: { stage: { pan: 0.5, tilt: 0.3 }, crowd: { pan: 0.5, tilt: 0.7 } } });
    let k = 0;
    const { list } = starterLooks(show, caps, (p) => `${p}${++k}`);
    const sun = list.cues.find((c) => c.name === 'Sunset')!;
    expect(sun.values.h1.pan as number).toBeLessThan(sun.values.h2.pan as number);
  });
});
