// A cue's timing in words, for a screen reader (R36-4): what the eyes get from the Live rows (the
// fade, "then 2 s", "auto 3 s") and from the GO bar ("goes by itself").
import type { Cue } from './types';

const n = (x: number) => String(Math.round(x * 10) / 10);

// "fade 3 s" / "fade 4 beats"
export const fadeSaid = (c: Cue) => (c.fadeBeats !== undefined ? `fade ${n(c.fadeBeats)} beats` : `fade ${n(c.fade)} s`);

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
  if (a.mode === 'follow') return (c.delay ?? 0) + Math.max(c.fade, c.fadeOut ?? 0) + a.time;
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
