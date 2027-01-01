// @vitest-environment happy-dom
// Round 26: the beat follower in the real app, with a synthesised track as the microphone (an
// AudioContext stand-in whose analyser hands out the track's samples as time goes on; happy-dom has
// no AudioWorklet, so the page listens itself, through the same kick finder). A DJ mixing with both
// hands must be able to trust it: the tempo it reads, who owns it, a tap while it listens, silence.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow, settle } from './app.harness';
import { TRACKS, type TrackName } from './input/testTracks';
import { Engine } from './engine/engine';
import { emptyShow } from './model/format';

const RATE = 16000;
// the microphone: `name` looping, from the moment the AudioContext is made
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

async function listening(name: TrackName) {
  vi.useFakeTimers({ toFake: ['performance'] });
  fakeMic(name);
  const r = await freshApp();
  smallShow(r.app);
  r.app.show.settings.bpm = 120;
  await r.app.followMusic(true); await settle();
  const run = (s: number) => { for (let i = 0; i < s * 40; i++) { vi.advanceTimersByTime(25); r.tick(); } };
  return { ...r, run };
}

describe('R26-2 the tempo the music sets', () => {
  for (const bpm of [124, 174]) it(`${bpm} BPM reads ${bpm}.0 (it read ${bpm === 124 ? '125' : '170'}), the show's own tempo stays`, async () => {
    const { app, run } = await listening(`kick-${bpm}` as TrackName);
    run(8);
    expect(app.tempoSource).toBe('music');
    expect(app.bpm).toBe(bpm);
    expect(app.engine.bpm).toBe(bpm);
    expect(app.show.settings.bpm).toBe(120);
    app.followMusic(false);
    expect(app.bpm).toBe(120);
  });
});

describe('R26-6 Tap while the music sets the tempo', () => {
  it('four taps correct the music (said), the saved tempo stays; the kicks take over again after a while', async () => {
    const { app, run } = await listening('kick-124');
    run(6);
    expect(app.bpm).toBe(124);
    const toast = vi.spyOn((await import('./ui/ui.svelte')).ui, 'toast');
    const t = performance.now() / 1000;
    for (let i = 0; i < 4; i++) { app.tap(t + i * 0.6); }
    run(0.1);
    expect(app.show.settings.bpm, 'a tap from Live wrote the saved tempo behind the DJ\'s back').toBe(120);
    expect(app.bpm).toBe(100);
    expect(app.music.tapped).toBeGreaterThan(0);
    expect(toast.mock.calls.some(([m]) => /Tapped 100 BPM/.test(String(m)))).toBe(true);
    // the track really is at 124: the music has it back after its 16 beats' grace
    run(14);
    expect(app.bpm).toBe(124);
    expect(app.show.settings.bpm).toBe(120);
  });
  it('without ♪ a tap sets the show\'s tempo, as ever; with a MIDI clock it says so and does nothing', async () => {
    const { app } = await freshApp();
    for (let i = 0; i < 4; i++) app.tap(50 + i * 0.5);
    expect(app.show.settings.bpm).toBe(120);
    for (let i = 0; i < 4; i++) app.tap(60 + i * 0.6);
    expect(app.show.settings.bpm).toBe(100);
    app.midiBpm = 128;
    for (let i = 0; i < 4; i++) app.tap(70 + i * 0.5);
    expect(app.show.settings.bpm).toBe(100);
  });
  it('half or twice from the ♪ menu sticks while the music plays on', async () => {
    const { app, run } = await listening('kick-174');
    run(6);
    expect(app.bpm).toBe(174);
    app.musicTimes(0.5);
    run(10);
    expect(app.bpm).toBe(87);
  });
});

describe('R26-7 the input goes silent', () => {
  it('said on the ♪, the tempo and the beat held, the sound effects back up to full; sound again: as before', async () => {
    const { app, run } = await listening('kick-then-silence');
    const kicks = 24 * 60 / 128;
    run(kicks + 0.2);
    expect(app.bpm).toBe(128);
    expect(app.music.silent).toBe(false);
    run(1);
    expect(app.engine.sound, 'loud kicks gone: the meter falls').toBeLessThan(0.2);
    run(3);
    expect(app.music.silent).toBe(true);
    expect(app.bpm, 'never back to the show\'s 120 mid-set').toBe(128);
    run(1.5);
    expect(app.engine.sound).toBeGreaterThan(0.9);
    // the track loops: kicks again
    run(8 - 5.7 + 1);
    expect(app.music.silent).toBe(false);
    expect(app.bpm).toBe(128);
  });
});

describe('R26-8 one owner moves the beat', () => {
  it('with a MIDI clock followed, the kicks the microphone hears move nothing', async () => {
    const { app, run } = await listening('kick-128');
    run(6);
    expect(app.tempoSource).toBe('music');
    const { MIDI_CLOCK } = await import('./store/kept');
    MIDI_CLOCK.set(true);
    // a clock at 120 with Start: a beat every 24 ticks (counted once the clock has the tempo)
    app.clockIn(0xfa, performance.now());
    let align: ReturnType<typeof vi.spyOn> | null = null;
    for (let i = 0; i < 24 * 8; i++) {
      if (i === 30) { expect(app.tempoSource).toBe('clock'); align = vi.spyOn(app.engine, 'alignBeat'); }
      vi.advanceTimersByTime(500 / 24); app.clockIn(0xf8, performance.now()); if (i % 2) app.tick();
    }
    expect(app.bpm).toBe(120);
    // (with Start the beat is the clock's count itself, R60-2a: no glide, and none from the kicks)
    expect(align!.mock.calls.length, 'nothing glided: not the clock, not the kicks').toBe(0);
    expect(Math.abs(app.engine.beatCount - (191 / 24 + app.early() * 2)), 'the DAW\'s beat, tick 191').toBeLessThan(0.01);
    MIDI_CLOCK.set(false);
  });
  it('the beat clock is steered either way by a small step, glided (the output thread took no step back under a tenth)', () => {
    let t = 0;
    const e = new Engine(() => emptyShow(), () => t);
    e.bpm = 120;
    for (let i = 0; i < 40; i++) { t += 0.025; e.tick(); }
    const free = e.beatCount;                         // 2 beats in 1 s
    e.steerBeats(free - 0.06);
    let prev = e.beatCount, back = 0;
    for (let i = 0; i < 40; i++) { t += 0.025; e.tick(); if (e.beatCount < prev) back++; prev = e.beatCount; }
    expect(back, 'glided, never a step back').toBe(0);
    expect(e.beatCount).toBeCloseTo(free + 2 - 0.06, 3);
    // more than half a beat is a jump (another place in a song)
    e.steerBeats(10);
    expect(e.beatCount).toBe(10);
  });
  it('alignBeat takes the beat\'s own moment: a kick heard 100 ms ago is 100 ms in', () => {
    let t = 0;
    const e = new Engine(() => emptyShow(), () => t);
    e.bpm = 120;
    for (let i = 0; i < 37; i++) { t += 0.025; e.tick(); }   // 1.85 beats
    e.alignBeat(0.1);                                        // a beat 0.2 beats ago: on 2.2 now, so 0.35 ahead
    expect(e.beatTarget).toBeCloseTo(2.2, 6);
  });
});
