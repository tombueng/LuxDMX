// @vitest-environment happy-dom
// Undo brings the show back by changing only what differs (model/reconcile.ts): what didn't change
// keeps its identity (the screen redraws only what changed: on the festival undo froze the page
// most of a second), the show ends exactly as the step was, and the next change after an undo is
// one step, not a phantom one (the show's text after the undo is what the next save compares with).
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

// R30-10: steps are patches now (app/history.ts). Through the app, with its own actions mixed with
// plain edits: after any chain of undos and redos the show is byte for byte what it was at that step.
describe('undo is exact with patch steps', () => {
  it('random edits, undos and redos: the show text is always the step\'s', async () => {
    const { app } = await freshApp();
    const { smallShow } = await import('./app.harness');
    smallShow(app);
    app.forgetUndo();
    let seed = 42;
    const r = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
    // the model: the whole text at each depth of the history (an action that made two steps: the
    // one in between isn't known, and isn't checked)
    const texts: (string | undefined)[] = [JSON.stringify(app.show)];
    const at = () => app.history.undoDepth;
    const check = (what: string) => { const t = texts[at()]; if (t !== undefined) expect(JSON.stringify(app.show), what).toBe(t); };
    let checked = 0;
    for (let i = 0; i < 150; i++) {
      const k = r(), L = app.show.cueLists[0];
      if (k < 0.5 || !app.canUndo) {
        app.checkpoint();
        const kind = Math.floor(r() * 6);
        if (kind === 0) app.addFixtures('gen-dimmer', '', 1, 0, 'D' + i);
        else if (kind === 1 && L.cues.length) L.cues[Math.floor(r() * L.cues.length)].fade = Math.round(r() * 50) / 10;
        else if (kind === 2) { app.selected = [app.show.fixtures[0].id]; app.set({ intensity: Math.round(r() * 100) / 100 }); app.record(L.id); app.programmer = {}; }
        else if (kind === 3 && L.cues.length > 2) { app.cueSel = [L.cues[Math.floor(r() * L.cues.length)].id]; app.deleteCues(); }
        else if (kind === 4) app.show.fixtures[Math.floor(r() * app.show.fixtures.length)].name = 'N' + i + 'ü😀';
        else (app.show.settings as any).bpm = 60 + Math.floor(r() * 100);
        app.checkpoint();
        const d = at();
        texts.length = d;
        texts[d] = JSON.stringify(app.show);
      } else if (k < 0.8 && app.canUndo) { app.undo(); check(`undo at ${i}`); checked++; }
      else if (app.canRedo) { app.redo(); check(`redo at ${i}`); checked++; }
    }
    while (app.canUndo) { app.undo(); check('all the way back'); }
    expect(JSON.stringify(app.show)).toBe(texts[0]);
    while (app.canRedo) { app.redo(); check('all the way forward'); }
    expect(JSON.stringify(app.show)).toBe(texts.at(-1));
    expect(checked).toBeGreaterThan(30);
  }, 120000);

  it('a 70 light / 150 cue play: 120 edits are all undoable, small in memory, and survive a reload', async () => {
    const { app } = await freshApp();
    const s = app.show;
    for (let i = 0; i < 70; i++) s.fixtures.push({ id: 'f' + i, name: 'L' + i, typeId: i % 2 ? 'gen-drgbw' : 'gen-wash', mode: '', universe: Math.floor(i / 20), address: (i % 20) * 20 + 1, x: 0, y: 0 } as any);
    const cues = [];
    for (let c = 0; c < 150; c++) {
      const values: any = {};
      for (let i = 0; i < 70; i++) if ((i + c) % 2 === 0) values['f' + i] = { intensity: ((c * 7 + i) % 100) / 100, color: { r: (c % 5) / 5, g: (i % 3) / 3, b: 0.5 } };
      cues.push({ id: 'c' + c, name: 'Cue ' + c, values, fade: 3, advance: { mode: 'manual' } });
    }
    s.cueLists.push({ id: 'Q', name: 'Play', end: 'stop', play: true, record: 'changes', cues } as any);
    // (as a show opens: mended, numbered)
    const { parseShow } = await import('./model/format');
    app.replaceShow(parseShow(JSON.stringify(app.show)));
    app.checkpoint();
    const q = app.show.cueLists.find((l: any) => l.id === 'Q'), texts: string[] = [];
    expect(JSON.stringify(app.show).length).toBeGreaterThan(300_000);
    // (two cues far apart in one step, like a tracking edit; the review counted 61 steps after 120)
    for (let i = 0; i < 120; i++) {
      app.checkpoint(); q.cues[(i * 37) % 150].fade = i; q.cues[(i * 53) % 150].values['f' + ((i * 7) % 70)] = { intensity: 0.5 };
      if (i >= 115) texts.push(JSON.stringify(app.show));
    }
    app.checkpoint();
    const depth = app.history.undoDepth;
    expect(depth).toBeGreaterThanOrEqual(120);
    expect(app.history.bytes).toBeLessThan(200_000);          // (whole copies: 62 steps in 30 MB)
    const last = JSON.stringify(app.show);
    app.saveUndo(true);
    // a reload of the tab: the kept steps come back
    const again = await freshApp({ keepStorage: true });
    // (the same show; a reload stamps a newer "modified" into it)
    const meta = (t: string) => t.replace(/"modified":"[^"]*"/, '');
    expect(meta(JSON.stringify(again.app.show))).toBe(meta(last));
    expect(again.app.history.undoDepth).toBe(depth);
    // (steps back: each exactly the show as it was, the reload's newer "modified" aside)
    for (let k = texts.length - 2; k >= 0; k--) { again.app.undo(); expect(meta(JSON.stringify(again.app.show))).toBe(meta(texts[k])); }
  }, 240000);
});
