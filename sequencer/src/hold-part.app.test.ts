// @vitest-environment happy-dom
// Hold this part (R40-7): a touring band vamps, the lighting tech holds the part on Live (a button,
// a pedal, the phone). On the song's own clock the part goes round bar-aligned until it's let go,
// then on into the next part on the next bar line; following a DAW's clock the lights hold their look
// and go back to the song on the bar. Pyro inside a held part fires at most once, never from the jump
// back, and a moment the loop jumps over never fires.
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { freshApp, settle, type App } from './app.harness';
import { holdEnd } from './timeline/player.svelte';
import { FIRE_CH, FIRE_ON } from './model/pyro';
import type { Timeline } from './model/timeline';

afterEach(() => { vi.useRealTimers(); });
const F = 25;

// 60 s at 120 BPM (a bar is 2 s), parts Intro 0, Verse 8, Chorus 16, Outro 24; channel 1 says the cue
function song(extra: Timeline['items'] = []): Timeline {
  return { name: 'Vamp', duration: 60, bpm: 120, offset: 0,
    sections: [{ name: 'Intro', at: 0 }, { name: 'Verse', at: 8 }, { name: 'Chorus', at: 16 }, { name: 'Outro', at: 24 }],
    items: [
      { id: 'a', at: 0, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c1' } },
      { id: 'b', at: 8, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c2' } },
      { id: 'c', at: 12, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c3' } },
      { id: 'd', at: 16, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c4' } },
      ...extra,
    ] };
}

async function rig(extra: Timeline['items'] = [], pyro = false) {
  vi.useFakeTimers({ toFake: ['performance'] });
  const h = await freshApp();
  const app = h.app as App;
  const wire: { t: number; d: number[] }[] = [];
  if (pyro) {
    app.bridges = [{
      state: 'ready', host: 'link', version: '1.6.1', pyroOk: true, pixels: [], outputs: [], lostAt: 0,
      wants: () => true, reaches() { return true; },
      send: (uni: number, data: Uint8Array) => { if (uni === 100) wire.push({ t: performance.now(), d: [...data.slice(0, 26)] }); return true; },
      relay() {}, close() {}, open() {}, rdm: async () => ({ ok: false, error: 'timeout' }),
    } as any];
  }
  const s = app.show;
  s.fixtures.push({ id: 'D', name: 'Dimmer', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as any);
  if (pyro) s.fixtures.push({ id: 'N', name: 'Front node', typeId: 'ofw-node24', mode: '26 ch', universe: 100, address: 1, x: 0.5, y: 0.1 } as any);
  s.cueLists.push({ id: 'L', name: 'Song', end: 'stop', cues: [1, 2, 3, 4].map((k) => ({ id: `c${k}`, name: `C${k}`, values: { D: { intensity: k / 10 } }, fade: 0, advance: { mode: 'manual' } })) } as any);
  s.timeline = song(extra);
  app.checkpoint();
  if (pyro) app.armMachines(true);
  const tick = (n = 1) => { for (let i = 0; i < n; i++) { vi.advanceTimersByTime(F); app.tick(); } };
  const secs = (x: number) => tick(Math.round((x * 1000) / F));
  const P = app.timeline;
  // plays to song time `t` (the clock's own: 25 ms frames)
  const to = (t: number) => { for (let n = 0; P.clock < t - 1e-6; n++) { if (n > 4000) throw new Error(`never got to ${t} (at ${P.clock}, playing ${P.playing})`); tick(); } };
  const play = async () => { await P.play(true); for (let i = 0; i < 50 && !P.playing; i++) await settle(5); };
  const fired = (j: number) => wire.filter((f) => f.d[FIRE_CH + j - 1] === FIRE_ON);
  tick();
  return { app, P, tick, secs, to, play, fired, wire };
}
const cue = (app: App) => app.status.L?.cue;
const pyro = (id: string, at: number, jack: number) => ({ id, at, lane: 'special', do: { do: 'pyro' as const, shots: [{ fixture: 'N', jack }] } });

describe('where a held part goes round (holdEnd)', () => {
  it('its start plus whole bars, the nearest to the next part; no tempo: the next part itself', () => {
    const tl = song();
    expect(holdEnd(tl, 8, 16)).toBe(16);
    expect(holdEnd(tl, 8, 16.6)).toBe(16);                  // a part placed a bit late: still on the bar
    expect(holdEnd(tl, 8, 8.5)).toBe(10);                   // at least a bar
    expect(holdEnd({ ...tl, bpm: undefined }, 8, 16.6)).toBe(16.6);
    expect(holdEnd(tl, 56, 60)).toBe(60);
  });
});

describe('on the song\'s own clock: the part goes round', () => {
  it('held in the verse: at its end back to its start (the stage there), round and round until let go', async () => {
    const h = await rig();
    await h.play();
    h.to(10);
    expect(cue(h.app)).toBe('c2');
    h.app.holdPart();
    expect(h.P.hold).toMatchObject({ name: 'Verse', from: 8, to: 16, light: false });
    h.to(13); expect(cue(h.app)).toBe('c3');
    h.secs(3.1);                                            // past 16: back to 8
    expect(h.P.clock).toBeGreaterThanOrEqual(8);
    expect(h.P.clock).toBeLessThan(9.5);
    expect(cue(h.app)).toBe('c2');                          // the stage as it is at the verse's start
    h.secs(24);                                             // three more times round
    expect(h.P.clock).toBeLessThan(16);
    expect(h.P.holdWraps).toBeGreaterThanOrEqual(3);
    expect(cue(h.app)).not.toBe('c4');                      // the chorus never came
    h.P.pause();
  });

  it('let go mid-part: on into the next part on the next bar line, not at once and not at the part\'s end', async () => {
    const h = await rig();
    await h.play();
    h.to(9); h.app.holdPart();
    h.to(10.3);
    h.app.holdPart();                                       // let go
    expect(h.P.hold).toBeNull();
    expect(h.P.pending).toMatchObject({ at: 12, to: { name: 'Chorus', at: 16 } });
    h.to(11.9); expect(cue(h.app)).toBe('c2');
    h.secs(0.2);
    expect(h.P.clock).toBeGreaterThanOrEqual(16);           // the bar line: into the chorus
    expect(h.P.clock).toBeLessThan(16.3);
    expect(cue(h.app)).toBe('c4');
    h.P.pause();
  });

  it('let go in the part\'s last bar: it simply plays on into the next part', async () => {
    const h = await rig();
    await h.play();
    h.to(9); h.app.holdPart();
    h.to(14.5);
    h.app.holdPart();
    expect(h.P.pending).toBeNull();
    h.to(16.5);
    expect(h.P.clock).toBeGreaterThan(16);
    expect(cue(h.app)).toBe('c4');
    h.P.pause();
  });

  it('a Live button, a pedal, the phone: the song widget "hold" holds and lets go; Next part lets go too', async () => {
    const h = await rig();
    const w = { id: 'wh', type: 'song', do: 'hold' } as any;
    await h.play(); h.to(9);
    h.app.fireWidget(w, true); h.app.fireWidget(w, false);
    expect(h.P.hold?.name).toBe('Verse');
    const { widgetFace } = await import('./ui/widgetFace');
    expect(widgetFace(h.app as any, w)).toMatchObject({ label: 'Holding', on: true, sub: 'Verse' });
    h.app.nextPart();
    expect(h.P.hold).toBeNull();
    expect(h.P.pending?.to.name).toBe('Chorus');
    h.P.pause();
  });

  it('a show with a hold button reads back (format) and mend keeps it', async () => {
    const { parseShow, serializeShow, emptyShow } = await import('./model/format');
    const s: any = emptyShow();
    s.pages = [{ id: 'p', name: 'Gig', widgets: [{ id: 'a', type: 'song', do: 'hold', label: 'Hold part' }, { id: 'b', type: 'song', do: 'encore', label: 'Encore' }] }];
    const notes: string[] = [];
    const back = parseShow(serializeShow(s), notes);
    const dos = back.pages.flatMap((p) => p.widgets).map((x: any) => x.do);
    expect(dos).toContain('hold');
    expect(dos).not.toContain('encore');                              // (an unknown one is mended away)
  });
});

describe('pyro in a held part (R40-7)', () => {
  it('a moment in the part fires the first time through, never again round; the loop never fires one it jumped over; let go in the last bar, the next part\'s moment fires', async () => {
    const h = await rig([pyro('p1', 13, 1), pyro('p3', 8.01, 3), pyro('p2', 16, 2)], true);
    // in at 8.5: the verse's first moment was jumped over
    h.P.seek(8.5); await h.P.play(false); for (let i = 0; i < 50 && !h.P.playing; i++) await settle(5);
    h.app.holdPart();
    h.secs(6);                                              // 14.5: J1 at 13 fired
    expect(h.fired(1).length).toBeGreaterThan(0);
    const once = h.fired(1).length;
    h.secs(16 * 2.2);                                       // twice round and more
    expect(h.fired(1).length).toBe(once);                   // never again
    expect(h.fired(3).length).toBe(0);                      // jumped over, and inside the part that went round
    const log = h.app.engine.pyro.log.map((r: any) => `${r.key}:${r.ok ? 'fired' : r.why}`);
    expect(log.filter((x: string) => x.startsWith('song:p1'))).toEqual(['song:p1:fired']);   // (not even an "again")
    expect(log.some((x: string) => x.startsWith('song:p3'))).toBe(false);
    const shots = h.app.pyro.runs.song.shots;
    expect(shots.find((s: any) => s.key === 'song:p3')).toMatchObject({ state: 'skipped', why: 'jumped' });
    // let go in the last bar of a pass: plays on into the chorus, its moment fires
    for (let n = 0; !(h.P.clock > 14.6 && h.P.clock < 15); n++) { if (n > 2000) throw new Error(`at ${h.P.clock}`); h.tick(); }
    h.app.holdPart();
    h.secs(2);
    expect(h.P.clock).toBeGreaterThan(16);
    expect(h.fired(2).length).toBeGreaterThan(0);
    h.P.stop();
  });

  it('let go mid-part: the jump to the next part never fires the moment on its start (a jump never fires)', async () => {
    const h = await rig([pyro('p2', 16, 2)], true);
    await h.play(); h.to(9); h.app.holdPart();
    h.to(10.2); h.app.holdPart();
    h.secs(3);
    expect(h.P.clock).toBeGreaterThan(16);
    expect(h.fired(2).length).toBe(0);
    expect(h.app.pyro.runs.song.shots[0]).toMatchObject({ state: 'skipped', why: 'jumped' });
    h.P.stop();
  });
});

describe('following a DAW\'s MIDI clock: the lights hold (R40-7)', () => {
  async function band() {
    const h = await rig([pyro('p1', 13, 1)], true);
    const { MIDI_CLOCK } = await import('./store/kept');
    MIDI_CLOCK.set(true);
    onTestFinished(() => { MIDI_CLOCK.set(false); });
    const per = 500 / 24;
    const ticks = (n: number) => { for (let i = 0; i < n; i++) { vi.advanceTimersByTime(per); h.app.clockIn(0xf8, performance.now()); if (i % 2) h.app.tick(); } h.app.tick(); };
    return { ...h, ticks };
  }
  it('held: the DAW goes on, the look and the effects stay, nothing on the song happens; let go: back to the song on the next bar', async () => {
    const h = await band();
    h.app.clockIn(0xfa, performance.now()); await settle(30);
    h.ticks(24 * 18);                                       // 18 beats: 9 s, in the verse
    expect(cue(h.app)).toBe('c2');
    h.app.holdPart();
    expect(h.P.hold).toMatchObject({ name: 'Verse', light: true });
    h.ticks(24 * 11);                                       // 14.5 s: past the cue at 12 and the moment at 13
    expect(h.P.clock).toBeGreaterThan(13.5);                // the song's place is the DAW's
    expect(cue(h.app)).toBe('c2');                          // the look held
    expect(h.fired(1).length).toBe(0);
    expect(h.app.pyro.runs.song?.shots[0]).toMatchObject({ state: 'skipped', why: 'held' });
    h.app.holdPart();                                       // let go at 14.5: the bar line is 16
    expect(h.P.relocking).toBe(true);
    h.ticks(24 * 3 - 6);
    expect(cue(h.app)).toBe('c2');
    h.ticks(12);
    expect(h.P.relocking).toBe(false);
    expect(cue(h.app)).toBe('c4');                          // where the song is: the chorus
    h.app.clockIn(0xfc, performance.now());
  });
});
