// Auto GO goes through the looks that are ticked for it (a cue's `auto`: false = left out), round and
// round: dinner only the calm ones, later the party. A GO by hand still plays every cue in turn.
import type { CueList } from './types';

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
