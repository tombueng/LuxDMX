// Where a followed MIDI clock is in the set (R40-1, R40-2). The DAW counts beats from its bar 1 (its
// Start, or a Song Position Pointer in sixteenths); here that's a song and a time in it. Plain
// functions of the songs and the beat, so the same tick count is always the same place (the
// determinism rule) and the tests can check it.
//
// The model: the DAW's bar 1 is the first downbeat of one song of the set (`base`: the song that was
// up at its Start, or the one picked by hand or by MIDI since). From there the songs of tonight come
// one after the other, each as long as it is from its first downbeat to its end, rounded up to a whole
// bar of 4 (a song of 30 bars and a beat takes 31). One Ableton arrangement holding the whole set
// lines up with that when its songs are placed back to back on bar lines. A song set as not tonight
// takes no room (the base song itself always does). A beat past the last song is the end of it.
import { beatAt, timeOfBeat } from '../model/tempomap';
import type { Timeline } from '../model/timeline';

const PER_BAR = 4;
const downbeatOf = (tl: Timeline) => (Number.isFinite(tl.offset) ? Math.max(0, tl.offset!) : 0);

// beats from the song's first downbeat to its end, rounded up to a whole bar; `bpm` for a song with no
// tempo of its own (the clock's)
export function songBeats(tl: Timeline, bpm: number): number {
  const b = beatAt(tl, tl.duration) ?? Math.max(0, tl.duration - downbeatOf(tl)) * bpm / 60;
  return Math.max(PER_BAR, Math.ceil(b / PER_BAR - 1e-6) * PER_BAR);
}
// the time in a song of a beat from its first downbeat
export function timeInSong(tl: Timeline, beat: number, bpm: number): number {
  return timeOfBeat(tl, beat) ?? downbeatOf(tl) + beat * 60 / bpm;
}

export interface DawPlace { i: number; t: number; past: boolean }
// Beat `beat` of the DAW (from its bar 1) with song `base` at bar 1: which song and where in it.
// `past`: after the end of the last song (t is that song's end).
export function dawPlace(songs: readonly Timeline[], base: number, beat: number, bpm: number): DawPlace {
  const b0 = Math.max(0, Math.min(songs.length - 1, base));
  let left = Math.max(0, beat);
  let last = b0;
  for (let i = b0; i < songs.length; i++) {
    const tl = songs[i];
    if (i !== b0 && tl.skip) continue;
    last = i;
    const len = songBeats(tl, bpm);
    if (left < len) return { i, t: Math.min(tl.duration, timeInSong(tl, left, bpm)), past: false };
    left -= len;
  }
  return { i: last, t: songs[last]?.duration ?? 0, past: true };
}
