// Make positions into presets (R27-1): head positions typed into the looks as plain numbers become
// references to position presets, so focusing at the next venue means touching a few presets, not
// every cue. Nothing plays differently: a cue only gets a reference to a preset that gives that head
// exactly the numbers it had.
//
// How the presets are found (the same show always gives the same presets):
//  1. a head's pan and tilt that an existing position preset already gives it exactly: that preset;
//  2. what's left, a head on the same spot in two cues or more: in the order the cues come, the first
//     cue with such heads gets a new preset for all of them (named after it, "Chorus focus"), and
//     every other cue with one of those heads on that spot refers to it;
//  3. a spot only one cue has stays a number.
// Only whole positions (pan and tilt both numbers) count; cells of a moving bar stay as they are.
import type { Preset, Show, Values } from './types';

export interface PositionPass { presets: Preset[]; refs: number; cues: number }

const key = (pan: number, tilt: number) => `${pan}|${tilt}`;
const own = (p: Preset, id: string): Values => ({ ...p.values, ...(p.perFixture?.[id] ?? {}) });

// what it would do, without changing the show (`newId` names the new presets)
export function positionsToPresets(show: Show, newId: (prefix: string) => string, apply = false): PositionPass {
  // (not Stage and Audience as the app keeps them: those it aims again by itself from where the heads
  // hang, which would move a look that only happened to sit there)
  const existing = show.presets.filter((p) => p.kind === 'position' && !(p.auto && (p.id === 'pp-stage' || p.id === 'pp-audience')));
  const cues = show.cueLists.flatMap((l) => l.cues);
  const atom = (id: string, v: Values) => (typeof v.pan === 'number' && typeof v.tilt === 'number' ? `${id}@${key(v.pan, v.tilt)}` : undefined);
  // 1. by an existing preset (the first in the list that fits)
  const byExisting = (id: string, v: Values): string | undefined => {
    if (typeof v.pan !== 'number' || typeof v.tilt !== 'number') return undefined;
    // (a preset with a moving bar's heads in it would bring those along: not that one)
    return existing.find((p) => { const o = own(p, id); return o.pan === v.pan && o.tilt === v.tilt && !(p.perFixture?.[id] ?? p.values).cells; })?.id;
  };
  // 2. how many cues have each head on each spot
  const count = new Map<string, number>();
  for (const q of cues) for (const [id, v] of Object.entries(q.values)) {
    const a = atom(id, v);
    if (a && !byExisting(id, v)) count.set(a, (count.get(a) ?? 0) + 1);
  }
  const made: Preset[] = [], of = new Map<string, Preset>(), names = new Set(show.presets.map((p) => p.name));
  for (const q of cues) {
    const fresh = Object.entries(q.values).filter(([id, v]) => { const a = atom(id, v); return a && (count.get(a) ?? 0) > 1 && !of.has(a) && !byExisting(id, v); });
    if (!fresh.length) continue;
    let name = `${q.name || 'Cue'} focus`;
    for (let k = 2, base = name; names.has(name); k++) name = `${base} ${k}`;
    names.add(name);
    const perFixture: Record<string, Values> = {};
    for (const [id, v] of fresh) perFixture[id] = { pan: v.pan as number, tilt: v.tilt as number };
    const p: Preset = { id: newId('pp'), name, kind: 'position', values: {}, perFixture };
    made.push(p);
    for (const [id, v] of fresh) of.set(atom(id, v)!, p);
  }
  // 3. the references
  let refs = 0;
  const touched = new Set<string>();
  for (const q of cues) for (const [id, v] of Object.entries(q.values)) {
    const pid = byExisting(id, v) ?? (atom(id, v) ? of.get(atom(id, v)!)?.id : undefined);
    if (!pid) continue;
    refs++; touched.add(q.id);
    if (apply) { v.pan = { preset: pid }; v.tilt = { preset: pid }; }
  }
  if (apply) show.presets.push(...made);
  return { presets: made, refs, cues: touched.size };
}
