import { describe, expect, it } from 'vitest';
import { MidiClock } from './midiClock';

const feed = (c: MidiClock, bpm: number, n: number, t0 = 0, jitter = 0) => { let r: ReturnType<MidiClock['tick']> = { beat: false }; const g = 60000 / bpm / 24; const beats: number[] = [];
  for (let i = 0; i < n; i++) { r = c.tick(t0 + i * g + (i % 2 ? jitter : -jitter)); if (r.beat) beats.push(i); } return { r, beats }; };
describe('MIDI clock', () => {
  it('24 ticks a beat: 128 BPM read, steady through jitter', () => {
    expect(feed(new MidiClock(), 128, 48).r.bpm).toBe(128);
    expect(feed(new MidiClock(), 96, 48, 0, 1.5).r.bpm).toBeCloseTo(96, 0);
  });
  it('one late tick does not pull it', () => {
    const c = new MidiClock(); feed(c, 120, 30);
    const r = c.tick(30 * (60000 / 120 / 24) + 80);
    expect(r.bpm).toBe(120);
  });
  it('Start makes the next tick beat one, then every 24th; no Start, no beats', () => {
    const c = new MidiClock(); c.start();
    expect(feed(c, 120, 73).beats).toEqual([0, 24, 48, 72]);
    expect(feed(new MidiClock(), 120, 73).beats).toEqual([]);
  });
  it('a pause starts over; a quiet clock is said', () => {
    const c = new MidiClock(); feed(c, 120, 30);
    expect(c.tick(10000).bpm).toBeUndefined();
    expect(c.quiet(12000)).toBe(true);
  });
});
