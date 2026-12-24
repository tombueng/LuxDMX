// @vitest-environment happy-dom
// Update preset from some of the lights that use it (R30-6): values are per light, so only the selected
// ones change; the others keep theirs. What it says counts lights and cues.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';

async function half() {
  const r = await freshApp();
  const { app } = r;
  const s = app.show;
  for (let i = 1; i <= 3; i++) s.fixtures.push({ id: 'p' + i, name: 'P' + i, typeId: 'gen-dimmer', mode: '', universe: 0, address: i, x: 0.2 * i, y: 0.2 } as any);
  s.presets.push({ id: 'pr', name: 'Half', kind: 'intensity', values: { intensity: 0.5 } });
  s.cueLists.push({ id: 'Q', name: 'Play', end: 'stop', play: true, record: 'changes', cues: [
    { id: 'q1', name: 'one', values: { p1: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } },
    { id: 'q2', name: 'two', values: { p2: { intensity: { preset: 'pr' } }, p3: { intensity: { preset: 'pr' } } }, fade: 0, advance: { mode: 'manual' } },
    { id: 'q3', name: 'three', values: { p3: { intensity: { preset: 'pr' } } }, fade: 0, advance: { mode: 'manual' } },
  ] } as any);
  app.currentList = 'Q';
  app.checkpoint();
  const out = () => { r.tick(); const last = [...r.sent].reverse().find((x) => x.uni === 0); return last ? last.data.slice(0, 3) : []; };
  const go = () => { app.lastGo = { id: '', at: -1e9 }; app.go('Q'); };
  return { ...r, out, go, pre: () => app.show.presets.find((p: any) => p.id === 'pr') };
}

describe('R30-6 Update preset from some of its lights', () => {
  it('one of two: only that light changes, the other keeps the shared value; said in lights and cues', async () => {
    const { app, out, go, pre } = await half();
    go(); go(); for (let i = 0; i < 5; i++) out();
    expect(out()).toEqual([255, 128, 128]);
    app.selected = ['p2']; app.set({ intensity: 0.9 }); out();
    const r = app.updatePreset('pr');
    expect(r).toEqual({ ok: true, lights: 1, cues: 1, kept: 1 });
    expect(pre().values).toEqual({ intensity: 0.5 });
    expect(pre().perFixture).toEqual({ p2: { intensity: 0.9 } });
    app.programmer = {}; app.engine.programmer = {};
    for (let i = 0; i < 3; i++) out();
    expect(out()).toEqual([255, 230, 128]);
    expect(app.presetSaid('Half', r).said).toBe('"Half" updated: 1 light changed in 1 cue. 1 other light using it stays as it was');
  });
  it('back to the shared value: its own value goes', async () => {
    const { app, out, pre } = await half();
    app.selected = ['p2']; app.set({ intensity: 0.9 }); out();
    app.updatePreset('pr');
    app.programmer = {};
    app.selected = ['p2']; app.set({ intensity: 0.5 }); out();
    const r = app.updatePreset('pr');
    expect(pre().perFixture).toBeUndefined();
    expect(r.lights).toBe(1);
  });
  it('all the lights that use it: the shared value follows (as before), counted by lights and cues', async () => {
    const { app, out, pre } = await half();
    app.selected = ['p2', 'p3']; app.set({ intensity: 0.8 }); out();
    const r = app.updatePreset('pr');
    expect(pre().values).toEqual({ intensity: 0.8 });
    expect(pre().perFixture).toBeUndefined();
    expect(r).toEqual({ ok: true, lights: 2, cues: 2, kept: 0 });
    expect(app.presetSaid('Half', r).said).toBe('"Half" updated: 2 lights changed in 2 cues');
  });
  it('nothing different: said so', async () => {
    const { app, out } = await half();
    app.selected = ['p2']; app.set({ intensity: 0.5 }); out();
    const r = app.updatePreset('pr');
    expect(r.lights).toBe(0);
    expect(app.presetSaid('Half', r).said).toBe('"Half" updated: the lights had it like that already');
  });
});
