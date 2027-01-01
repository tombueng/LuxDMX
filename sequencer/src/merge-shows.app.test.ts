// @vitest-environment happy-dom
// Bring in from another show (R43-10, model/bring.ts): a band's lists, effects and Live pages into
// the festival's house show, with the presets and groups they need; lights found by id, address and
// type, then by name; what comes and what clashes said before; one Undo.
import { describe, it, expect } from 'vitest';
import { freshApp } from './app.harness';
import { matchLights, planMerge, mergeSaid, freeName } from './model/bring';
import type { Show } from './model/types';

const rgb = { id: 'user:rgb', manufacturer: 'M', model: 'RGB', source: 'user', modes: [{ name: '4', channels: [{ name: 'D', attr: 'intensity' }, { name: 'R', attr: 'red' }, { name: 'G', attr: 'green' }, { name: 'B', attr: 'blue' }] }] };
async function shows() {
  const { emptyShow } = await import('./model/format');
  const band: Show = emptyShow('Band');
  band.fixtureTypes = [rgb] as never;
  band.fixtures = [
    { id: 'b1', name: 'Wash', typeId: 'user:rgb', mode: '4', universe: 0, address: 1, x: 0.2, y: 0.5 },
    { id: 'b2', name: 'Wash', typeId: 'user:rgb', mode: '4', universe: 0, address: 5, x: 0.4, y: 0.5 },
    { id: 'b3', name: 'Floor can', typeId: 'user:rgb', mode: '4', universe: 3, address: 1, x: 0.6, y: 0.5 },
  ];
  band.presets = [{ id: 'pr', name: 'Red', kind: 'color', values: { color: { r: 1, g: 0, b: 0 } } }, { id: 'pw', name: 'Warm', kind: 'color', values: { color: { r: 1, g: 0.6, b: 0.2 } } }];
  band.groups = [{ id: 'gw', name: 'Washes', fixtures: ['b1', 'b2'] }];
  band.effects = [{ id: 'ech', name: 'Chase', kind: 'chase', group: 'gw', params: {} }, { id: 'eun', name: 'Unused', kind: 'chase', fixtures: ['b1'], params: {} }];
  band.cueLists = [
    { id: 'Lb', name: 'Main', end: 'stop', cues: [
      { id: 'c1', name: 'Intro', values: { b1: { intensity: 1, color: { preset: 'pr' } }, b2: { intensity: 1, color: { preset: 'pw' } }, b3: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' }, effects: ['ech'] },
      { id: 'c2', name: 'Verse', values: { b1: { intensity: 0.5 } }, fade: 2, advance: { mode: 'manual' }, actions: [{ do: 'start', list: 'Lx' }, { do: 'goto', list: 'Lb', cue: 'c1' }] },
    ] },
    { id: 'Lx', name: 'Extras', end: 'stop', cues: [] },
  ];
  band.pages = [{ id: 'pg', name: 'Band', widgets: [
    { id: 'w1', type: 'list', list: 'Lb', action: 'go' }, { id: 'w2', type: 'effect', effect: 'ech', action: 'toggle' },
    { id: 'w3', type: 'preset', preset: 'pr', group: 'gw' }, { id: 'w4', type: 'fog', fixtures: ['b9'], level: 1, burst: 2, max: 10 },
  ] }];
  const house: Show = emptyShow('House');
  house.fixtureTypes = [rgb] as never;
  house.fixtures = [
    { id: 'h1', name: 'Wash', typeId: 'user:rgb', mode: '4', universe: 0, address: 1, x: 0.2, y: 0.5 },
    { id: 'h2', name: 'Wash', typeId: 'user:rgb', mode: '4', universe: 0, address: 5, x: 0.4, y: 0.5 },
  ];
  house.presets = [{ id: 'hr', name: 'Red', kind: 'color', values: { color: { r: 1, g: 0, b: 0 } } }, { id: 'hw', name: 'Warm', kind: 'color', values: { color: { r: 1, g: 0.8, b: 0.5 } } }];
  house.groups = [{ id: 'hg', name: 'Washes', fixtures: ['h1', 'h2'] }];
  house.cueLists = [{ id: 'Lh', name: 'Main', end: 'stop', cues: [] }];
  house.effects = [{ id: 'hc', name: 'Chase', kind: 'chase', fixtures: ['h1'], params: {} }];
  return { band, house };
}

describe('Bring in from another show (R43-10)', () => {
  it('matches lights by id, then address and type, then name in order, never two onto one', () => {
    const L = (id: string, name: string, u: number, a: number, t = 'x') => ({ id, name, universe: u, address: a, typeId: t });
    const m = matchLights([L('s', 'Spot', 9, 9), L('a', 'Wash', 0, 1), L('b', 'Wash', 0, 50), L('c', 'Wash', 0, 60), L('d', 'Odd', 1, 1)],
      [L('s', 'Spot', 2, 2), L('x', 'Wash', 0, 1), L('y', 'Wash', 0, 20), L('z', 'Gone', 5, 5)]);
    expect(Object.fromEntries(m.map)).toEqual({ s: 's', a: 'x', b: 'y' });
    expect(Object.fromEntries(m.by)).toEqual({ s: 'id', a: 'address', b: 'name' });
    expect(m.lost.map((l) => l.id)).toEqual(['c', 'd']);
    expect(freeName('Main', new Set(['Main']), 'Band')).toBe('Main (Band)');
    expect(freeName('Main', new Set(['Main', 'Main (Band)']), 'Band')).toBe('Main (Band) 2');
  });

  it('a list with its effects, presets and groups, a page with its buttons: what comes and what clashes', async () => {
    const { band, house } = await shows();
    const plan = planMerge(band, house, { lists: [], effects: [], pages: ['pg'] });
    // the page brings the list it plays (Main) and the effect; the Verse's "start Extras" isn't brought
    expect(plan.lists.add.map((l) => l.name)).toEqual(['Main (Band)']);
    expect(plan.effects.add.map((e) => e.name)).toEqual(['Chase (Band)']);
    expect(plan.groups.add).toEqual([]);                                   // (Washes is the same here: used)
    expect(plan.groups.reused).toEqual(['Washes']);
    expect(plan.effects.add[0].group).toBe('hg');
    expect(plan.presets.reused).toEqual(['Red']);                          // (same name and values)
    expect(plan.presets.add.map((p) => p.name)).toEqual(['Warm (Band)']);  // (Warm here is another warm)
    const intro = plan.lists.add[0].cues[0];
    expect(intro.values).toEqual({ h1: { intensity: 1, color: { preset: 'hr' } }, h2: { intensity: 1, color: { preset: plan.presets.add[0].id } } });
    expect(intro.effects).toEqual([plan.effects.add[0].id]);
    const verse = plan.lists.add[0].cues[1];
    expect(verse.actions).toEqual([{ do: 'goto', list: plan.lists.add[0].id, cue: intro.id }]);
    expect(plan.droppedActions).toBe(1);
    expect(plan.lostLights.map((l) => l.name)).toEqual(['Floor can']);
    expect(plan.pages.add[0].widgets.map((w) => w.type)).toEqual(['list', 'effect', 'preset']);
    expect(plan.pages.dropped).toBe(1);                                   // (the fog button's machine isn't here)
    const said = mergeSaid(plan);
    expect(said.comes.join(' | ')).toContain('1 list ("Main (Band)"), 2 cues');
    expect(said.clashes.join(' | ')).toContain(`1 light of theirs isn't here ("Floor can")`);
    expect(said.clashes.join(' | ')).toContain('1 cue action to a list that doesn\'t come along left out');
    // nothing changed here yet
    expect(house.cueLists).toHaveLength(1);
  });

  it('brought in, one Undo takes it all back; nothing plays', async () => {
    const { app } = await freshApp();
    const { band, house } = await shows();
    app.replaceShow(house);
    const before = JSON.stringify(app.show.cueLists.length);
    const plan = planMerge(band, JSON.parse(JSON.stringify(app.show)), { lists: ['Lb'], effects: [], pages: ['pg'] });
    const r = app.bringIn(band, plan);
    expect(r).toEqual({ lists: 1, effects: 1, pages: 1, songs: 0, made: '', beyond: 0, lines: [] });
    expect(app.show.cueLists.map((l: any) => l.name)).toEqual(['Main', 'Main (Band)']);
    expect(app.show.presets.map((p: any) => p.name)).toEqual(['Red', 'Warm', 'Warm (Band)']);
    expect(Object.values(app.status).some((s: any) => s?.running)).toBe(false);
    app.undo();
    expect(JSON.stringify(app.show.cueLists.length)).toBe(before);
    expect(app.show.presets.map((p: any) => p.name)).toEqual(['Red', 'Warm']);
    expect(app.show.pages).toHaveLength(0);
  });
});
