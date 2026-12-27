// @vitest-environment happy-dom
// Lights earlier by N ms (R41-6): the beat heard (♪), a followed MIDI clock and MIDI timecode's
// song put that far ahead, on the beat line the page and the output thread both draw from. 0 (the
// default) as before; taps aren't moved.
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { freshApp, smallShow } from './app.harness';

async function clocked(lead: number) {
  vi.useFakeTimers({ toFake: ['performance'] });
  const { app, tick } = await freshApp();
  smallShow(app);
  const { MIDI_CLOCK, LIGHTS_EARLY } = await import('./store/kept');
  MIDI_CLOCK.set(true);
  app.setLightsEarly(lead);
  onTestFinished(() => { MIDI_CLOCK.set(false); LIGHTS_EARLY.set(0); vi.useRealTimers(); });
  return { app, tick };
}
// a clock at 120 for `beats`: the beat's phase at each beat's tick, once settled
function run(app: any, tick: () => void, beats: number) {
  const P = 60000 / 120 / 24, t0 = performance.now(), ph: number[] = [];
  for (let i = 0; i < beats * 24; i++) {
    vi.advanceTimersByTime(P);
    app.clockIn(0xf8, t0 + (i + 1) * P);
    if (i % 3 === 0) tick();
    if (i % 24 === 0 && i > beats * 12) { const b = app.engine.beatAt(app.engine.now()); ph.push(b - Math.round(b)); }
  }
  return ph;
}

describe('R41-6 lights earlier', () => {
  it('0 ms: the beat on the clock\'s beat (as before)', async () => {
    const { app, tick } = await clocked(0);
    const ph = run(app, tick, 32);
    expect(app.tempoSource).toBe('clock');
    for (const p of ph) expect(Math.abs(p)).toBeLessThan(0.01);
  });
  it('50 ms at 120 BPM: the beat a tenth of a beat ahead of the clock, every beat', async () => {
    const { app, tick } = await clocked(50);
    const ph = run(app, tick, 32);
    for (const p of ph) expect(p).toBeCloseTo(0.1, 2);
  });
  it('the beat heard (♪): its age plus the lead', async () => {
    const { app } = await clocked(40);
    const { MIDI_CLOCK } = await import('./store/kept');
    MIDI_CLOCK.set(false); app.midiBpm = null;
    app.music = { ...app.music, on: true, bpm: 120 };
    const spy = vi.spyOn(app.engine, 'alignBeat');
    (app as any).listener.onBeat(0.01);
    expect(spy).toHaveBeenCalledWith(expect.closeTo(0.05, 6));
  });
  it('a followed song (clock or timecode): its place the lead ahead', async () => {
    const { app } = await clocked(80);
    const P = app.timeline as any;
    P.ext = { pos: 10, at: performance.now(), rate: 1, max: 0.03 };
    expect(P.extNow()).toBeCloseTo(10.08, 6);
    app.setLightsEarly(0);
    expect(P.extNow()).toBeCloseTo(10, 6);
  });
  it('kept on this device, 0 to 300', async () => {
    const { app } = await clocked(0);
    const { LIGHTS_EARLY } = await import('./store/kept');
    app.setLightsEarly(1000); expect(app.lightsEarlyMs).toBe(300); expect(LIGHTS_EARLY.get()).toBe(300);
    app.setLightsEarly(-5); expect(app.lightsEarlyMs).toBe(0);
    app.setLightsEarly(42.4); expect(LIGHTS_EARLY.get()).toBe(42);
  });
});
