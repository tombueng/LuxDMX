// A guest's show fitted onto the house rig (R32-5): which of the guest's lights plays on which of the
// house's. Proposed by name first, then by kind (PARs on PARs, heads on heads; a near kind when the
// house has none of that one: a bar for a PAR, a PAR for a dimmer), left to right in rows, the guest's
// lights spread evenly over the house's (4 PARs on 8: every other one). The mapping table edits it;
// app.fitToRig carries the looks over (the type change with its degree conversion, R27-7). What a house
// light can't do of what the guest's looks ask of it is said per light, before and after.
import type { Fixture, FixtureType, Show, Values } from './types';
import { capsOf, kindOf, modeOf, type FixtureKind } from './library';

export interface FitLight { id: string; name: string; kind: FixtureKind; x: number; y: number }

// the kinds that can stand in for one, nearest first (its own first)
export const NEAR: Record<FixtureKind, FixtureKind[]> = {
  par: ['par', 'bar', 'dimmer', 'strobe'], bar: ['bar', 'par', 'dimmer'], mover: ['mover', 'par'], dimmer: ['dimmer', 'par', 'bar'],
  strobe: ['strobe', 'par', 'bar'], fog: ['fog'], sfx: ['sfx'], laser: ['laser'], other: ['other'],
};
// (rows, then left to right: a front row and a back row of PARs meet row by row)
export const byPlace = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.round(a.y * 3) - Math.round(b.y * 3) || a.x - b.x;

export function fitLights(s: Show, typeOf: (id: string) => FixtureType | undefined): FitLight[] {
  return s.fixtures.map((f) => ({ id: f.id, name: f.name, kind: kindOf(modeOf(typeOf(f.typeId), f.mode)), x: f.x, y: f.y }));
}

// guest light id -> house light id ('' or missing: left out)
export function proposeFit(guest: FitLight[], house: FitLight[]): Record<string, string> {
  const map: Record<string, string> = {}, used = new Set<string>();
  for (const g of guest) {
    const h = house.find((x) => !used.has(x.id) && x.name.trim().toLowerCase() === g.name.trim().toLowerCase() && NEAR[g.kind].includes(x.kind));
    if (h) { map[g.id] = h.id; used.add(h.id); }
  }
  for (let pass = 0; pass < 4; pass++) {
    for (const k of [...new Set(guest.map((g) => g.kind))]) {
      const want = NEAR[k][pass];
      if (!want) continue;
      const gs = guest.filter((g) => g.kind === k && !map[g.id]).sort(byPlace);
      const hs = house.filter((h) => h.kind === want && !used.has(h.id)).sort(byPlace);
      if (!gs.length || !hs.length) continue;
      if (gs.length <= hs.length) {
        gs.forEach((g, i) => { const h = hs[gs.length === 1 ? Math.floor((hs.length - 1) / 2) : Math.round((i * (hs.length - 1)) / (gs.length - 1))]; map[g.id] = h.id; used.add(h.id); });
      } else {
        hs.forEach((h, i) => { const g = gs[hs.length === 1 ? 0 : Math.round((i * (gs.length - 1)) / (hs.length - 1))]; map[g.id] = h.id; used.add(h.id); });
      }
    }
  }
  return map;
}

// What a light's looks ask of it, by what it is: colour, position, beam (gobo, zoom...), strobe,
// pixels; with how many cues and presets each
type Need = 'colour' | 'position' | 'beam' | 'strobe' | 'pixels' | 'fog';
const NEED_OF: Record<string, Need> = { color: 'colour', cct: 'colour', white: 'colour', amber: 'colour', uv: 'colour', pan: 'position', tilt: 'position', gobo: 'beam', prism: 'beam', zoom: 'beam', focus: 'beam', iris: 'beam', frost: 'beam', strobe: 'strobe', shutter: 'strobe', fog: 'fog', haze: 'fog' };
export function needsOf(s: Show, id: string): Map<Need, number> {
  const n = new Map<Need, number>();
  const look = (v: Values | undefined) => {
    if (!v) return;
    const seen = new Set<Need>();
    for (const k of Object.keys(v)) { const w = NEED_OF[k]; if (w && v[k as keyof Values] !== undefined) seen.add(w); }
    if (v.cells && Object.keys(v.cells).length) seen.add('pixels');
    for (const w of seen) n.set(w, (n.get(w) ?? 0) + 1);
  };
  for (const l of s.cueLists) for (const q of l.cues) look(q.values[id]);
  for (const p of s.presets) look(p.perFixture?.[id]);
  return n;
}
// ...and what of that a house light can't do, said ("colour (in 6 looks)")
export function fitLosses(s: Show, guest: Fixture, house: Fixture | undefined, typeOfHouse: FixtureType | undefined): string[] {
  const needs = needsOf(s, guest.id);
  if (!house) return needs.size ? [...needs.keys()] : [];
  const c = capsOf(modeOf(typeOfHouse, house.mode));
  const can: Record<Need, boolean> = { colour: c.color || c.cct || c.white, position: c.position, beam: c.beam, strobe: c.strobe, pixels: c.cells > 1, fog: c.fog };
  return [...needs].filter(([w]) => !can[w]).map(([w, k]) => `${w} (in ${k} look${k === 1 ? '' : 's'})`);
}
