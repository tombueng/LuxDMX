// Auto GO goes through the looks that are ticked for it (a cue's `auto`: false = left out), round and
// round: dinner only the calm ones, later the party. A GO by hand still plays every cue in turn.
import type { Cue, CueList } from './types';
import type { Section } from '../input/energy';

// the cue after `at` it plays next; -1 when there's none to go to (one look ticked, and it's on)
export function autoNext(list: CueList, at: number): number {
  const n = list.cues.length;
  for (let k = 1; k <= n; k++) {
    const i = (at + k + n) % n;
    if (i !== at && list.cues[i].auto !== false) return i;
  }
  return -1;
}
export const autoCount = (list: CueList) => list.cues.filter((c) => c.auto !== false).length;

// ---- by the music's energy (♪ and Auto GO's "by the energy"): input/energy.ts says what the music
// does, this which looks fit it and how often they change. Only what's picked at a change and when
// changes come: a look plays as it always does.
export type Energy = 'calm' | 'medium' | 'big';
export const sectionEnergy = (s: Section): Energy => (s === 'breakdown' ? 'calm' : s === 'drop' ? 'big' : 'medium');
/** bars between changes: half as many after the drop and in a build (at least 1), twice as many in a breakdown (at most 32) */
export function autoEveryFor(bars: number, s: Section): number {
  if (!(bars > 0)) return 0;
  return s === 'breakdown' ? Math.min(32, bars * 2) : s === 'drop' || s === 'build' ? Math.max(1, Math.floor(bars / 2)) : bars;
}
/** a look's energy by its place among the list's looks quiet to big (content/lightSong.ts looksFor): thirds; none: not a look to pick by it */
export function bySize(sorted: readonly string[], id: string): Energy | undefined {
  const i = sorted.indexOf(id), n = sorted.length;
  if (i < 0) return undefined;
  if (n < 3) return n === 1 ? 'medium' : i ? 'big' : 'calm';
  return i < n / 3 ? 'calm' : i >= (2 * n) / 3 ? 'big' : 'medium';
}
const NEXT_BEST: Record<Energy, Energy[]> = { calm: ['calm', 'medium', 'big'], medium: ['medium', 'big', 'calm'], big: ['big', 'medium', 'calm'] };
/** the next look after `at` (in the list's order, round) of the energy wanted; none of it ticked: the nearest energy, then any */
export function autoNextBy(list: CueList, at: number, want: Energy, energyOf: (c: Cue) => Energy | undefined): number {
  const n = list.cues.length;
  for (const e of NEXT_BEST[want]) for (let k = 1; k <= n; k++) {
    const i = (at + k + n) % n, c = list.cues[i];
    if (i !== at && c.auto !== false && energyOf(c) === e) return i;
  }
  return autoNext(list, at);
}
