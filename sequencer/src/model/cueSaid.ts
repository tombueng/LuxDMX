// A cue's timing in words, for a screen reader (R36-4): what the eyes get from the Live rows (the
// fade, "then 2 s", "auto 3 s") and from the GO bar ("goes by itself").
import type { Cue } from './types';
import { lastStart } from './cueSpread';

const n = (x: number) => String(Math.round(x * 10) / 10);
const t = (x: number) => String(Math.round(x * 100) / 100);

// a down time of its own (R51-4: "time 2/6"): undefined when it's the same as the up time
const downOf = (c: Cue) => (c.fadeOut !== undefined && c.fadeBeats === undefined && Math.abs(c.fadeOut - c.fade) > 1e-6 ? c.fadeOut : undefined);

// A cue's time in a few characters, the same on every row, card and sheet (R51-4): "2 s", up and
// down "2/6 s", with a delay before it "1 + 2/6 s" (it takes 7 s, not 2), in counts "4 b"
// A delay fanned over the lights (R55-5) reads from-to, as desks write it: "0>2 + 2 s"
export function timeShort(c: Cue): string {
  const sp = c.spread?.delay && c.spread.delay > 0 ? c.spread.delay : 0, d0 = c.delay && c.delay > 0 ? c.delay : 0;
  const d = sp ? `${t(d0)}>${t(d0 + sp)}${c.fadeBeats !== undefined ? ' s' : ''} + ` : d0 ? `${t(d0)}${c.fadeBeats !== undefined ? ' s' : ''} + ` : '';
  if (c.fadeBeats !== undefined) return `${d}${t(c.fadeBeats)} b`;
  const out = downOf(c);
  return `${d}${t(c.fade)}${out !== undefined ? `/${t(out)}` : ''} s`;
}

// "fade 3 s" / "fade 4 beats"; up and down, and the delay before it, in words (R51-4: a 1 s delay
// and a 2/6 split were read "fade 2 s")
export function fadeSaid(c: Cue): string {
  const out = downOf(c);
  const f = c.fadeBeats !== undefined ? `fade ${n(c.fadeBeats)} beats` : out !== undefined ? `fade up ${n(c.fade)} s, down ${n(out)} s` : `fade ${n(c.fade)} s`;
  const sp = c.spread?.delay && c.spread.delay > 0 ? c.spread.delay : 0, d0 = c.delay && c.delay > 0 ? c.delay : 0;
  if (sp) return `${f}, the lights one after the other after ${n(d0)} to ${n(d0 + sp)} s`;
  return d0 ? `${f}, after a delay of ${n(d0)} s` : f;
}

// The same as hover help, a sentence: "Fade 3 s", "Fade 4 beats (at the tempo)". One text for the
// card's chip and the Live row (R56-2: the row's started lowercase and left the tempo out)
export function fadeTitle(c: Cue): string {
  const f = fadeSaid(c);
  return `${f[0].toUpperCase()}${f.slice(1)}${c.fadeBeats !== undefined ? ' (at the tempo)' : ''}`;
}

// After the cue: how the next one comes when nobody presses GO. '' when it waits for GO.
export function goesOnSaid(c: Cue): string {
  const a = c.advance;
  if (a.mode === 'follow') return a.time ? `the next follows ${n(a.time)} s after its fade` : 'the next follows when its fade is done';
  if (a.mode === 'wait') return `the next goes by itself ${n(a.time)} s after it starts`;
  if (a.mode === 'beats') return `the next goes by itself after ${n(a.beats)} beats`;
  return '';
}

// Seconds from the cue's start until the next comes by itself (a follow: its delay, fade and wait);
// undefined when it waits for GO or counts beats.
export function goesInSeconds(c: Cue): number | undefined {
  const a = c.advance;
  if (a.mode === 'wait') return a.time;
  if (a.mode === 'follow') return lastStart(c) + Math.max(c.fade, c.fadeOut ?? 0) + a.time;
  return undefined;
}

// What a GO says (once per press): the cue that's up, the next with its standby, and whether the next
// one comes by itself. Short on purpose: a screen reader reads it all in the middle of a show.
export function goSaid(now: { num: string; cue: Cue } | undefined, next: { num: string; cue: Cue } | undefined, holding = false): string {
  const parts: string[] = [now ? `Now ${now.num}. ${now.cue.name}.` : 'Nothing on.'];
  if (next) parts.push(`Next ${next.num}. ${next.cue.name}${next.cue.note ? `, standby: ${next.cue.note}` : ''}.`);
  else parts.push('End of the list.');
  if (now && next && now.cue.advance.mode !== 'manual') {
    if (holding) parts.push('Held here, GO plays on.');
    else {
      const s = goesInSeconds(now.cue);
      parts.push(s !== undefined ? `It follows by itself in ${n(s)} s.` : now.cue.advance.mode === 'beats' ? `It follows by itself after ${n(now.cue.advance.beats)} beats.` : 'It follows by itself.');
    }
  }
  return parts.join(' ');
}
