// @vitest-environment happy-dom
// Review 15: overlaps and lights past channel 512, counted where the channels really are.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';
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
});
