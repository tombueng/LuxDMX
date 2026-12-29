// My looks (R34-9): an installer's own looks ("Warm bar", "Shop window night", "First dance") kept in
// this browser across shows, and put into another show on its lights. A look is kept by what each of
// its lights is (kind, groups, place on the plan) and what it shows (level, colour, white, where it
// points, zoom...), never by fixture ids, which mean nothing in another show. Presets are looked up
// as it's kept (they're the show's own). What's left out on purpose: raw channels and wheel slots
// (gobo, prism, a light's own programs: the same number is another gobo on another light) and fog,
// haze and the effect machines (a look from the library never fogs or fires anything).
//
// Put into a show, each of its lights takes the look of one of the look's lights: first by group name
// (the look's "Front" onto this show's "Front"), then by kind the way a guest's show is fitted onto a
// house rig (model/fitRig.ts: PARs on PARs, a near kind when there's none, rows left to right), spread
// over all of them (2 PARs in the look, 8 here: each of the 8 gets one, left half like the left one).
//
// A file of them: `<name>.luxdmx-looks.json`, { "format": "luxdmx-looks", "version": 1, "looks": [...] }
import { CELL_ATTRS, CELL_MOVES, type CellValues, type Color, type FixtureType, type Preset, type Show, type Values } from './types';
import { capsOf, kindOf, modeOf, type FixtureKind } from './library';
import { resolveValues } from '../engine/resolve';
import { NEAR, byPlace } from './fitRig';
import { rangeOf, type Range } from './aim';

// range: a head's pan/tilt range in degrees as it was kept (R50-5: put on another head by angle;
// a look kept before doesn't say, its positions go over as they are)
export interface LookLight { name: string; kind: FixtureKind; x: number; y: number; groups: string[]; cells: number; values: Values; range?: Range }
export interface MyLook { id: string; name: string; made: string; from: string; fade: number; lights: LookLight[] }

// what a look carries from light to light (numbers 0..1 that mean the same on any light that has them)
export const CARRY = ['intensity', 'white', 'amber', 'uv', 'cct', 'pan', 'tilt', 'strobe', 'zoom', 'focus', 'iris', 'frost'] as const;
const CELL_KEYS = [...CELL_ATTRS, ...CELL_MOVES] as const;
const LEFT_OUT: FixtureKind[] = ['fog', 'sfx', 'laser'];
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isColor = (c: unknown): c is Color => !!c && typeof c === 'object' && ['r', 'g', 'b'].every((k) => num((c as Record<string, unknown>)[k]));
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// one light's values as they look: presets looked up, only what carries
export function carried(v: Values | undefined, id: string, presets: Map<string, Preset>): Values {
  const r = resolveValues(v, id, presets), out: Values = {};
  for (const k of CARRY) if (num(r[k])) out[k] = clamp01(r[k]!);
  if (isColor(r.color)) out.color = { r: clamp01(r.color.r), g: clamp01(r.color.g), b: clamp01(r.color.b) };
  if (r.cellVals) {
    const cells: Record<string, CellValues> = {};
    for (const [ci, c] of Object.entries(r.cellVals)) {
      if (!/^\d{1,4}$/.test(ci)) continue;
      const o: CellValues = {};
      for (const k of CELL_KEYS) if (num(c[k])) o[k] = clamp01(c[k]!);
      if (isColor(c.color)) o.color = { r: clamp01(c.color.r), g: clamp01(c.color.g), b: clamp01(c.color.b) };
      if (Object.keys(o).length) cells[ci] = o;
    }
    if (Object.keys(cells).length) out.cells = cells;
  }
  return out;
}

// A look kept from the lights' values (a cue's, the programmer's) in a show
export function lookFrom(show: Show, values: Record<string, Values>, typeOf: (id: string) => FixtureType | undefined, o: { id: string; name: string; fade: number; made?: string }): MyLook {
  const presets = new Map(show.presets.map((p) => [p.id, p]));
  const lights: LookLight[] = [];
  for (const f of show.fixtures) {
    if (!values[f.id]) continue;
    const m = modeOf(typeOf(f.typeId), f.mode), kind = kindOf(m);
    if (LEFT_OUT.includes(kind)) continue;
    const v = carried(values[f.id], f.id, presets);
    if (!Object.keys(v).length) continue;
    const r = capsOf(m).position ? rangeOf(f, typeOf(f.typeId)) : undefined;
    lights.push({ name: f.name, kind, x: f.x, y: f.y, groups: show.groups.filter((g) => g.fixtures.includes(f.id)).map((g) => g.name), cells: capsOf(m).cells, values: v, ...(r && (r.pan || r.tilt) ? { range: r } : {}) });
  }
  return { id: o.id, name: o.name.trim().slice(0, 80) || 'A look', made: o.made ?? new Date().toISOString(), from: show.meta.name, fade: Math.max(0, Math.min(60, o.fade || 0)), lights };
}

// Which of the look's lights each light here plays (index into look.lights), and the lights here
// it has nothing for. Fog, haze and machines here never get anything.
export function fitLook(look: MyLook, show: Show, typeOf: (id: string) => FixtureType | undefined): { map: Record<string, number>; none: string[] } {
  const here = show.fixtures.filter((f) => !f.absent).map((f) => ({ id: f.id, name: f.name, x: f.x, y: f.y, kind: kindOf(modeOf(typeOf(f.typeId), f.mode)) })).filter((f) => !LEFT_OUT.includes(f.kind));
  const src = look.lights.map((l, i) => ({ ...l, i }));
  const map: Record<string, number> = {};
  const norm = (s: string) => s.trim().toLowerCase();
  // (spread: the first here gets the first there, the last the last, the ones between in step)
  const spread = (ts: typeof here, ss: typeof src) => {
    ts = [...ts].sort(byPlace); ss = [...ss].sort(byPlace);
    ts.forEach((t, i) => { map[t.id] = ss[ss.length === 1 ? 0 : ts.length === 1 ? Math.floor((ss.length - 1) / 2) : Math.round((i * (ss.length - 1)) / (ts.length - 1))].i; });
  };
  // by group name: a group here named as one of the look's
  const lookGroups = [...new Set(src.flatMap((l) => l.groups.map(norm)))];
  for (const g of show.groups) {
    const n = norm(g.name);
    if (!lookGroups.includes(n)) continue;
    const ts = here.filter((f) => g.fixtures.includes(f.id) && map[f.id] === undefined);
    const ss = src.filter((l) => l.groups.some((x) => norm(x) === n));
    // (a light of a kind the group's look lights can't stand in for waits for the kind pass)
    const ok = ts.filter((t) => ss.some((s) => NEAR[t.kind].includes(s.kind)));
    if (ok.length && ss.length) for (const k of [...new Set(ok.map((t) => t.kind))]) {
      const near = NEAR[k].map((w) => ss.filter((s) => s.kind === w)).find((x) => x.length);
      if (near) spread(ok.filter((t) => t.kind === k), near);
    }
  }
  // by kind, nearest first
  for (const k of [...new Set(here.map((f) => f.kind))]) {
    const ts = here.filter((f) => f.kind === k && map[f.id] === undefined);
    if (!ts.length) continue;
    const near = NEAR[k].map((w) => src.filter((s) => s.kind === w)).find((x) => x.length);
    if (near) spread(ts, near);
  }
  return { map, none: here.filter((f) => map[f.id] === undefined).map((f) => f.name) };
}

// ---------------------------------------------------------------- reading what's kept or a file
const KINDS: FixtureKind[] = ['mover', 'bar', 'fog', 'sfx', 'strobe', 'par', 'dimmer', 'other'];
// one look as it may come from a file or the store: what can be used, or nothing
export function mendLook(x: unknown): MyLook | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id || typeof o.name !== 'string' || !Array.isArray(o.lights)) return undefined;
  const lights: LookLight[] = [];
  for (const l of o.lights.slice(0, 2000)) {
    if (!l || typeof l !== 'object') continue;
    const r = l as Record<string, unknown>;
    if (!KINDS.includes(r.kind as FixtureKind) || LEFT_OUT.includes(r.kind as FixtureKind)) continue;
    const v = carried(r.values as Values, '', new Map());
    if (!Object.keys(v).length) continue;
    lights.push({ name: typeof r.name === 'string' ? r.name.slice(0, 80) : '', kind: r.kind as FixtureKind, x: num(r.x) ? clamp01(r.x) : 0.5, y: num(r.y) ? clamp01(r.y) : 0.5,
      groups: Array.isArray(r.groups) ? r.groups.filter((g): g is string => typeof g === 'string').slice(0, 20).map((g) => g.slice(0, 60)) : [], cells: num(r.cells) ? Math.max(0, Math.min(16384, Math.round(r.cells))) : 0, values: v, ...rangeIn(r.range) });
  }
  if (!lights.length) return undefined;
  return { id: o.id.slice(0, 60), name: o.name.trim().slice(0, 80) || 'A look', made: typeof o.made === 'string' && !Number.isNaN(Date.parse(o.made)) ? o.made : new Date(0).toISOString(),
    from: typeof o.from === 'string' ? o.from.slice(0, 120) : '', fade: num(o.fade) ? Math.max(0, Math.min(60, o.fade)) : 0, lights };
}
// (degrees a head turns: a sane number or nothing)
const deg = (x: unknown) => (num(x) && x > 0 && x <= 1080 ? x : 0);
function rangeIn(x: unknown): { range?: Range } {
  if (!x || typeof x !== 'object') return {};
  const o = x as Record<string, unknown>, r = { pan: deg(o.pan), tilt: deg(o.tilt) };
  return r.pan || r.tilt ? { range: r } : {};
}
export const LOOKS_FORMAT = 'luxdmx-looks';
export const looksFileText = (looks: MyLook[]) => JSON.stringify({ format: LOOKS_FORMAT, version: 1, looks }, null, 2);
export function readLooksFile(text: string, notes: string[] = []): MyLook[] {
  let j: { format?: unknown; looks?: unknown };
  try { j = JSON.parse(text); } catch { throw new Error("it isn't readable JSON"); }
  if (!j || typeof j !== 'object' || j.format !== LOOKS_FORMAT) throw new Error("it isn't a LuxDMX looks file");
  if (!Array.isArray(j.looks)) throw new Error('it has no list of looks');
  const out = j.looks.slice(0, 1000).map(mendLook).filter((l): l is MyLook => !!l);
  if (out.length < j.looks.length) notes.push(`${j.looks.length - out.length} of its looks couldn't be used, left out`);
  return out;
}
