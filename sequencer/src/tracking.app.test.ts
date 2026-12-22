// @vitest-environment happy-dom
// Tracking in a play made visible (R22-4, R22-5): Record's mode per list, how far an Update,
// Record, Delete, Move or Paste reaches, and Cue only (from the toast, or typed).
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';
import { reach, trackedValues, cuesSaid } from './model/tracking';
import type { Cue, Show } from './model/types';

const BLUE = { r: 0, g: 0, b: 1 }, WARM = { r: 1, g: 0.6, b: 0.2 };
const q = (id: string, values: Cue['values']): Cue => ({ id, name: id, values, fade: 0, advance: { mode: 'manual' } });

// A play: par blue at full in 1, a dimmer in 2, the par's level only in 3, the dimmer again in 4.
async function play() {
  const h = await freshApp();
  const s: Show = h.app.show;
  s.fixtures.push(
    { id: 'par', name: 'Par', typeId: 'gen-drgb', mode: '', universe: 0, address: 1, x: 0.3, y: 0.3 } as any,
    { id: 'dim', name: 'Dim', typeId: 'gen-dimmer', mode: '', universe: 0, address: 10, x: 0.5, y: 0.3 } as any,
  );
  s.cueLists.push({ id: 'P', name: 'Play', end: 'stop', play: true, cues: [
    q('c1', { par: { intensity: 1, color: BLUE } }),
    q('c2', { dim: { intensity: 1 } }),
    q('c3', { par: { intensity: 0.5 } }),
    q('c4', { dim: { intensity: 0.3 } }),
  ] } as any);
  h.app.currentList = 'P';
  h.app.checkpoint();
  return h;
}
const P = (app: any) => app.show.cueLists.find((l: any) => l.id === 'P');
const tracked = (app: any, i: number) => trackedValues(P(app).cues, i);

describe('reach (model)', () => {
  it('says which cues an edit changes, and pins them back', () => {
    const before = [q('a', { x: { intensity: 1, color: BLUE } }), q('b', {}), q('c', { x: { intensity: 0.5 } })];
    const after = [q('a', { x: { intensity: 1, color: WARM } }), q('b', {}), q('c', { x: { intensity: 0.5 } })];
    expect(reach(before, after, new Set(['a']), null).changed).toEqual(['b', 'c']);
    const r = reach(before, after, new Set(['a']), null, true);
    expect(r.pinned).toBe(1);
    expect(after[1].values.x).toEqual({ color: BLUE });
    expect(after[2].values.x).toEqual({ intensity: 0.5 });
    expect(reach(before, after, new Set(['a']), null).changed).toEqual([]);   // (b sets what it had now, so b and c are as they were)
  });
  it('leaves fog and haze out (they never track)', () => {
    const before = [q('a', { f: { haze: 0.5 } }), q('b', {})], after = [q('a', { f: { haze: 0.2 } }), q('b', {})];
    expect(reach(before, after, new Set(['a']), null).changed).toEqual([]);
  });
  it('words a run and a scatter', () => {
    expect(cuesSaid(['13', '14', '15'], [12, 13, 14])).toBe('cues 13 to 15');
    expect(cuesSaid(['2', '9'], [1, 8])).toBe('cues 2 and 9');
    expect(cuesSaid(['5'], [4])).toBe('cue 5');
  });
});

describe('Record mode per list', () => {
  it('an old show (nothing set) records whole looks as before; the show setting still counts', async () => {
    const { app } = await play();
    expect(app.recordsChanges(P(app))).toBe(false);
    app.show.settings.recordChanges = true;
    expect(app.recordsChanges(P(app))).toBe(true);
    app.setRecordChanges(P(app), false);
    expect(P(app).record).toBe('looks');
    expect(app.recordsChanges(P(app))).toBe(false);
  });
  it('Only changes in a play: Record keeps just the change, and "warmer in cue 1" tracks through cue 3', async () => {
    const { app, tick } = await play();
    app.setRecordChanges(P(app), true);
    app.jump('P', 1); tick(3);
    app.selected = ['par']; app.set({ intensity: 0.7 });
    expect(app.record()).toBe(true);
    const made = P(app).cues[2];
    expect(made.values.par).toEqual({ intensity: 0.7 });
    // whole looks (the old default) took the colour in too: a hidden block
    app.setRecordChanges(P(app), false);
    app.cueSel = [];
    app.jump('P', 1); tick(3);
    app.selected = ['par']; app.set({ intensity: 0.6 }); tick(3);
    app.record();
    expect(Object.keys(P(app).cues[2].values.par)).toContain('color');
  });
});

describe('how far an edit tracks, and Cue only', () => {
  it('Update at cue 1 says it tracks into cues 2 to 4; Cue only keeps it to cue 1', async () => {
    const { app, tick } = await play();
    app.setRecordChanges(P(app), true);
    app.jump('P', 0); tick(3);
    app.selected = ['par']; app.set({ color: WARM });
    expect(app.updateCue('c1', 'P')).toBe(true);
    expect(app.trackSaid).toBe('It tracks on into cues 2 to 4');
    expect(tracked(app, 3).par.color).toEqual(WARM);
    expect(app.cueOnly()).toBeGreaterThan(0);
    expect(tracked(app, 0).par.color).toEqual(WARM);
    expect(tracked(app, 1).par.color).toEqual(BLUE);
    expect(tracked(app, 3).par.color).toEqual(BLUE);
    expect(P(app).cues[1].values.par).toEqual({ color: BLUE });
    expect(app.trackSaid).toBe('');
    // one Undo takes Cue only back, the update stays
    app.undo();
    expect(tracked(app, 3).par.color).toEqual(WARM);
  });
  it('Cue only is refused once something else changed', async () => {
    const { app, tick } = await play();
    app.setRecordChanges(P(app), true);
    app.jump('P', 0); tick(3);
    app.selected = ['par']; app.set({ color: WARM });
    app.updateCue('c1', 'P');
    app.checkpoint(); P(app).cues[3].name = 'Renamed'; app.checkpoint();
    expect(app.cueOnly()).toBe(0);
    expect(tracked(app, 3).par.color).toEqual(WARM);
  });
  it('an update that tracks nowhere says nothing', async () => {
    const { app, tick } = await play();
    app.setRecordChanges(P(app), true);
    app.jump('P', 3); tick(3);
    app.selected = ['dim']; app.set({ intensity: 0.4 });
    app.updateCue('c4', 'P');
    expect(app.trackSaid).toBe('');
  });
  it('Delete in a play: the next cue changes, Cue only keeps its look', async () => {
    const { app } = await play();
    const look3 = JSON.stringify(tracked(app, 2));
    app.deleteCues(['c2']);
    expect(app.trackSaid).toMatch(/^Cue 3 changes: it loses what the deleted cue tracked into it/);
    app.cueOnly();
    expect(JSON.stringify(tracked(app, 1))).toBe(look3);
    expect(P(app).cues[1].values.dim).toEqual({ intensity: 1 });
  });
  it('delete cue 2 cue only (typed) does it in one go, one Undo', async () => {
    const { app } = await play();
    const look3 = JSON.stringify(tracked(app, 2));
    const r = app.runCommand('list 1 delete cue 2 cue only');
    expect(r.ok, r.said).toBe(true);
    expect(r.said).toMatch(/cue only/);
    expect(JSON.stringify(tracked(app, 1))).toBe(look3);
    app.undo();
    expect(P(app).cues.map((c: Cue) => c.id)).toEqual(['c1', 'c2', 'c3', 'c4']);
    expect(P(app).cues[2].values.dim).toBeUndefined();
  });
  it('update cue 1 cue only on the command line', async () => {
    const { app, tick } = await play();
    app.setRecordChanges(P(app), true);
    app.jump('P', 0); tick(3);
    app.selected = ['par']; app.set({ color: WARM });
    const r = app.runCommand('list 1 update cue 1 cue only');
    expect(r.ok, r.said).toBe(true);
    expect(tracked(app, 0).par.color).toEqual(WARM);
    expect(tracked(app, 3).par.color).toEqual(BLUE);
    // without "cue only" the reply says how far it went, and what to type instead
    app.jump('P', 0); tick(3);
    app.selected = ['par']; app.set({ intensity: 0.9 });
    expect(app.runCommand('list 1 update cue 1').said).toMatch(/tracks on into cue 2.*update cue 1 cue only keeps it to this cue/);
  });
  it('Move in a play: says which cues look different, and keeps their looks', async () => {
    const { app } = await play();
    const looks = P(app).cues.map((_: Cue, i: number) => JSON.stringify(tracked(app, i)));
    app.moveCues(['c3'], 1);                        // c3 before c2
    expect(app.trackSaid).toMatch(/look different now$/);
    app.cueOnly();
    const ids = P(app).cues.map((c: Cue) => c.id);
    for (const [k, id] of ['c1', 'c2', 'c3', 'c4'].entries()) expect(JSON.stringify(tracked(app, ids.indexOf(id))), id).toBe(looks[k]);
  });
  it('Record in between tracks on; the record toast offers Cue only', async () => {
    const { app, tick } = await play();
    app.setRecordChanges(P(app), true);
    app.jump('P', 0); tick(3);
    app.selected = ['par']; app.set({ color: WARM });
    app.record();                                   // goes in as 1.5, after the cue on stage
    expect(app.trackSaid).toBe('It tracks on into cues 2 to 4');
    app.cueOnly();
    expect(tracked(app, 2).par.color).toEqual(BLUE);
  });
  it('a list of looks tracks nothing, nothing is said', async () => {
    const { app, tick } = await play();
    P(app).play = false;
    app.jump('P', 0); tick(3);
    app.selected = ['par']; app.set({ color: WARM });
    app.updateCue('c1', 'P');
    expect(app.trackSaid).toBe('');
  });
});

describe('copy with status', () => {
  it('copy cue 3 at cue 10 says how many lights look different there; status takes the look', async () => {
    const { app } = await play();
    const r = app.runCommand('list 1 copy cue 3 at cue 10');
    expect(r.said).toMatch(/different there/);
    const r2 = app.runCommand('list 1 copy cue 3 at cue 11 status');
    expect(r2.ok, r2.said).toBe(true);
    const l = P(app), k = l.cues.findIndex((c: Cue) => c.num === 11);
    expect(JSON.stringify(tracked(app, k))).toBe(JSON.stringify(tracked(app, 2)));
  });
  it('paste into a play offers the look as it played', async () => {
    const { app } = await play();
    app.cueSel = ['c3'];
    await app.copyCues();
    app.cueSel = ['c4'];
    expect(await app.pasteCues()).toBe(1);
    expect(app.playedNote?.differ).toBeGreaterThan(0);
    expect(app.pasteAsPlayed()).toBe(true);
    expect(JSON.stringify(tracked(app, 4))).toBe(JSON.stringify(tracked(app, 2)));
  });
});
