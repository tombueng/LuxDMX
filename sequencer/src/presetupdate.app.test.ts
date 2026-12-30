// @vitest-environment happy-dom
// Update preset from some of the lights that use it (R30-6): values are per light, so only the selected
// ones change; the others keep theirs. What it says counts lights and cues.
/* eslint-disable @typescript-eslint/no-explicit-any */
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

// R55-1: Update preset while a cue is still fading takes where the fade goes (as Record and U do),
// never the frame in between, into every cue that uses the preset.
describe('R55-1 Update preset during a fade', () => {
  const realNow = performance.now.bind(performance), realDate = Date.now;
  let off = 0;
  const clock = () => { off = 0; const p0 = realNow(), d0 = realDate(); (performance as any).now = () => p0 + off; Date.now = () => d0 + off; };
  const unclock = () => { (performance as any).now = realNow; Date.now = realDate; };
  const later = (h: { tick: (n?: number) => void }, ms: number) => { for (let t = 0; t < ms; t += 25) { off += 25; h.tick(); } };
  async function rig() {
    clock();
    const h = await freshApp();
    const { app } = h;
    app.addFixtures('gen-mover16', '', 2, 0, 'Spot'); app.addFixtures('gen-drgb', '', 1, 1, 'Par'); app.checkpoint();
    const [s1, s2, par] = app.show.fixtures.map((f: any) => f.id);
    app.show.presets.push(
      { id: 'right', name: 'Right', kind: 'position', values: { pan: 0.2, tilt: 0.62 } },
      { id: 'aud', name: 'Audience', kind: 'position', values: { pan: 0.6, tilt: 0.74 } },
      { id: 'blue', name: 'Blue', kind: 'color', values: { color: { r: 0, g: 0, b: 1 } } },
      { id: 'red', name: 'Red', kind: 'color', values: { color: { r: 1, g: 0, b: 0 } } },
    );
    const at = (p: string) => ({ pan: { preset: p }, tilt: { preset: p } });
    const l = app.newList('Gala'); l.play = true;
    l.cues.push(
      { id: 'c3', name: 'Right', values: { [s1]: { intensity: 1, ...at('right') }, [s2]: { intensity: 1, ...at('right') }, [par]: { intensity: 1, color: { preset: 'blue' } } }, fade: 0, advance: { mode: 'manual' } },
      { id: 'c4', name: 'Audience', values: { [s1]: { intensity: 1, ...at('aud') }, [s2]: { intensity: 1, ...at('aud') }, [par]: { intensity: 1, color: { preset: 'red' } } }, fade: 20, advance: { mode: 'manual' } },
      { id: 'c8', name: 'Later', values: { [s1]: { intensity: 1, ...at('aud') }, [par]: { intensity: 1, color: { preset: 'red' } } }, fade: 0, advance: { mode: 'manual' } },
    );
    app.currentList = l.id; app.checkpoint();
    return { h, app, s1, s2, par, id: l.id, pre: (id: string) => app.show.presets.find((p: any) => p.id === id) };
  }

  it('10 s into a 20 s move: Audience stays where cue 4 goes, and says the light was still fading', async () => {
    try {
      const { h, app, s1, id, pre } = await rig();
      app.jump(id, 0); h.tick(); app.go(id); later(h, 10000);
      expect(app.look[s1].tilt).toBeGreaterThan(0.65);
      expect(app.look[s1].tilt).toBeLessThan(0.71);                 // (it is half way)
      app.selected = [s1];
      const r = app.updatePreset('aud');
      const a = pre('aud');
      expect({ ...a.values, ...(a.perFixture?.[s1] ?? {}) }).toMatchObject({ pan: 0.6, tilt: 0.74 });
      expect(r.fading).toEqual([s1]);
      expect(app.presetSaid('Audience', r).said).toContain('Spot 1 was still fading: took where the cue goes');
      // and cue 8 plays Audience, not the half way point
      app.programmer = {}; app.engine.programmer = {};
      app.jump(id, 2); later(h, 21000);                              // (the jump glides from where it was)
      expect(app.look[s1].tilt).toBeCloseTo(0.74, 3);
    } finally { unclock(); }
  });

  it('a programmer value on a fading light wins, the rest is where the fade goes', async () => {
    try {
      const { h, app, s1, id, pre } = await rig();
      app.jump(id, 0); h.tick(); app.go(id); later(h, 10000);
      app.selected = [s1]; app.set({ pan: 0.65 }); h.tick();
      app.updatePreset('aud');
      const a = pre('aud'), v = { ...a.values, ...(a.perFixture?.[s1] ?? {}) };
      expect(v.pan).toBeCloseTo(0.65, 6);
      expect(v.tilt).toBeCloseTo(0.74, 6);
    } finally { unclock(); }
  });

  it('colour half way through a Blue to Red crossfade: Red stays red', async () => {
    try {
      const { h, app, par, id, pre } = await rig();
      app.jump(id, 0); h.tick(); app.go(id); later(h, 10000);
      expect(app.look[par].color.b).toBeGreaterThan(0.2);            // (mid-fade: purple)
      app.selected = [par];
      app.updatePreset('red');
      const p = pre('red'), c = (p.perFixture?.[par]?.color ?? p.values.color);
      expect(c).toMatchObject({ r: 1, g: 0, b: 0 });
    } finally { unclock(); }
  });

  it('a settled look: Update takes the look as before (no fading note)', async () => {
    try {
      const { h, app, s1, id } = await rig();
      app.jump(id, 1); later(h, 21000);
      app.selected = [s1]; app.set({ tilt: 0.8 }); h.tick();
      const r = app.updatePreset('aud');
      expect(r.fading).toBeUndefined();
      expect(app.presetSaid('Audience', r).said).not.toContain('fading');
    } finally { unclock(); }
  });

  it('a Circle running on the heads: its offsets stay out of the preset', async () => {
    try {
      const { h, app, s1, s2, id, pre } = await rig();
      app.jump(id, 1); later(h, 21000);
      app.selected = [s1, s2];
      app.addEffect('circle', { fixtures: [s1, s2] }, { params: { size: 0.3 } });
      later(h, 700);
      app.selected = [s1, s2];
      app.updatePreset('aud');
      expect(pre('aud').values).toMatchObject({ pan: 0.6, tilt: 0.74 });
    } finally { unclock(); }
  });
});

// R55-11: Update preset, Clear, Ctrl+Z: the first undo is the programmer (desk style), and it says
// the next one takes the update back
describe('R55-11 undo after Update preset then Clear', () => {
  it('says the next Ctrl+Z takes back the update, and it does', async () => {
    const { app, out, pre } = await half();
    const { ui } = await import('./ui/ui.svelte');
    app.view = 'program';
    app.selected = ['p2', 'p3']; app.set({ intensity: 0.8 }); out();
    app.updatePreset('pr');
    app.checkpoint(true);                                             // (the save timer, before Clear)
    app.programmer = {}; out();
    app.undo();
    expect(ui.toastText).toBe('The programmer is back as it was. Ctrl+Z again takes back "Half" updated (2 cues)');
    app.undo();
    expect(pre().values).toEqual({ intensity: 0.5 });
  });
  it('another change since: no word about the update', async () => {
    const { app, out } = await half();
    const { ui } = await import('./ui/ui.svelte');
    app.view = 'program';
    app.selected = ['p2', 'p3']; app.set({ intensity: 0.8 }); out();
    app.updatePreset('pr');
    app.checkpoint();
    app.show.cueLists[0].cues[0].name = 'renamed'; app.checkpoint();
    app.programmer = {}; out();
    app.undo();
    expect(ui.toastText).toBe('The programmer is back as it was.');
  });
});
