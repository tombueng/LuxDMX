// "Patch N lights" (R46-2, R46-3, R46-8): where each of several lights goes, worked out before
// anything changes, so the dialog says what Patch them does and the app does exactly that.
// - an order to number them in: as listed, as picked, or left to right on the stage
// - a start address: back to back from there (plus a gap); a light that doesn't fit before 512 goes
//   on to the next universe (after what's patched there), whole lights per universe, like Add
// - only a universe: every light keeps its own address there
// - the overlap with the other lights is always worked out (universe only too), and past 512
import type { Fixture, FixtureMode } from './types';
import { isSplit, spansOf, type Span } from './pixelLayout';

export type RepatchOrder = 'list' | 'picked' | 'stage';
export interface RepatchOpts { universe?: number; start?: number; gap?: number; name?: string; order?: RepatchOrder }
export interface RepatchMove { id: string; universe: number; address: number; name: string }
export interface RepatchPlan {
  moves: RepatchMove[];                       // in the order they're numbered
  runs: { universe: number; from: number; to: number }[];   // the channels used, universe by universe
  clash: string[];                            // other lights (names) that would share channels with them
  clashing: number;                           // how many of these lights would share a channel (with others or each other)
  past: string[];                             // these lights (names) that would run past 512
  error?: string;                             // can't be done as asked (nothing changes)
}

type ModeOf = (f: Fixture) => FixtureMode | undefined;
const LAST_UNI = 32767;

export function orderLights(all: Fixture[], ids: string[], order: RepatchOrder = 'list'): Fixture[] {
  const set = new Set(ids);
  const listed = all.filter((f) => set.has(f.id));
  if (order === 'picked') { const by = new Map(listed.map((f) => [f.id, f])); return ids.filter((id, i) => by.has(id) && ids.indexOf(id) === i).map((id) => by.get(id)!); }
  // (left to right on the plan; the same x: front to back, then as listed. Stable.)
  if (order === 'stage') return listed.map((f, i) => ({ f, i })).sort((a, b) => a.f.x - b.f.x || a.f.y - b.f.y || a.i - b.i).map((x) => x.f);
  return listed;
}

export function planRepatch(all: Fixture[], ids: string[], modeOf: ModeOf, o: RepatchOpts): RepatchPlan {
  const lights = orderLights(all, ids, o.order);
  const set = new Set(lights.map((f) => f.id));
  const width = (f: Fixture) => modeOf(f)?.channels.length ?? 1;
  const gap = Math.max(0, o.gap ?? 0);
  const plan: RepatchPlan = { moves: [], runs: [], clash: [], clashing: 0, past: [] };
  const unis = [...new Set(lights.map((f) => f.universe))];
  const uni0 = o.universe ?? (unis.length === 1 ? unis[0] : undefined);
  if (o.start !== undefined && uni0 === undefined) return { ...plan, error: 'Pick a universe for them first: they are on different ones' };
  // (where the others are: what a light wrapping to the next universe goes after)
  const others = all.filter((f) => !set.has(f.id) && !f.absent);
  const endOn = (u: number) => others.reduce((e, f) => Math.max(e, ...spansOf(f, modeOf(f)).filter((s) => s.universe === u).map((s) => s.at + s.count)), 0);
  let u = uni0 ?? 0, at = o.start ?? 1;
  for (const [i, f] of lights.entries()) {
    let universe = o.universe ?? f.universe, address = f.address;
    if (o.start !== undefined) {
      const w = width(f), m = modeOf(f);
      if (isSplit(f, m)) {
        // (a light over several universes: from channel 1 of a universe of its own, the next after it)
        if (at > 1) { u++; at = 1; }
        universe = u; address = 1;
        const n = spansOf({ universe: u, address: 1, pxPerUni: f.pxPerUni }, m).length;
        u += n; at = 1;
      } else {
        if (at + w - 1 > 512) {
          // on to the next universe, after what the other lights take there; full: the one after
          do { u++; at = endOn(u) + 1; } while (u < LAST_UNI && at + w - 1 > 512);
          if (at + w - 1 > 512) return { ...plan, error: `Only ${i} of the ${lights.length} fit from universe ${uni0} on` };
        }
        universe = u; address = at;
        at += w + gap;
        if (at > 512) { u++; at = endOn(u) + 1; }
      }
      if (u > LAST_UNI) return { ...plan, error: `Only ${i} of the ${lights.length} fit from universe ${uni0} on` };
    }
    plan.moves.push({ id: f.id, universe, address, name: o.name ? `${o.name} ${i + 1}` : f.name });
  }
  // what it comes to: runs, overlap, past 512
  const byId = new Map(lights.map((f) => [f.id, f]));
  const spans = new Map<string, Span[]>();
  for (const mv of plan.moves) { const f = byId.get(mv.id)!; spans.set(mv.id, f.absent ? [] : spansOf({ universe: mv.universe, address: mv.address, pxPerUni: f.pxPerUni }, modeOf(f))); }
  const runs = new Map<number, { from: number; to: number }>();
  for (const s of [...spans.values()].flat()) { const r = runs.get(s.universe); runs.set(s.universe, { from: Math.min(r?.from ?? 1e9, s.at + 1), to: Math.max(r?.to ?? 0, s.at + s.count) }); }
  plan.runs = [...runs.entries()].sort((a, b) => a[0] - b[0]).map(([universe, r]) => ({ universe, ...r }));
  const used = new Map<string, string>();       // `${universe}.${channel}` -> who
  for (const f of others) for (const s of spansOf(f, modeOf(f))) for (let c = 0; c < s.count; c++) used.set(`${s.universe}.${s.at + c}`, f.id);
  const clashOthers = new Set<string>(), clashing = new Set<string>();
  for (const mv of plan.moves) for (const s of spans.get(mv.id)!) {
    if (s.at + s.count > 512) { const n = byId.get(mv.id)!.name; if (!plan.past.includes(n)) plan.past.push(n); }
    for (let c = 0; c < s.count; c++) {
      const k = `${s.universe}.${s.at + c}`, o2 = used.get(k);
      if (o2 && o2 !== mv.id) { clashing.add(mv.id); if (set.has(o2)) clashing.add(o2); else clashOthers.add(o2); }
      else used.set(k, mv.id);
    }
  }
  plan.clash = others.filter((f) => clashOthers.has(f.id)).map((f) => f.name);
  plan.clashing = clashing.size;
  return plan;
}

// "1 to 480 on universe 5, then universes 6 and 7"
export function runsSaid(runs: RepatchPlan['runs']): string {
  if (!runs.length) return '';
  const [a, ...rest] = runs;
  if (!rest.length) return `${a.from} to ${a.to} on universe ${a.universe}`;
  const u = rest.map((r) => r.universe), list = u.length === 1 ? `universe ${u[0]}` : `universes ${u.slice(0, -1).join(', ')} and ${u[u.length - 1]}`;
  return `${a.from} to ${a.to} on universe ${a.universe}, then ${list}`;
}
