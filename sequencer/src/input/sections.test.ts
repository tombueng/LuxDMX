// Round 26 batch B: what the music does (a groove, a breakdown, a build, the drop) and where its 1
// is, heard from built tracks through the same kick finder and follower the page uses (the
// listener's own path: heard() with the worklet's messages). Measured: how many beats after a part
// starts it's said, and whether the 1 it guesses is the track's.
import { describe, expect, it } from 'vitest';
import { OnsetDetector } from './onsets';
import { MusicListener } from './audio';
import { SET_128, TRACKS, type TrackName } from './testTracks';
import { EnergyTracker, type BeatInfo } from './energy';
import { DownbeatGuess } from './downbeat';

const RATE = 16000;
// the track through the detector in 128-sample blocks, its messages to a listener; what it said, when
export function hear(name: TrackName, loops = 1) {
  const x = TRACKS[name]().x, len = x.length / RATE, d = new OnsetDetector(RATE);
  const sections: { s: string; t: number }[] = [], ones: { t: number; why: string; sure: number; phrase: boolean }[] = [], drops: number[] = [];
  let now = 0, lastSec = 'none', nextLv = 0;
  const l = new MusicListener(() => {}, () => {});
  const look = () => { const st = l.state.section; if (st !== lastSec) { lastSec = st; sections.push({ s: st, t: now }); } };
  l.onOne = (ago, g) => ones.push({ t: now - ago, why: g.why, sure: g.sure, phrase: g.phrase });
  l.onDrop = (ago) => drops.push(now - ago);
  for (let lp = 0; lp < loops; lp++) for (let i = 0; i < x.length; i += 128) {
    const t0 = lp * len + i / RATE;
    d.process(x.subarray(i, i + 128), t0);
    now = t0 + 128 / RATE;
    for (const o of d.take()) { l.heard({ k: 'on', t: o.t, s: o.strength }); look(); }
    if (t0 >= nextLv) { nextLv = t0 + 0.025; l.heard({ k: 'lv', t: t0, level: d.level, loud: d.loud }); look(); }
  }
  return { sections, ones, drops, len };
}

describe('R26-5 the energy of a built track (set-128)', () => {
  const S = SET_128, b = S.beat;
  const r = hear('set-128');
  const first = (s: string, after = 0) => r.sections.find((x) => x.s === s && x.t >= after - 0.01);
  it('the groove, then the breakdown within 4 beats of its start (the kick gone that long)', () => {
    expect(first('groove')!.t).toBeLessThan(S.groove);
    const bd = first('breakdown', S.breakdown)!;
    expect(bd.t - S.breakdown).toBeGreaterThan(3 * b);
    expect(bd.t - S.breakdown).toBeLessThan(5 * b);
    expect(r.sections.filter((x) => x.t > S.groove && x.t < S.breakdown).map((x) => x.s)).toEqual([]);   // the hats don't fool it
  });
  it('the build within 4 bars of the riser starting, the drop on the drop\'s first kick', () => {
    const bu = first('build', S.build)!;
    expect(bu.t - S.build).toBeLessThan(16 * b);
    expect(r.sections.some((x) => x.s === 'build' && x.t < S.build)).toBe(false);   // not in the plain breakdown
    expect(r.drops.length).toBe(1);
    expect(Math.abs(r.drops[0] - S.drop)).toBeLessThan(0.03);
    const dr = first('drop', S.drop)!;
    expect(dr.t - S.drop).toBeLessThan(0.1);           // said when the kick is heard, not a beat later
  });
  it('the 1 it guesses is the track\'s: from the breakdown and the drop (phrases from there)', () => {
    const onBar = (t: number) => { const k = (t - S.one) / b; return Math.abs(k - 4 * Math.round(k / 4)) < 0.1; };
    expect(r.ones.length).toBeGreaterThanOrEqual(2);
    for (const o of r.ones) expect(onBar(o.t)).toBe(true);
    const d = r.ones.find((o) => o.why === 'drop')!;
    expect(Math.abs(d.t - S.drop)).toBeLessThan(0.03);
    expect(d.phrase).toBe(true);
  });
});

describe('R26-4 the 1 from an accent (accent-124: a bass note on each 1, the 1 on the file\'s third beat)', () => {
  it('guessed within 16 bars, on the right beat', () => {
    const r = hear('accent-124', 2), b = 60 / 124;
    const acc = r.ones.filter((o) => o.why === 'accent');
    expect(acc.length).toBeGreaterThanOrEqual(1);
    for (const o of acc) { const k = (o.t - 2 * b) / b; expect(Math.abs(k - 4 * Math.round(k / 4))).toBeLessThan(0.1); }
    expect(acc[0].t).toBeLessThan(64 * b + 2);
  });
  it('steady kicks alone (kick-128) give no accent guess: all four alike', () => {
    expect(hear('kick-128', 2).ones.filter((o) => o.why === 'accent')).toEqual([]);
  });
});

describe('the energy tracker on its own', () => {
  const beat = (k: number, kick: boolean, loud = 0.1): BeatInfo => ({ k, t: k * 0.5, kick, strength: kick ? 3 : 0, onsets: kick ? 1 : 0, bass: kick ? 0.3 : 0.05, loud });
  it('a gap under 8 beats is no drop (a fill), one of 8 or more is', () => {
    const e = new EnergyTracker();
    for (let k = 0; k < 16; k++) e.beat(beat(k, true));
    for (let k = 16; k < 22; k++) e.beat(beat(k, false));
    expect(e.section).toBe('breakdown');
    expect(e.kick(22, 3)).toBe(false);
    expect(e.section).toBe('groove');
    for (let k = 22; k < 30; k++) e.beat(beat(k, true));
    for (let k = 30; k < 40; k++) e.beat(beat(k, false));
    expect(e.kick(40, 1)).toBe(false);            // a weak hit isn't the kick back
    expect(e.kick(40, 3)).toBe(true);
    expect(e.section).toBe('drop');
  });
  it('the drop is the groove again after 8 bars', () => {
    const e = new EnergyTracker();
    for (let k = 0; k < 16; k++) e.beat(beat(k, true));
    for (let k = 16; k < 28; k++) e.beat(beat(k, false));
    e.kick(28, 3);
    for (let k = 28; k < 60; k++) e.beat(beat(k, true));
    expect(e.section).toBe('drop');
    e.beat(beat(60, true));
    expect(e.section).toBe('groove');
  });
});

describe('the downbeat guess on its own', () => {
  it('a drop outvotes an older start; the guess moves only when the votes do', () => {
    const g = new DownbeatGuess();
    expect(g.clue(1, 'start')).toMatchObject({ k: 1, phrase: true });
    expect(g.clue(10, 'drop')).toMatchObject({ k: 10, why: 'drop' });     // 10 % 4 = 2 beats 1 % 4 = 1
    expect(g.phase).toBe(2);
    expect(g.clue(5, 'start')).toBeNull();                                  // 1.5 + 1.5 < 3
  });
});
