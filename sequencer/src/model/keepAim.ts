// A light moved (a truss shifted, a head hung somewhere else): where do its beams go now?
// Two answers, the user's pick (the stage-building work, 2026-12-20):
// - they move with it: the cues keep their pan and tilt, so every beam lands shifted by as much
//   as the light moved (nothing to do: that's what happens anyway)
// - they stay: every pan and tilt a cue, a position preset or the programmer holds for it is worked
//   out again, so the beam lands on the same spot of the floor (or the same point in the air, for
//   one that pointed over the floor) from the light's new place.
// The spot of a beam: where it met the floor (the deck where it's over the deck) from the old place;
// one that never comes down (up into the roof, out over the crowd) keeps the point 12 m along it.
import type { Fixture, Preset, Show, Values } from './types';
import { beamNow, sendTo, type Rig } from './lineUp';
import { placeOf, type PanTilt } from './fixtureSetup';
import type { FixtureKind } from './library';
import { matOf, rotOf } from './calibrate';
import { groundAt, toWorld, type Rot, type V3 } from '../stage3d/geometry';

const FAR = 12;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

// where the beam lands for these pan and tilt, from where the light is in `r`
export function spotOf(f: Fixture, r: Rig, v: PanTilt): V3 {
  const { from, dir } = beamNow(f, r, v);
  if (dir.y < -0.02) {
    // (down to the floor; where that's on the deck or one of your stage decks, to its top)
    const hit = (y: number) => { const t = (from.y - y) / -dir.y; return t > 0 ? { x: from.x + dir.x * t, y, z: from.z + dir.z * t } : undefined; };
    const floor = hit(0);
    if (floor) { const g = groundAt(floor.x, floor.z, r.room, r.pieces); return g > 0 ? hit(g) ?? floor : floor; }
  }
  return { x: from.x + dir.x * FAR, y: from.y + dir.y * FAR, z: from.z + dir.z * FAR };
}

// every pan/tilt pair the show holds for a light: in cues, in position presets (each light's own),
// in the programmer. `set` writes the new one back.
type Spot = { v: PanTilt; set: (p: PanTilt) => void };
function pairsOf(show: Show, programmer: Record<string, Values>, id: string): Spot[] {
  const out: Spot[] = [];
  const add = (v: Values | undefined) => { if (v && num(v.pan) && num(v.tilt)) out.push({ v: { pan: v.pan, tilt: v.tilt }, set: (p) => { v.pan = p.pan; v.tilt = p.tilt; } }); };
  for (const l of show.cueLists) for (const c of l.cues) add(c.values[id]);
  for (const p of show.presets as Preset[]) if (p.kind === 'position') add(p.perFixture?.[id]);
  add(programmer[id]);
  return out;
}

// What keepAims did: `changed` aims worked out again; `unreachable` ones it couldn't (the spot is out
// of the head's reach from its new place: they keep their old pan and tilt); `shared` position
// presets the moved lights use that hold one pan/tilt for every light (p.values, not per light):
// changing one for this light would move the others, so it's left as it was. `turned`: the fixed
// lights turned to keep their spots, by kind (keepFixedAims; left out when none was).
export interface KeptAims { changed: number; unreachable: number; shared: number; turned?: Partial<Record<FixtureKind, number>> }

// the shared position presets (one pan/tilt for all, none of its own for this light) a light's cues
// or the programmer point at
function sharedOf(show: Show, programmer: Record<string, Values>, id: string, into: Set<string>) {
  const ref = (v: unknown) => (v && typeof v === 'object' && typeof (v as { preset?: unknown }).preset === 'string' ? (v as { preset: string }).preset : undefined);
  const look = (v: Values | undefined) => {
    for (const k of ['pan', 'tilt'] as const) {
      const pid = ref(v?.[k]), p = pid ? (show.presets as Preset[]).find((x) => x.id === pid) : undefined;
      if (p?.kind === 'position' && !p.perFixture?.[id] && (num(p.values.pan) || num(p.values.tilt))) into.add(p.id);
    }
  };
  for (const l of show.cueLists) for (const c of l.cues) look(c.values[id]);
  look(programmer[id]);
}

// The lights in `moved` (as they were before, by id) are where `after` says now. Each of their aims
// is put back on the spot it hit before (as `beforeRig` had the room: its pieces as they were, a
// deck that moved lands the old spot on the old deck). The fixed lights among them are turned
// (after.fixtures written: pass the show's own).
export function keepAims(show: Show, programmer: Record<string, Values>, before: Fixture[], after: Rig, beforeRig: Rig): KeptAims {
  const out: KeptAims = { changed: 0, unreachable: 0, shared: 0 }, shared = new Set<string>();
  for (const old of before) {
    const now = after.fixtures.find((f) => f.id === old.id);
    if (!now || after.kindOf(old.id) !== 'mover') continue;
    sharedOf(show, programmer, old.id, shared);
    for (const s of pairsOf(show, programmer, old.id)) {
      const spot = spotOf(old, beforeRig, s.v), p = sendTo(now, after, spot, s.v);
      if (!p) { out.unreachable++; continue; }
      if (Math.abs(p.pan - s.v.pan) < 1e-4 && Math.abs(p.tilt - s.v.tilt) < 1e-4) continue;
      s.set({ pan: Math.round(p.pan * 1e5) / 1e5, tilt: Math.round(p.tilt * 1e5) / 1e5 });
      out.changed++;
    }
  }
  out.shared = shared.size;
  const t = keepFixedAims(after.fixtures, before, after, beforeRig);
  if (Object.keys(t).length) out.turned = t;
  return out;
}
// ---- fixed lights (a PAR, a wash, a strobe, a bar): no pan and tilt, the light itself turns
// A fixed light that was moved (not turned by hand as well: that turn is what was wanted) and whose
// beam came down on the floor or a deck (at least STEEP below level, within REACH) is turned so its
// beam axis hits that spot again. The smallest turn that does it (a bar keeps its length the way it
// lay). One pointing up, out over the crowd (a blinder at their eyes comes down 20 m out, shallow)
// or further than REACH is left as it was: there's no spot to keep.
export const REACH = 25, STEEP = 0.4;   // (m; sine of the angle below level: about 24 degrees)
// (the machines, fog and effects, aren't aimed at a spot)
export const turnsToAim = (k: FixtureKind) => k !== 'mover' && k !== 'fog' && k !== 'sfx' && k !== 'laser';
const axisOf = (rot: Rot): V3 => toWorld({ x: 0, y: 1, z: 0 }, rot);
// where a fixed light's beam (from p along dir) lands on the floor or a deck; undefined if it doesn't
// come down within REACH
export function landing(from: V3, dir: V3, r: Pick<Rig, 'room' | 'pieces'>): V3 | undefined {
  if (dir.y > -STEEP * Math.hypot(dir.x, dir.y, dir.z)) return undefined;
  const hit = (y: number) => { const t = (from.y - y) / -dir.y; return t > 0 ? { x: from.x + dir.x * t, y, z: from.z + dir.z * t } : undefined; };
  const floor = hit(0);
  if (!floor) return undefined;
  const g = groundAt(floor.x, floor.z, r.room, r.pieces), at = g > 0 ? hit(g) ?? floor : floor;
  return Math.hypot(at.x - from.x, at.y - from.y, at.z - from.z) <= REACH ? at : undefined;
}
// the turn `rot` gets so that its up (the beam) points along `to` instead: the shortest one
export function turnTowards(rot: Rot, to: V3): Rot {
  const a = axisOf(rot), l = Math.hypot(to.x, to.y, to.z) || 1, b = { x: to.x / l, y: to.y / l, z: to.z / l };
  const c = a.x * b.x + a.y * b.y + a.z * b.z;
  let ax = { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
  const s = Math.hypot(ax.x, ax.y, ax.z);
  if (s < 1e-9 && c > 0) return { ...rot };
  // (straight the other way: about any axis across it)
  if (s < 1e-9) ax = Math.abs(a.x) < 0.9 ? { x: 0, y: -a.z, z: a.y } : { x: -a.y, y: a.x, z: 0 };
  const n = Math.hypot(ax.x, ax.y, ax.z), k = { x: ax.x / n, y: ax.y / n, z: ax.z / n }, ang = Math.atan2(s, c);
  // Rodrigues: the turn about k by ang, then the light's own turn
  const co = Math.cos(ang), si = Math.sin(ang), t = 1 - co;
  const q = [
    [t * k.x * k.x + co, t * k.x * k.y - si * k.z, t * k.x * k.z + si * k.y],
    [t * k.x * k.y + si * k.z, t * k.y * k.y + co, t * k.y * k.z - si * k.x],
    [t * k.x * k.z - si * k.y, t * k.y * k.z + si * k.x, t * k.z * k.z + co],
  ];
  const m = matOf(rot), out = q.map((r) => [0, 1, 2].map((j) => r[0] * m[0][j] + r[1] * m[1][j] + r[2] * m[2][j]));
  // (the same turn written two ways, each angle a whole turn either way: the one nearest to how it
  // was written before, so a small turn reads as one)
  const w = rotOf(out), r2 = (v: number) => Math.round(v * 100) / 100 || 0;
  const near = (v: number, to: number) => to + ((((v - to) % 360) + 540) % 360) - 180;
  const ways = [w, { yaw: w.yaw + 180, pitch: 180 - w.pitch, roll: w.roll + 180 }].map((x) => ({ yaw: near(x.yaw, rot.yaw), pitch: near(x.pitch, rot.pitch), roll: near(x.roll, rot.roll) }));
  const off = (x: Rot) => Math.abs(x.yaw - rot.yaw) + Math.abs(x.pitch - rot.pitch) + Math.abs(x.roll - rot.roll);
  const best = off(ways[0]) <= off(ways[1]) ? ways[0] : ways[1];
  return { yaw: r2(best.yaw), pitch: r2(best.pitch), roll: r2(best.roll) };
}
// The fixed lights in `moved` (as they were before) turned on `fixtures` (the show's own, written)
// so they light the spots they lit before. What it turned, by kind (for the toast).
export function keepFixedAims(fixtures: Fixture[], before: Fixture[], after: Rig, beforeRig: Rig): Partial<Record<FixtureKind, number>> {
  const out: Partial<Record<FixtureKind, number>> = {};
  for (const old of before) {
    const now = fixtures.find((f) => f.id === old.id), k = after.kindOf(old.id);
    if (!now || !turnsToAim(k)) continue;
    // (turned by hand too: that's the turn it was meant to get)
    if (JSON.stringify(old.rot ?? null) !== JSON.stringify(now.rot ?? null)) continue;
    const a = placeOf(old, k, beforeRig.room), b = placeOf(now, k, after.room);
    if (Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y, a.p.z - b.p.z) < 1e-4) continue;
    const spot = landing(a.p, axisOf(a.rot), beforeRig);
    if (!spot) continue;
    const rot = turnTowards(b.rot, { x: spot.x - b.p.x, y: spot.y - b.p.y, z: spot.z - b.p.z });
    if (JSON.stringify(rot) === JSON.stringify(now.rot ?? null)) continue;
    now.rot = rot;
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}
const KIND_NAME: Partial<Record<FixtureKind, string>> = { par: 'PAR', strobe: 'strobe', bar: 'bar', dimmer: 'light', other: 'light' };
// "3 PARs turned to keep their spots" ('' when none was)
export function turnedNote(t: Partial<Record<FixtureKind, number>> | undefined): string {
  const ks = Object.entries(t ?? {}).filter(([, n]) => n) as [FixtureKind, number][];
  const n = ks.reduce((a, [, x]) => a + x, 0);
  if (!n) return '';
  const name = ks.length === 1 ? KIND_NAME[ks[0][0]] ?? 'light' : 'light';
  return `${n} ${name}${n === 1 ? '' : 's'} turned to keep ${n === 1 ? 'its spot' : 'their spots'}`;
}

// what a toast says about the aims that didn't follow ('' when all did)
export function keptNote(k: KeptAims): string {
  const parts = [
    k.unreachable ? `${k.unreachable} aim${k.unreachable === 1 ? '' : 's'} out of reach` : '',
    k.shared ? `${k.shared} shared preset${k.shared === 1 ? '' : 's'} left as ${k.shared === 1 ? 'it was' : 'they were'}` : '',
  ];
  return parts.filter(Boolean).join(', ');
}
