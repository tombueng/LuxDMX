// @vitest-environment happy-dom
// Round 23 (review 22, a semi-pro theatre show): Update and Record during a fade store the cue's own
// levels (R22-1), cue numbers stay through delete, move and cut (R22-2), a reload mid-fade carries
// the fade on (R22-3), a jump onto a follow cue in a play holds (R22-9), haze in a play's cue says it
// stops at the next GO, with one tap to keep it running (R22-10), and U makes the show into text once
// (R22-11).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp } from './app.harness';
import { cueNumber } from './model/cuenum';

const realNow = performance.now.bind(performance), realDate = Date.now;
let off = 0;
// (both clocks stand still but for `off`)
const clock = () => { off = 0; const p0 = realNow(), d0 = realDate(); (performance as any).now = () => p0 + off; Date.now = () => d0 + off; };
afterEach(() => { (performance as any).now = realNow; Date.now = realDate; vi.restoreAllMocks(); });
const later = (h: { tick: (n?: number) => void }, ms: number) => { const step = 25; for (let t = 0; t < ms; t += step) { off += step; h.tick(); } };
const ch1 = (sent: { uni: number; data: number[] }[]) => sent.filter((s) => s.uni === 0).at(-1)?.data[0] ?? -1;

// a PAR (dimmer + RGB) and a dimmer, a play: cue 1 dark, cue 2 "Sunrise" fades the PAR to blue full over 10 s
async function sunrise() {
  clock();
  const h = await freshApp();
  const { app } = h;
  app.addFixtures('gen-drgbw', '', 1, 0, 'Par'); app.addFixtures('gen-dimmer', '', 1, 0, 'Dim'); app.checkpoint();
  const [par, dim] = app.show.fixtures.map((f: any) => f.id);
  const l = app.newList('Act'); l.play = true;
  l.cues.push(
    { id: 'q1', name: 'Dark', values: { [par]: { intensity: 0 }, [dim]: { intensity: 0 } }, fade: 0, advance: { mode: 'manual' } },
    { id: 'q2', name: 'Sunrise', values: { [par]: { intensity: 1, color: { r: 0, g: 0, b: 1 } }, [dim]: { intensity: 0.8 } }, fade: 10, advance: { mode: 'manual' } },
    { id: 'q3', name: 'Dusk', values: { [par]: { intensity: 0.2 } }, fade: 4, advance: { mode: 'manual' } },
  );
  app.currentList = l.id; app.checkpoint();
  const list = () => app.show.cueLists.find((x: any) => x.id === l.id);
  return { h, app, par, dim, id: l.id, list };
}

describe('R22-1 Update and Record during a fade', () => {
  it('U 3 s into a 10 s fade keeps the cue at full and takes the new colour', async () => {
    const { h, app, par, dim, id, list } = await sunrise();
    app.jump(id, 0); h.tick();
    app.go(id); later(h, 3000);
    expect(app.look[par].intensity).toBeGreaterThan(0.2);
    expect(app.look[par].intensity).toBeLessThan(0.4);              // (it is mid-fade)
    app.selected = [par]; app.set({ color: { r: 1, g: 0.6, b: 0.2 } }); h.tick();
    const r = app.updateOnStage(list());
    expect(r.ok).toBe(true);
    const q2 = list().cues[1];
    expect(q2.values[par].intensity).toBe(1);
    expect(q2.values[par].color).toMatchObject({ r: 1, g: 0.6, b: 0.2 });
    expect(q2.values[dim].intensity).toBe(0.8);                      // (not touched)
    // the fade goes on to full, and the next run of the cue reaches full too
    later(h, 7500);
    expect(app.look[par].intensity).toBeCloseTo(1, 2);
    app.jump(id, 0); h.tick(); app.go(id); later(h, 10500);
    expect(app.look[par].intensity).toBeCloseTo(1, 2);
  });

  it('a fade on its way down: U stores where it goes, not the frame in between', async () => {
    const { h, app, par, id, list } = await sunrise();
    app.jump(id, 1); later(h, 10500);
    app.go(id); later(h, 2000);                                          // Dusk: 1 to 0.2 over 4 s
    expect(app.look[par].intensity).toBeGreaterThan(0.5);
    app.selected = [par]; app.set({ color: { r: 0, g: 1, b: 0 } }); h.tick();
    expect(app.updateOnStage(list()).ok).toBe(true);
    expect(list().cues[2].values[par].intensity).toBeCloseTo(0.2, 6);
  });

  it('Record during a fade: the new cue takes the levels the cues are fading to', async () => {
    const { h, app, par, id, list } = await sunrise();
    app.jump(id, 0); h.tick();
    app.go(id); later(h, 3000);
    app.selected = [par]; app.set({ color: { r: 1, g: 0, b: 0 } }); h.tick();
    expect(app.record(id)).toBe(true);
    const c = list().cues[2];
    expect(c.values[par].intensity).toBe(1);
    expect(c.values[par].color).toMatchObject({ r: 1, g: 0, b: 0 });
  });

  it('nothing fading: Update stores the look as it is (a level set by hand stays what was set)', async () => {
    const { h, app, par, id, list } = await sunrise();
    app.jump(id, 1); later(h, 10500);
    app.selected = [par]; app.set({ intensity: 0.4 }); h.tick();
    expect(app.updateOnStage(list()).ok).toBe(true);
    expect(list().cues[1].values[par].intensity).toBe(0.4);
  });
});

describe('R22-2 cue numbers stay with their cues', () => {
  async function play(n = 60) {
    const { app } = await freshApp();
    app.addFixtures('gen-dimmer', '', 4, 0, 'D'); app.checkpoint();
    const l = app.newList('Act 1'); l.play = true; app.currentList = l.id;
    const ids = app.show.fixtures.map((f: any) => f.id);
    for (let i = 0; i < n; i++) l.cues.push({ id: `c${i + 1}`, name: `Q${i + 1}`, values: { [ids[i % 4]]: { intensity: (i % 10) / 10 } }, fade: 1, advance: { mode: 'manual' } });
    app.checkpoint();
    const L = () => app.show.cueLists.find((x: any) => x.id === l.id);
    const numOf = (id: string) => cueNumber(L(), L().cues.findIndex((c: any) => c.id === id));
    return { app, L, numOf };
  }
  it('delete a cue on the deck: the ones after it keep their numbers, like delete cue 30 does', async () => {
    const { app, numOf } = await play();
    app.cueSel = ['c30']; app.deleteCues();
    expect(numOf('c31')).toBe('31'); expect(numOf('c60')).toBe('60'); expect(numOf('c29')).toBe('29');
    expect(app.runCommand('delete cue 40').ok).toBe(true);
    expect(numOf('c41')).toBe('41');
    // Undo brings it back as it was
    app.undo(); app.undo();
    expect(numOf('c30')).toBe('30');
  });
  it('moving a cue keeps every number (Alt+Right), only Renumber renumbers', async () => {
    const { app, L, numOf } = await play();
    app.moveCues(['c20'], 21);
    expect(L().cues.map((c: any) => c.id).slice(18, 22)).toEqual(['c19', 'c21', 'c20', 'c22']);
    expect(numOf('c20')).toBe('20'); expect(numOf('c21')).toBe('21');
    app.renumberCues(L().id);
    expect(numOf('c20')).toBe('21');
  });
  it('cut and paste somewhere else: what was after the cut keeps its numbers', async () => {
    const { app, L, numOf } = await play(20);
    app.cueSel = ['c5', 'c6']; await app.cutCues();
    expect(numOf('c7')).toBe('7');
    app.cueSel = ['c12']; await app.pasteCues();
    const pasted = L().cues.slice(L().cues.findIndex((c: any) => c.id === 'c12') + 1, L().cues.findIndex((c: any) => c.id === 'c13'));
    expect(pasted.map((c: any) => c.name)).toEqual(['Q5', 'Q6']);
    expect(pasted.map((c: any) => cueNumber(L(), L().cues.indexOf(c)))).toEqual(['12.1', '12.2']);
    expect(numOf('c13')).toBe('13');
  });
  it('taking the last cues off the end changes no number (the list stays numbered by position)', async () => {
    const { app, L } = await play(10);
    app.cueSel = ['c10']; app.deleteCues();
    expect(L().cues.some((c: any) => c.num !== undefined)).toBe(false);
  });
  it('moved to another list: the ones left behind keep their numbers', async () => {
    const { app, L, numOf } = await play(10);
    const other = app.newList('Act 2'); app.currentList = L().id;
    expect(app.moveCuesToList(['c3'], other.id)).toBe(1);
    expect(numOf('c4')).toBe('4');
  });
});

describe('R22-3 a reload in the middle of a fade', () => {
  // what a reload does: the tab's playback written out (pagehide), the page starting again
  async function reload(app: any) {
    app.pbAt = -1e9; app.pbSaved = ''; app.savePlayback(performance.now());
    return freshApp({ keepStorage: true });
  }
  async function dimmerPlay(adv: any = { mode: 'manual' }) {
    clock();
    const h = await freshApp();
    h.app.addFixtures('gen-dimmer', '', 1, 0, 'Par'); h.app.checkpoint();
    const p = h.app.show.fixtures[0].id;
    const l = h.app.newList('Act'); l.play = true;
    l.cues.push(
      { id: 'q1', name: 'Dark', values: { [p]: { intensity: 0.2 } }, fade: 0, advance: { mode: 'manual' } },
      { id: 'q2', name: 'Slow sunrise', values: { [p]: { intensity: 1 } }, fade: 10, advance: adv },
      { id: 'q3', name: 'Day', values: { [p]: { intensity: 0.5 } }, fade: 0, advance: { mode: 'manual' } },
    );
    h.app.currentList = l.id; h.app.checkpoint();
    return { h, id: l.id };
  }
  it('carries the fade on from where it would be by now, nothing snaps', async () => {
    const { h, id } = await dimmerPlay();
    h.app.jump(id, 0); later(h, 200);
    h.app.go(id); later(h, 3000);
    const before = ch1(h.sent);
    expect(before).toBeGreaterThan(90); expect(before).toBeLessThan(130);   // 0.2 + 0.8 * 0.3 of 255
    off += 300;                                                                 // (the reload takes a moment)
    const b = await reload(h.app);
    b.tick();
    const at = ch1(b.sent);
    expect(Math.abs(at - before)).toBeLessThan(8);                              // where it would be by now
    expect(b.app.engine.status(id).index).toBe(1);
    later(b, 3000);
    expect(ch1(b.sent)).toBeGreaterThan(at + 40); expect(ch1(b.sent)).toBeLessThan(250);   // still rising
    later(b, 4500);
    expect(ch1(b.sent)).toBe(255);
    b.app.go(id); b.tick();
    expect(b.app.engine.status(id).index).toBe(2);
  });
  it('the moment after the reload is the moment it would have been: the follow-on comes on time', async () => {
    const { h, id } = await dimmerPlay({ mode: 'follow', time: 1 });
    h.app.jump(id, 0); later(h, 200);
    h.app.go(id); later(h, 4000);
    const b = await reload(h.app);
    b.tick();
    later(b, 5500);                                                              // 9.5 s in: still on the sunrise
    expect(b.app.engine.status(id).index).toBe(1);
    later(b, 2000);                                                              // 11.5 s: followed on into Day
    expect(b.app.engine.status(id).index).toBe(2);
  });
  it('a cue jumped onto (no fade) is there after the reload, no fade made up', async () => {
    const { h, id } = await dimmerPlay();
    h.app.jump(id, 0); later(h, 200);
    h.app.engine.jumpTo(id, 1, 0); later(h, 1000);
    expect(ch1(h.sent)).toBe(255);
    const b = await reload(h.app);
    b.tick();
    expect(ch1(b.sent)).toBe(255);
  });
});

describe('R22-9 a jump or Back onto a follow or wait cue in a play', () => {
  async function follows(play = true) {
    clock();
    const h = await freshApp();
    h.app.addFixtures('gen-dimmer', '', 3, 0, 'D'); h.app.checkpoint();
    const [d1, d2, d3] = h.app.show.fixtures.map((f: any) => f.id);
    const l = h.app.newList('Act'); l.play = play;
    const q = (id: string, v: any, adv: any = { mode: 'manual' }) => ({ id, name: id, values: v, fade: 1, advance: adv });
    l.cues.push(
      q('q1', { [d1]: { intensity: 1 } }),
      q('q2', { [d2]: { intensity: 1 } }),
      q('q3', { [d3]: { intensity: 1 } }, { mode: 'follow', time: 0 }),
      q('q4', { [d1]: { intensity: 0.2 } }),
      q('q5', { [d2]: { intensity: 0.2 } }, { mode: 'wait', time: 2 }),
      q('q6', { [d3]: { intensity: 0.2 } }),
    );
    h.app.currentList = l.id; h.app.checkpoint();
    const at = () => h.app.engine.status(l.id).index + 1;
    return { h, id: l.id, at };
  }
  it('a jump lands and holds; GO plays on to the next cue', async () => {
    const { h, id, at } = await follows();
    h.app.jump(id, 2); later(h, 4000);
    expect(at()).toBe(3);
    expect(h.app.engine.status(id).holding).toBe(true);
    h.app.go(id); h.tick();
    expect(at()).toBe(4);
    expect(h.app.engine.status(id).holding).toBe(false);
  });
  it('Back onto a follow cue holds too', async () => {
    const { h, id, at } = await follows();
    h.app.jump(id, 3); later(h, 200);
    h.app.back(id); later(h, 4000);
    expect(at()).toBe(3);
  });
  it('a jump onto a wait cue holds; GO into a follow cue runs on as programmed', async () => {
    const { h, id, at } = await follows();
    h.app.jump(id, 4); later(h, 4000);
    expect(at()).toBe(5);
    h.app.jump(id, 1); later(h, 300);
    h.app.go(id); later(h, 2000);
    expect(at()).toBe(4);
  });
  it('a chase that is not a play keeps stepping after a jump', async () => {
    const { h, id, at } = await follows(false);
    h.app.show.cueLists.find((l: any) => l.id === id).cues.forEach((c: any) => { c.advance = { mode: 'wait', time: 0.5 }; });
    h.app.checkpoint();
    h.app.jump(id, 2); later(h, 700);
    expect(at()).toBe(4);
  });
  it('still holding after a reload', async () => {
    const { h, id, at } = await follows();
    h.app.jump(id, 2); later(h, 1500);
    h.app.pbAt = -1e9; h.app.pbSaved = ''; h.app.savePlayback(performance.now());
    const b = await freshApp({ keepStorage: true });
    later(b, 3000);
    expect(b.app.engine.status(id).index + 1).toBe(3);
    expect(b.app.engine.status(id).holding).toBe(true);
    void at;
  });
});

describe('R22-10 haze in a cue of a play', () => {
  async function hazy() {
    clock();
    const h = await freshApp();
    h.app.addFixtures('gen-dimmer', '', 2, 0, 'D'); h.app.addFixtures('gen-hazer', '', 1, 0, 'Hazer'); h.app.checkpoint();
    const [d1, d2, hz] = h.app.show.fixtures.map((f: any) => f.id);
    const l = h.app.newList('Act'); l.play = true; h.app.currentList = l.id; h.app.checkpoint();
    return { h, app: h.app, d1, d2, hz, id: l.id, list: () => h.app.show.cueLists.find((x: any) => x.id === l.id) };
  }
  it('Record puts it in the cue; it says the next GO stops it; Keep it running moves it to a Haze list that runs on', async () => {
    const { h, app, d1, d2, hz, id, list } = await hazy();
    app.selected = [d1]; app.set({ intensity: 1 }); app.selected = [hz]; app.set({ haze: 0.4 }); h.tick();
    expect(app.record(id)).toBe(true);
    const c1 = list().cues[0];
    expect(app.hazeStops(id, c1.id)).toEqual([hz]);
    app.selected = [d2]; app.set({ intensity: 1 }); h.tick();
    expect(app.record(id)).toBe(true);
    expect(app.hazeStops(id, list().cues[1].id)).toEqual([]);
    // Keep it running
    app.jump(id, 0); later(h, 3000);
    expect(app.stageNow[hz].haze).toBeCloseTo(0.4, 2);
    const H = app.keepHaze(id, c1.id);
    expect(H?.name).toBe('Haze');
    expect(list().cues[0].values[hz]?.haze).toBeUndefined();
    expect(H.cues[0].values[hz].haze).toBe(0.4);
    expect(app.engine.isOn(H.id)).toBe(true);
    later(h, 100);
    expect(app.stageNow[hz].haze).toBeCloseTo(0.4, 2);
    app.go(id); later(h, 3000);                                        // cue 2: the haze runs on
    expect(app.engine.status(id).index).toBe(1);
    expect(app.stageNow[hz].haze).toBeCloseTo(0.4, 2);
    expect(app.liveList?.id).toBe(id);                                 // (GO still plays the play)
    // one Undo puts it back in the cue
    app.undo();
    expect(list().cues[0].values[hz].haze).toBe(0.4);
  });
  it('a second hazy cue joins the Haze list there is; a list of looks says nothing', async () => {
    const { h, app, hz, id, list } = await hazy();
    app.selected = [hz]; app.set({ haze: 0.3 }); h.tick(); app.record(id);
    app.keepHaze(id, list().cues[0].id);
    app.selected = [hz]; app.set({ haze: 0.6 }); h.tick(); app.record(id);
    app.keepHaze(id, list().cues[1].id);
    const hazes = app.show.cueLists.filter((l: any) => l.name === 'Haze');
    expect(hazes.length).toBe(1);
    expect(hazes[0].cues[0].values[hz].haze).toBe(0.6);
    const looks = app.newList('Moods'); looks.play = false; app.checkpoint();
    app.selected = [hz]; app.set({ haze: 0.5 }); h.tick(); app.record(looks.id);
    expect(app.hazeStops(looks.id, app.show.cueLists.find((l: any) => l.id === looks.id).cues[0].id)).toEqual([]);
  });
});

describe('R22-11 U on a long play', () => {
  it('makes the show into text once (it was three times), and its keyup books no compare', async () => {
    const { h, app, par, id, list } = await sunrise();
    for (let i = 0; i < 40; i++) list().cues.push({ id: `x${i}`, name: `X${i}`, values: { [par]: { intensity: (i % 10) / 10 } }, fade: 1, advance: { mode: 'manual' } });
    app.checkpoint(); await app.flushSave();
    app.jump(id, 1); later(h, 11000);
    app.selected = [par]; app.set({ color: { r: 1, g: 0, b: 0 } }); h.tick();
    app.checkpoint(true);                                                    // (the edit's own save, as its timer does)
    const show = app.show, real = JSON.stringify, own = app.showJson;
    let n = 0, whole = 0;
    // (the show's text from its pieces, app/showText.ts; through the live show's proxies never, R46-1)
    app.showJson = () => { n++; return own.call(app); };
    vi.spyOn(JSON, 'stringify').mockImplementation(((v: unknown, ...a: unknown[]) => { if (v === show) whole++; return (real as any)(v, ...a); }) as any);
    app.keySaved = 'KeyU';
    expect(app.updateOnStage(list()).ok).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyU', key: 'u' }));
    app.showJson = own;
    expect(n).toBe(1);
    expect(whole).toBe(0);
    expect(app.savePending).toBe(false);
    expect(list().cues[1].values[par].color).toMatchObject({ r: 1, g: 0, b: 0 });
    // one Undo step for it
    app.undo();
    expect(list().cues[1].values[par].color).toMatchObject({ r: 0, g: 0, b: 1 });
  });
});
