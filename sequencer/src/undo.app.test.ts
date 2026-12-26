// @vitest-environment happy-dom
// Undo brings the show back by changing only what differs (model/reconcile.ts): what didn't change
// keeps its identity (the screen redraws only what changed: on the festival undo froze the page
// most of a second), the show ends exactly as the step was, and the next change after an undo is
// one step, not a phantom one (the show's text after the undo is what the next save compares with).
// (patch steps: undo.patches.app.test.ts; the big play: undo.bigplay.app.test.ts, each its own file to run side by side)
import { describe, expect, it, vi } from 'vitest';
import { freshApp } from './app.harness';

describe('undo on a big rig', () => {
  it('only what changed changes; the text is the step\'s; redo works after; a change after is one step', async () => {
    const { app } = await freshApp();
    const { buildDemo } = await import('./content/demo');
    app.replaceShow(buildDemo());
    app.checkpoint();
    const before = JSON.stringify(app.show);
    const f0 = app.show.fixtures[0], f1 = app.show.fixtures[1], list = app.show.fixtures, cues = app.show.cueLists[0];
    // a rename, a fixture deleted, a setting that wasn't there
    app.checkpoint(); app.show.fixtures[1].name = 'Renamed'; app.checkpoint();
    app.checkpoint(); app.show.fixtures.splice(5, 1); app.checkpoint();
    app.checkpoint(); (app.show.settings as any).bandName = 'Night Owl'; app.checkpoint();
    for (let i = 0; i < 3; i++) {
      app.undo();
      expect(JSON.stringify(app.show)).toBe(app.lastSnap);                // (what the next save compares with)
    }
    expect(JSON.stringify(app.show)).toBe(before);
    expect(app.show.fixtures).toBe(list); expect(app.show.fixtures[0]).toBe(f0); expect(app.show.fixtures[1]).toBe(f1); expect(app.show.cueLists[0]).toBe(cues);
    expect(f1.name).not.toBe('Renamed');
    // redo all three, then undo one and change something: one new step, redo gone
    for (let i = 0; i < 3; i++) { app.redo(); expect(JSON.stringify(app.show)).toBe(app.lastSnap); }
    expect((app.show.settings as any).bandName).toBe('Night Owl');
    app.undo();
    const depth = app.history.undoDepth;
    app.checkpoint();                                                       // (nothing changed: no step)
    expect(app.history.undoDepth).toBe(depth); expect(app.canRedo).toBe(true);
    app.show.fixtures[0].name = 'X'; app.checkpoint();
    expect(app.history.undoDepth).toBe(depth + 1); expect(app.canRedo).toBe(false);
  }, 60000);
});

// A click on a view's tab changes nothing in the show: it doesn't book a save (a compare of the whole
// show, tens of milliseconds on the big demo); a click anywhere else that could change it does.
describe('what books a save', () => {
  it('a view\'s tab: nothing; an edit field: a save', async () => {
    const { app } = await freshApp();
    app.checkpoint();
    const top = document.createElement('div'); top.className = 'top';
    top.innerHTML = '<div class="modes"><button role="tab">Live</button></div><input id="nm">';
    document.body.append(top);
    const pending = () => (app as any).savePending as boolean;
    top.querySelector('[role="tab"]')!.dispatchEvent(new Event('pointerup', { bubbles: true }));
    expect(pending()).toBe(false);
    top.querySelector('#nm')!.dispatchEvent(new Event('input', { bubbles: true }));
    expect(pending()).toBe(true);
    top.remove();
  });
});

// On a rig of 200 lights the show as text takes a tenth of a second, so it's made as seldom as can be
describe('Record and Undo make the show into text once or twice, not four times', () => {
  it('counted', async () => {
    const { app } = await freshApp();
    const { buildDemo } = await import('./content/demo');
    app.replaceShow(buildDemo());
    app.checkpoint();
    app.programmer = { [app.show.fixtures[0]?.id ?? 'x']: { intensity: 1 } };
    app.checkpoint();
    const real = JSON.stringify;
    let n = 0;
    const spy = vi.spyOn(JSON, 'stringify').mockImplementation(((v: unknown, ...r: []) => { if (v === app.show) n++; return real(v, ...r); }) as typeof JSON.stringify);
    expect(app.record()).toBe(true);
    const rec = n; n = 0;
    app.undo();
    const un = n;
    spy.mockRestore();
    expect(rec).toBeLessThanOrEqual(2);
    expect(un).toBeLessThanOrEqual(1);
    expect(JSON.stringify(app.show)).toBe(app.lastSnap);
  });
});

describe('the stage and the song around a changed look', () => {
  const start = async () => {
    const { app } = await freshApp();
    const { emptyShow } = await import('./model/format');
    app.replaceShow(emptyShow());
    app.addFixtures('gen-rgb', '', 2, 0, 'Par');
    app.selectAll(); app.set({ intensity: 1, color: { r: 1, g: 0, b: 0 } }); app.frame?.(); app.record(undefined, { name: 'Red' });
    return app;
  };
  it('Undo of an Update is on the stage, not only in the cue', async () => {
    const app = await start(), id = app.show.cueLists[0].cues[0].id, f = app.show.fixtures[0].id;
    const spy = vi.spyOn(app.engine, 'refresh');
    app.selectAll(); app.set({ color: { r: 0, g: 0, b: 1 } });
    app.updateCue(id);
    expect((app.show.cueLists[0].cues[0].values[f].color as { b: number }).b).toBe(1);
    spy.mockClear();
    app.undo();
    expect((app.show.cueLists[0].cues[0].values[f].color as { b: number }).b).toBe(0);
    expect(spy).toHaveBeenCalled();
  });
  it('Update and Record on the way through a song leave the song its effect', async () => {
    const app = await start(), c = app.show.cueLists[0].cues[0];
    app.show.effects.push({ id: 'mv', name: 'Circle', kind: 'circle', fixtures: [app.show.fixtures[0].id], params: {} });
    const t = app.timeline.ensure(); t.duration = 60;
    t.items.push({ id: 'b', at: 0, lane: 'fx', len: 30, do: { do: 'effect', effect: 'mv', on: true } });
    app.timeline.seek(5);
    expect(app.engine.liveEffects()).toEqual(['mv']);
    app.selectAll(); app.set({ color: { r: 0, g: 1, b: 0 } });
    expect(app.updateCue(c.id)).toBe(true);
    expect(app.show.cueLists[0].cues[0].effects ?? []).toEqual([]);
    expect(app.engine.liveEffects()).toEqual(['mv']);
    app.selectAll(); app.set({ intensity: 0.5 });
    app.record();
    expect(app.show.cueLists[0].cues.at(-1)!.effects ?? []).toEqual([]);
  });
});

describe('on stage', () => {
  it('undo never takes a box away: one added stays (and isn\'t a step of its own), one removed comes back', async () => {
    const { app } = await freshApp();
    const { buildDemo } = await import('./content/demo');
    app.replaceShow(buildDemo()); app.checkpoint();
    const hosts = () => app.bridges.map((b: { host: string }) => b.host), name = app.show.fixtures[0].name;
    app.checkpoint(); app.show.fixtures[0].name = 'X'; app.checkpoint();
    app.addDevice('10.0.0.9'); app.checkpoint();
    const b = app.bridges.find((x: { host: string }) => x.host === '10.0.0.9');
    app.undo();                                                             // (the rename, not the box)
    expect(app.show.fixtures[0].name).toBe(name); expect(app.bridges).toContain(b);
    expect(JSON.stringify(app.show)).toBe(app.lastSnap);
    app.redo();
    expect(app.show.fixtures[0].name).toBe('X'); expect(app.bridges).toContain(b);
    app.removeDevice('10.0.0.9'); app.checkpoint(); expect(hosts()).not.toContain('10.0.0.9');
    app.undo(); expect(hosts()).toContain('10.0.0.9');
  }, 60000);
  it('Release switches Auto GO off and offers the way back; a run of taps is no undo step (R35-6)', async () => {
    const { app } = await freshApp(), { ui } = await import('./ui/ui.svelte');
    const { buildDemo } = await import('./content/demo');
    app.replaceShow(buildDemo()); app.checkpoint();
    const l = app.liveList;
    app.jump(l.id, 2); app.autoGo = 2;
    app.release(l.id);
    expect(app.autoGo).toBe(0); expect(app.engine.status(l.id).releasing).toBe(true);
    expect(ui.toastAction?.label).toBe(`Back to ${l.cues[2].name}`); ui.toastAction!.run(); expect(app.engine.status(l.id)).toMatchObject({ releasing: false, at: 2 });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    try {
      const depth = app.history.undoDepth;
      for (let i = 0; i < 8; i++) { app.tap(); vi.advanceTimersByTime(700 + (i % 3) * 30); }
      vi.advanceTimersByTime(5000);
      expect(app.history.undoDepth).toBe(depth);
      expect(JSON.parse(app.lastSnap).settings.bpm).toBe(app.show.settings.bpm);   // (saved all the same)
    } finally { vi.useRealTimers(); }
  }, 60000);
});
