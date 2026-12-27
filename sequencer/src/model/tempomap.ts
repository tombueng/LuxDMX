// A song's tempo over time (R33-7): from its first downbeat (`offset`) at its `bpm`, and from each
// part with a tempo of its own (`sections[].bpm`) at that one. A ballet piece slows down for the
// adagio, a medley changes at each song: the grid, Snap, fades in counts, Next part's beat and the
// effects' beat follow each part's tempo. Plain functions of the song, so the same song time always
// gives the same beat (the determinism rule): the player, the engine, the ruler and the tests agree.
//
// The beats are counted on from one part to the next: a part's start is a beat (the nearest whole
// beat of the tempo before it), so the bar numbers go on across a change and a part that starts on a
// bar line keeps the bars on the bar lines.
import { curvePhase, MIN_SPEED, type Timeline, type TimelineItem } from './timeline';

type Song = Pick<Timeline, 'bpm' | 'offset' | 'sections'>;
export const saneBpm = (b: unknown): b is number => typeof b === 'number' && Number.isFinite(b) && b >= 20 && b <= 300;

export interface TempoPart { at: number; beat: number; bpm: number }
// (the last song worked out, kept: the ruler and the tick ask many times a frame)
let lastFor: unknown, lastKey = '', last: TempoPart[] = [];
// The tempo's parts in time order: the first from the first downbeat; none when the song has no
// tempo (no steady beat was found, R33-7: it goes by seconds)
export function tempoParts(tl: Song | undefined): TempoPart[] {
  if (!tl || !saneBpm(tl.bpm)) return [];
  const off = Number.isFinite(tl.offset) ? tl.offset! : 0;
  const key = `${tl.bpm}|${off}|${(tl.sections ?? []).map((s) => (saneBpm(s.bpm) ? `${s.at}:${s.bpm}` : '')).join(',')}`;
  if (tl === lastFor && key === lastKey) return last;
  const out: TempoPart[] = [{ at: off, beat: 0, bpm: tl.bpm }];
  // (a part at or before the first downbeat has the song's own tempo: the BPM field is that one)
  for (const s of tl.sections ?? []) {
    const p = out[out.length - 1];
    if (!saneBpm(s.bpm) || !Number.isFinite(s.at) || s.at <= p.at + 1e-6) continue;
    const beat = Math.max(p.beat + 1, Math.round(p.beat + ((s.at - p.at) * p.bpm) / 60));
    out.push({ at: s.at, beat, bpm: s.bpm });
  }
  lastFor = tl; lastKey = key; last = out;
  return out;
}
const partAtTime = (ps: TempoPart[], t: number) => { let k = 0; for (let i = 1; i < ps.length; i++) if (ps[i].at <= t + 1e-9) k = i; else break; return ps[k]; };
const partAtBeat = (ps: TempoPart[], b: number) => { let k = 0; for (let i = 1; i < ps.length; i++) if (ps[i].beat <= b + 1e-9) k = i; else break; return ps[k]; };
// the beat at t from a song's tempo parts (plain data, so it goes to the output thread as it is)
export function beatInParts(ps: readonly TempoPart[], t: number): number | undefined {
  if (!ps.length) return undefined;
  const p = partAtTime(ps as TempoPart[], t);
  return p.beat + ((t - p.at) * p.bpm) / 60;
}
// the song's tempo at t (undefined: it has none)
export function bpmAt(tl: Song | undefined, t: number): number | undefined {
  const ps = tempoParts(tl);
  return ps.length ? partAtTime(ps, t).bpm : undefined;
}
// beats from the first downbeat at t (below 0 before it); undefined without a tempo
export function beatAt(tl: Song | undefined, t: number): number | undefined {
  const ps = tempoParts(tl);
  if (!ps.length) return undefined;
  const p = partAtTime(ps, t);
  return p.beat + ((t - p.at) * p.bpm) / 60;
}
// when beat b comes (seconds on the song's clock); undefined without a tempo
export function timeOfBeat(tl: Song | undefined, b: number): number | undefined {
  const ps = tempoParts(tl);
  if (!ps.length) return undefined;
  const p = partAtBeat(ps, b);
  return p.at + ((b - p.beat) * 60) / p.bpm;
}
// a beat's length at t in seconds (0: no tempo)
export const beatLenAt = (tl: Song | undefined, t: number) => { const b = bpmAt(tl, t); return b ? 60 / b : 0; };
// The song's next beat after t; no tempo: t itself
export function nextBeat(tl: Song | undefined, t: number): number {
  const b = beatAt(tl, t);
  return b === undefined ? t : timeOfBeat(tl, Math.floor(b + 1e-6) + 1)!;
}
// The song's next bar line after t (`per` beats a bar, counted from the first downbeat: beat 0 is
// bar 1's one, across tempo changes too); no tempo: t itself. Next part waits for it (R40-6).
export function nextBar(tl: Song | undefined, t: number, per = 4): number {
  const b = beatAt(tl, t);
  return b === undefined ? t : timeOfBeat(tl, (Math.floor(b / per + 1e-6) + 1) * per)!;
}
// Snap t to the song's grid, `div` beats a step (1 a beat, 4 a bar); never below `min`. A song
// without a tempo snaps by time, to a tenth of a second.
export function snapSong(tl: Song | undefined, t: number, div = 1, min = 0): number {
  const b = beatAt(tl, t);
  if (b === undefined) return Math.max(min, Math.round(t * 10) / 10);
  return Math.max(min, timeOfBeat(tl, Math.round(b / div) * div)!);
}
// The beat `n` steps (of `div` beats) from t, on the grid: the arrows move a cue a beat or a bar
// whatever tempo the part it's in has. From the nearest beat, never the nearest bar: Shift on a cue
// on beat 2 goes to beat 2 of the next bar, not back to a bar line first.
export function stepBeats(tl: Song | undefined, t: number, n: number, div = 1): number {
  const b = beatAt(tl, t);
  if (b === undefined) return t + n * 0.5;
  return timeOfBeat(tl, Math.round(b) + n * div)!;
}

// A cue on a song that fades in counts (`fadeBeats`, "over 8 counts", R33-8): its seconds at the
// tempo where it's placed. The action as the engine gets it (seconds); the same objects when there's
// nothing to work out.
export function fadeOfItem(tl: Song | undefined, i: TimelineItem): number | undefined {
  const a = i.do;
  if (a.do !== 'goto') return undefined;
  if (a.fadeBeats !== undefined && a.fadeBeats >= 0) { const bpm = bpmAt(tl, i.at); if (bpm) return (a.fadeBeats * 60) / bpm; }
  return a.fade;
}
export function playedAction(tl: Song | undefined, i: TimelineItem): TimelineItem['do'] {
  const a = i.do;
  if (a.do !== 'goto' || a.fadeBeats === undefined) return a;
  const { fadeBeats: _b, ...rest } = a;
  const f = fadeOfItem(tl, i);
  return f === undefined ? rest : { ...rest, fade: f };
}
export function playedItems(tl: (Song & { items: TimelineItem[] }) | undefined): TimelineItem[] {
  const its = tl?.items ?? [];
  if (!its.some((i) => i.do.do === 'goto' && i.do.fadeBeats !== undefined)) return its;
  return its.map((i) => (i.do.do === 'goto' && i.do.fadeBeats !== undefined ? { ...i, do: playedAction(tl, i) } : i));
}

// The beat a tempo effect counts from, for one that came on at beat count `b`: the whole beat it came
// on in, or the next one when it came on just before it (a GO aimed at the beat lands a few ms early:
// it waits for that beat instead of starting a step on). Every engine works it out from the same
// moment, so the page, the wire, a jump and a render agree (R39-1).
export const EARLY_BEAT = 0.1;
export const beatAnchor = (b: number) => Math.floor(b + EARLY_BEAT);

// How far each effect bar with a Speed curve has got at `t` (R39-2): its rounds so far at speed 1,
// summed over the curve from the bar's start, in seconds (`s`) and in beats (`b`, through the song's
// tempo parts; a song without a tempo at `bpm`). A tempo effect counts from the whole beat its bar
// came on in, as every effect does (beatAnchor). Worked out from `t` alone, so a moment of the bar is
// the same frame played through, jumped to or rendered. On for a moment past the bar's end (the
// effect's fade out), at the curve's last speed.
export const PHASE_TAIL = 0.5;
export function phasesAt(tl: (Song & { items: readonly TimelineItem[] }) | undefined, t: number, bpm = 120): Record<string, { s: number; b: number }> {
  const out: Record<string, { s: number; b: number }> = {};
  if (!tl) return out;
  const ps = tempoParts(tl), off = Number.isFinite(tl.offset) ? tl.offset! : 0;
  const parts = ps.length ? ps : [{ at: off, beat: 0, bpm }];
  const beatOf = (x: number) => { const p = partAtTime(parts, x); return p.beat + ((x - p.at) * p.bpm) / 60; };
  for (const i of tl.items) {
    const c = i.curves?.find((k) => k.knob === 'speed');
    if (!c || i.do.do !== 'effect' || !i.do.on || !i.len || i.len <= 0 || t < i.at || t >= i.at + i.len + PHASE_TAIL) continue;
    const end = Math.min(t, i.at + i.len), f = (end - i.at) / i.len, past = Math.max(0, t - (i.at + i.len));
    const last = Math.max(MIN_SPEED, c.pts[c.pts.length - 1][1]), first = Math.max(MIN_SPEED, c.pts[0][1]);
    const s = i.len * curvePhase(c, 0, f) + past / last;
    // (beats: piece by piece between the tempo changes inside the bar)
    const b0 = beatOf(i.at);
    let b = (b0 - beatAnchor(b0)) / first, from = i.at;
    for (let k = 0; k <= parts.length; k++) {
      const to = Math.min(end, k < parts.length ? parts[k].at : Infinity);
      if (to > from) {
        const bp = partAtTime(parts, from).bpm;
        b += i.len * curvePhase(c, (from - i.at) / i.len, (to - i.at) / i.len) * bp / 60;
        from = to;
      }
      if (from >= end) break;
    }
    if (past > 0) b += past * partAtTime(parts, i.at + i.len).bpm / 60 / last;
    out[i.do.effect] = { s, b };
  }
  return out;
}
