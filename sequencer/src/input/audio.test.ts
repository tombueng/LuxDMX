import { describe, expect, it } from 'vitest';
import { BeatDetector } from './audio';

// Bass energy every 20 ms: quiet noise, a kick (decaying over 60 ms) every `period` seconds.
function feed(d: BeatDetector, bpm: number, seconds: number, noise = 0.0008, seed = 1) {
  let r = seed;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const period = 60 / bpm;
  let beats = 0;
  for (let t = 0; t < seconds; t += 0.02) {
    const since = t % period;
    const kick = since < 0.06 ? 0.04 * Math.exp(-since / 0.03) : 0;
    if (d.push(t, noise * (0.5 + rnd()) + kick)) beats++;
  }
  return beats;
}

describe('beat detection', () => {
  it('finds 120 BPM in a steady kick', () => {
    const d = new BeatDetector();
    const n = feed(d, 120, 10);
    expect(n).toBeGreaterThan(17); expect(n).toBeLessThan(22);
    expect(d.bpm).toBeGreaterThan(117); expect(d.bpm).toBeLessThan(123);
    expect(d.confidence).toBeGreaterThan(0.8);
  });
  it('128 and 95 BPM too', () => {
    for (const bpm of [128, 95]) {
      const d = new BeatDetector();
      feed(d, bpm, 12);
      expect(Math.abs(d.bpm - bpm)).toBeLessThan(4);
    }
  });
  it('noise alone gives no tempo', () => {
    const d = new BeatDetector();
    let r = 7;
    for (let t = 0; t < 8; t += 0.02) d.push(t, 0.001 * (0.9 + 0.2 * ((r = (r * 16807) % 2147483647) / 2147483647)));
    expect(d.bpm).toBe(0);
  });
});

describe('how easily a beat is heard', () => {
  const run = (s: BeatDetector['sensitivity'], scale: number, k: number, noise = 0.0008) => {
    const d = new BeatDetector(); d.sensitivity = s;
    let r = 7, beats = 0;
    const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    for (let t = 0; t < 10; t += 0.02) { const since = t % 0.5; if (d.push(t, scale * (noise * (0.5 + rnd()) + (since < 0.06 ? k * Math.exp(-since / 0.03) : 0)))) beats++; }
    return beats;
  };
  it('high hears a quiet input (a laptop mic across the room) normal doesn\'t', () => {
    expect(run('normal', 0.0001, 0.04)).toBe(0);
    const h = run('high', 0.0001, 0.04);
    expect(h).toBeGreaterThan(17); expect(h).toBeLessThan(22);
    expect(run('high', 0.0001, 0)).toBeLessThan(6);              // its noise alone isn't a beat
  });
  it('low hears only a kick well over the rest', () => {
    expect(run('normal', 1, 0.0012)).toBeGreaterThan(run('low', 1, 0.0012));
    const l = run('low', 1, 0.04);
    expect(l).toBeGreaterThan(17); expect(l).toBeLessThan(22);   // a real kick still
  });
});
