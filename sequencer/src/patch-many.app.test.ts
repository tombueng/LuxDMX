// @vitest-environment happy-dom
// Patch N lights (review 46): the overlap is checked with only a universe too (R46-2), a run past
// 512 goes on to the next universe like Add (R46-3), and the order they're numbered in is chosen
// and said (R46-8).
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';
import { runsSaid } from './model/repatch';

async function rig() {
  const { app } = await freshApp();
  expect(app.addFixtures('gen-spotgobo', '', 4, 0, 'Spot')).toBe('');
  expect(app.addFixtures('gen-drgb', '', 6, 1, 'Wash')).toBe('');
  expect(app.addFixtures('gen-bar16', '', 16, 4, 'Bar')).toBe('');
  return app;
}
const ids = (app: any, p: string) => app.show.fixtures.filter((f: any) => f.name.startsWith(p + ' ')).map((f: any) => f.id);
const at = (app: any, p: string) => app.show.fixtures.filter((f: any) => f.name.startsWith(p + ' ')).map((f: any) => `${f.universe}.${f.address}`);

describe('patch many: overlap (R46-2)', () => {
  it('only a universe typed: each keeps its address there, and the overlap with the lights there is found', async () => {
    const app = await rig();
    const spots = ids(app, 'Spot');
    const plan = app.repatchPlan(spots, { universe: 1 });
    expect(plan.moves.map((m: any) => `${m.universe}.${m.address}`)).toEqual(at(app, 'Spot').map((a: string) => a.replace(/^0\./, '1.')));
    expect(plan.clash).toEqual(['Wash 1', 'Wash 2', 'Wash 3', 'Wash 4', 'Wash 5', 'Wash 6']);
    expect(plan.clashing).toBeGreaterThan(0);
  });
  it('refused unless asked to go on anyway: nothing changes, no undo step', async () => {
    const app = await rig();
    const before = at(app, 'Spot');
    const r = app.repatch(ids(app, 'Spot'), { universe: 1 });
    expect(r.clashing).toBeGreaterThan(0);
    expect(at(app, 'Spot')).toEqual(before);
    expect(app.clashing().size).toBe(0);
    app.repatch(ids(app, 'Spot'), { universe: 1, overlap: true });
    expect(app.clashing().size).toBeGreaterThan(0);
    app.undo();
    expect(at(app, 'Spot')).toEqual(before);
  });
  it('a start after the lights there: no overlap', async () => {
    const app = await rig();
    const p = app.repatchPlan(ids(app, 'Spot'), { universe: 1, start: 25 });
    expect(p.clash).toEqual([]);
    expect(p.clashing).toBe(0);
    expect(app.repatch(ids(app, 'Spot'), { universe: 1, start: 25 }).clashing).toBe(0);
    expect(at(app, 'Spot')).toEqual(['1.25', '1.42', '1.59', '1.76']);
  });
  it('lights from two universes put on one with their own addresses overlap each other: found too', async () => {
    const app = await rig();
    const p = app.repatchPlan([...ids(app, 'Spot').slice(0, 1), ...ids(app, 'Wash').slice(0, 1)], { universe: 3 });
    expect(p.clash).toEqual([]);
    expect(p.clashing).toBe(2);
  });
});

describe('patch many: past 512 (R46-3)', () => {
  it('16 bars of 48 channels from 1 on universe 5: 10 there, the other 6 on universe 6, none past 512', async () => {
    const app = await rig();
    const bars = ids(app, 'Bar');
    const p = app.repatchPlan(bars, { universe: 5, start: 1 });
    expect(p.past).toEqual([]);
    expect(p.runs).toEqual([{ universe: 5, from: 1, to: 480 }, { universe: 6, from: 1, to: 288 }]);
    expect(runsSaid(p.runs)).toBe('1 to 480 on universe 5, then universe 6');
    app.repatch(bars, { universe: 5, start: 1 });
    expect(app.pastEnd().size).toBe(0);
    expect(app.clashing().size).toBe(0);
    expect(at(app, 'Bar').slice(9, 11)).toEqual(['5.433', '6.1']);
  });
  it('the next universe has lights: the rest go after them', async () => {
    const app = await rig();
    // (the washes on 1: spots from 480 on 0 go on to 1 after the washes, 1.25)
    const p = app.repatchPlan(ids(app, 'Spot'), { universe: 0, start: 480 });
    expect(p.moves.map((m: any) => `${m.universe}.${m.address}`)).toEqual(['0.480', '1.25', '1.42', '1.59']);
    expect(p.clashing).toBe(0);
  });
  it('a run past the last universe is refused, said', async () => {
    const app = await rig();
    const p = app.repatchPlan(ids(app, 'Bar'), { universe: 32767, start: 1 });
    expect(p.error).toMatch(/^Only 10 of the 16 fit/);
    expect(app.repatch(ids(app, 'Bar'), { universe: 32767, start: 1 }).error).toBeTruthy();
    expect(at(app, 'Bar')[0]).toBe('4.1');
  });
  it('lights on several universes with a start and no universe: refused, said', async () => {
    const app = await rig();
    expect(app.repatchPlan([...ids(app, 'Spot'), ...ids(app, 'Wash')], { start: 1 }).error).toMatch(/Pick a universe/);
  });
});

describe('patch many: the order (R46-8)', () => {
  it('as listed, as picked, left to right on the stage', async () => {
    const app = await rig();
    const bars = ids(app, 'Bar').slice(0, 4);
    const picked = [...bars].reverse();
    const by = (order: string) => app.repatchPlan(picked, { name: 'Back', start: 1, universe: 9, order }).moves.map((m: any) => [app.show.fixtures.find((f: any) => f.id === m.id).name, m.name, m.address]);
    expect(by('list').map((x: any) => x[0])).toEqual(['Bar 1', 'Bar 2', 'Bar 3', 'Bar 4']);
    expect(by('picked')).toEqual([['Bar 4', 'Back 1', 1], ['Bar 3', 'Back 2', 49], ['Bar 2', 'Back 3', 97], ['Bar 1', 'Back 4', 145]]);
    // (on the plan Bar 3 is put furthest left)
    app.show.fixtures.find((f: any) => f.name === 'Bar 3').x = -1;
    expect(by('stage')[0]).toEqual(['Bar 3', 'Back 1', 1]);
    app.repatch(picked, { name: 'Back', start: 1, universe: 9, order: 'picked' });
    expect(app.show.fixtures.find((f: any) => f.id === bars[3]).name).toBe('Back 1');
  });
});
