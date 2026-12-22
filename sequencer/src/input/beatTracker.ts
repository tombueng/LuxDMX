// The beat follower: onsets in (kicks, with their audio time), a beat grid out (tempo and where
// the beats fall). A phase-locked loop: once it has the grid, only an onset close to where the next
// beat should be moves it; an off-beat bass in a breakdown, a snare, a stray hit are left out and
// the grid runs on by itself. The tempo is a straight line through the last 16 beats heard, so one
// late kick moves it by a hair, not by a whole poll.
//
// Every onset used to put the beat on the nearest whole beat (engine.alignBeat), whatever it was:
// in a breakdown with only an off-beat bass the chases moved onto the off-beat (review 26).
//
// Pure (times in seconds, any clock): tested on its own and with synthesised tracks.

import { fitLine, foldBpm, sameTempo, type Point } from './tempo';
import type { Onset } from './onsets';

const KEEP = 16;               // beats in the tempo's fit
const WINDOW = 0.18;           // an onset this close to the grid (in beats) is a beat
const RAW = 6;                 // seconds of onsets kept to find (or find again) the tempo
const MIN_BPM = 70, MAX_BPM = 180;

interface Hit extends Point { e: number }
export interface Grid { period: number; anchor: number }

/** The tempo and the phase in a few seconds of onsets, or nothing if they don't agree. */
export function findGrid(onsets: readonly Onset[]): (Grid & { members: Onset[]; agree: number }) | null {
  if (onsets.length < 6 || onsets[onsets.length - 1].t - onsets[0].t < 2) return null;
  // 1. a first guess: the middle gap between neighbours, each gap folded into 70..180 BPM (a missed
  //    kick is a double gap, an off-beat half of one; both say the same tempo folded)
  const gaps: number[] = [];
  for (let i = 1; i < onsets.length; i++) { const g = onsets[i].t - onsets[i - 1].t; if (g > 0.15 && g < 2) gaps.push(60 / foldBpm(60 / g)); }
  if (gaps.length < 4) return null;
  const guess = [...gaps].sort((a, b) => a - b)[gaps.length >> 1];
  // 2. refined: the period within 4 % of it that the most pairs of onsets agree with (any number of beats apart)
  let best = guess, bestScore = -1;
  for (let f = -0.04; f <= 0.04 + 1e-9; f += 0.001) {
    const P = guess * (1 + f);
    let s = 0;
    for (let i = 0; i < onsets.length; i++) for (let j = i + 1; j < onsets.length; j++) {
      const d = (onsets[j].t - onsets[i].t) / P;
      if (d > 16) break;
      const m = Math.round(d);
      if (m >= 1) s += Math.max(0, 1 - Math.abs(d - m) / 0.06) * Math.min(onsets[i].strength, onsets[j].strength);
    }
    if (s > bestScore) { bestScore = s; best = P; }
  }
  // 3. the phase: where the strongest onsets sit on that grid (a kick louder than the off-beat bass)
  const ref = onsets[0].t, ph = onsets.map((o) => { const x = (o.t - ref) / best; return x - Math.floor(x); });
  const circ = (a: number, b: number) => { const d = Math.abs(a - b) % 1; return Math.min(d, 1 - d); };
  let phase = 0, top = -1;
  for (const p of ph) {
    let s = 0;
    ph.forEach((q, i) => { s += Math.max(0, 1 - circ(p, q) / 0.1) * Math.max(0.05, onsets[i].strength); });
    if (s > top) { top = s; phase = p; }
  }
  // 4. the onsets on it, a straight line through them
  const members = onsets.filter((_, i) => circ(ph[i], phase) < 0.12);
  if (members.length < 6 || members.length < 0.5 * onsets.length) return null;
  const pts = members.map((o) => ({ k: Math.round((o.t - ref) / best - phase), t: o.t }));
  const line = fitLine(pts);
  if (!line || line.rms > 0.04 || Math.abs(line.period / best - 1) > 0.03) return null;
  const bpm = 60 / line.period;
  if (bpm < MIN_BPM - 1 || bpm > MAX_BPM + 1) return null;
  const kLast = Math.max(...pts.map((p) => p.k));
  return { period: line.period, anchor: line.anchor + kLast * line.period, members, agree: members.length / onsets.length };
}

export class BeatTracker {
  /** seconds a beat (0: no tempo yet) */
  period = 0;
  /** the time of a beat on the grid */
  anchor = 0;
  /** how sure it is right now (0..1): beats heard lately, and how well they fit. Low in a breakdown, the grid held. */
  confidence = 0;
  private raw: Onset[] = [];
  private fit: Hit[] = [];
  // the next grid found may sit anywhere (the start, after silence): else only a new tempo is taken
  private free = true;
  // a tap set the tempo: the music doesn't take it back for a while (the DJ corrected it)
  private tapUntil = -Infinity;
  private lastHeard = -Infinity;

  get bpm() { return this.period ? 60 / this.period : 0; }
  get locked() { return this.period > 0; }

  /** where the beat is at time t: beats since the anchor (fractional) */
  beatAt(t: number) { return this.period ? (t - this.anchor) / this.period : 0; }

  /**
   * An onset at its audio time. Returns the time of the beat it was (on the grid, after the fit),
   * or null when it wasn't one (an off-beat, a stray hit, still listening).
   */
  onset(o: Onset): number | null {
    this.raw.push(o);
    while (this.raw.length && this.raw[0].t < o.t - RAW) this.raw.shift();
    if (this.period) {
      const x = (o.t - this.anchor) / this.period, k = Math.round(x), e = x - k;
      if (Math.abs(e) <= WINDOW) {
        this.fit.push({ k, t: o.t, e });
        this.refit();
        this.lastHeard = o.t;
        this.confidence = this.sure(o.t);
        if (this.fit.length >= 3) this.free = false;
        return this.anchor + Math.round((o.t - this.anchor) / this.period) * this.period;
      }
    }
    // not on the grid (or no grid yet): is there a grid in what was heard lately? Another tempo is
    // looked for in the last few seconds (a mix, a wrong tap), another phase only in what came since
    // the last beat on the grid (it has to last)
    const g = findGrid(this.raw);
    const s = this.period ? findGrid(this.raw.filter((r) => r.t > this.lastHeard)) : null;
    if (!g && !s) return null;
    const tempoNew = !!g && (!this.period || !sameTempo(60 / g.period, this.bpm, 0.02) && o.t > this.tapUntil);
    // The same tempo off the grid: a track cut in at another phase is followed after a few beats,
    // but half a beat off is an off-beat bass in a breakdown (the most common one there is): kept
    // as it is, unless the grid is free to go anywhere (the start, the music back after silence).
    // A DJ who cut in exactly half a beat off taps once.
    const off = s ? Math.abs(this.offset(s.anchor)) : 0;
    const phaseNew = !tempoNew && !!s && sameTempo(60 / s.period, this.bpm, 0.02, false) && off > WINDOW && (this.free || off < 0.38);
    if (!tempoNew && !phaseNew) return null;
    const grid = tempoNew ? g! : s!;
    if (!tempoNew && !phaseNew) return null;
    this.period = grid.period; this.anchor = grid.anchor;
    this.fit = grid.members.map((m) => { const x = (m.t - grid.anchor) / grid.period, k = Math.round(x); return { k, t: m.t, e: x - k }; });
    this.free = false;
    this.lastHeard = o.t;
    this.confidence = this.sure(o.t);
    const x = (o.t - this.anchor) / this.period;
    return Math.abs(x - Math.round(x)) <= WINDOW ? this.anchor + Math.round(x) * this.period : null;
  }

  // The grid through the beats heard: a straight line through the last 16. When the newest four sit
  // off the line through the ones before, all on one side: the same tempo moved (a step: a glitch in
  // the input, a record nudged on the deck) goes on from the new beats at the tempo it had; another
  // tempo (a ramp: the DJ pitching, a mix into a faster track) from the last six.
  private stepped = false;
  private refit() {
    const f = this.fit;
    while (f.length > KEEP) f.shift();
    // (more than 32 beats old: from before a breakdown at another pace)
    const old = f[f.length - 1].k - 32;
    while (f.length > 2 && f[0].k < old) f.shift();
    if (f.length >= 8) {
      // how many of the newest sit off the line through the ones before them, all on one side
      let m = 0, head: ReturnType<typeof fitLine> = null, r: number[] = [];
      for (let n = 1; n <= 4; n++) {
        const h = fitLine(f.slice(0, -n));
        if (!h) break;
        const rn = f.slice(-n).map((p) => (p.t - h.anchor - p.k * h.period) / h.period);
        if (rn.every((x) => Math.abs(x) > 0.012 && Math.sign(x) === Math.sign(rn[0]))) { m = n; head = h; r = rn; }
      }
      if (head && m === 4) {
        const tl = fitLine(f.slice(-4));
        // (a ramp's beats drift further off one by one; anything else is a step, or two)
        const ramp = tl && Math.abs(tl.period / head.period - 1) >= 0.004 && r.every((x, i) => i === 0 || Math.abs(x) > Math.abs(r[i - 1]));
        if (!ramp) { f.splice(0, f.length - 4); this.period = head.period; this.stepped = true; }
        else { f.splice(0, f.length - 6); this.stepped = false; }
      } else if (head) {
        // not sure yet which: the tempo as it was, the beat halfway onto the new ones
        const mean = r.reduce((s2, x) => s2 + x, 0) / m;
        this.period = head.period; this.anchor = head.anchor + mean * head.period * 0.5;
        const kLast = f[f.length - 1].k;
        this.anchor += kLast * this.period;
        for (const h of f) h.k -= kLast;
        return;
      }
    }
    if (f.length >= 8) this.stepped = false;
    const line = f.length >= (this.stepped ? 8 : 4) ? fitLine(f) : null;
    if (line && Math.abs(line.period / this.period - 1) < 0.08) { this.period = line.period; this.anchor = line.anchor; }
    else {
      // too few to say a tempo: the phase only (onto the mean of them, at the tempo it has)
      const P = this.period;
      this.anchor = f.reduce((s, h) => s + h.t - h.k * P, 0) / f.length;
    }
    // (the anchor on the newest beat, the indexes from there: the numbers stay small)
    const kLast = f[f.length - 1].k;
    this.anchor += kLast * this.period;
    for (const h of f) h.k -= kLast;
  }

  // how far (in beats, -0.5..0.5) a beat at t sits from this grid
  private offset(t: number) { const x = (t - this.anchor) / this.period; return x - Math.round(x); }

  private sure(now: number) {
    if (!this.period) return 0;
    const recent = this.fit.filter((h) => h.t > now - 8 * this.period);
    if (!recent.length) return 0;
    const rms = Math.sqrt(recent.reduce((s, h) => s + h.e * h.e, 0) / recent.length);
    return Math.min(1, recent.length / 6) * Math.max(0, 1 - rms / 0.08);
  }

  /** time goes on (no onset): confidence comes down when no beat was heard lately; the grid stays */
  tick(now: number) { if (this.period) this.confidence = this.sure(now); }
  /** the input went silent: the grid runs on, but whatever comes next may set it anew (another track) */
  silence() { this.raw = []; this.fit = []; this.free = true; this.confidence = 0; }
  /** heard nothing on the grid since */
  sinceHeard(now: number) { return now - this.lastHeard; }

  /**
   * A tap (the DJ correcting it): `beat` is the time of a beat, `period` the tapped tempo (none:
   * only the phase). The grid takes it at once; the kicks near it fine-tune it from there.
   */
  tapped(beat: number, period?: number) {
    if (period && period > 60 / 300 && period < 60 / 20) { this.period = period; this.tapUntil = beat + 16 * period; }
    if (!this.period) return;
    this.anchor = beat;
    this.fit = [];
    this.free = false;
    this.lastHeard = beat;
  }
  /** half or twice the tempo (an octave read wrong): the beat it's on stays */
  times(f: number) {
    if (!this.period || !(f > 0)) return;
    this.period /= f;
    this.fit = [];
  }
  reset() { this.period = 0; this.anchor = 0; this.confidence = 0; this.raw = []; this.fit = []; this.free = true; this.tapUntil = -Infinity; this.lastHeard = -Infinity; }
}
