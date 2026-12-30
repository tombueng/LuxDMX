// @vitest-environment happy-dom
// An effect two cues share (review 55, R55-7): Update takes out the cue's effect stopped by hand
// (it ran both, two circles fighting over the heads), the editor's "Make one for this cue" copies
// it into that cue only.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';

async function shared() {
  const h = await freshApp();
  const { app } = h;
  app.addFixtures('gen-mover16', '', 3, 0, 'Spot'); app.checkpoint();
  const ids = app.show.fixtures.map((f: any) => f.id);
  app.show.effects.push({ id: 'circ', name: 'Circle on Spots', kind: 'circle', fixtures: ids, params: { speed: 4 } });
  const l = app.newList('Main');
  const v = Object.fromEntries(ids.map((f: string) => [f, { intensity: 1, pan: 0.5, tilt: 0.6 }]));
  l.cues.push(
    { id: 'q20', num: 20, name: 'Song 20', values: v, effects: ['circ'], fade: 0, advance: { mode: 'manual' } },
    { id: 'q30', num: 30.5, name: 'Song 20', values: JSON.parse(JSON.stringify(v)), effects: ['circ'], fade: 0, advance: { mode: 'manual' } },
  );
  app.currentList = l.id; app.checkpoint();
  const cue = (id: string) => app.show.cueLists.find((x: any) => x.id === l.id).cues.find((c: any) => c.id === id);
  return { ...h, ids, list: l.id, cue };
}

describe('R55-7 an effect shared by two cues', () => {
  it('duplicate, start the copy, stop the original, Update: the cue runs only the copy, the other keeps the original', async () => {
    const { app, list, cue, tick } = await shared();
    app.jump(list, 1); tick();
    app.show.effects.push({ id: 'dup', name: 'Circle on Spots (copy)', kind: 'circle', fixtures: app.show.fixtures.map((f: any) => f.id), params: { speed: 2 } });
    app.engine.startEffect('dup'); app.liveFx = app.engine.liveEffects();
    app.toggleEffect('circ'); tick();
    expect(app.engine.mutedCueEffects()).toEqual(['circ']);
    const r = app.update();
    expect(r.ok).toBe(true);
    expect(cue('q30').effects).toEqual(['dup']);
    expect(cue('q20').effects).toEqual(['circ']);
    expect(r.said).toContain('Cue 30.5 "Song 20" updated with your changes');
    expect(r.said).toContain('Circle on Spots taken out of cue 30.5');
  });
  it('only the original stopped, nothing else changed: Update still takes it out', async () => {
    const { app, list, cue, tick } = await shared();
    app.jump(list, 1); tick();
    app.toggleEffect('circ'); tick();
    expect(app.update().ok).toBe(true);
    expect(cue('q30').effects).toBeUndefined();
    expect(cue('q20').effects).toEqual(['circ']);
  });
  it('a cue not on stage keeps its effects whatever is stopped', async () => {
    const { app, list, cue, tick, ids } = await shared();
    app.jump(list, 0); tick();
    app.toggleEffect('circ'); tick();
    app.selected = [ids[0]]; app.set({ intensity: 0.5 });
    expect(app.update({ list, cue: 'q30' }).ok).toBe(true);
    expect(cue('q30').effects).toEqual(['circ']);
  });
  it('the editor\'s cues and "Make one for this cue": a copy in that cue only, one undo', async () => {
    const { app, list, cue, tick } = await shared();
    expect(app.effectCues('circ').map((u: any) => u.number)).toEqual(['20', '30.5']);
    app.jump(list, 1); tick();
    app.cueSel = ['q30'];
    expect(app.effectEditCue('circ')?.cue).toBe('q30');
    const n = app.effectForCue('circ', list, 'q30');
    expect(cue('q30').effects).toEqual([n]);
    expect(cue('q20').effects).toEqual(['circ']);
    expect(app.show.effects.find((e: any) => e.id === n).params).toEqual({ speed: 4 });
    expect(app.show.effects.find((e: any) => e.id === n).params).not.toBe(app.show.effects.find((e: any) => e.id === 'circ').params);
    app.undo();
    expect(cue('q30').effects).toEqual(['circ']);
    expect(app.show.effects.length).toBe(1);
  });
});
