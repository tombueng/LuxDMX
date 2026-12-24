// @vitest-environment happy-dom
// A look changed off stage: the panels show it, the stage goes on as it is, until it's saved.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';

async function withLooks() {
  const { app } = await freshApp(), { buildDemo } = await import('./content/demo');
  app.replaceShow(buildDemo()); app.checkpoint();
  const id = app.show.fixtures.find((f: { id: string }) => app.caps(f.id).color && app.caps(f.id).intensity).id;
  const red = { intensity: 1, color: { r: 1, g: 0, b: 0 } }, blue = { intensity: 1, color: { r: 0, g: 0, b: 1 } };
  const l = app.newList('Moods');
  l.cues.push({ id: 'red', name: 'Red', values: { [id]: red }, fade: 0, advance: { mode: 'manual' } }, { id: 'blue', name: 'Blue', values: { [id]: blue }, fade: 0, advance: { mode: 'manual' } });
  app.checkpoint();
  app.jump(l.id, 0);
  const frame = () => { app.frame(); app.publish(app.stageNow, app.look, app.frames); };
  // what goes out (the stage's engine) and what Program draws
  const out = () => { frame(); const { r, g, b } = app.engine.tick().look[id].color; return [r, g, b].map(Math.round).join(); };
  const seen = () => { frame(); const { r, g, b } = app.stageNow[id].color; return [r, g, b].map(Math.round).join(); };
  return { app, id, list: l.id, cue: (i: number) => app.show.cueLists.find((x: { id: string }) => x.id === l.id).cues[i], out, seen };
}

describe('a look changed off stage', () => {
  it('shows in Program, not on the stage; saved, the look has it and the stage still plays the other', async () => {
    const { app, id, list, cue, out, seen } = await withLooks();
    expect(out()).toBe('1,0,0');
    app.editUnseen(list, 'blue');
    expect(seen()).toBe('0,0,1'); expect(out()).toBe('1,0,0');
    app.selected = [id]; app.set({ color: { r: 0, g: 1, b: 0 } });
    expect(seen()).toBe('0,1,0'); expect(out()).toBe('1,0,0');
    expect(app.record()).toBe(false);                                        // (Record stores the stage: not now)
    app.highlight = true; expect(out()).toBe('1,0,0'); app.highlight = false;
    app.frame(); app.publish(app.stageNow, app.look, app.frames);
    expect(app.saveUnseen()).toBe(true);
    expect(app.unseen).toBe(null);
    expect(cue(1).values[id].color).toMatchObject({ r: 0, g: 1, b: 0 });
    expect(out()).toBe('1,0,0'); expect(seen()).toBe('1,0,0');
    app.undo(); expect(cue(1).values[id].color).toMatchObject({ b: 1 });
  }, 60000);
  it('what was set on stage stays there; other views show the stage; an effect tried runs only in the edit; Leave changes nothing', async () => {
    const { app, id, list, cue, out, seen } = await withLooks();
    app.selected = [id]; app.set({ color: { r: 1, g: 1, b: 0 } });
    expect(out()).toBe('1,1,0');
    app.editUnseen(list, 'blue');
    expect(Object.keys(app.programmer)).toEqual([]); expect(out()).toBe('1,1,0');
    app.set({ intensity: 0.5 });
    const e = app.addEffect('rainbow') ?? app.addEffect('chase');
    seen(); expect(app.engine.liveEffects()).toEqual([]); expect(app.liveFx).toEqual([e.id]);
    app.view = 'live'; expect(seen()).toBe('1,1,0'); expect(app.programmer[id].intensity).toBeUndefined();
    app.view = 'program'; seen(); expect(app.programmer[id].intensity).toBe(0.5);
    const before = JSON.stringify(cue(1).values);
    const was = app.leaveUnseen();
    expect(was.values[id]).toEqual({ intensity: 0.5 }); expect(was.fx).toEqual([e.id]);
    expect(JSON.stringify(cue(1).values)).toBe(before); expect(out()).toBe('1,1,0');
    expect(app.liveFx).toEqual([]);
  }, 60000);
  it('the look on stage itself: saved, the lights keep their look until it is played again (R30-2); deleted meanwhile, the edit ends', async () => {
    const { app, id, list, out } = await withLooks();
    app.editUnseen(list, 'red'); app.selected = [id]; app.set({ color: { r: 0, g: 1, b: 1 } });
    expect(out()).toBe('1,0,0');
    app.saveUnseen(); expect(out()).toBe('1,0,0');
    app.jump(list, 0); expect(out()).toBe('0,1,1');
    app.editUnseen(list, 'blue'); app.cueSel = ['blue']; app.deleteCues(); app.frame();
    expect(app.unseen).toBe(null);
  }, 60000);
  it('a reload keeps the look being changed and the colours set by hand on stage', async () => {
    const { app, id, list, out, seen } = await withLooks();
    app.selected = [id]; app.set({ color: { r: 1, g: 1, b: 0 } });
    app.editUnseen(list, 'blue'); app.set({ color: { r: 0, g: 1, b: 0 } });
    expect(seen()).toBe('0,1,0'); expect(out()).toBe('1,1,0');
    const kept = JSON.parse(JSON.stringify((app as any).handMade()));
    app.leaveUnseen(); app.programmer = {};
    (app as any).applyPlayback({ id: app.showId, lists: [[list, 0, 1]], fx: [], gm: 1, bo: false, view: 'program', ...kept }, false);
    expect(app.unseen?.cue).toBe('blue');
    expect(seen()).toBe('0,1,0'); expect(out()).toBe('1,1,0');
    // a cold start (the next morning): the colours on stage, not somebody's edit
    app.leaveUnseen(); app.programmer = {};
    (app as any).applyPlayback({ id: app.showId, lists: [[list, 0, 1]], fx: [], gm: 1, bo: false, ...kept }, true);
    expect(app.unseen).toBe(null); expect(out()).toBe('1,1,0');
  }, 60000);
});
