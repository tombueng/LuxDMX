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
  it('Start makes the next tick beat one, then every 24th; no Start: every 24th from the first tick of the run (R35-3)', () => {
    const c = new MidiClock(); c.start();
    expect(feed(c, 120, 73).beats).toEqual([0, 24, 48, 72]);
    expect(feed(new MidiClock(), 120, 73).beats).toEqual([0, 24, 48, 72]);
  });
  it('no Start: a press puts the beat on the tick nearest it (The 1: and numbers the beats from it); a Start can\'t be moved (R35-3)', () => {
    const g = 500 / 24, c = new MidiClock();
    const run = (from: number, n: number) => { const out: { i: number; n?: number }[] = []; for (let i = from; i < from + n; i++) { const r = c.tick(i * g); if (r.beat) out.push({ i, ...(r.n !== undefined ? { n: r.n } : {}) }); } return out; };
    run(0, 30);
    expect(c.phase(37.4 * g, false)).toBeCloseTo(37 * g, 6);       // a tap a bit after tick 37 (in the future: counted on)
    expect(run(30, 50).map((x) => x.i)).toEqual([37, 61]);
    expect(c.phase(70.6 * g, true)).toBeCloseTo(71 * g, 6);        // The 1 near tick 71
    expect(run(80, 60)).toEqual([{ i: 95, n: 1 }, { i: 119, n: 2 }]);
    c.phase(126 * g, false);                                       // a tap after it: the beat moves, the 1's bars stay
    expect(run(140, 30)).toEqual([{ i: 150, n: 3 }]);
    c.start();
    expect(c.phase(171 * g, true)).toBeUndefined();
  });
  it('a pause starts over; a quiet clock is said', () => {
    const c = new MidiClock(); feed(c, 120, 30);
    expect(c.tick(10000).bpm).toBeUndefined();
    expect(c.quiet(12000)).toBe(true);
  });
  it('which beat of the song: Start is beat 0, Stop keeps the place, Continue goes on, Song Position moves it (review 26)', () => {
    const c = new MidiClock(), g = 500 / 24;
    let t = 0;
    const run = (n: number) => { const ns: number[] = []; for (let i = 0; i < n; i++) { const r = c.tick(t); t += g; if (r.n !== undefined) ns.push(r.n); } return ns; };
    c.start();
    expect(run(24 * 3)).toEqual([0, 1, 2]);
    c.stop();
    expect(run(24), 'stopped: no beats').toEqual([]);
    c.continue();
    expect(run(24 * 2)).toEqual([3, 4]);
    c.stop(); c.position(68); c.continue();          // bar 5, beat 2: 17 beats in
    expect(run(24 * 2 + 1)).toEqual([17, 18, 19]);
    c.stop(); c.position(2); c.continue();           // an eighth in: the next beat is the song's second
    expect(run(24)).toEqual([1]);
  });
});
