// @vitest-environment happy-dom
// Review 15: overlaps and lights past channel 512, counted where the channels really are.
import { describe, expect, it } from 'vitest';
import { freshApp, smallShow } from './app.harness';
import { sharesChannels } from './model/pixelLayout';

describe('review 15: patch marks', () => {
  it('a 16x16 matrix runs on into universe 1: a PAR on 1.1 overlaps it and is marked', async () => {
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'm', name: 'Matrix', typeId: 'gen-matrix16x16', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 });
    app.show.fixtures.push({ id: 'p', name: 'PAR', typeId: 'gen-drgb', mode: '', universe: 1, address: 1, x: 0.5, y: 0.5 });
    expect(sharesChannels(app.show.fixtures[0], app.modeOf('m'), app.show.fixtures[1], app.modeOf('p'))).toBe(true);
    expect([...app.clashing()].sort()).toEqual(['m', 'p']);
  });
  it('the matrix\'s whole pixels end at 0.510: a 2 channel light on 0.511 is free', async () => {
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'm', name: 'Matrix', typeId: 'gen-matrix16x16', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 });
    app.show.fixtures.push({ id: 'w', name: 'WW/CW', typeId: 'gen-wwcw', mode: '', universe: 0, address: 511, x: 0.5, y: 0.5 });
    expect(app.clashing().size).toBe(0);
    expect(app.pastEnd().size).toBe(0);
  });
  it('a light at 510 with 8 channels runs past 512 and is said; one that fits isn\'t', async () => {
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'h', name: 'Head', typeId: 'gen-drgbwauvs', mode: '', universe: 0, address: 510, x: 0.5, y: 0.5 });
    app.show.fixtures.push({ id: 'p', name: 'PAR', typeId: 'gen-drgb', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 });
    expect([...app.pastEnd()]).toEqual(['h']);
  });
  it('a duplicated light can do what its original does in every look (it was dark in all of them)', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.show.cueLists.push({ id: 'L', name: 'Looks', end: 'stop', cues: [{ id: 'c', name: 'A', values: { p1: { intensity: 0.7 } }, fade: 0, advance: { mode: 'manual' } }] });
    app.selected = ['p1'];
    await app.copyFixtures();
    await app.pasteFixtures();
    const copy = app.show.fixtures.at(-1).id;
    expect(app.pastedFrom).toEqual({ [copy]: 'p1' });
    expect(app.show.cueLists.at(-1).cues[0].values[copy]).toBeUndefined();
    expect(app.pasteAlong()).toBe(app.show.cueLists.flatMap((l: any) => l.cues).filter((q: any) => q.values.p1).length);
    expect(app.show.cueLists.at(-1).cues[0].values[copy]).toEqual({ intensity: 0.7 });
    app.undo();
    expect(app.show.cueLists.at(-1).cues[0].values[copy]).toBeUndefined();     // one Undo takes it back
  });
});
