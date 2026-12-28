// @vitest-environment happy-dom
// Round 26, batch B: a DJ running the lights alone. Where the 1 is (the DJ's press, a MIDI clock's
// Start / Song Position / Continue, the music's own guess), Auto GO counting its bars from it and
// following the music's energy (a built track as the microphone: breakdown, build, drop), fades in
// beats, the fog machine's share of the time, the strobe blink locked to the frames, the DJ's own
// show from These are my lights.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow, settle } from './app.harness';
import { SET_128, TRACKS, type TrackName } from './input/testTracks';
import { blinkHalf, blinkOff, Engine, OUT_FPS } from './engine/engine';
import { emptyShow } from './model/format';
import { FogDuty, dutyOf } from './model/fogDuty';
import { mendShow } from './model/mend';
import { GENERIC } from './model/library';
import type { Cue } from './model/types';

const RATE = 16000;
function fakeMic(name: TrackName) {
  const x = TRACKS[name]().x;
  const stream = { getTracks: () => [], getAudioTracks: () => [], addEventListener() {} } as unknown as MediaStream;
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => stream, enumerateDevices: async () => [] }, configurable: true });
  (globalThis as any).AudioContext = class {
    sampleRate = RATE; t0 = performance.now() / 1000;
    get currentTime() { return performance.now() / 1000 - this.t0; }
    createMediaStreamSource() { return { connect: (n: unknown) => n }; }
    createAnalyser() {
      const ctx = this;
      return { fftSize: 2048, connect: (n: unknown) => n, getFloatTimeDomainData(b: Float32Array) {
        const end = Math.floor(ctx.currentTime * RATE);
        for (let i = 0; i < b.length; i++) { const k = end - b.length + i; b[i] = k < 0 ? 0 : x[k % x.length]; }
      } };
    }
    close() {}
  };
}
afterEach(() => { vi.useRealTimers(); delete (globalThis as any).AudioContext; });
const gen = (id: string) => GENERIC.find((g) => g.id === id)!;

describe('R26-12 the strobe blink on lights with no strobe channel', () => {
  it('as many frames on as off, every flash the same, even with frames a few ms late', () => {
    for (const rate of [0.1, 0.5, 0.85, 1]) {
      const runs: number[] = [];
      let last: boolean | null = null, n = 0;
      for (let i = 0; i < 400; i++) {
        const t = i / OUT_FPS + ((i * 7) % 5 - 2) * 0.002;          // up to 4 ms either way
        const off = blinkOff(t, rate);
        if (off === last) n++; else { if (last !== null) runs.push(n); n = 1; last = off; }
      }
      const h = blinkHalf(rate);
      expect(new Set(runs.slice(1)), `rate ${rate}`).toEqual(new Set([h]));
      expect(40 / (2 * h)).toBeLessThanOrEqual(10);                // never faster than 10 flashes a second
    }
  });
  it('a bar on a Drop blinks evenly on the wire (it went 2-1-2-2-1 frames)', () => {
    let t = 0;
    const s = emptyShow();
    s.fixtures = [{ id: 'b', name: 'B', typeId: 'gen-bar8', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 }];
    s.settings.strobeMax = 1;             // (the blink's evenness at the Drop's own speed: no limit, R45-2)
    const e = new Engine(() => s, () => t);
    e.live = { b: { intensity: 1, color: { r: 1, g: 1, b: 1 }, strobe: 0.85 } };
    const lv: number[] = [];
    for (let i = 0; i < 80; i++) { t = 1 + i / 40; lv.push(e.tick().frames.get(0)![0]); }
    const runs: number[] = [];
    let n = 1;
    for (let i = 1; i < lv.length; i++) { if (lv[i] === lv[i - 1]) n++; else { runs.push(n); n = 1; } }
    expect(new Set(runs.slice(1))).toEqual(new Set([blinkHalf(0.85)]));
  });
});

describe('R26-11 the fog machine\'s share of the time', () => {
  it('pure: 30 s in 5 min; a press over it is cut short, then held back, and when it can again', () => {
    const d = new FogDuty(), duty = dutyOf(undefined)!;
    expect(duty).toEqual({ on: 30, per: 300 });
    let t = 0;
    for (let i = 0; i < 3; i++) { const a = d.allow(['f'], t, 10, duty); expect(a.secs).toBe(10); d.start(['f'], t, t + 10_000); t += 20_000; }
    expect(d.used('f', t, 300)).toBe(30);
    expect(d.allow(['f'], t, 10, duty)).toEqual({ secs: 0, again: 241 });
    expect(d.allow(['f'], t + 241_000, 10, duty).secs).toBeCloseTo(1, 3);      // (the first second of the first run has left the window)
    expect(dutyOf({ on: 0, per: 300 })).toBeNull();
  });
  it('in the app: a Fog pad hit on every drop stops at the limit and says so; let go early counts only what fogged', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const { app, tick } = await freshApp();
    smallShow(app);
    const toast = vi.spyOn((await import('./ui/ui.svelte')).ui, 'toast');
    const w = { id: 'fog', type: 'fog', fixtures: ['fg'], level: 1, burst: 3, max: 10 } as const;
    const fogging = () => (app.live.fg?.fog ?? 0) > 0;
    // three full presses of 10 s: 30 s
    for (let i = 0; i < 3; i++) { app.fireWidget(w, true); tick(); expect(fogging()).toBe(true); vi.advanceTimersByTime(11_000); tick(); expect(fogging()).toBe(false); }
    app.fireWidget(w, true); tick();
    expect(fogging(), 'the fourth press is held back').toBe(false);
    expect(toast.mock.calls.some(([m]) => /Fog holds back: 30 s in 5 min is its limit/.test(String(m)))).toBe(true);
    expect(app.fogRest.fog).toBeGreaterThan(performance.now());
    // a different limit (from Find anything): 60 s in 5 min, and a press let go after 2 s counts 2 s
    app.show.settings.fogDuty = { on: 60, per: 300 };
    app.fireWidget(w, true); tick(); expect(fogging()).toBe(true);
    vi.advanceTimersByTime(2000); app.fireWidget(w, false); tick();
    app.fireWidget(w, true); tick(); expect(fogging()).toBe(true);
    vi.advanceTimersByTime(30_000); tick();
    expect(fogging(), 'cut at what was left: 60 - 30 - 2 = 28 s').toBe(false);
    // no limit: as before
    app.show.settings.fogDuty = { on: 0, per: 300 };
    app.fireWidget(w, true); tick(); expect(fogging()).toBe(true);
  });
  it('an old show reads as it was; a broken limit is the default again', () => {
    const notes: string[] = [];
    const s = emptyShow() as any;
    s.settings.fogDuty = { on: 'lots', per: 300 };
    s.settings.stage3d = { act: 'dj' };
    const m = mendShow(JSON.parse(JSON.stringify(s)), notes, emptyShow());
    expect(m.settings.fogDuty).toBeUndefined();
    expect(m.settings.stage3d?.act).toBe('dj');
  });
});

describe('R26-4 where the 1 is', () => {
  it('pressed by the DJ: bars count from there, and Auto GO changes on the 1 (every bar here)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const { app, tick } = await freshApp();
    smallShow(app);
    app.show.cueLists[0].cues.push({ id: 'c3', name: 'Third', values: { p1: { intensity: 0.3 } }, fade: 0, advance: { mode: 'manual' } });
    app.show.settings.bpm = 120;
    const run = (s: number, each?: () => void) => { for (let i = 0; i < s * 40; i++) { vi.advanceTimersByTime(25); tick(); each?.(); } };
    run(1.3);                                            // 2.6 beats in: the 1 pressed off the beat
    app.setOne();
    expect(app.oneBy).toBe('hand');
    run(0.6);
    const down = app.engine.downbeat;
    expect(((app.engine.beatCount - down) % 4 + 4) % 4).toBeLessThan(1.3);
    app.goList = 'L'; app.autoGo = 1;
    const changes: number[] = [];
    let was = -1;
    run(8, () => { const st = app.engine.status('L'); if (st.running && st.index !== was) { was = st.index; changes.push(app.engine.beatCount - down); } });
    expect(changes.length).toBeGreaterThanOrEqual(3);
    for (const b of changes.slice(1)) expect(Math.abs(b - 4 * Math.round(b / 4)), `a change at beat ${b.toFixed(2)} after the 1`).toBeLessThan(0.1);
    expect(app.barBeat).toBe(((Math.floor(app.engine.beatCount + 1e-6) - down) % 4 + 4) % 4);
  });
  it('a MIDI clock: Start is bar one, Song Position + Continue go on from the DAW\'s place (its 1 stays the 1)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const { app, tick } = await freshApp();
    const { MIDI_CLOCK } = await import('./store/kept');
    MIDI_CLOCK.set(true);
    const ticks = (n: number) => { for (let i = 0; i < n; i++) { vi.advanceTimersByTime(500 / 24); app.clockIn(0xf8, performance.now()); if (i % 2) tick(); } };
    app.clockIn(0xfa, performance.now());
    ticks(24 * 6 + 1);                                   // six beats from Start, and the first tick of the 7th
    expect(app.tempoSource).toBe('clock');
    expect(app.oneBy).toBe('clock');
    tick();
    expect(app.barBeat, 'beat 7 of the song is the 3 of bar two').toBe(2);
    // Stop, the DAW jumps to bar 5 beat 2 (16 + 1 beats = 68 sixteenths), Continue
    app.clockIn(0xfc, performance.now());
    app.clockIn(0xf2, performance.now(), 68);
    app.clockIn(0xfb, performance.now());
    ticks(1); tick();
    expect(app.barBeat, 'the 2 of a bar').toBe(1);
    ticks(24 * 3); tick();
    expect(app.barBeat).toBe(0);
    // with the clock's 1 the DJ's press is said, not taken
    const toast = vi.spyOn((await import('./ui/ui.svelte')).ui, 'toast');
    const d = app.engine.downbeat;
    app.setOne();
    expect(app.engine.downbeat).toBe(d);
    expect(toast.mock.calls.some(([m]) => /MIDI clock says where the 1 is/.test(String(m)))).toBe(true);
    MIDI_CLOCK.set(false);
  });
});

describe('R26-5 fades in beats', () => {
  it('a 4-beat fade is a bar at 128 (1.875 s) and at 98 (2.45 s)', () => {
    for (const bpm of [128, 98]) {
      let t = 0;
      const s = emptyShow();
      s.fixtures = [{ id: 'd', name: 'D', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 }];
      s.cueLists = [{ id: 'L', name: 'L', end: 'stop', cues: [{ id: 'a', name: 'A', values: { d: { intensity: 1 } }, fade: 2, fadeBeats: 4, advance: { mode: 'manual' } }] }];
      const e = new Engine(() => s, () => t);
      e.bpm = bpm; e.tick();
      e.go('L');
      const bar = 4 * 60 / bpm;
      t = bar * 0.5; expect(e.tick().stage.d.intensity).toBeCloseTo(0.5, 2);
      t = bar + 0.01; expect(e.tick().stage.d.intensity).toBe(1);
    }
  });
});

describe('R26-13 + R26-5 a DJ\'s show from These are my lights', () => {
  async function djShow() {
    const r = await freshApp();
    const { startMyRig } = await import('./ui/myRigStart');
    await startMyRig([
      { type: gen('gen-drgbws'), count: 4, name: 'PAR', spot: 'front' },
      { type: gen('gen-mover8'), count: 2, name: 'Head', spot: 'back' },
      { type: gen('gen-bar8'), count: 2, name: 'Bar', spot: 'floor' },
      { type: gen('gen-fog'), count: 1, name: 'Fog', spot: 'floor' },
    ], { w: 6, d: 4, riser: true, trussY: 3.5, trusses: 2 }, 'Saturday', 'dj');
    return r;
  }
  it('the DJ booth on the stage, the strobe at 3 a second (R41-2), calm / medium / big looks that all move, fades in beats', async () => {
    const { app } = await djShow();
    const s = app.show;
    expect(s.settings.stage3d.act).toBe('dj');
    expect(s.settings.strobeMax).toBe(0.15);
    const looks = s.cueLists.find((l: any) => l.name === 'Looks')!;
    const by = (e: string) => looks.cues.filter((c: Cue) => c.energy === e).length;
    expect([by('calm'), by('medium'), by('big')]).toEqual([3, 4, 3]);
    const heads = s.fixtures.filter((f: any) => app.caps(f.id).position).map((f: any) => f.id);
    for (const c of looks.cues as Cue[]) {
      expect(c.fadeBeats, c.name).toBeGreaterThanOrEqual(0);
      const moving = (c.effects ?? []).map((id) => s.effects.find((e: any) => e.id === id)!).filter((e: any) => (e.fixtures ?? s.groups.find((g: any) => g.id === e.group)?.fixtures ?? []).some((id: string) => heads.includes(id)));
      expect(moving.length, `${c.name}: the heads move`).toBeGreaterThan(0);
    }
    expect(looks.cues.some((c: Cue) => (c.effects ?? []).some((id) => /chase/i.test(s.effects.find((e: any) => e.id === id)!.kind)))).toBe(true);
    // a handful of effect buttons, not one per look
    expect(s.effects.length).toBeLessThanOrEqual(12);
    // the Live page has the 1
    const { buskingPage } = await import('./content/busking');
    expect(buskingPage(s).widgets.some((w: any) => w.type === 'special' && w.do === 'one')).toBe(true);
  });
  it('a band\'s show is as it was: washes and a party look, the band on stage', async () => {
    const r = await freshApp();
    const { startMyRig } = await import('./ui/myRigStart');
    await startMyRig([{ type: gen('gen-drgbws'), count: 4, name: 'PAR', spot: 'front' }], {}, 'Band', 'band');
    expect(r.app.show.settings.stage3d.act).toBeUndefined();
    expect(r.app.show.settings.strobeMax).toBeUndefined();
    expect(r.app.show.cueLists.find((l: any) => l.name === 'Looks')!.cues.map((c: Cue) => c.name)).toContain('Warm wash');
  });
  it('Auto GO by the energy on a built track: calm in the breakdown, a big look on the drop\'s first kick, the drop is bar one', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    fakeMic('set-128');
    const { app, tick } = await djShow();
    const looks = app.show.cueLists.find((l: any) => l.name === 'Looks')!;
    app.goList = looks.id;
    await app.followMusic(true); await settle();
    app.autoGo = 2; app.setAutoEnergy(true);
    const S = SET_128, log: { t: number; e: string; sec: string }[] = [];
    let was = -2;
    const t0 = performance.now() / 1000;
    const runTo = (sec: number) => { while (performance.now() / 1000 - t0 < sec) { vi.advanceTimersByTime(25); tick();
      const st = app.engine.status(looks.id); if (st.running && st.index !== was) { was = st.index; log.push({ t: performance.now() / 1000 - t0, e: looks.cues[st.index].energy, sec: app.music.section }); } } };
    runTo(S.breakdown - 0.2);
    expect(app.music.section).toBe('groove');
    runTo(S.build - 0.1);
    expect(app.music.section).toBe('breakdown');
    expect(looks.cues[app.engine.status(looks.id).index].energy, 'a calm look in the breakdown').toBe('calm');
    runTo(S.drop - 0.05);
    expect(app.music.section).toBe('build');
    runTo(S.drop + 0.3);
    expect(app.music.section).toBe('drop');
    const hit = log.find((x) => x.t > S.drop - 0.05)!;
    expect(hit.e).toBe('big');
    expect(hit.t - S.drop, 'on the drop, not a bar later').toBeLessThan(0.15);
    expect(app.oneBy).toBe('music');
    expect(app.oneWhy).toBe('drop');
    // the 1 is the drop's kick (the beat clock's whole beat at the drop is a 1)
    runTo(S.drop + 2 * S.beat + 0.05);
    expect(app.barBeat).toBe(2);
    if (process.env.R26B_LOG) process.stderr.write(log.map((x) => `${((x.t - S.one) / S.beat).toFixed(2)}:${x.e}/${x.sec}`).join(' ') + "\n");
    app.followMusic(false);
  });
});
