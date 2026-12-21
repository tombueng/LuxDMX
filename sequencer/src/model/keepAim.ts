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
import type { PanTilt } from './fixtureSetup';
import { groundAt, type V3 } from '../stage3d/geometry';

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
// changing one for this light would move the others, so it's left as it was.
export interface KeptAims { changed: number; unreachable: number; shared: number }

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
// deck that moved lands the old spot on the old deck).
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
  return out;
}
// what a toast says about the aims that didn't follow ('' when all did)
export function keptNote(k: KeptAims): string {
  const parts = [
    k.unreachable ? `${k.unreachable} aim${k.unreachable === 1 ? '' : 's'} out of reach` : '',
    k.shared ? `${k.shared} shared preset${k.shared === 1 ? '' : 's'} left as ${k.shared === 1 ? 'it was' : 'they were'}` : '',
  ];
  return parts.filter(Boolean).join(', ');
}
