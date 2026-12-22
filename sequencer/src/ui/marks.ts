// Move in black on the cards and the cue sheet: which lights each cue moves in black, and for which
// cue. Worked out once per list per change of the show (engine/markMoves.ts does the work, the same
// function playback uses, so the card says what the stage does).
import { untrack } from 'svelte';
import { markPlan, marksMoves, type Mark } from '../engine/markMoves';
import { cueNumber } from '../model/cuenum';
import { runs } from '../export/cuesheet';
import type { CueList, Show } from '../model/types';

export interface CueMarks { lights: string[]; names: string; cues: number[]; text: string }

// an effect's lights, as the engine finds them
export const effectLights = (show: Show) => (eid: string) => {
  const e = show.effects.find((x) => x.id === eid);
  return !e ? [] : e.group ? show.groups.find((g) => g.id === e.group)?.fixtures ?? [] : e.fixtures ?? [];
};

// "Moves Spot 1–3 in black for cue 12"
export function marksText(show: Show, list: CueList, m: Record<string, Mark>): CueMarks | undefined {
  const ids = Object.keys(m);
  if (!ids.length) return undefined;
  const byId = new Map(show.fixtures.map((f) => [f.id, f.name]));
  const cues = [...new Set(ids.map((id) => m[id].cue))].sort((a, b) => a - b);
  const names = runs(ids.map((id) => byId.get(id) ?? '?'));
  const into = cues.map((c) => cueNumber(list, c));
  const text = `Moves ${ids.length === 1 ? names : `${ids.length} lights (${names})`} in black for cue${into.length > 1 ? 's' : ''} ${into.join(', ')}`;
  return { lights: ids, names, cues, text };
}

export function listMarks(show: Show, list: CueList): (CueMarks | undefined)[] {
  if (!marksMoves(list)) return list.cues.map(() => undefined);
  const presets = new Map(show.presets.map((p) => [p.id, p]));
  return markPlan(list, presets, effectLights(show)).map((m) => marksText(show, list, m));
}

// (per list, until the show changes)
let memo: { show: Show; rev: number; by: Map<string, (CueMarks | undefined)[]> } | null = null;
export function listMarksAt(show: Show, list: CueList, rev: number): (CueMarks | undefined)[] {
  if (!memo || memo.show !== show || memo.rev !== rev) memo = { show, rev, by: new Map() };
  let r = memo.by.get(list.id);
  if (!r) { r = untrack(() => listMarks(show, list)); memo.by.set(list.id, r); }
  return r;
}
