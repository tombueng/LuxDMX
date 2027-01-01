// Class work brought together (R63-4, model/bring.ts): two groups' files made from one template;
// what's the template's own stays out (its effects, its cues), songs come with their timeline, and
// the lists that come let the others go as they start.
import { describe, expect, it } from 'vitest';
import { emptyShow } from './format';
import { mergeInto, mergeSaid, planMerge, sameRoots, songsOf } from './bring';
import { keepBothName } from '../app/files.svelte';
import type { Show } from './types';

const rgb = { id: 'user:rgb', manufacturer: 'M', model: 'RGB', source: 'user', modes: [{ name: '4', channels: [{ name: 'D', attr: 'intensity' }, { name: 'R', attr: 'red' }, { name: 'G', attr: 'green' }, { name: 'B', attr: 'blue' }] }] };
const cue = (id: string, v: number) => ({ id, name: id, values: { a: { intensity: v }, b: { intensity: v } }, fade: 0, advance: { mode: 'manual' as const } });
function template(): Show {
  const s = emptyShow('Class template');
  s.meta.id = 'show-class';
  s.fixtureTypes = [rgb] as never;
  s.fixtures = [
    { id: 'a', name: 'PAR 1', typeId: 'user:rgb', mode: '4', universe: 0, address: 1, x: 0.2, y: 0.5 },
    { id: 'b', name: 'PAR 2', typeId: 'user:rgb', mode: '4', universe: 0, address: 5, x: 0.4, y: 0.5 },
  ];
  s.groups = [{ id: 'g', name: 'PARs', fixtures: ['a', 'b'] }];
  s.effects = [{ id: 'e1', name: 'Heads sweep', kind: 'chase', group: 'g', params: {} }, { id: 'e2', name: 'Party: rainbow', kind: 'rainbow', group: 'g', params: {} }];
  s.cueLists = [{ id: 'L', name: 'Looks', end: 'stop', cues: Array.from({ length: 10 }, (_, k) => cue(`t${k}`, k / 10)) }];
  return s;
}
// a group's file: the template with 3 cues recorded into Looks, and an effect of its own
function group(name: string, n = 3): Show {
  const s = template();
  s.meta.name = 'Class template';
  for (let k = 0; k < n; k++) s.cueLists[0].cues.push(cue(`${name}${k}`, 1));
  s.effects.push({ id: `e-${name}`, name: `${name} pulse`, kind: 'pulse', group: 'g', params: {} });
  return s;
}

describe('class work into one show (R63-4)', () => {
  it('two groups from one template: none of the template\'s effects come, each list brings its 3 cues', () => {
    const final = template();
    for (const g of ['A', 'B']) {
      const theirs = group(g);
      expect(sameRoots(theirs, final)).toBe(true);
      const plan = planMerge(theirs, final, { lists: ['L'], effects: theirs.effects.map((e) => e.id), pages: [], onlyNew: true, solo: true });
      expect(plan.effects.add.map((e) => e.name)).toEqual([`${g} pulse`]);
      expect(plan.effects.reused).toEqual(['Heads sweep', 'Party: rainbow']);
      expect(plan.lists.add).toHaveLength(1);
      expect(plan.lists.add[0].cues.map((c) => c.id)).toHaveLength(3);
      expect(plan.lists.add[0].cues.map((c) => c.name)).toEqual([`${g}0`, `${g}1`, `${g}2`]);
      expect(plan.lists.add[0].solo).toBe(true);
      expect(plan.lists.same).toBe(10);
      expect(mergeSaid(plan).comes.join(' ')).toContain('10 cues the same as here already left out');
      mergeInto(final, plan);
    }
    expect(final.cueLists.map((l) => [l.name, l.cues.length])).toEqual([['Looks', 10], ['Looks (Class template)', 3], ['Looks (Class template) 2', 3]]);
    expect(final.effects).toHaveLength(4);
  });
  it('without Only what\'s new (another show\'s lists) everything comes as before', () => {
    const plan = planMerge(group('A'), template(), { lists: ['L'], effects: [], pages: [] });
    expect(plan.lists.add[0].cues).toHaveLength(13);
    expect(plan.lists.add[0].solo).toBeUndefined();
  });
  it('a list with nothing new stays out, said; a cue a group changed comes', () => {
    const theirs = template();
    const p0 = planMerge(theirs, template(), { lists: ['L'], effects: [], pages: [], onlyNew: true });
    expect(p0.lists.add).toEqual([]);
    expect(p0.lists.none).toEqual(['Looks']);
    theirs.cueLists[0].cues[4].values.a.intensity = 1;
    const p1 = planMerge(theirs, template(), { lists: ['L'], effects: [], pages: [], onlyNew: true });
    expect(p1.lists.add[0].cues.map((c) => c.name)).toEqual(['t4']);
  });
  it('songs come at the end of the set with their cues, effects and hands on what\'s here; their lists with them', () => {
    const final = template();
    const a = group('A');
    a.timeline = { name: 'Song A', duration: 120, items: [
      { id: 'i1', at: 0, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 't2' } },        // (the template's cue: the one here)
      { id: 'i2', at: 10, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'A1' } },       // (the group's: the new list's)
      { id: 'i3', at: 20, lane: 'fx', do: { do: 'effect', effect: 'e-A', on: true }, len: 5 },
      { id: 'i4', at: 30, lane: 'faders', do: { do: 'fader', fader: 'group:g', v: 0.5 } },
    ] };
    const b = group('B');
    b.timeline = { name: 'Song B', duration: 90, items: [{ id: 'j1', at: 0, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'B0' } }] };
    for (const s of [a, b]) {
      expect(songsOf(s)).toHaveLength(1);
      const plan = planMerge(s, final, { lists: [], effects: [], pages: [], songs: [0], onlyNew: true, solo: true });
      expect(mergeSaid(plan).comes.join(' ')).toContain('1 song at the end of the set');
      mergeInto(final, plan);
    }
    const set = songsOf(final);
    expect(set.map((t) => t.name)).toEqual(['Song A', 'Song B']);
    const [sa, sb] = set, newA = final.cueLists[1], newB = final.cueLists[2];
    expect(sa.items.map((i) => i.do)).toEqual([
      { do: 'goto', list: 'L', cue: 't2' },
      { do: 'goto', list: newA.id, cue: newA.cues[1].id },
      { do: 'effect', effect: final.effects.find((e) => e.name === 'A pulse')!.id, on: true },
      { do: 'fader', fader: 'group:g', v: 0.5 },
    ]);
    expect(sa.items[1].lane).toBe(`list:${newA.id}`);
    expect(sb.items[0].do).toEqual({ do: 'goto', list: newB.id, cue: newB.cues[0].id });
    expect(sa.id).toBeTruthy(); expect(sa.id).not.toBe(sb.id);
  });
  it('Keep both names a group\'s file after the file', () => {
    expect(keepBothName('Class template', 'group-A.luxdmx.json')).toBe('group-A');
    expect(keepBothName('Class template', 'Class_template 2027-01-01 16.22.luxdmx.json')).toBe('Class template (2027-01-01 16.22)');
    expect(keepBothName('Class template', 'Class_template.luxdmx.json')).toBe('Class template');
    expect(keepBothName('Tour', 'Tour (2).json')).toBe('Tour');
    expect(keepBothName('Tour', '')).toBe('Tour');
  });
});
