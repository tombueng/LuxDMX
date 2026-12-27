// @vitest-environment happy-dom
// MIDI timecode (R40-4): the playback rig (Ableton with a timecode plugin, QLab, a video server)
// says where it is in hours, minutes, seconds and frames; the song goes there. Quarter frames and
// full frames read right (all four rates, drop frame), the set's and a song's timecode start say
// which song and where, a gap freewheels a second then the song stops, and the pyro's safety goes
// down after a quarter of a second without timecode.
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { freshApp, settle, type App } from './app.harness';
import { MtcReader, parseTc, tcSeconds, tcText } from './input/mtc';
import { tcPlace, tcStarts } from './timeline/tc';
import type { Timeline } from './model/timeline';

afterEach(() => { vi.useRealTimers(); });

// the eight quarter frames of one time (rate code: 0 24, 1 25, 2 29.97 drop, 3 30)
function qf(h: number, m: number, s: number, f: number, code = 1): number[] {
  return [f & 15, f >> 4, s & 15, s >> 4, m & 15, m >> 4, h & 15, (h >> 4) | (code << 1)].map((v, k) => (k << 4) | v);
}
const full = (h: number, m: number, s: number, f: number, code = 1) => [0xf0, 0x7f, 0x7f, 0x01, 0x01, h | (code << 5), m, s, f, 0xf7];

describe('reading timecode (input/mtc.ts)', () => {
  it('HH:MM:SS:FF as seconds at each rate, drop frame too, and back', () => {
    expect(tcSeconds(1, 0, 0, 0, 25)).toBe(3600);
    expect(tcSeconds(0, 0, 1, 12, 24)).toBe(1.5);
    expect(tcSeconds(0, 1, 0, 15, 30)).toBe(60.5);
    // 29.97 drop frame: 00:01:00;02 is the 1800th frame (;00 and ;01 don't exist), 00:10:00;00 the 17982nd
    expect(tcSeconds(0, 1, 0, 2, 29.97)).toBeCloseTo(1800 * 1001 / 30000, 9);
    expect(tcSeconds(0, 10, 0, 0, 29.97)).toBeCloseTo(17982 * 1001 / 30000, 9);
    expect(tcText(tcSeconds(0, 1, 0, 2, 29.97), 29.97)).toBe('00:01:00;02');
    expect(tcText(3723.5, 25)).toBe('01:02:03:12');
    expect(parseTc('01:00:00:00')).toBe(3600);
    expect(parseTc('1:00:00:00')).toBe(3600);
    expect(parseTc('01:00:00:25', 25)).toBeUndefined();     // (no frame 25 at 25 fps)
    expect(parseTc('soon')).toBeUndefined();
  });

  it('quarter frames: nothing until eight in a row, then the time (two frames behind) and a quarter frame more each', () => {
    const r = new MtcReader();
    const msgs = qf(1, 0, 10, 0);                           // 01:00:10:00 at 25
    const out = msgs.map((b, k) => r.quarter(b, k * 10));
    expect(out.slice(0, 7).every((x) => x === undefined)).toBe(true);
    // the eighth: the frame the first was sent on, plus 7 quarters of a frame
    expect(out[7]!.sec).toBeCloseTo(3610 + 7 / 4 / 25, 9);
    expect(out[7]).toMatchObject({ rate: 25, run: true });
    // the next round starts two frames on
    const next = qf(1, 0, 10, 2).map((b, k) => r.quarter(b, 80 + k * 10));
    expect(next[0]!.sec).toBeCloseTo(3610 + 2 / 25, 9);
    expect(next[3]!.sec).toBeCloseTo(3610 + 2.75 / 25, 9);
    expect(next[7]!.sec).toBeCloseTo(3610 + 3.75 / 25, 9);
  });

  it('a lost quarter frame or one backwards: it starts over (eight in a row again)', () => {
    const r = new MtcReader();
    for (const [k, b] of qf(0, 0, 1, 0).entries()) r.quarter(b, k);
    expect(r.quarter(qf(0, 0, 1, 2)[1], 20)).toBeUndefined();   // piece 1 after piece 7: one missing
    expect(r.quarter(qf(0, 0, 1, 2)[0], 21)).toBeUndefined();   // backwards
  });

  it('every rate in the quarter frames and in a full frame; a full frame is a locate', () => {
    for (const [code, rate] of [[0, 24], [1, 25], [2, 29.97], [3, 30]] as const) {
      const r = new MtcReader();
      const out = qf(0, 2, 0, 4, code).map((b, k) => r.quarter(b, k));
      expect(out[7]!.rate).toBe(rate);
      const f = new MtcReader().full(full(0, 2, 0, 4, code), 5)!;
      expect(f).toMatchObject({ rate, run: false, at: 5 });
      expect(f.sec).toBeCloseTo(tcSeconds(0, 2, 0, 4, rate), 9);
    }
    expect(new MtcReader().full([0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7], 0)).toBeUndefined();   // (another SysEx)
  });
});

const mk = (name: string, o: Partial<Timeline> = {}): Timeline => ({ name, duration: 60, bpm: 120, offset: 0, items: [
  { id: `${name}a`, at: 0, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c1' } },
  { id: `${name}b`, at: 30, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c2' } },
], ...o });

describe('where a timecode is in the set (timeline/tc.ts)', () => {
  it('the set from its start, songs back to back; a song\'s own start moves it and the ones after; not tonight takes no room', () => {
    const songs = [mk('A'), mk('B', { duration: 90 }), mk('C', { skip: true }), mk('D')];
    expect(tcStarts(songs, '01:00:00:00', 25)).toEqual([3600, 3660, NaN, 3750]);
    expect(tcPlace(songs, '01:00:00:00', 3661.5, 25)).toEqual({ in: true, i: 1, t: 1.5 });
    expect(tcPlace(songs, '01:00:00:00', 3751, 25)).toEqual({ in: true, i: 3, t: 1 });
    expect(tcPlace(songs, '01:00:00:00', 10, 25)).toMatchObject({ in: false, why: 'before' });
    expect(tcPlace(songs, '01:00:00:00', 3900, 25)).toMatchObject({ in: false, why: 'after', i: 3 });
    // each song on its own hour (a common rig layout)
    const hours = [mk('A', { tc: '01:00:00:00' }), mk('B', { tc: '02:00:00:00' })];
    expect(tcPlace(hours, undefined, 7200 + 5, 25)).toEqual({ in: true, i: 1, t: 5 });
    expect(tcPlace(hours, undefined, 3600 + 61, 25)).toMatchObject({ in: false, why: 'between', i: 0 });
    // no start anywhere: 00:00:00:00
    expect(tcPlace([mk('A')], undefined, 2, 25)).toEqual({ in: true, i: 0, t: 2 });
  });
});

describe('the song follows the timecode (app/timecode.svelte.ts)', () => {
  async function band() {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'performance', 'Date'] });
    const h = await freshApp();
    const app = h.app as App;
    app.show.fixtures.push({ id: 'D', name: 'Dimmer', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as any);
    app.show.cueLists.push({ id: 'L', name: 'Song', end: 'stop', cues: [1, 2].map((k) => ({ id: `c${k}`, name: `C${k}`, values: { D: { intensity: k / 10 } }, fade: 0, advance: { mode: 'manual' } })) } as any);
    app.show.timeline = mk('One');
    app.show.setlist = { before: [], after: [mk('Two'), mk('Three')], tc: '01:00:00:00' };
    app.checkpoint();
    const { MIDI_TC } = await import('./store/kept');
    MIDI_TC.set(true);
    onTestFinished(() => { MIDI_TC.set(false); });
    // timecode from `sec` on (25 fps: a quarter frame every 10 ms) for `secs` seconds, the app's frame every 25 ms
    let piece = 0, frame = 0;
    const run = (from: number, secs: number) => {
      frame = Math.round(from * 25); frame -= frame % 2; piece = 0;
      const n = Math.round(secs * 100);
      for (let i = 0; i < n; i++) {
        vi.advanceTimersByTime(10);
        const t = frame / 25, h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = Math.floor(t) % 60, f = frame % 25;
        app.tc.in([0xf1, qf(h, m, s, f)[piece]], performance.now());
        piece = (piece + 1) % 8;
        if (piece === 0) frame += 2;
        if (i % 5 === 2) app.tick();
      }
    };
    const quiet = (secs: number) => { for (let i = 0; i < secs * 40; i++) { vi.advanceTimersByTime(25); app.tick(); } };
    return { app, P: app.timeline, run, quiet };
  }

  it('running timecode plays the song from where it says, at the timecode\'s pace; Live shows it', async () => {
    const { app, P, run } = await band();
    run(3600 + 28, 0.2); await settle(30);                 // 01:00:28:00: song One, 28 s in
    expect(P.playing).toBe(true);
    run(3600 + 28.2, 4);
    expect(P.clock).toBeGreaterThan(31.9);
    expect(P.clock).toBeLessThan(32.4);
    expect(app.status.L.cue).toBe('c2');                    // the cue at 30 s
    expect(app.tc.state).toBe('on');
    expect(app.tc.shown).toMatch(/^01:00:3[12]:\d\d$/);
    P.pause();
  });

  it('a timecode in another song puts that song up, playing from there; one outside the set leaves the stage as it is', async () => {
    const { app, P, run } = await band();
    run(3600 + 60 + 5, 0.3); await settle(30);              // song Two, 5 s in
    expect(app.show.timeline.name).toBe('Two');
    expect(P.playing).toBe(true);
    expect(P.clock).toBeGreaterThan(5);
    run(3600 + 1000, 0.3);                                  // past the set
    expect(app.tc.state).toBe('outside');
    expect(app.tc.why).toBe('after');
    expect(P.playing).toBe(false);
  });

  it('a gap: a second of freewheel (it runs on), then it stops where it is and says so; back, it goes on from the timecode', async () => {
    const { app, P, run, quiet } = await band();
    run(3600 + 10, 1); await settle(30); run(3600 + 11, 1);
    const at = P.clock;
    quiet(0.5);
    expect(app.tc.state).toBe('free');
    expect(P.playing).toBe(true);
    expect(P.clock - at).toBeGreaterThan(0.4);              // (freewheeling: on at its own pace)
    quiet(0.7);
    expect(app.tc.state).toBe('lost');
    expect(P.playing).toBe(false);
    const stood = P.position;
    quiet(1);
    expect(P.position).toBe(stood);
    run(3600 + 20, 0.4); await settle(30);
    expect(P.playing).toBe(true);
    expect(P.clock).toBeGreaterThan(20);
    expect(app.tc.state).toBe('on');
    P.pause();
  });

  it('a full frame while the rig stands: the stage there, not playing; the pyro safety: quiet after a quarter second', async () => {
    const { app, P } = await band();
    app.tc.in(full(1, 0, 31, 0), performance.now());
    expect(P.playing).toBe(false);
    expect(P.position).toBeCloseTo(31, 6);
    app.tick();
    expect(app.status.L.cue).toBe('c2');
    expect(app.tc.state).toBe('located');
    // the quiet the pyro's song window goes by (app/pyro.svelte.ts followQuiet)
    expect(app.followQuiet(performance.now() + 200)).toBe(false);
    expect(app.followQuiet(performance.now() + 300)).toBe(true);
  });

  it('timecode owns the place: a MIDI clock\'s Start then doesn\'t move the song, only gives the tempo', async () => {
    const { app, P, run } = await band();
    const { MIDI_CLOCK } = await import('./store/kept');
    MIDI_CLOCK.set(true); onTestFinished(() => { MIDI_CLOCK.set(false); });
    run(3600 + 40, 0.5); await settle(30);
    app.clockIn(0xfa, performance.now());                   // a Start: would be the song's bar 1
    run(3600 + 40.5, 0.5);
    expect(P.clock).toBeGreaterThan(40.5);
    P.pause();
  });

  it('off: nothing it sends moves the song', async () => {
    const { app, P, run } = await band();
    const { MIDI_TC } = await import('./store/kept');
    MIDI_TC.set(false);
    run(3600 + 30, 0.5); await settle(30);
    expect(P.playing).toBe(false);
    expect(app.tc.state).toBe('');
  });
});
