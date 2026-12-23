// The beat follower end to end without a browser: a synthesised track through the kick finder (in
// 128-sample blocks, as the AudioWorklet gets it), the tracker, and the engine's beat clock moved
// the way app.svelte.ts does (alignBeat with the beat's age, the tempo to a tenth). Measured: the
// tempo it reads, and where the engine's beat is at every real kick (and every kick a breakdown
// leaves out). Review 26 measured 124 read as 125.00, 174 as 170.45, and half a beat off in a
// breakdown.
import { describe, expect, it } from 'vitest';
import { OnsetDetector } from './onsets';
import { BeatTracker, findGrid } from './beatTracker';
import { synthTrack, TRACKS, type TrackName } from './testTracks';
import { Engine } from '../engine/engine';
import { emptyShow } from '../model/format';

const RATE = 16000;
function follow(x: Float32Array, o: { loops?: number; frame?: (t: number, tr: BeatTracker) => void; busy?: (t: number) => number } = {}) {
  const len = x.length / RATE, d = new OnsetDetector(RATE), tr = new BeatTracker();
  let t = 0;
  const e = new Engine(() => emptyShow(), () => t);
  const samples: { t: number; beats: number; bpm: number; conf: number }[] = [];
  const queue: { at: number }[] = [];
  let nextFrame = 0;
  for (let l = 0; l < (o.loops ?? 1); l++) for (let i = 0; i < x.length; i += 128) {
    const t0 = l * len + i / RATE;
    d.process(x.subarray(i, i + 128), t0);
    for (const on of d.take()) { const b = tr.onset(on); if (b !== null) queue.push({ at: b }); }
    t = t0 + 128 / RATE;
    // the page's frame every 25 ms (or later, when it's busy): the beats heard since, the tempo, a tick
    if (t >= nextFrame) {
      for (const q of queue.splice(0)) e.alignBeat(t - q.at);
      tr.tick(t);
      e.bpm = tr.bpm ? Math.round(tr.bpm * 10) / 10 : 120;
      e.tick();
      o.frame?.(t, tr);
      samples.push({ t, beats: e.beatCount, bpm: tr.bpm, conf: tr.confidence });
      nextFrame = t + 0.025 + (o.busy?.(t) ?? 0);
    }
  }
  // the engine's beat at time tk, and how far from a whole beat (in beats)
  const at = (tk: number) => { const i = samples.findIndex((s) => s.t >= tk); if (i <= 0) return NaN; const a = samples[i - 1], b = samples[i]; return a.beats + (b.beats - a.beats) * (tk - a.t) / (b.t - a.t); };
  const err = (tk: number) => { const b = at(tk); return b - Math.round(b); };
  return { tr, e, samples, err, len };
}
const track = (n: TrackName) => TRACKS[n]();
const worst = (a: number[]) => Math.max(...a.map(Math.abs));
const bpmAt = (r: ReturnType<typeof follow>, t: number) => r.samples.find((s) => s.t >= t)!.bpm;

describe('the tempo read from the music', () => {
  for (const bpm of [98, 124, 128, 174]) it(`${bpm} BPM reads ${bpm}, to a hundredth`, () => {
    const r = follow(track(`kick-${bpm}` as TrackName).x, { loops: 2 });
    const after = r.samples.filter((s) => s.t > 6).map((s) => s.bpm);
    expect(worst(after.map((b) => b - bpm))).toBeLessThan(0.05);
    expect(r.samples.find((s) => s.bpm > 0)!.t).toBeLessThan(5);         // found within a few seconds
  });
  it('noise alone gives no tempo', () => {
    const r = follow(synthTrack([], 10, RATE, 0.02).x);
    expect(r.tr.bpm).toBe(0);
  });
  it('a mix from 124 into 128 is followed within a few seconds, on the beat', () => {
    const { x, kicks } = track('mix-124-128'), change = 40 * 60 / 124;
    const r = follow(x);
    expect(Math.abs(bpmAt(r, change - 1) - 124)).toBeLessThan(0.05);
    expect(Math.abs(bpmAt(r, change + 4) - 128)).toBeLessThan(0.1);
    expect(worst(kicks.filter((k) => k > change + 6).map(r.err))).toBeLessThan(0.05);
  });
});

describe('the beat through a breakdown (R26-1)', () => {
  it('only an off-beat bass for 16 beats: the beat stays where the kicks were', () => {
    const { x, kicks } = track('breakdown-124'), b = 60 / 124;
    const r = follow(x, { loops: 2 });
    const len = r.len, grid: number[] = [];
    for (let i = 0; i < 128; i++) grid.push(i * b + (i >= 64 ? len - 64 * b : 0));
    const locked = kicks.filter((k) => k > 6).map(r.err);
    const inBreakdown = grid.filter((g) => (g % len) >= 33 * b && (g % len) < 48 * b).map(r.err);
    const afterIt = grid.filter((g) => (g % len) >= 48 * b && (g % len) < 52 * b).map(r.err);
    console.log(`breakdown phase error (beats): with kicks ${worst(locked).toFixed(3)}, in the breakdown ${worst(inBreakdown).toFixed(3)}, kick back ${worst(afterIt).toFixed(3)}`);
    expect(worst(locked)).toBeLessThan(0.05);
    expect(worst(inBreakdown)).toBeLessThan(0.05);         // was 0.5: the chases on the off-beat
    expect(worst(afterIt)).toBeLessThan(0.05);
    expect(Math.min(...r.samples.filter((s) => s.t > 6).map((s) => s.bpm))).toBeGreaterThan(123.9);   // the tempo held
  });
  it('100 BPM house with kick and off-beat bass together: the beat stays on the kick', () => {
    const { x, kicks } = synthTrack([{ from: 0, to: 30, bpm: 100, kick: true, offBass: 0.6 }], 30, RATE);
    const r = follow(x);
    expect(Math.abs(r.tr.bpm - 100)).toBeLessThan(0.05);
    expect(worst(kicks.filter((k) => k > 8).map(r.err))).toBeLessThan(0.05);         // was -0.2..+0.3
  });
});

describe('glitches in the input', () => {
  it('the beat 10 ms later from one kick on (a dropped chunk, a nudged record): followed, the tempo does not move', () => {
    const b = 60 / 128, a = 24 * b;
    const { x, kicks } = synthTrack([{ from: 0, to: a, bpm: 128, kick: true }, { from: a + 0.01, to: a + 16, bpm: 128, kick: true }], a + 16, RATE);
    const r = follow(x);
    expect(worst(r.samples.filter((s) => s.t > 6).map((s) => s.bpm - 128))).toBeLessThan(0.03);
    expect(worst(kicks.filter((k) => k > a + 3).map(r.err))).toBeLessThan(0.02);
  });
  // (a starved audio thread: Chromium's fake microphone at nice 19 next to a busy machine read 122.6
  // for 124 with a straight line through the beats)
  it('up to 150 ms dropped or put in every 4 to 12 s for 90 s: the tempo stays within 0.06', () => {
    for (const s0 of [1, 2, 3, 4]) {
      let i0 = s0 * 7919;
      const rnd = () => { const v = Math.sin(++i0 * 12.9898) * 43758.5453; return v - Math.floor(v); };
      const base = track('kick-124').x, parts: Float32Array[] = [];
      let pos = 0, total = 0;
      while (total < RATE * 90) {
        const run = Math.floor(RATE * (4 + rnd() * 8)), seg = new Float32Array(run);
        for (let i = 0; i < run; i++) seg[i] = base[(pos + i) % base.length];
        pos += run; total += run; parts.push(seg);
        const g = Math.floor((rnd() * 2 - 1) * RATE * 0.15);
        if (g > 0) { parts.push(new Float32Array(g)); total += g; } else pos -= g;
      }
      const x = new Float32Array(total);
      let o = 0; for (const p of parts) { x.set(p, o); o += p.length; }
      const r = follow(x);
      expect(worst(r.samples.filter((s) => s.t > 8).map((s) => s.bpm - 124))).toBeLessThan(0.06);
    }
  });
});

describe('a busy page (R26-3)', () => {
  it('frames 100-300 ms late: the tempo and the beat do not wander (the onsets carry their own time)', () => {
    const { x, kicks } = track('kick-128');
    let seed = 5;
    const r = follow(x, { loops: 3, busy: () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 0.3 });
    const after = r.samples.filter((s) => s.t > 8).map((s) => s.bpm);
    expect(worst(after.map((b) => b - 128))).toBeLessThan(0.05);
    const len = r.len;
    const all = [0, 1, 2].flatMap((l) => kicks.map((k) => k + l * len)).filter((k) => k > 10 && k < 3 * len - 1);
    expect(worst(all.map(r.err))).toBeLessThan(0.06);
  });
});

describe('silence and a new track', () => {
  it('the tempo and the beat are held through silence; what comes after may sit anywhere', () => {
    const b = 60 / 128, a = 24 * b;
    // 128 kicks, 4 s of nothing, then 128 again a third of a beat later (the next track)
    const { x, kicks } = synthTrack([{ from: 0, to: a, bpm: 128, kick: true }, { from: a + 4 + b / 3, to: a + 20, bpm: 128, kick: true }], a + 20, RATE, 0.0002);
    const silences: number[] = [];
    const r = follow(x, { frame: (t, tr) => { if (t > a + 3 && t < a + 3.1 && !silences.length) { tr.silence(); silences.push(t); } } });
    expect(Math.abs(bpmAt(r, a + 3.5) - 128)).toBeLessThan(0.05);     // held
    expect(worst(kicks.filter((k) => k > a + 10).map(r.err))).toBeLessThan(0.05);    // and on the new track's beat
  });
  it('a track cut in at another phase (no silence) is followed after a few beats; exactly half a beat off is kept (an off-beat)', () => {
    const b = 60 / 128, a = 24 * b;
    for (const [shift, follows] of [[0.3, true], [0.5, false]] as const) {
      const { x, kicks } = synthTrack([{ from: 0, to: a, bpm: 128, kick: true }, { from: a + shift * b, to: a + 16, bpm: 128, kick: true }], a + 16, RATE);
      const r = follow(x);
      const e = worst(kicks.filter((k) => k > a + 8).map(r.err));
      if (follows) expect(e).toBeLessThan(0.05); else expect(e).toBeGreaterThan(0.45);
    }
  });
});

describe('the DJ corrects it', () => {
  it('four taps set the tempo and the beat at once; the kicks near it fine-tune it, the music does not take it back for a while', () => {
    const tr = new BeatTracker();
    const kick = (t: number) => tr.onset({ t, strength: 3 });
    for (let i = 0; i < 20; i++) kick(i * 0.5);                        // 120
    expect(tr.bpm).toBeCloseTo(120, 2);
    tr.tapped(10.1, 0.49);                                              // the DJ taps 122.4 a little late
    expect(tr.bpm).toBeCloseTo(60 / 0.49, 2);
    expect(tr.beatAt(10.1) % 1).toBeCloseTo(0, 5);
    for (let i = 0; i < 8; i++) kick(10.6 + i * 0.49);                  // the track really is at 122.4: kept, fine-tuned
    expect(tr.bpm).toBeCloseTo(60 / 0.49, 1);
    expect(Math.abs(tr.beatAt(10.6 + 7 * 0.49) - Math.round(tr.beatAt(10.6 + 7 * 0.49)))).toBeLessThan(0.01);
  });
  it('half or twice: the music does not put it back to the other octave', () => {
    const tr = new BeatTracker();
    for (let i = 0; i < 20; i++) tr.onset({ t: i * 60 / 174, strength: 3 });
    expect(tr.bpm).toBeCloseTo(174, 1);
    tr.times(0.5);
    for (let i = 20; i < 60; i++) tr.onset({ t: i * 60 / 174, strength: 3 });
    expect(tr.bpm).toBeCloseTo(87, 1);
  });
  it('no grid from too few onsets; onsets at random are never heard as a sure beat', () => {
    expect(findGrid([0, 0.5, 1, 1.5].map((t) => ({ t, strength: 1 })))).toBeNull();
    let i0 = 0, t = 0;
    const rnd = () => { const v = Math.sin(++i0 * 12.9898) * 43758.5453; return v - Math.floor(v); };
    const tr = new BeatTracker(), conf: number[] = [];
    while (t < 120) { t += 0.2 + rnd() * 0.7; tr.onset({ t, strength: 1 + rnd() }); tr.tick(t); conf.push(tr.confidence); }
    expect(conf.reduce((a, b) => a + b, 0) / conf.length).toBeLessThan(0.2);
  });
});

describe('measured, for the record', () => {
  it('the steady tracks and the breakdown (printed)', () => {
    const rows = (['kick-98', 'kick-124', 'kick-128', 'kick-174'] as TrackName[]).map((n) => {
      const want = Number(n.split('-')[1]), r = follow(track(n).x, { loops: 2 });
      const after = r.samples.filter((s) => s.t > 6).map((s) => s.bpm - want);
      return `${n}: worst tempo error ${worst(after).toFixed(3)} BPM`;
    });
    console.log(rows.join('\n'));
    expect(rows.length).toBe(4);
  });
});

