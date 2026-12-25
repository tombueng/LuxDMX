// @vitest-environment happy-dom
// Round 36 batch B (a theatre designer plotting a play with the director, then handing it to a
// volunteer; a blind designer too): block cues, the next cue loaded, hold, the command line's cue
// words, what's on stage in words, and the paperwork (hookup, magic sheet, script pages).
import { afterEach, describe, it, expect, vi } from 'vitest';
import { freshApp as fresh, type App } from './app.harness';
import { runCommand } from './app/command';
import { trackedValues } from './model/tracking';
import { parseShow, serializeShow } from './model/format';
import { cueSheetCsv, cueSheetHtml } from './export/cuesheet';
import type { Cue } from './model/types';

afterEach(() => { vi.useRealTimers(); });
async function freshApp() {
  vi.useFakeTimers({ toFake: ['performance'] });
  const r = await fresh();
  return { ...r, tick: (n = 1) => { for (let i = 0; i < n; i++) { vi.advanceTimersByTime(25); r.app.tick(); } } };
}
const secs = (s: number) => Math.round(s * 40);
const BLUE = { r: 0, g: 0, b: 1 }, WARM = { r: 1, g: 0.6, b: 0.2 };
const q = (id: string, values: Cue['values'], extra: Partial<Cue> = {}): Cue => ({ id, name: id, values, fade: 2, advance: { mode: 'manual' }, ...extra });
// a play that records only changes: two RGB lights, Act 2 starts at cue 4
function play(app: App, block = true) {
  app.show.fixtures.push(
    { id: 'L', name: 'Left', typeId: 'gen-drgb', mode: '', universe: 0, address: 1, x: 0.2, y: 0.3 } as any,
    { id: 'R', name: 'Right', typeId: 'gen-drgb', mode: '', universe: 0, address: 10, x: 0.8, y: 0.3 } as any,
  );
  app.show.cueLists.push({ id: 'P', name: 'Play', end: 'stop', play: true, record: 'changes', cues: [
    q('c1', { L: { intensity: 0.5, color: BLUE }, R: { intensity: 0.5, color: BLUE } }, { name: 'Preset' }),
    q('c2', { L: { intensity: 0.6 } }, { name: 'Scene 1' }),
    q('c3', { R: { intensity: 0.7 } }, { name: 'Lunch' }),
    q('c4', { L: { intensity: 0.8 } }, { name: 'Act 2 top', scene: 'Act 2', ...(block ? { block: true as const } : {}) }),
    q('c5', { R: { intensity: 0.9 } }, { name: 'Night' }),
    q('c6', { L: { intensity: 0.2 } }, { name: 'End' }),
  ] } as any);
  app.currentList = 'P'; app.checkpoint();
}
const P = (app: App) => app.show.cueLists.find((l: any) => l.id === 'P');
const colourAt = (app: App, i: number, f = 'L') => trackedValues(P(app).cues, i)[f]?.color;

describe('R36-3 block cues', () => {
  it('an Update in act 1 tracks up to the block at the top of act 2 and stops there', async () => {
    const { app, tick } = await freshApp();
    play(app);
    app.jump('P', 1); tick();
    app.selected = ['L']; app.set({ color: WARM }); tick();
    const r = app.updateOnStage(P(app));
    expect(r.ok).toBe(true);
    expect(r.tracks).toBe('It tracks on into cue 3, up to the block at cue 4');
    expect([0, 1, 2, 3, 4, 5].map((i) => colourAt(app, i))).toEqual([BLUE, WARM, WARM, BLUE, BLUE, BLUE]);
    // (what would have tracked in is written into the block)
    expect(P(app).cues[3].values.L.color).toEqual(BLUE);
    // without the block it ran on to the end (as before)
    const b = await freshApp(); play(b.app, false);
    b.app.jump('P', 1); b.tick(); b.app.selected = ['L']; b.app.set({ color: WARM }); b.tick();
    expect(b.app.updateOnStage(P(b.app)).tracks).toBe('It tracks on into cues 3 to 6');
    expect(colourAt(b.app, 5)).toEqual(WARM);
  });
  it('a light first brought up before the block goes out at the block; deleting a cue stops there too', async () => {
    const { app, tick } = await freshApp();
    play(app);
    app.show.fixtures.push({ id: 'S', name: 'Special', typeId: 'gen-dimmer', mode: '', universe: 0, address: 20, x: 0.5, y: 0.5 } as any);
    app.jump('P', 2); tick();
    app.selected = ['S']; app.set({ intensity: 1 }); tick();
    app.updateOnStage(P(app));
    expect([2, 3, 4].map((i) => trackedValues(P(app).cues, i).S?.intensity)).toEqual([1, 0, 0]);
    // delete cue 2 (it set L to 0.6 and R warm): cue 3 changes, the block and after it don't
    P(app).cues[1].values.R = { color: WARM }; app.checkpoint();
    const before = [3, 4, 5].map((i) => trackedValues(P(app).cues, i));
    expect(runCommand(app as any, 'delete cue 2').said).toMatch(/Cue 3 changes: it loses what the deleted cue tracked into it, up to the block at cue 4/);
    expect([2, 3, 4].map((i) => trackedValues(P(app).cues, i))).toEqual(before);
    expect(colourAt(app, 1, 'R')).toEqual(BLUE);
  });
  it('the cue sheet and the CSV say block and the script page', async () => {
    const { app } = await freshApp();
    play(app, false);
    const l = P(app);
    l.cues[2].page = '34';
    l.cues[3].block = true;
    const html = cueSheetHtml(app.show as any, 'P');
    expect(html).toContain('<span class="blk">block</span>');
    expect(html).toContain('<th>Page</th>');
    expect(html).toContain('<td class="pg">34</td>');
    const csv = cueSheetCsv(app.show as any).split('\r\n');
    expect(csv[0]).toMatch(/,Scene,Block,Page$/);
    expect(csv[4]).toMatch(/,Act 2,block,$/);
    expect(csv[3]).toMatch(/,,,34$/);
  });
  it('the format keeps block and page; mend drops what they can\'t be', async () => {
    const { app } = await freshApp();
    play(app);
    P(app).cues[1].page = '12a';
    const back = parseShow(serializeShow(app.show as any));
    expect(back.cueLists.find((l) => l.id === 'P')!.cues[3].block).toBe(true);
    expect(back.cueLists.find((l) => l.id === 'P')!.cues[1].page).toBe('12a');
    const bad: any = JSON.parse(serializeShow(app.show as any));
    bad.cueLists.find((l: any) => l.id === 'P').cues[3].block = 'yes';
    bad.cueLists.find((l: any) => l.id === 'P').cues[1].page = '   ';
    const m = parseShow(JSON.stringify(bad)).cueLists.find((l) => l.id === 'P')!;
    expect(m.cues[3].block).toBeUndefined();
    expect(m.cues[1].page).toBeUndefined();
  });
});

describe('R36-6 the next cue, loaded', () => {
  it('GO plays the loaded cue with its own fade; the stage stays until then; picking it again undoes it', async () => {
    const { app, tick } = await freshApp();
    play(app);
    app.go('P'); tick(20); app.go('P'); tick(200);
    expect(app.engine.status('P').cue).toBe('c2');
    const look = JSON.stringify(app.look);
    const r = app.loadNext('P', 4);
    expect(r.said).toBe('Next: 5. Night, loaded, it skips cues 3 to 4. The stage stays as it is; GO plays it');
    tick(20);
    expect(JSON.stringify(app.look)).toBe(look);
    expect(app.engine.status('P').loaded).toBe('c5');
    // picked again: back to the one after
    expect(app.loadNext('P', 4).said).toBe('Next is 3. Lunch again, the cue after the one on stage');
    expect(app.engine.status('P').loaded).toBeUndefined();
    app.loadNext('P', 4);
    tick(20); app.go('P'); tick(1);
    expect(app.engine.status('P').cue).toBe('c5');
    expect(app.engine.status('P').loaded).toBeUndefined();
    // (its own 2 s fade: half way after a second)
    tick(39);
    expect(app.look.R.intensity).toBeGreaterThan(0.65); expect(app.look.R.intensity).toBeLessThan(0.85);
    tick(20); app.go('P'); tick(10);
    expect(app.engine.status('P').cue).toBe('c6');
  });
  it('a follow goes to the loaded cue; Back forgets it; on the last cue GO plays it', async () => {
    const { app, tick } = await freshApp();
    play(app);
    P(app).cues[1].advance = { mode: 'follow', time: 1 };
    app.go('P'); tick(20);
    app.go('P'); tick(5);
    app.loadNext('P', 5);
    tick(secs(4));
    expect(app.engine.status('P').cue).toBe('c6');
    // the last cue: GO plays a cue loaded back in the list
    expect(app.loadNext('P', 0).said).toBe('Next: 1. Preset, loaded, back in the list. The stage stays as it is; GO plays it');
    tick(20); app.go('P'); tick(5);
    expect(app.engine.status('P').cue).toBe('c1');
    tick(20); app.go('P'); tick(20);
    app.loadNext('P', 4);
    app.back('P'); tick(5);
    expect(app.engine.status('P').cue).toBe('c1');
    expect(app.engine.status('P').loaded).toBeUndefined();
  });
  it('the page\'s engine and the output thread\'s play the same: loadNext is one of the commands sent', async () => {
    const { COMMANDS } = await import('./output/commands');
    expect(COMMANDS).toContain('loadNext');
  });
});

describe('R36-11 hold a running fade', () => {
  // a dimmer: dark, then a 10 s sunrise that follows on after 2 s into a blackout
  async function sunrise() {
    const h = await freshApp(), { app } = h;
    app.show.fixtures.push({ id: 'A', name: 'A', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.2, y: 0.3 } as any);
    app.show.cueLists.push({ id: 'S', name: 'Play', end: 'stop', play: true, cues: [
      q('d', { A: { intensity: 0 } }, { fade: 0, name: 'Dark' }),
      q('u', { A: { intensity: 1 } }, { fade: 10, name: 'Sunrise', advance: { mode: 'follow', time: 2 } }),
      q('x', { A: { intensity: 0 } }, { fade: 0, name: 'Out' }),
    ] } as any);
    app.currentList = 'S'; app.checkpoint();
    app.go('S'); h.tick(20); app.go('S');
    return h;
  }
  const lvl = (app: App) => app.look.A?.intensity ?? 0;
  it('Hold stops the fade where it is, the wire too; Hold again goes on from there', async () => {
    const { app, tick, sent } = await sunrise();
    tick(secs(4));
    expect(app.holdFades().said).toBe('Hold: the fades stop where they are. Hold again and they go on; GO goes to the next cue from here');
    tick(1);
    const at = lvl(app);
    expect(at).toBeGreaterThan(0.38); expect(at).toBeLessThan(0.43);
    expect(app.fadesHeld).toBe(true);
    expect(app.engine.status('S').paused).toBe(true);
    tick(secs(30));                                            // (its follow would have gone long ago)
    expect(lvl(app)).toBe(at);
    expect(app.engine.status('S').cue).toBe('u');
    const wire = sent[sent.length - 1].data[0];
    expect(Math.abs(wire - Math.round(at * 255))).toBeLessThanOrEqual(1);
    expect(app.holdFades().said).toBe('The fades go on from where they stopped');
    tick(secs(3));
    expect(lvl(app)).toBeGreaterThan(0.68); expect(lvl(app)).toBeLessThan(0.73);   // (4 s + 3 s of 10)
    tick(secs(3.1));
    expect(lvl(app)).toBe(1);
    tick(secs(2.1));                                           // its follow, 2 s after the fade
    expect(app.engine.status('S').cue).toBe('x');
  });
  it('GO while held goes to the next cue from the held look; Record and Update take the held level', async () => {
    let { app, tick } = await sunrise();
    tick(secs(5)); app.holdFades(); tick(secs(2));
    app.go('S'); tick(1);
    expect(app.fadesHeld).toBe(false);
    expect(app.engine.status('S').cue).toBe('x');
    // what Record and Update take a light from: mid-fade where it's going (full), held where it stands
    ({ app, tick } = await sunrise());
    tick(secs(5));
    expect(app.engine.settled(['A']).A?.intensity).toBe(1);
    app.holdFades(); tick(5);
    expect(app.engine.settled(['A']).A).toBeUndefined();
    expect(lvl(app)).toBeGreaterThan(0.45); expect(lvl(app)).toBeLessThan(0.55);
  });
  it('nothing playing: says so; the thread gets the same command', async () => {
    const { app } = await freshApp();
    expect(app.holdFades()).toEqual({ ok: false, said: 'Nothing is playing to hold' });
    const { COMMANDS } = await import('./output/commands');
    expect(COMMANDS).toContain('holdFades');
  });
});

describe('R36-12 the command line\'s cue words', () => {
  it('note, follow, scene, block, page, up and down on a cue; each one undo', async () => {
    const { app } = await freshApp();
    play(app, false);
    const run = (t: string) => runCommand(app as any, t);
    const c = (i: number) => P(app).cues[i];
    expect(run('cue 3 note "standby fly 3"').said).toBe('Cue 3\'s note: standby fly 3');
    expect(c(2).note).toBe('standby fly 3');
    expect(run('cue 3 note off').said).toBe('Cue 3 has no note now');
    expect(c(2).note).toBeUndefined();
    expect(run('cue 5 follow 2').said).toBe('Cue 5 goes on by itself 2 s after its fade into 6. End');
    expect(c(4).advance).toEqual({ mode: 'follow', time: 2 });
    expect(run('cue 5 follow off').said).toBe('Cue 5 waits for GO');
    expect(run('cue 5 scene "Act 3"').said).toBe('Cue 5 starts Act 3, a block: tracking stops there');
    expect(c(4).scene).toBe('Act 3'); expect(c(4).block).toBe(true);
    expect(run('cue 2 act 1').said).toMatch(/^Cue 2 starts Act 1/);
    expect(run('cue 5 block off').said).toBe('Cue 5 isn\'t a block now: edits track through it');
    expect(c(4).block).toBeUndefined();
    expect(run('cue 4 block').said).toMatch(/^Cue 4 is a block/);
    expect(run('cue 3 page 34').said).toBe('Cue 3 is on page 34');
    expect(c(2).page).toBe('34');
    expect(run('cue 2 time 3/5').said).toBe('Cue 2 fades up in 3 s, down in 5 s');
    expect([c(1).fade, c(1).fadeOut]).toEqual([3, 5]);
    expect(run('cue 2 up 4').said).toBe('Cue 2 fades up in 4 s');
    expect(run('cue 2 down 1').said).toBe('Cue 2 fades down in 1 s');
    expect([c(1).fade, c(1).fadeOut]).toEqual([4, 1]);
    app.undo();
    expect(c(1).fadeOut).toBe(5);
    expect(run('cue 9 note hi').said).toBe('Play has no cue 9');
    expect(run('cue 2 follow soon').ok).toBe(false);
  });
  it('record cue 12.5 empty, next 14, hold and a designer\'s note', async () => {
    const { app, tick } = await freshApp();
    play(app);
    const run = (t: string) => runCommand(app as any, t);
    const n = P(app).cues.length;
    expect(run('record cue 2.5 empty').said).toBe('Cue 2.5 in Play: empty, it sets nothing (the look before it carries on). Fill it later with update cue 2.5');
    expect(P(app).cues.length).toBe(n + 1);
    expect(P(app).cues[2]).toMatchObject({ num: 2.5, values: {}, name: 'Cue 2.5' });
    expect(run('record cue 2.5 empty').ok).toBe(false);                   // (the number is taken)
    expect(run('record cue 7 "Sound: thunder" empty').ok).toBe(true);
    expect(P(app).cues[P(app).cues.length - 1].name).toBe('Sound: thunder');
    app.go('P'); tick(5);
    expect(run('next 5').said).toMatch(/^Next: 5\. Night, loaded, it skips cues 2 to 4/);
    expect(app.engine.status('P').loaded).toBe('c5');
    expect(run('next off').said).toMatch(/^Next is 2\. Scene 1 again/);
    expect(run('next off').ok).toBe(false);
    expect(run('hold').said).toMatch(/^Hold: /);
    expect(app.fadesHeld).toBe(true);
    expect(run('hold').said).toBe('The fades go on from where they stopped');
    expect(run('note warmer please').said).toBe('Noted at 1 Preset: warmer please (in Notes, never on Live)');
    expect(app.show.notes[0].text).toBe('warmer please');
    expect(run('next').said).toMatch(/Left|Right/);                         // (on its own it still steps the selection)
    expect(run('help').said).toMatch(/cue 5 time 3\/5 · cue 5 follow 2 · cue 5 note "standby fly 3" · cue 5 scene "Act 2" · cue 5 block · cue 5 page 34 · next 14 · hold · note warmer please/);
  });
});
