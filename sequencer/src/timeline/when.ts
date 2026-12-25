// A time typed for a cue on the Timeline (R33-6): "1:23.45" (minutes and seconds, to the
// thousandth), "83.45s" (seconds), or "17.3" (bar 17, beat 3; "17" the bar's first beat; "17.3.5"
// half way through that beat) on a song with a tempo, its tempo changes counted. Pure, to be tested.
import { timeOfBeat } from '../model/tempomap';
import type { Timeline } from '../model/timeline';

type Song = Pick<Timeline, 'bpm' | 'offset' | 'sections'> | undefined;

// seconds on the song's clock, or why not ('' when it's empty)
export function parseWhen(text: string, song: Song): { t: number } | { why: string } {
  const s = text.trim().replace(',', '.');
  if (!s) return { why: '' };
  let m = /^(-)?(\d+):(\d{1,2}(?:\.\d+)?)$/.exec(s);
  if (m) {
    const sec = Number(m[3]);
    if (sec >= 60) return { why: 'The seconds go up to 59.999' };
    const t = Number(m[2]) * 60 + sec;
    return { t: m[1] ? -t : t };
  }
  m = /^(-)?(\d+(?:\.\d+)?)\s*s$/i.exec(s);
  if (m) return { t: (m[1] ? -1 : 1) * Number(m[2]) };
  m = /^(\d+)(?:\.(\d+)(?:\.(\d+))?)?$/.exec(s);
  if (m) {
    const bar = Number(m[1]), beat = m[2] === undefined ? 1 : Number(m[2]), part = m[3] === undefined ? 0 : Number(`0.${m[3]}`);
    if (timeOfBeat(song, 0) === undefined) return { why: 'This song has no beat: type the time as 1:23.45 or 83.45s' };
    if (bar < 1 || beat < 1 || beat > 4) return { why: 'Bar 1 or later, beat 1 to 4 (17.3 is bar 17, beat 3)' };
    return { t: timeOfBeat(song, (bar - 1) * 4 + (beat - 1) + part)! };
  }
  return { why: 'Type 1:23.45 (minutes:seconds), 83.45s, or 17.3 (bar 17, beat 3)' };
}

// "1:23.45" to the hundredth (what Nudge 10 ms moves by); before the song "-0:02.50"
export function clockFine(t: number): string {
  if (t < 0) return `-${clockFine(-t)}`;
  const c = Math.round(t * 100), m = Math.floor(c / 6000), r = c - m * 6000;
  return `${m}:${String(Math.floor(r / 100)).padStart(2, '0')}.${String(r % 100).padStart(2, '0')}`;
}
