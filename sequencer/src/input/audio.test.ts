import { describe, expect, it } from 'vitest';
import { OnsetDetector } from './onsets';
import { synthTrack, type Part } from './testTracks';

// a track through the detector in 128-sample blocks, as the AudioWorklet gets it
function onsets(parts: Part[], seconds: number, o: { gain?: number; noise?: number; kick?: number; sens?: OnsetDetector['sensitivity'] } = {}) {
  const rate = 16000, { x, kicks } = synthTrack(parts, seconds, rate, 0), n = synthTrack([], seconds, rate, o.noise ?? 0.01).x;
  for (let i = 0; i < x.length; i++) x[i] = (x[i] * (o.kick ?? 1) + n[i]) * (o.gain ?? 1);
  const d = new OnsetDetector(rate);
  d.sensitivity = o.sens ?? 'normal';
  const found: number[] = [];
  for (let i = 0; i < x.length; i += 128) { d.process(x.subarray(i, i + 128), i / rate); found.push(...d.take().map((n) => n.t)); }
  return { found, kicks, d };
}

describe('the kick finder', () => {
  it('finds every kick of a steady 120, timed inside the buffer (not at a 25 ms poll)', () => {
    const { found, kicks } = onsets([{ from: 0, to: 10, bpm: 120, kick: true }], 10);
    const late = kicks.filter((k) => k > 1.75);
    const hits = late.map((k) => found.find((f) => Math.abs(f - k) < 0.05));
    expect(hits.every((h) => h !== undefined)).toBe(true);
    const err = hits.map((h, i) => h! - late[i]), mean = err.reduce((a, b) => a + b, 0) / err.length;
    const sd = Math.sqrt(err.reduce((a, b) => a + (b - mean) ** 2, 0) / err.length);
    expect(mean).toBeGreaterThanOrEqual(0); expect(mean).toBeLessThan(0.01);       // a few ms after the kick starts...
    expect(sd).toBeLessThan(0.0005);                                               // ...always the same few (sample accurate)
    expect(found.filter((f) => f > 1.75).length).toBe(late.length);               // and nothing else
  });
  it('noise alone gives next to no onsets (and no tempo, beatTracker.test.ts)', () => {
    expect(onsets([], 8, { noise: 0.02 }).found.length).toBeLessThan(3);
  });
  it('the bass level and the broadband loudness are said', () => {
    const { d } = onsets([{ from: 0, to: 4, bpm: 120, kick: true }], 4.02);
    expect(d.loud).toBeGreaterThan(0.001);
    const quiet = onsets([], 2, { noise: 0 }).d;
    expect(quiet.loud).toBe(0); expect(quiet.level).toBe(0);
  });
});

describe('how easily a beat is heard', () => {
  const kicks = (o: Parameters<typeof onsets>[2]) => onsets([{ from: 0, to: 10, bpm: 120, kick: true }], 10, o).found.filter((t) => t > 1.5).length;
  it("high hears a quiet input (a laptop mic across the room), normal doesn't", () => {
    expect(kicks({ gain: 0.002, noise: 0.01 })).toBe(0);
    expect(kicks({ gain: 0.002, noise: 0.01, sens: 'high' })).toBe(17);
    expect(onsets([], 10, { gain: 0.002, sens: 'high' }).found.length).toBeLessThan(3);   // its noise alone isn't a beat
  });
  it('low hears only a kick well over the rest', () => {
    // a soft kick over a rumble: normal hears more in it than low
    const soft = { kick: 0.1, noise: 0.4 };
    expect(kicks(soft)).toBeGreaterThan(kicks({ ...soft, sens: 'low' }));
    expect(kicks({ sens: 'low' })).toBe(17);                                       // a real kick still
  });
});
