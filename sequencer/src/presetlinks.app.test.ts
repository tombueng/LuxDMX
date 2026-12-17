// @vitest-environment happy-dom
// Preset links survive Record and Update of lights whose colour wasn't touched again, so changing a
// preset still changes every cue that shows it. And presets by name on the command line.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';

async function rig() {
  const r = await freshApp(), { app } = r;
  await app.newShow();
  app.addFixtures('gen-rgb', '', 4, 0, 'Par');
  const ids = app.show.fixtures.map((f: { id: string }) => f.id as string), tick = (n = 3) => r.tick(n);
  const preset = (name: string) => app.show.presets.find((p: { name: string }) => p.name === name)!.id;
  return { app, ids, tick, preset };
}
describe('preset links', () => {
  it('stay when only the level of a cue is updated, and when a light is recorded again without touching its colour', async () => {
    const { app, ids, tick, preset } = await rig();
    const blue = preset('Blue');
    app.selected = [...ids]; app.applyPreset(blue); tick(); app.record(); tick();
    const list = app.list!, c1 = list.cues[0];
    expect(c1.values[ids[0]].color).toEqual({ preset: blue });
    app.selected = [...ids]; app.set({ intensity: 0.4 }); tick(); app.updateCue(c1.id); tick();
    expect(c1.values[ids[0]].color).toEqual({ preset: blue });
    expect(c1.values[ids[0]].intensity).toBeCloseTo(0.4);
    // a new cue from what's on stage, only the level touched
    app.selected = [...ids]; app.set({ intensity: 0.9 }); tick(); app.record(); tick();
    expect(list.cues[1].values[ids[2]].color).toEqual({ preset: blue });
    // by hand another colour: that one, no link
    app.selected = [ids[0]]; app.set({ color: { r: 1, g: 0, b: 0 } }); tick(); app.record(); tick();
    expect(list.cues[2].values[ids[0]].color).toEqual({ r: 1, g: 0, b: 0 });
    // the preset's colour changed: cue 1 and 2 follow
    app.recolorPreset(blue, { r: 0, g: 1, b: 0 });
    for (const c of list.cues) c.fade = 0;
    app.jump(list.id, 1); tick(3);
    expect(app.look[ids[2]].color).toEqual({ r: 0, g: 1, b: 0 });
  });
  it('by name on the command line', async () => {
    const { app, ids, tick, preset } = await rig();
    tick();
    const r = app.runCommand('1 thru 2 @ 50 red'); tick();
    expect(r.ok).toBe(true);
    expect(app.selected).toEqual(ids.slice(0, 2));
    expect(app.programmer[ids[0]]).toMatchObject({ intensity: 0.5, color: { preset: preset('Red') } });
    expect(app.runCommand('blue').said).toBe('2 lights: Blue');
    expect(app.runCommand('1 thru 2 purpleish').ok).toBe(false);
    app.selectNone();
    expect(app.runCommand('red')).toEqual({ ok: false, said: 'Red for which lights? 1 thru 4 red' });
  });
});
