// @vitest-environment happy-dom
// A cue's delay fanned across its lights (R55-5): one after the other over 2 s, in the patch's or
// a group's order; spread 0 is the cue's own timing as before; a follow waits for the last light.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';
import { spreadDelays, spreadOrder } from './model/cueSpread';

const realNow = performance.now.bind(performance), realDate = Date.now;
let off = 0;
const clock = () => { off = 0; const p0 = realNow(), d0 = realDate(); (performance as any).now = () => p0 + off; Date.now = () => d0 + off; };
afterEach(() => { (performance as any).now = realNow; Date.now = realDate; });
const later = (h: { tick: (n?: number) => void }, ms: number) => { for (let t = 0; t < ms; t += 25) { off += 25; h.tick(); } };

async function pars(spread?: { delay: number; group?: string }) {
  clock();
  const h = await freshApp();
  const { app } = h;
  app.addFixtures('gen-dimmer', '', 4, 0, 'PAR'); app.checkpoint();
  const ids = app.show.fixtures.map((f: any) => f.id);
  app.show.groups.push({ id: 'back', name: 'Backwards', fixtures: [...ids].reverse() });
  const l = app.newList('Walk-in');
  l.cues.push(
    { id: 'dark', name: 'Dark', values: Object.fromEntries(ids.map((f: string) => [f, { intensity: 0 }])), fade: 0, advance: { mode: 'manual' } },
    { id: 'up', name: 'Up', values: Object.fromEntries(ids.map((f: string) => [f, { intensity: 1 }])), fade: 0.5, advance: { mode: 'manual' }, ...(spread ? { spread } : {}) },
  );
  app.currentList = l.id; app.checkpoint();
  // (when each light first reaches half, from the GO)
  const rises = () => {
    const at: Record<string, number> = {};
    app.jump(l.id, 0); later(h, 100);
    const t0 = off; app.go(l.id);
    for (let t = 0; t < 4000; t += 25) { off += 25; h.tick(); for (const f of ids) if (at[f] === undefined && (app.look[f]?.intensity ?? 0) >= 0.5) at[f] = off - t0; }
    return ids.map((f: string) => at[f]);
  };
  return { h, app, ids, l, rises };
}

describe('R55-5 the delay fanned across the lights', () => {
  it('order and offsets: patch order, a group\'s order first, nothing for one light', () => {
    const show = { fixtures: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], groups: [{ id: 'g', name: 'g', fixtures: ['c', 'a'] }] } as any;
    expect(spreadOrder(show, { values: { a: {}, b: {}, c: {} } })).toEqual(['a', 'b', 'c']);
    expect(spreadOrder(show, { values: { a: {}, b: {}, c: {} }, spread: { delay: 2, group: 'g' } })).toEqual(['c', 'a', 'b']);
    expect([...spreadDelays(show, { values: { a: {}, b: {}, c: {} }, spread: { delay: 2 } })!]).toEqual([['a', 0], ['b', 1], ['c', 2]]);
    expect(spreadDelays(show, { values: { a: {} }, spread: { delay: 2 } })).toBeUndefined();
    expect(spreadDelays(show, { values: { a: {}, b: {} } })).toBeUndefined();
  });
  it('4 PARs over 1.5 s: each one about 0.5 s after the one before, in patch order', async () => {
    const { rises } = await pars({ delay: 1.5 });
    const r = rises();
    for (let k = 1; k < 4; k++) expect(r[k] - r[k - 1]).toBeGreaterThan(400);
    for (let k = 1; k < 4; k++) expect(r[k] - r[k - 1]).toBeLessThan(600);
  });
  it('in a group\'s order: the last PAR first', async () => {
    const { rises } = await pars({ delay: 1.5, group: 'back' });
    const r = rises();
    expect(r[3]).toBeLessThan(r[2]); expect(r[2]).toBeLessThan(r[1]); expect(r[1]).toBeLessThan(r[0]);
  });
  it('no spread: all together, the fade as before', async () => {
    const { rises } = await pars();
    const r = rises();
    expect(Math.max(...r) - Math.min(...r)).toBeLessThanOrEqual(25);
    expect(r[0]).toBeGreaterThan(150); expect(r[0]).toBeLessThan(400);
  });
  it('the spread survives a save and reload of the file', async () => {
    const { app, l } = await pars({ delay: 2 });
    const { serializeShow, parseShow } = await import('./model/format');
    const back = parseShow(serializeShow(app.show));
    expect(back.cueLists.find((x: any) => x.id === l.id)!.cues[1].spread).toEqual({ delay: 2 });
    const bad = JSON.parse(serializeShow(app.show));
    bad.cueLists.find((x: any) => x.id === l.id).cues[1].spread = { delay: 'soon' };
    expect(parseShow(JSON.stringify(bad)).cueLists.find((x: any) => x.id === l.id)!.cues[1].spread).toBeUndefined();
  });
});
