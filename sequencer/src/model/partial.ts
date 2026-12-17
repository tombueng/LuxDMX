// A look that doesn't name every light its list works with leaves the others as they are, so the
// same button gives another picture depending on what was on before. Which lights those are, for a
// tile to say and for "the others dark". Only in a list of looks: a play adds up on purpose.
import type { Cue, CueList, Show } from './types';
import { isLooks } from './library';

const fxLights = (show: Show, c: Cue) => (c.effects ?? []).flatMap((id) => { const e = show.effects.find((x) => x.id === id); return !e ? [] : e.group ? show.groups.find((g) => g.id === e.group)?.fixtures ?? [] : e.fixtures ?? []; });
// (lit, or with a colour or a move of its own: one a look only names to keep it dark can't stay on
// from it)
const lit = (v: Cue['values'][string]) => v.intensity !== 0;
const lightsIn = (show: Show, c: Cue, lamp: (id: string) => boolean) => new Set([...Object.keys(c.values), ...fxLights(show, c)].filter(lamp));

// For each cue that leaves some out: how many it has, and the ones it leaves. `lamp`: a light that
// counts (not smoke, not a machine: they're never part of a look's picture)
export function partialOf(show: Show, list: CueList, lamp: (id: string) => boolean): Map<string, { has: number; left: string[] }> {
  const out = new Map<string, { has: number; left: string[] }>();
  if (!isLooks(list) || list.cues.length < 2) return out;
  const there = new Set(show.fixtures.map((f) => f.id)), ok = (id: string) => there.has(id) && lamp(id);
  const each = list.cues.map((c) => lightsIn(show, c, ok)), all = new Set(list.cues.flatMap((c, i) => [...each[i]].filter((id) => !c.values[id] || lit(c.values[id]))));
  list.cues.forEach((c, i) => {
    const left = [...all].filter((id) => !each[i].has(id));
    if (each[i].size && left.length) out.set(c.id, { has: each[i].size, left });
  });
  return out;
}
