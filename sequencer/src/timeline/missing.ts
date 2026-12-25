// What's said about a song whose music isn't here (R33-1, R33-2): on the Timeline, on Live, in the
// question before Play. `why` is the player's missingWhy.
import { clockOf } from '../model/timeline';

export function missingText(name: string, why: string, duration?: number): string {
  if (why === 'shared') return `"${name}" had the same file name as an earlier song, and that one kept the file: load this song's music again.`;
  if (why.startsWith('length:')) {
    const got = Number(why.slice(7));
    return `The music kept for "${name}" is another recording (${clockOf(got, false)}, the song is ${clockOf(duration ?? 0, false)}): it isn't played under this song. Load this song's file again.`;
  }
  return `"${name}" isn't on this device (another computer, or the browser cleared it): load the file again.`;
}
// the same, short, after "No music for X on this device." (Live's bar)
export function missingReason(why: string, duration?: number): string {
  if (why === 'shared') return 'It had the same file name as an earlier song of the set, and that one kept the file.';
  if (why.startsWith('length:')) return `The file kept for it is another recording (${clockOf(Number(why.slice(7)), false)}, the song is ${clockOf(duration ?? 0, false)}).`;
  return 'It was loaded on another computer, or the browser cleared it.';
}
