// @vitest-environment happy-dom
// Round 22: a new look built off stage while another plays (R17-5), presses recorded onto the song
// (R21-13), and every Blackout keeping the moment before it.
import { describe, expect, it } from 'vitest';
import { freshApp, smallShow, settle, real } from './app.harness';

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
  const col = (x: { color?: { r: number; g: number; b: number }; intensity?: number } | undefined) => !x || (x.intensity ?? 0) < 0.01 ? 'off' : [x.color!.r, x.color!.g, x.color!.b].map(Math.round).join();
  const out = () => { frame(); return col(app.engine.tick().look[id]); };
  const seen = () => { frame(); return col(app.stageNow[id]); };
  const list = () => app.show.cueLists.find((x: { id: string }) => x.id === l.id);
  return { app, id, l: l.id, list, out, seen, frame };
}

describe('R17-5 a new look built off stage', () => {
  it('starts dark in Program, the stage plays on; Save adds a cue, fires nothing, and the stage still plays the other', async () => {
    const { app, id, l, list, out, seen, frame } = await withLooks();
    expect(out()).toBe('1,0,0');
    app.newUnseen(l);
    expect(app.unseen?.fresh).toBe(true); expect(app.unseenCue).toBeUndefined(); expect(app.unseenFresh?.id).toBe(l);
    expect(seen()).toBe('off'); expect(out()).toBe('1,0,0');
    app.selected = [id]; app.set({ intensity: 1, color: { r: 0, g: 1, b: 0 } });
    expect(seen()).toBe('0,1,0'); expect(out()).toBe('1,0,0');
    expect(app.updateCue('red', l)).toBe(false);                        // (no Update into another look from here)
    frame();
    const n = list().cues.length;
    expect(app.saveUnseen()).toBe(true);
    expect(app.unseen).toBe(null);
    expect(list().cues.length).toBe(n + 1);
    const c = list().cues.at(-1);
    expect(c.values[id].color).toMatchObject({ r: 0, g: 1, b: 0 });
    expect(app.recordedUnseen).toBe(c.id); expect(app.cueSel).toEqual([c.id]);
    expect(app.engine.status(l).cue).toBe('red');
    expect(out()).toBe('1,0,0'); expect(seen()).toBe('1,0,0');
    // (one undo takes it out again, the stage as it is)
    app.undo(); expect(list().cues.length).toBe(n); expect(out()).toBe('1,0,0');
  }, 60000);
  it('Record while building it is Save: the colours set on stage stay on stage, an effect tried goes into the new cue only', async () => {
    const { app, id, l, list, out, frame } = await withLooks();
    app.selected = [id]; app.set({ color: { r: 1, g: 1, b: 0 } });
    expect(out()).toBe('1,1,0');
    app.newUnseen(l);
    expect(Object.keys(app.programmer)).toEqual([]);
    app.set({ intensity: 0.5, color: { r: 0, g: 0, b: 1 } });
    const e = app.addEffect('rainbow') ?? app.addEffect('chase');
    frame(); expect(app.engine.liveEffects()).toEqual([]);
    expect(app.record()).toBe(true);
    const c = list().cues.at(-1);
    expect(c.effects).toEqual([e.id]); expect(c.values[id].intensity).toBe(0.5);
    expect(app.engine.liveEffects()).toEqual([]);
    expect(app.programmer[id].color).toMatchObject({ r: 1, g: 1, b: 0 });
    expect(out()).toBe('1,1,0');
  }, 60000);
  it('nothing set: nothing saved; Leave drops it and the stage is as it was', async () => {
    const { app, l, list, out } = await withLooks();
    app.newUnseen(l);
    const n = list().cues.length;
    expect(app.saveUnseen()).toBe(false); expect(app.record()).toBe(false);
    expect(list().cues.length).toBe(n);
    app.leaveUnseen(); expect(app.unseen).toBe(null); expect(out()).toBe('1,0,0');
  }, 60000);
  it('in a play that runs it goes right after the cue on stage (GO plays it next); with no list a Main list is made', async () => {
    const { app, id, l, list } = await withLooks();
    list().play = true; app.checkpoint();
    app.newUnseen(l); app.selected = [id]; app.set({ intensity: 1, color: { r: 1, g: 0, b: 1 } });
    app.saveUnseen();
    expect(list().cues.map((c: { id: string }) => c.id)[1]).toBe(app.recordedUnseen);
    expect(app.engine.status(l).cue).toBe('red');
    const r = await freshApp(); smallShow(r.app);
    r.app.show.cueLists = []; r.app.currentList = ''; r.app.checkpoint();
    r.app.newUnseen(); r.app.selected = ['p1']; r.app.set({ intensity: 0.7 });
    expect(r.app.saveUnseen()).toBe(true);
    expect(r.app.show.cueLists.map((x: { name: string }) => x.name)).toEqual(['Main']);
    expect(r.app.show.cueLists[0].cues[0].values.p1.intensity).toBeCloseTo(0.7);
  }, 60000);
  it('a reload of the tab keeps the new look being built; a cold start does not', async () => {
    const { app, id, l, out, seen } = await withLooks();
    app.newUnseen(l); app.selected = [id]; app.set({ intensity: 1, color: { r: 0, g: 1, b: 1 } });
    expect(seen()).toBe('0,1,1');
    const kept = JSON.parse(JSON.stringify((app as any).handMade()));
    expect(kept.un).toMatchObject({ fresh: 1, cue: '', list: l });
    app.leaveUnseen();
    (app as any).applyPlayback({ id: app.showId, lists: [[l, 0, 1]], fx: [], gm: 1, bo: false, view: 'program', ...kept }, false);
    expect(app.unseen?.fresh).toBe(true);
    expect(seen()).toBe('0,1,1'); expect(out()).toBe('1,0,0');
    app.leaveUnseen();
    (app as any).applyPlayback({ id: app.showId, lists: [[l, 0, 1]], fx: [], gm: 1, bo: false, ...kept }, true);
    expect(app.unseen).toBe(null);
  }, 60000);
});

describe('R21-13 presses recorded onto the song', () => {
  async function song() {
    const r = await freshApp(); smallShow(r.app);
    const app = r.app;
    app.show.timeline = { duration: 120, bpm: 120, items: [] };
    app.show.pages = [{ id: 'pg', name: 'Mine', widgets: [] }];
    app.checkpoint();
    // (a take's presses are its own until it ends, R49-6: what's on the timeline is both)
    return { ...r, app, items: () => [...app.show.timeline.items, ...app.takes.items] };
  }
  const look = (cue: string) => ({ id: `w${cue}`, type: 'cue', list: 'L', cue });
  it('armed and playing: a look pressed lands at the press time, its echo once; not armed or not playing: nothing', async () => {
    const { app, tick, items } = await song();
    app.fireWidget(look('c1'), true);
    expect(items()).toEqual([]);                                         // (not armed)
    app.setRecPresses(true);
    app.fireWidget(look('c2'), true);
    expect(items()).toEqual([]);                                         // (armed, the song stopped)
    app.timeline.seek(10);
    await app.timeline.play(false); await settle(20); tick(2);
    const t0 = app.timeline.position;
    app.fireWidget(look('c1'), true, false, performance.now());
    expect(items()).toHaveLength(1);
    expect(items()[0]).toMatchObject({ lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c1' } });
    expect(Math.abs(items()[0].at - t0)).toBeLessThan(0.3);
    app.fireWidget(look('c1'), true, false, performance.now());        // (on already: no second)
    expect(items()).toHaveLength(1);
    app.go('L');
    expect(items()).toHaveLength(2);
    expect(items()[1].do).toMatchObject({ do: 'goto', cue: 'c2' });
    app.timeline.pause();
  }, 60000);
  it('a press handled late lands where it was pressed, never past what the song has played', async () => {
    const { app, tick, items } = await song();
    app.setRecPresses(true);
    app.timeline.seek(30);
    await app.timeline.play(false); await settle(20); tick(2);
    await new Promise((r) => setTimeout(r, 400)); tick(1);
    const now = app.timeline.position;
    app.fireWidget(look('c2'), true, false, performance.now() - 300);
    expect(items()[0].at).toBeLessThan(now - 0.15);
    expect(items()[0].at).toBeGreaterThan(29.5);
    app.timeline.pause();
  }, 60000);
  it('Blinder held is a moment as long as it was held; Blackout as itself; a take is one undo step', async () => {
    const { app, tick, items } = await song();
    app.setRecPresses(true);
    app.timeline.seek(5);
    await app.timeline.play(false); await settle(20); tick(2);
    const steps = app.history.undoDepth;
    const bl = { id: 'wb', type: 'special', do: 'blinder' };
    app.fireWidget(bl, true, false, performance.now());
    await new Promise((r) => setTimeout(r, 600)); tick(1);
    app.fireWidget(bl, false, false, performance.now());
    const hit = items().find((i: { do: { do: string } }) => i.do.do === 'burst');
    expect(hit).toMatchObject({ lane: 'special', do: { attr: 'blinder' } });
    expect(hit.do.seconds).toBeGreaterThan(0.3); expect(hit.do.seconds).toBeLessThan(2);
    app.fireWidget({ id: 'wo', type: 'special', do: 'blackout' }, true, false, performance.now());
    expect(app.blackout).toBe(true);
    expect(items().find((i: { do: { do: string } }) => i.do.do === 'blackout')?.do).toEqual({ do: 'blackout', on: true });
    app.fireWidget(look('c2'), true, false, performance.now() + 400);  // (past the double-press guard)
    expect(items()).toHaveLength(3);
    expect(app.history.undoDepth).toBe(steps);                        // (nothing in the show while it records)
    app.timeline.pause();
    expect(app.show.timeline.items).toHaveLength(3);
    expect(app.history.undoDepth).toBe(steps + 1);
    app.undo();
    expect(app.show.timeline.items).toEqual([]);
  }, 60000);
  it('an effect switched on runs as a bar until switched off', async () => {
    const { app, tick, items } = await song();
    app.selected = ['p1', 'p2'];
    const e = app.addEffect('pulse') ?? app.addEffect('chase');
    app.engine.stopEffect(e.id, 0); app.checkpoint();
    app.setRecPresses(true);
    app.timeline.seek(0);
    await app.timeline.play(false); await settle(20); tick(2);
    const w = { id: 'we', type: 'effect', effect: e.id };
    app.fireWidget(w, true, false, performance.now());
    expect(items()[0]).toMatchObject({ lane: 'fx', do: { do: 'effect', effect: e.id, on: true } });
    expect(app.takes.isOpen(`fx:${e.id}`)).toBe(true);
    await new Promise((r) => setTimeout(r, 700)); tick(1);
    app.fireWidget(w, true, false, performance.now());
    expect(items()[0].len).toBeGreaterThanOrEqual(0.5); expect(items()[0].len).toBeLessThan(3);
    app.timeline.pause();
  }, 60000);
});

describe('R21-13b every Blackout keeps the moment (Put back)', () => {
  it('Ctrl+K, the command line and the phone go through setBlackout: Put back brings the look back', async () => {
    const { app } = await freshApp(); smallShow(app);
    app.jump('L', 0);
    const { runCommand } = await import('./app/command');
    for (const press of [() => app.setBlackout(!app.blackout), () => runCommand(real(app), 'blackout')]) {
      expect(app.blackout).toBe(false);
      press();
      expect(app.blackout).toBe(true); expect(app.canPutBack).toBe(true);
      app.putBack();
      expect(app.blackout).toBe(false);
    }
    // (the same state again: no moment kept, nothing changes)
    const n = app.moments.all.length;
    app.setBlackout(false); expect(app.moments.all.length).toBe(n);
  }, 60000);
});
