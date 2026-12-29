// A track sheet (R51-7): for a few lights, a row per cue with the level each one has there, whether
// the cue sets it (its own value) or it only tracks through from an earlier cue, and whether it goes
// up or down at that cue. What a desk's tracking view answers at a tech: "where does Front 7 get its
// 60 % from, and where does it change next?". From the same looks the cue cards are drawn from
// (engine/cuelook.ts cueLooks: a play's cue keeps what the cues before set for lights it doesn't name).
import type { CueList, Resolved } from './types';
import { levelOf } from '../engine/cuelook';

export interface TrackCell {
  level: number | null;         // 0..1 at that cue; null: nothing has set the light yet
  own: boolean;                 // this cue sets the light (a level, a colour, a position)
  move: 'up' | 'down' | '';     // its level goes up or down at this cue
}
export interface TrackLight { id: string; cells: TrackCell[] }

export function trackSheet(list: CueList, looks: readonly Record<string, Resolved>[], ids: readonly string[]): TrackLight[] {
  return ids.map((id) => {
    let was: number | null = null;
    const cells = list.cues.map((c, i): TrackCell => {
      const r = looks[i]?.[id], level = r ? Math.round(levelOf(r) * 1000) / 1000 : null;
      const move = level === null ? '' : (level > (was ?? 0) + 0.004 ? 'up' : level < (was ?? 0) - 0.004 ? 'down' : '');
      was = level ?? was;
      return { level, own: !!c.values[id], move };
    });
    return { id, cells };
  });
}

// Where a light's level at cue `at` comes from (the last cue that set it, at or before), and the next
// cue that changes its level; -1 when there's none
export function trackFrom(t: TrackLight, at: number): { from: number; next: number } {
  let from = -1;
  for (let i = Math.min(at, t.cells.length - 1); i >= 0; i--) if (t.cells[i].own) { from = i; break; }
  let next = -1;
  for (let i = at + 1; i < t.cells.length; i++) if (t.cells[i].move) { next = i; break; }
  return { from, next };
}

export const pct = (v: number | null) => (v === null ? '' : String(Math.round(v * 100)));
