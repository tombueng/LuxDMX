// @vitest-environment happy-dom
// Not here tonight: the DJ's own PARs at a venue with house PARs on their addresses.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';

describe('a light not here tonight', () => {
  it('sends nothing, frees its address (no clash), stays in the looks; back again with one Undo each way', async () => {
    const { app } = await freshApp();
    const s = app.show;
    s.fixtures.push({ id: 'own', name: 'Own PAR', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.3, y: 0.5 } as never);
    s.fixtures.push({ id: 'house', name: 'House PAR', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.6, y: 0.5 } as never);
    s.cueLists.push({ id: 'L', name: 'Looks', end: 'stop', cues: [{ id: 'c', name: 'Warm', values: { own: { intensity: 1 }, house: { intensity: 0.5 } }, fade: 0, advance: { mode: 'manual' } }] } as never);
    app.engine.refresh();
    expect([...app.clashing()].sort()).toEqual(['house', 'own']);
    app.setAbsent(['own'], true);
    expect(app.clashing().size).toBe(0);
    app.jump('L', 0);
    const f = app.engine.tick();
    expect(f.frames.get(0)![0]).toBe(128);                // the house PAR's half, not the own PAR's full
    expect(f.stage.own.intensity).toBe(0);                // and the pictures show it dark
    expect(s.cueLists[s.cueLists.length - 1].cues[0].values.own).toEqual({ intensity: 1 });
    app.undo();
    expect(s.fixtures.find((x: { id: string }) => x.id === 'own')!.absent).toBeUndefined();
  });
});
