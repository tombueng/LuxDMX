// The rig as CAD sees it, for the MVR and DXF exports: every light that's here tonight where it
// really is (its own 3D place, else where its kind puts it in the room), the trusses that carry
// lights (the room's own, and every piece of yours), your towers, and the deck's outline.
// Metres, the 3D stage's frame (y up, the audience at +z).
import type { Fixture, FixtureType, Show } from '../model/types';
import { kindOf, modeOf, typeMap, type FixtureKind } from '../model/library';
import { placeOf } from '../model/fixtureSetup';
import { DECK, TRUSS_HANG, roomFor, type Room, type Rot, type V3 } from '../stage3d/geometry';
import { cornersOf, deckSize, type RigDeck, type RigPiece, type RigTower, type RigTruss } from '../model/rigPieces';

export interface SceneLight { f: Fixture; t?: FixtureType; k: FixtureKind; p: V3; rot: Rot }
// a: b: the bottom chord's ends (as RigTruss); own: one of yours (else the room's)
export interface SceneTruss { id: string; name: string; a: V3; b: V3; own: boolean }
export interface SceneTower { id: string; name: string; at: { x: number; z: number }; h: number }
// a stage deck of yours: its middle, w across (x), d deep (z), its top h over the floor
export interface SceneDeck { id: string; name: string; at: { x: number; z: number }; w: number; d: number; h: number }
export interface RigScene {
  room: Room;
  lights: SceneLight[];
  trusses: SceneTruss[];
  towers: SceneTower[];
  decks: SceneDeck[];
  corners: V3[];                   // box corner blocks where your trusses' ends meet (bottom chord level)
  deck?: { x0: number; x1: number; z0: number; z1: number; y: number };
  absent: number;                  // lights not here tonight, left out
}

const near = (a: number, b: number, d: number) => Math.abs(a - b) <= d;
const len = (a: V3, b: V3) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
const metres = (m: number) => `${Math.round(m * 10) / 10} m`;

export function rigScene(show: Show): RigScene {
  const types = typeMap(show), s3 = show.settings.stage3d, room = roomFor(s3);
  const here = show.fixtures.filter((f) => !f.absent);
  const lights: SceneLight[] = here.map((f) => {
    const t = types.get(f.typeId), k = kindOf(modeOf(t, f.mode)), { p, rot } = placeOf(f, k, room);
    return { f, t, k, p, rot };
  });
  // the room's trusses that carry a light: the spans its frame has at that height, or (the hall,
  // the pub: hung from the roof) one across the stage as wide as the bill of materials counts it
  const trusses: SceneTruss[] = [];
  room.truss.forEach((t, i) => {
    if (!lights.some((l) => near(l.p.z, t.z, 0.5) && near(l.p.y, t.y - TRUSS_HANG, 0.5))) return;
    const mid = t.y + 0.15, name = room.truss.length > 1 ? `Room truss ${i + 1}` : 'Room truss';
    const spans = (room.frame ?? []).filter(([a, b]) => near(a[2], t.z, 0.05) && near(b[2], t.z, 0.05) && near(a[1], mid, 0.05) && near(b[1], mid, 0.05) && Math.abs(a[0] - b[0]) > 0.5);
    if (spans.length) spans.forEach(([a, b], j) => trusses.push({ id: `room${i + 1}${spans.length > 1 ? `.${j + 1}` : ''}`, name: `${name} (${metres(Math.abs(a[0] - b[0]))})`, a: { x: Math.min(a[0], b[0]), y: t.y, z: t.z }, b: { x: Math.max(a[0], b[0]), y: t.y, z: t.z }, own: false }));
    else {
      const w = room.id === 'hall' ? room.W + 1.8 : Math.min(2 * room.walls.x - 0.7, room.W + 2);
      trusses.push({ id: `room${i + 1}`, name: `${name} (${metres(w)})`, a: { x: -w / 2, y: t.y, z: t.z }, b: { x: w / 2, y: t.y, z: t.z }, own: false });
    }
  });
  const rig = (s3?.rig ?? []) as RigPiece[];
  for (const r of rig.filter((x): x is RigTruss => x.kind === 'truss')) trusses.push({ id: r.id, name: `Truss ${metres(len(r.a, r.b))}`, a: { ...r.a }, b: { ...r.b }, own: true });
  const towers = rig.filter((x): x is RigTower => x.kind === 'tower').map((r) => ({ id: r.id, name: `Tower ${metres(r.h)}`, at: { ...r.at }, h: r.h }));
  const decks = rig.filter((x): x is RigDeck => x.kind === 'deck').map((r) => ({ id: r.id, name: `Stage deck ${deckSize(r)?.label ?? `${r.w} x ${r.d} m`}, ${metres(r.h)} high`, at: { ...r.at }, w: r.w, d: r.d, h: r.h }));
  const d = room.deck;
  return {
    room, lights, trusses, towers, decks, corners: cornersOf(rig), absent: show.fixtures.length - here.length,
    ...(d.x > 0 && d.z1 > d.z0 ? { deck: { x0: -d.x, x1: d.x, z0: d.z0, z1: d.z1, y: DECK } } : {}),
  };
}
