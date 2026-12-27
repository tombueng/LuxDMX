// Where a timecode is in the set (R40-4): a song and a time in it. Plain functions of the songs, so
// the same timecode is always the same place (the determinism rule) and the tests can check it.
//
// The model: the set starts at its own timecode (`setlist.tc`, unset 00:00:00:00) with its first
// song; each song after it starts right where the one before ends (its whole length, from the file's
// start). A song with a timecode of its own (`timeline.tc`) starts there instead, and the songs after
// it follow on from it. A song set as not tonight takes no room, unless it has its own timecode (the
// rig asked for it). Between two songs (a gap left in the rig's timeline) and after the last one the
// place is outside the set.
import type { Timeline } from '../model/timeline';
import { parseTc, type TcRate } from '../input/mtc';

// where each song starts, in seconds of timecode (NaN: not tonight, no room)
export function tcStarts(songs: readonly Timeline[], setTc: string | undefined, rate: TcRate): number[] {
  let at = parseTc(setTc, rate) ?? 0;
  return songs.map((tl) => {
    const own = parseTc(tl.tc, rate);
    if (own === undefined && tl.skip) return NaN;
    const start = own ?? at;
    at = start + Math.max(0, tl.duration);
    return start;
  });
}

export type TcSpot = { in: true; i: number; t: number } | { in: false; why: 'before' | 'between' | 'after'; i: number };
// the song and its time at `sec` of timecode
export function tcPlace(songs: readonly Timeline[], setTc: string | undefined, sec: number, rate: TcRate): TcSpot {
  const starts = tcStarts(songs, setTc, rate);
  let best = -1;
  // (the song that started last before it: a song with its own timecode may start inside another)
  for (let i = 0; i < songs.length; i++) if (Number.isFinite(starts[i]) && starts[i] <= sec + 1e-6 && (best < 0 || starts[i] >= starts[best])) best = i;
  if (best < 0) {
    const first = starts.findIndex((s) => Number.isFinite(s));
    return { in: false, why: 'before', i: Math.max(0, first) };
  }
  const t = sec - starts[best];
  if (t < songs[best].duration) return { in: true, i: best, t };
  const later = starts.some((s) => Number.isFinite(s) && s > sec);
  return { in: false, why: later ? 'between' : 'after', i: best };
}
