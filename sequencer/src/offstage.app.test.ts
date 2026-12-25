// @vitest-environment happy-dom
// Edit off stage during a run (tech week, R30-1/2/8/14): U and Save never touch the stage. A save that
// reaches the cue on stage keeps the lights as they are until the next GO, and says so; U and the
// Update button go to the same cue in every mode.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp } from './app.harness';

afterEach(() => { vi.useRealTimers(); });

// A play of three dimmers: cue 1 lights D1, cue 2 D2, cue 3 D3 (each tracks on), cue 4 takes D1 out.
async function play() {
  vi.useFakeTimers({ toFake: ['performance'] });
  const r = await freshApp();
  const { app } = r;
  const s = app.show;
  for (let i = 1; i <= 3; i++) s.fixtures.push({ id: 'd' + i, name: 'D' + i, typeId: 'gen-dimmer', mode: '', universe: 0, address: i, x: 0.2 * i, y: 0.2 } as any);
  s.cueLists.push({ id: 'Q', name: 'Play', end: 'stop', play: true, record: 'changes', cues: [
    { id: 'q1', name: 'Lights up', values: { d1: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } },
    { id: 'q2', name: 'Door', values: { d2: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } },
    { id: 'q3', name: 'Window', values: { d3: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } },
    { id: 'q4', name: 'Night', values: { d1: { intensity: 0 } }, fade: 0, advance: { mode: 'manual' } },
  ] } as any);
  app.currentList = 'Q';
  app.checkpoint();
  const go = () => { app.lastGo = { id: '', at: -1e9 }; app.go('Q'); };
  const run = (s: number) => { for (let i = 0; i < Math.max(1, Math.round(s * 40)); i++) { vi.advanceTimersByTime(25); r.tick(); } };
  const out = () => { run(0.025); const last = [...r.sent].reverse().find((x) => x.uni === 0); return last ? last.data.slice(0, 3) : []; };
  const cue = (id: string) => app.show.cueLists.find((l: any) => l.id === 'Q').cues.find((c: any) => c.id === id);
  // cue 3 on stage: all three up
  go(); run(0.1); go(); run(0.1); go(); run(0.2);
  return { ...r, go, run, out, cue };
}

describe('R30-1 U while a look is changed off stage', () => {
  it('U saves the look being edited (cue 1), never the cue on stage; the wire stays as it was', async () => {
    const { app, out, cue } = await play();
    expect(out()).toEqual([255, 255, 255]);
    app.editUnseen('Q', 'q1');
    app.selected = ['d1']; app.set({ intensity: 0.3 });
    expect(out()).toEqual([255, 255, 255]);
    const r = app.update();                                   // (what the U key and the Update button run)
    expect(r.ok).toBe(true);
    expect(r.cue).toBe('q1');
    expect(app.unseen).toBe(null);
    expect(cue('q1').values.d1.intensity).toBeCloseTo(0.3);
    expect(cue('q3').values).toEqual({ d3: { intensity: 1 } });
    for (let i = 0; i < 20; i++) expect(out()).toEqual([255, 255, 255]);
  });
  it("the Console's update (the stage's programmer) refuses while Program shows an off-stage edit", async () => {
    const { app, out, cue } = await play();
    app.editUnseen('Q', 'q1');
    app.selected = ['d1']; app.set({ intensity: 0.3 });
    const r = app.updateOnStage();
    expect(r.ok).toBe(false);
    expect(r.said).toMatch(/Save or leave "Lights up" first/);
    expect(cue('q3').values).toEqual({ d3: { intensity: 1 } });
    expect(app.updateCue('q3', 'Q')).toBe(false);            // (nothing writes the edit into another cue)
    expect(out()).toEqual([255, 255, 255]);
  });
});

describe('R30-2 Save of an off-stage edit that tracks into the cue on stage', () => {
  it('the stage keeps its look until the next GO; said truthfully, with how far it tracks and Cue only', async () => {
    const { app, out, run, go, cue } = await play();
    app.editUnseen('Q', 'q1');
    app.selected = ['d1']; app.set({ intensity: 0.3 });
    const r = app.saveOffStage();
    expect(r.ok).toBe(true);
    expect(r.tracks).toBe('It tracks on into cues 2 to 3');
    expect(r.stage).toBe('"Window" is on stage and keeps its look until the next GO');
    expect(r.stage).not.toMatch(/didn't change/);
    expect(cue('q1').values.d1.intensity).toBeCloseTo(0.3);
    for (let i = 0; i < 40; i++) expect(out()).toEqual([255, 255, 255]);
    // another edit meanwhile (a preset, an update elsewhere) doesn't bring it in either
    app.engine.refresh();
    run(0.5);
    expect(out()).toEqual([255, 255, 255]);
    // Back: the cue before it as it is now
    app.back('Q'); run(1.1);                                   // (the back time, 1 s since R36-2)
    expect(out()).toEqual([77, 255, 0]);
    go(); run(0.2);
    expect(out()).toEqual([77, 255, 255]);
    go(); run(0.2);                                            // cue 4 takes D1 out
    expect(out()).toEqual([0, 255, 255]);
  });
  it('Cue only after it: the cues after it look as they did, and the stage never moved', async () => {
    const { app, out, cue } = await play();
    app.editUnseen('Q', 'q1');
    app.selected = ['d1']; app.set({ intensity: 0.3 });
    app.saveOffStage();
    expect(app.cueOnly()).toBeGreaterThan(0);
    expect(cue('q2').values.d1.intensity).toBe(1);
    for (let i = 0; i < 10; i++) expect(out()).toEqual([255, 255, 255]);
  });
  it('Save cue only (the bar) does the same in one go, and the bar warned first', async () => {
    const { app, out, cue } = await play();
    app.editUnseen('Q', 'q1');
    app.selected = ['d1']; app.set({ intensity: 0.3 });
    out();
    expect(app.unseenReaches()).toEqual({ live: 'Window', same: false });
    const r = app.saveOffStage({ cueOnly: true });
    expect(r.said).toBe('"Lights up" saved (cue only)');
    expect(r.tracks).toBeUndefined();
    expect(r.stage).toBe("The stage didn't change");
    expect(cue('q2').values.d1.intensity).toBe(1);
    expect(out()).toEqual([255, 255, 255]);
  });
  it('an edit that a later cue sets again does not reach the stage: no warning, "The stage didn\'t change"', async () => {
    const { app, cue, out } = await play();
    cue('q2').values.d1 = { intensity: 0.5 }; app.engine.refresh(); app.checkpoint(); out();
    app.editUnseen('Q', 'q1');
    app.selected = ['d1']; app.set({ intensity: 0.3 });
    out();
    expect(app.unseenReaches()).toBe(null);
    const r = app.saveOffStage();
    expect(r.stage).toBe("The stage didn't change");
    expect(app.engine.keptLook('Q')).toEqual([]);
  });
  it('the cue on stage itself: kept until GO, and Fade it in takes 3 s, not a frame', async () => {
    const { app, out, run, cue } = await play();
    app.editUnseen('Q', 'q3');
    app.selected = ['d3']; app.set({ intensity: 0.2 });
    out();
    expect(app.unseenReaches()).toEqual({ live: 'Window', same: true });
    const r = app.saveOffStage();
    expect(r.stage).toBe("It's the cue on stage: the lights keep their look until the next GO");
    expect(r.action?.label).toBe('Fade it in (3 s)');
    expect(cue('q3').values.d3.intensity).toBeCloseTo(0.2);
    run(1);
    expect(out()).toEqual([255, 255, 255]);
    r.action!.run();
    run(1.5);
    const mid = out()[2];
    expect(mid).toBeGreaterThan(80); expect(mid).toBeLessThan(230);
    run(2);
    expect(out()).toEqual([255, 255, 51]);
  });
  it('a later U on stage into the cue on stage shows what it has (the kept lights it touches let go)', async () => {
    const { app, out, run, cue } = await play();
    app.editUnseen('Q', 'q1');
    app.selected = ['d1']; app.set({ intensity: 0.3 });
    app.saveOffStage();
    expect(app.engine.keptLook('Q')).toEqual(['d1']);
    app.selected = ['d1']; app.set({ intensity: 0.6 }); run(0.2);
    expect(out()[0]).toBe(153);
    app.selectCue('q3', 'only');                              // (the edited card stays picked after Save: the one on stage now)
    const r = app.update();
    expect(r.cue).toBe('q3');
    expect(cue('q3').values.d1.intensity).toBeCloseTo(0.6);
    run(0.2);
    expect(out()).toEqual([153, 255, 255]);
    expect(app.engine.keptLook('Q')).toEqual([]);
  });
});

describe('R30-14 U and the Update button go to the same cue in every mode', () => {
  // mode -> where Update goes (the U key and the deck's Update button both run app.update(), whose
  // target is app.updateTarget(); the Console's Update and its command line go to the cue on stage of
  // the list Live plays, with the stage's programmer)
  const table: { mode: string; set: (h: Awaited<ReturnType<typeof play>>) => void; target: string | null; stage: boolean }[] = [
    { mode: 'after a GO (the pick follows the stage)', set: () => {}, target: 'q3', stage: true },
    { mode: 'a card picked that is not on stage', set: ({ app }) => app.selectCue('q2', 'only'), target: 'q2', stage: false },
    { mode: 'editing cue 1 off stage', set: ({ app }) => app.editUnseen('Q', 'q1'), target: 'q1', stage: false },
    { mode: 'editing cue 1 off stage, another card picked', set: ({ app }) => { app.editUnseen('Q', 'q1'); app.cueSel = ['q2']; }, target: 'q1', stage: false },
    { mode: 'a new look off stage', set: ({ app }) => app.newUnseen('Q'), target: null, stage: false },
    { mode: 'nothing playing, nothing picked', set: ({ app }) => { app.engine.stop('Q'); app.cueSel = []; }, target: null, stage: false },
  ];
  for (const row of table) it(row.mode, async () => {
    const h = await play();
    const { app, cue, out } = h;
    row.set(h);
    out();
    expect(app.updateTarget()?.cue.id ?? null).toBe(row.mode.startsWith('a new look') ? null : row.target);
    app.selected = ['d1']; app.set({ intensity: 0.4 });
    const before = JSON.stringify(app.show.cueLists.find((l: any) => l.id === 'Q').cues.map((c: any) => [c.id, c.values]));
    const r = app.update();
    expect(r.ok).toBe(row.target !== null);
    if (row.target) expect(cue(row.target).values.d1.intensity).toBeCloseTo(0.4);
    else expect(JSON.stringify(app.show.cueLists.find((l: any) => l.id === 'Q').cues.map((c: any) => [c.id, c.values]))).toBe(before);
    // every other cue as it was (cue 1 may differ by tracking only through the target's own Cue only)
    for (const id of ['q1', 'q2', 'q3', 'q4'].filter((x) => x !== row.target)) expect(cue(id).values.d1?.intensity ?? null).toBe(id === 'q1' ? 1 : id === 'q4' ? 0 : null);
  });
});
