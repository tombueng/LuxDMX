// @vitest-environment happy-dom
// Change colour… on a colour preset (review 55): the dialog is one undo step with its rename
// (R55-2), it says and keeps the lights' own versions and names the cue on stage (R55-3).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function blueShow() {
  const h = await freshApp();
  const { app } = h;
  app.addFixtures('gen-drgb', '', 6, 0, 'Wash'); app.checkpoint();
  const ids = app.show.fixtures.map((f: any) => f.id);
  app.show.presets.push({ id: 'blue', name: 'Blue', kind: 'color', values: { color: { r: 0.1, g: 0, b: 0.6 } },
    perFixture: { [ids[0]]: { color: { r: 0.05, g: 0, b: 0.4 } }, [ids[1]]: { color: { r: 0.05, g: 0, b: 0.4 } } } });
  const l = app.newList('Main');
  l.cues.push(
    { id: 'c1', name: 'Walk-in', values: Object.fromEntries(ids.map((f: string) => [f, { intensity: 1, color: { preset: 'blue' } }])), fade: 0, advance: { mode: 'manual' } },
    { id: 'c2', name: 'Dinner', values: { [ids[2]]: { intensity: 1, color: { preset: 'blue' } } }, fade: 0, advance: { mode: 'manual' } },
  );
  app.currentList = l.id; app.checkpoint();
  const pre = () => app.show.presets.find((p: any) => p.id === 'blue');
  return { ...h, ids, list: l.id, pre };
}

describe('R55-2 the Change colour dialog is one undo step', () => {
  it('a 2 s drag with the save timer running, a rename, Done: one Ctrl+Z puts name, colour and own versions back', async () => {
    const { app, pre } = await blueShow();
    const before = JSON.stringify(pre()), depth = app.history.undoDepth;
    app.beginRecolour('blue');
    for (let i = 0; i < 20; i++) { app.recolorPreset('blue', { r: 0, g: 0.05 * i, b: 1 - 0.02 * i }, true); await wait(30); }
    await wait(400);                                                  // (the 350 ms save timer had cut it up)
    app.endRecolour('Teal');
    expect(pre().name).toBe('Teal');
    expect(app.history.undoDepth).toBe(depth + 1);
    app.undo();
    expect(JSON.stringify(pre())).toBe(before);
    expect(app.holdUndo).toBe(false);
  });
  it('Cancel puts it back and makes no step', async () => {
    const { app, pre } = await blueShow();
    const before = JSON.stringify(pre()), depth = app.history.undoDepth;
    app.beginRecolour('blue');
    app.recolorPreset('blue', { r: 1, g: 0, b: 0 });
    app.endRecolour('Red', true);
    expect(JSON.stringify(pre())).toBe(before);
    expect(app.history.undoDepth).toBe(depth);
  });
  it('Ctrl+Z while it is open goes back to the colour it had when it opened', async () => {
    const { app, pre } = await blueShow();
    const before = JSON.stringify(pre().values);
    app.beginRecolour('blue');
    app.recolorPreset('blue', { r: 1, g: 0, b: 0 });
    app.undo();
    expect(JSON.stringify(pre().values)).toBe(before);
    app.endRecolour();
  });
});

describe('R55-3 own versions and the cue on stage', () => {
  it('says how many lights have their own version, and the cue on stage that uses it', async () => {
    const { app, list } = await blueShow();
    expect(app.recolourInfo('blue')).toEqual({ cues: 2, own: 2, onStage: [] });
    app.jump(list, 0); app.tick();
    expect(app.recolourInfo('blue').onStage).toEqual(['cue 1 "Walk-in"']);
  });
  it('kept: the own versions move by the same hue and stay theirs', async () => {
    const { app, ids, pre } = await blueShow();
    app.beginRecolour('blue');
    app.recolorPreset('blue', { r: 0, g: 0.85, b: 0.82 }, true);
    app.endRecolour();
    const own = pre().perFixture;
    expect(Object.keys(own)).toEqual([ids[0], ids[1]]);
    const c = own[ids[0]].color;
    expect(c.g).toBeGreaterThan(c.r);                                 // (teal-ish now)
    expect(Math.max(c.r, c.g, c.b)).toBeLessThan(0.85);               // (and still the deeper one)
  });
  it('not kept: they take the new colour like everyone else', async () => {
    const { app, pre } = await blueShow();
    app.beginRecolour('blue');
    app.recolorPreset('blue', { r: 0, g: 0.85, b: 0.82 }, false);
    app.endRecolour();
    expect(pre().perFixture).toBeUndefined();
  });
});
