// A cue's delay fanned across its lights (R55-5, 1.24.0): a build-up where the PARs come up one
// after the other over 2 s on one cue, MA's delay from-to, ChamSys' fanned times. The first light
// starts at the cue's delay, the last `spread.delay` seconds later, the others evenly between.
// The order: the group's (its lights the cue sets, in the group's order), then the cue's other
// lights in patch order. Read by the player, so the page and the output thread agree.
import type { Cue, Show } from './types';

export const MAX_SPREAD = 600;
export function spreadOrder(show: Pick<Show, 'fixtures' | 'groups'>, cue: Pick<Cue, 'values' | 'spread'>): string[] {
  const inCue = new Set(Object.keys(cue.values));
  const g = cue.spread?.group ? show.groups.find((x) => x.id === cue.spread!.group) : undefined;
  const first = (g?.fixtures ?? []).filter((f) => inCue.has(f));
  const had = new Set(first);
  return [...first, ...show.fixtures.map((f) => f.id).filter((f) => inCue.has(f) && !had.has(f))];
}
// each light's extra delay in seconds (none when the cue has no spread)
export function spreadDelays(show: Pick<Show, 'fixtures' | 'groups'>, cue: Pick<Cue, 'values' | 'spread'>): Map<string, number> | undefined {
  const d = cue.spread?.delay ?? 0;
  if (!(d > 0)) return undefined;
  const ids = spreadOrder(show, cue), n = ids.length;
  if (n < 2) return undefined;
  return new Map(ids.map((f, k) => [f, Math.min(MAX_SPREAD, d) * k / (n - 1)]));
}
// how long after its start a cue's last light starts (the delay and the spread)
export const lastStart = (c: Pick<Cue, 'delay' | 'spread'>) => (c.delay ?? 0) + Math.min(MAX_SPREAD, Math.max(0, c.spread?.delay ?? 0));
