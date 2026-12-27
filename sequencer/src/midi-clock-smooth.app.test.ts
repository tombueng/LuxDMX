// @vitest-environment happy-dom
// A DJ app's MIDI clock (R41-1): a steady tempo through USB jitter, a bunched tick doesn't move the
// beat, one input followed (two senders read 256 BPM), quick to follow a real change.
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { MidiClock, tickLine } from './input/midiClock';
import { freshApp, smallShow } from './app.harness';

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const gauss = () => (rnd() + rnd() + rnd() - 1.5) * 2;           // about N(0, 1)

// a clock at `bpm` for `secs` (no Start), jittered; what was said and where the beats fell
function feed(bpm: number | ((t: number) => number), secs: number, jitter: (i: number) => number = () => 0, c = new MidiClock(), t0 = 1000) {
  const said: number[] = [], beats: number[] = [], truth: number[] = [];
  let t = t0, i = 0;
  while (t < t0 + secs * 1000) {
    const b = typeof bpm === 'number' ? bpm : bpm(t);
    if (i % 24 === 0) truth.push(t);
    const r = c.tick(t + jitter(i));
    if (r.bpm !== undefined) said.push(r.bpm);
    if (r.beat) beats.push(t);
    t += 60000 / b / 24; i++;
  }
  return { said, beats, truth, c, t };
}

describe('R41-1 MIDI clock: the tempo', () => {
  it('jitter of 1 and 2 ms: 128.0 all along (it went 126.6 to 129.3 and 113 to 141)', () => {
    for (const sd of [1, 2]) {
      const { said } = feed(128, 120, () => sd * gauss());
      const after = said.slice(200);
      expect(Math.min(...after), `sd ${sd}`).toBeGreaterThanOrEqual(127.9);
      expect(Math.max(...after), `sd ${sd}`).toBeLessThanOrEqual(128.1);
      const changes = after.filter((v, k) => k && v !== after[k - 1]).length;
      expect(changes, `sd ${sd}: a steady number`).toBeLessThanOrEqual(2);
    }
  });
  it('a tick bunched onto the next one (same timestamp) neither moves the beat nor resets the count', () => {
    const P = 60000 / 128 / 24;
    for (const every of [40, 400]) {
      const { beats, truth } = feed(128, 60, (i) => (i % every === 5 ? P : 0));
      expect(beats.length).toBe(truth.length);
      // every beat on its true tick (the one bunched comes a tick late at most: 0.04 beat)
      beats.forEach((t, k) => expect(Math.abs(t - truth[k])).toBeLessThan(P + 0.01));
    }
  });
  it('a tick earlier than the one before is still a tick, at the same moment', () => {
    const c = new MidiClock(); c.start();
    const P = 60000 / 120 / 24, ns: number[] = [];
    for (let i = 0; i < 100; i++) { const r = c.tick(i * P + (i === 50 ? -2 * P : 0)); if (r.n !== undefined) ns.push(r.n); }
    expect(ns).toEqual([0, 1, 2, 3, 4]);
  });
  it('a real change (128 to 140) is followed within 3 beats; a DJ pitch ride stays within half a BPM', () => {
    const { said, c, t } = feed(128, 10);
    const r = feed(140, 4, () => 0, c, t);
    const P = 60000 / 140 / 24;
    // three beats in (72 ticks) it says 140
    expect(r.said[72]).toBeCloseTo(140, 0);
    expect(said.at(-1)).toBe(128);
    // a pitch ride 124 to 128 over 32 beats
    const ride = feed((t) => 124 + Math.min(4, Math.max(0, (t - 1000) / 15000) * 4), 20);
    const at = (s: number) => ride.said[Math.floor((s * 1000) / (60000 / 126 / 24))];
    expect(Math.abs(at(7.5) - (124 + 4 * 6.5 / 15))).toBeLessThan(0.6);
    expect(P).toBeGreaterThan(0);
  });
  it('the line drops a tick far off it', () => {
    const n = Array.from({ length: 48 }, (_, i) => i), t = n.map((i) => i * 20 + (i === 20 ? 19 : 0));
    expect(tickLine(n, t)).toBeCloseTo(20, 6);
  });
});

describe('R41-1 MIDI clock in the app: one input followed', () => {
  async function clocked() {
    vi.useFakeTimers({ toFake: ['performance'] });
    const { app, tick } = await freshApp();
    smallShow(app);
    const { MIDI_CLOCK, MIDI_CLOCK_DEV } = await import('./store/kept');
    MIDI_CLOCK.set(true);
    onTestFinished(() => { MIDI_CLOCK.set(false); MIDI_CLOCK_DEV.set(''); vi.useRealTimers(); });
    const toast = vi.spyOn((await import('./ui/ui.svelte')).ui, 'toast');
    return { app, tick, toast, MIDI_CLOCK_DEV };
  }
  // two senders at 128, 7 ms apart, for `beats`
  function two(app: any, tick: () => void, beats: number) {
    const P = 60000 / 128 / 24, t0 = performance.now();
    for (let i = 0; i < beats * 24; i++) {
      vi.advanceTimersByTime(P);
      const t = t0 + (i + 1) * P;
      app.clockIn(0xf8, t, undefined, 'DJM-900');
      app.clockIn(0xf8, t + 7, undefined, 'rekordbox');
      if (i % 3 === 0) tick();
    }
  }
  it('two senders: 128 (it read 256), the first followed, the other said', async () => {
    const { app, tick, toast } = await clocked();
    two(app, tick, 8);
    expect(app.midiBpm).toBe(128);
    expect(app.clockDev).toBe('DJM-900');
    expect(app.clockOthers).toEqual(['rekordbox']);
    expect(toast.mock.calls.some(([m]) => /Two MIDI clocks: following "DJM-900", leaving out "rekordbox"/.test(String(m)))).toBe(true);
  });
  it('one picked in the MIDI menu is the one followed', async () => {
    const { app, tick, MIDI_CLOCK_DEV } = await clocked();
    MIDI_CLOCK_DEV.set('rekordbox');
    two(app, tick, 8);
    expect(app.clockDev).toBe('rekordbox');
    expect(app.midiBpm).toBe(128);
  });
  it('the followed one goes quiet: another takes over after a second', async () => {
    const { app, tick } = await clocked();
    two(app, tick, 4);
    const P = 60000 / 128 / 24;
    vi.advanceTimersByTime(1200);
    for (let i = 0; i < 96; i++) { vi.advanceTimersByTime(P); app.clockIn(0xf8, performance.now(), undefined, 'rekordbox'); }
    tick();
    expect(app.clockDev).toBe('rekordbox');
    expect(app.midiBpm).toBe(128);
  });
});
