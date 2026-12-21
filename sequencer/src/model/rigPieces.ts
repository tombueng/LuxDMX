// Your own rig on the 3D stage (settings.stage3d.rig): pieces of truss and towers you put up and
// move round, besides (or instead of) the room's own. Metres, the 3D stage's frame (y up, the
// audience at +z).
// - a truss: straight 0.3 m box truss, `a` to `b` along its bottom chord (lights hang TRUSS_HANG
//   under that line, as on the room's trusses)
// - a tower: ground support at `at` on the floor, `h` high (its top), with a base plate
// - a deck: a stage deck (pro staging) standing on the floor on its legs, its middle at `at`, `w`
//   across (x) and `d` deep (z), its top `h` up. Turned a quarter: w and d swap (no turn of its own).
// Corner blocks aren't pieces: wherever two of your trusses' ends meet (cornersOf), a 0.3 m box
// corner is drawn, counted and exported there. Pull them apart and it's gone.
// Moving a truss takes what hangs on it along (every light within reach of its line, between its
// ends) and the towers standing under its ends. What happens to the hung heads' beams is the app's
// (app.lightsMoved: they stay on their spots, or move with it).
import { TRUSS_HANG, type V3 } from '../stage3d/geometry';

export interface RigTruss { id: string; kind: 'truss'; a: V3; b: V3 }
export interface RigTower { id: string; kind: 'tower'; at: { x: number; z: number }; h: number }
export interface RigDeck { id: string; kind: 'deck'; at: { x: number; z: number }; w: number; d: number; h: number }
export type RigPiece = RigTruss | RigTower | RigDeck;

// a light this close to a truss's bottom chord line hangs on it (a head clamped on sits TRUSS_HANG under it)
export const HANG_REACH = TRUSS_HANG + 0.15;
// a tower whose top is this close to a truss end stands under it
const UNDER = 0.35;
// how far a dropped light may be from the line it snaps onto (as for the room's trusses)
const SNAP = 0.4;

const r2 = (v: number) => Math.round(v * 100) / 100 + 0;
const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;

// where p is along a..b (0 at a, 1 at b, unclamped) and how far it is from the line there
export function alongLine(p: V3, a: V3, b: V3): { t: number; dist: number } {
  const ab = sub(b, a), l2 = dot(ab, ab);
  const t = l2 > 1e-9 ? dot(sub(p, a), ab) / l2 : 0;
  const q = { x: a.x + ab.x * t, y: a.y + ab.y * t, z: a.z + ab.z * t };
  return { t, dist: Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) };
}

// does a light at p hang on this truss? (near its line, between its ends: a few cm past an end still counts)
export function hangsOn(p: V3, t: RigTruss): boolean {
  const L = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y, t.b.z - t.a.z) || 1, m = 0.1 / L;
  const { t: k, dist } = alongLine(p, t.a, t.b);
  return k >= -m && k <= 1 + m && dist <= HANG_REACH;
}

// the lights hanging on a truss (ids, of those given with where they are now)
export function hungOn(t: RigTruss, lights: { id: string; p: V3 }[]): string[] {
  return lights.filter((f) => hangsOn(f.p, t)).map((f) => f.id);
}
// what a piece carries: the lights hanging on a truss, the lights standing on a deck (a tower: none)
export function carriedBy(p: RigPiece, lights: { id: string; p: V3 }[]): string[] {
  return p.kind === 'truss' ? hungOn(p, lights) : p.kind === 'deck' ? lights.filter((f) => standsOn(f.p, p)).map((f) => f.id) : [];
}

// the towers standing under a truss's ends
export function towersUnder(t: RigTruss, rig: RigPiece[]): string[] {
  return rig.filter((r): r is RigTower => r.kind === 'tower' && [t.a, t.b].some((e) => towerUnder(r, e))).map((r) => r.id);
}
// does this tower stand under that point of a truss's bottom chord (its top at the truss's top)?
export const towerUnder = (r: RigTower, e: V3) => Math.hypot(r.at.x - e.x, r.at.z - e.z) < UNDER && Math.abs(r.h - (e.y + 0.3)) < UNDER;

// a piece moved by d (a tower slides over the floor; up or down makes it taller or shorter: under a
// truss that went up, it goes up with it)
export function shifted(p: RigPiece, d: V3): RigPiece {
  if (p.kind === 'deck') return { ...p, at: { x: r2(p.at.x + d.x), z: r2(p.at.z + d.z) }, h: r2(Math.max(DECK_HEIGHTS[0], p.h + d.y)) };
  if (p.kind === 'truss') return { ...p, a: { x: r2(p.a.x + d.x), y: r2(p.a.y + d.y), z: r2(p.a.z + d.z) }, b: { x: r2(p.b.x + d.x), y: r2(p.b.y + d.y), z: r2(p.b.z + d.z) } };
  return { ...p, at: { x: r2(p.at.x + d.x), z: r2(p.at.z + d.z) }, h: r2(Math.max(0.5, p.h + d.y)) };
}

// what moving a piece by d does: the piece (and towers under a truss's ends) where they go, every
// light hanging on it where it goes. `hung`: the lights found on it before the move (hungOn).
export function moveRig(rig: RigPiece[], id: string, d: V3, start: { rig: RigPiece[]; lights: { id: string; p: V3 }[]; hung: string[]; towers: string[] }): { rig: RigPiece[]; lights: { id: string; p3: V3 }[] } {
  return moveSet(rig, [id, ...start.towers], d, start);
}
// What moving several pieces at once by d does (a whole structure, or a few picked with Shift): each
// of them from where it was when the move began, every light that was on any of them (`hung`) too
export function moveSet(rig: RigPiece[], ids: string[], d: V3, start: { rig: RigPiece[]; lights: { id: string; p: V3 }[]; hung: string[] }): { rig: RigPiece[]; lights: { id: string; p3: V3 }[] } {
  const was = new Map(start.rig.map((r) => [r.id, r]));
  const out = rig.map((r) => ids.includes(r.id) && was.has(r.id) ? shifted(was.get(r.id)!, d) : r);
  const lights = start.lights.filter((f) => start.hung.includes(f.id)).map((f) => ({ id: f.id, p3: { x: r2(f.p.x + d.x), y: r2(Math.max(0, f.p.y + d.y)), z: r2(f.p.z + d.z) } }));
  return { rig: out, lights };
}
// how far a set of pieces may go down: none of them into the floor (a truss's low end half a metre
// up, a tower at least that tall, a deck on its shortest legs). The lowest d.y allowed.
export function lowestDrop(rig: RigPiece[], ids: string[]): number {
  let m = -Infinity;
  for (const p of rig) if (ids.includes(p.id)) m = Math.max(m, p.kind === 'deck' ? DECK_HEIGHTS[0] - p.h : 0.5 - (p.kind === 'truss' ? Math.min(p.a.y, p.b.y) : p.h));
  return m;
}

// ---- structures: what's joined together
// do these two decks touch (butted edge to edge, along more than a centimetre)?
function touching(a: RigDeck, b: RigDeck) {
  const p = deckBox(a), q = deckBox(b), g = 0.02;
  const ox = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0), oz = Math.min(p.z1, q.z1) - Math.max(p.z0, q.z0);
  return (ox > 0.01 && oz > -g) || (oz > 0.01 && ox > -g);
}
// are these two pieces joined? trusses end to end (a corner), a tower under a truss's end, decks butted
function joinedTo(p: RigPiece, q: RigPiece): boolean {
  if (p.kind === 'truss' && q.kind === 'truss') return [p.a, p.b].some((e) => [q.a, q.b].some((f) => dist(e, f) <= JOINED));
  if (p.kind === 'truss' && q.kind === 'tower') return towerUnder(q, p.a) || towerUnder(q, p.b);
  if (p.kind === 'tower' && q.kind === 'truss') return joinedTo(q, p);
  if (p.kind === 'deck' && q.kind === 'deck') return touching(p, q);
  return false;
}
// The whole structure a piece is part of (its id first): every truss joined to it end to end, and on
// round the frame; the towers under their ends; decks butted onto each other. A piece on its own: itself.
export function connectedSet(rig: RigPiece[], id: string): string[] {
  const start = rig.find((r) => r.id === id);
  if (!start) return [];
  const out = [start], seen = new Set([id]);
  for (let i = 0; i < out.length; i++) {
    for (const q of rig) if (!seen.has(q.id) && joinedTo(out[i], q)) { seen.add(q.id); out.push(q); }
  }
  return out.map((p) => p.id);
}
// the middle of a set of pieces, seen from above: the middle of the box round all of them (a frame
// on four towers: its middle)
export function setCentre(rig: RigPiece[], ids: string[]): { x: number; z: number } {
  const xs: number[] = [], zs: number[] = [];
  for (const p of rig) {
    if (!ids.includes(p.id)) continue;
    if (p.kind === 'truss') { xs.push(p.a.x, p.b.x); zs.push(p.a.z, p.b.z); }
    else if (p.kind === 'tower') { xs.push(p.at.x); zs.push(p.at.z); }
    else { const b = deckBox(p); xs.push(b.x0, b.x1); zs.push(b.z0, b.z1); }
  }
  if (!xs.length) return { x: 0, z: 0 };
  return { x: r2((Math.min(...xs) + Math.max(...xs)) / 2), z: r2((Math.min(...zs) + Math.max(...zs)) / 2) };
}
// What turning a set of pieces by deg about its middle (setCentre, worked out from where they were)
// does: every truss's ends, every tower and every deck's middle go round it; a deck is a quarter
// turned more on an odd quarter (w and d swap: a set with a deck in it turns in quarters); every
// light that was on any of them goes round too, its yaw turned by as much
export function turnSet(rig: RigPiece[], ids: string[], deg: number, start: { rig: RigPiece[]; lights: { id: string; p: V3; yaw: number }[]; hung: string[] }): { rig: RigPiece[]; lights: { id: string; p3: V3; yaw: number }[] } {
  const c = setCentre(start.rig, ids), was = new Map(start.rig.map((r) => [r.id, r]));
  const odd = Math.abs(Math.round(deg / 90)) % 2 === 1;
  const round = (x: number, z: number) => { const q = turnAbout({ x, y: 0, z }, c, deg); return { x: q.x, z: q.z }; };
  const out = rig.map((r): RigPiece => {
    const w = was.get(r.id);
    if (!w || !ids.includes(r.id)) return r;
    if (w.kind === 'truss') return { ...w, a: turnAbout(w.a, c, deg), b: turnAbout(w.b, c, deg) };
    if (w.kind === 'tower') return { ...w, at: round(w.at.x, w.at.z) };
    return { ...w, at: round(w.at.x, w.at.z), w: odd ? w.d : w.w, d: odd ? w.w : w.d };
  });
  const lights = start.lights.filter((f) => start.hung.includes(f.id)).map((f) => ({ id: f.id, p3: turnAbout(f.p, c, deg), yaw: yawPlus(f.yaw, deg) }));
  return { rig: out, lights };
}
// which way a truss runs, seen from above: 0 across the stage (a to b towards +x), 90 going back
// (towards -z), as turnRig turns it; -180..180, a tenth of a degree
export const trussTurn = (t: RigTruss) => Math.round(Math.atan2(0 - (t.b.z - t.a.z), t.b.x - t.a.x) * 1800 / Math.PI) / 10 + 0;
// "Towers under both ends": a tower under each end of the truss that has none, its top at the truss's top
export function towersForEnds(rig: RigPiece[], id: string, seq?: RigSeq): RigTower[] {
  const t = rig.find((r): r is RigTruss => r.id === id && r.kind === 'truss');
  if (!t) return [];
  const towers = rig.filter((r): r is RigTower => r.kind === 'tower'), out: RigTower[] = [];
  for (const e of [t.a, t.b]) {
    if (towers.some((w) => towerUnder(w, e)) || out.some((w) => towerUnder(w, e))) continue;
    out.push({ id: pieceId([...rig, ...out], 'tower', seq), kind: 'tower', at: { x: r2(e.x), z: r2(e.z) }, h: r2(e.y + 0.3) });
  }
  return out;
}

// ---- lengths, turning, lights spread along it
// the standard lengths of F34 box truss (metres): what the length select offers
export const TRUSS_LENGTHS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12];
// a light spread on a truss stays this far in from its ends (room for the clamp and the end plate)
export const END_INSET = 0.25;
// turning a truss snaps to this many degrees (Shift: free)
export const TURN_SNAP = 15;

export const trussLen = (t: RigTruss) => Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y, t.b.z - t.a.z);
const mid = (t: RigTruss): V3 => ({ x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2, z: (t.a.z + t.b.z) / 2 });
const pointAt = (t: RigTruss, k: number): V3 => ({ x: t.a.x + (t.b.x - t.a.x) * k, y: t.a.y + (t.b.y - t.a.y) * k, z: t.a.z + (t.b.z - t.a.z) * k });
const rv = (p: V3): V3 => ({ x: r2(p.x), y: r2(p.y), z: r2(p.z) });

// the truss `len` long, keeping its middle and its direction
export function withLength(t: RigTruss, len: number): RigTruss {
  const m = mid(t), L = trussLen(t) || 1, h = len / 2 / L, d = sub(t.b, t.a);
  return { ...t, a: rv({ x: m.x - d.x * h, y: m.y - d.y * h, z: m.z - d.z * h }), b: rv({ x: m.x + d.x * h, y: m.y + d.y * h, z: m.z + d.z * h }) };
}

// n points evenly along a truss's bottom chord, the outer two END_INSET in from its ends (one: the middle)
export function spreadAlong(t: RigTruss, n: number, inset = END_INSET): V3[] {
  const L = trussLen(t) || 1, k0 = Math.min(0.5, inset / L);
  return Array.from({ length: n }, (_, i) => rv(pointAt(t, n === 1 ? 0.5 : k0 + (1 - 2 * k0) * i / (n - 1))));
}
// the lights in the order they sit along a truss (a to b): spread, they keep their order
export function orderAlong<T extends { p: V3 }>(t: RigTruss, lights: T[]): T[] {
  return [...lights].sort((x, y) => alongLine(x.p, t.a, t.b).t - alongLine(y.p, t.a, t.b).t);
}

// A truss made `len` long (its middle kept). The towers under its ends go to the new ends. The lights
// on it stay where they are while they're all still on it; one would be past an end, then they're
// spread out evenly along the new length instead (in their order, each as far under the line as it was).
export function resizeRig(rig: RigPiece[], id: string, len: number, lights: { id: string; p: V3 }[]): { rig: RigPiece[]; lights: { id: string; p3: V3 }[] } {
  const t = rig.find((r): r is RigTruss => r.id === id && r.kind === 'truss');
  if (!t) return { rig, lights: [] };
  const n = withLength(t, len), towers = towersUnder(t, rig);
  const da = sub(n.a, t.a), db = sub(n.b, t.b);
  const out = rig.map((r) => {
    if (r.id === id) return n;
    if (r.kind !== 'tower' || !towers.includes(r.id)) return r;
    const d = Math.hypot(r.at.x - t.a.x, r.at.z - t.a.z) <= Math.hypot(r.at.x - t.b.x, r.at.z - t.b.z) ? da : db;
    return shifted(r, d);
  });
  const on = lights.filter((f) => hangsOn(f.p, t)), L = len, k0 = END_INSET / L;
  const fits = on.every((f) => { const k = alongLine(f.p, n.a, n.b).t; return k >= k0 - 1e-6 && k <= 1 - k0 + 1e-6; });
  if (fits) return { rig: out, lights: [] };
  const pts = spreadAlong(n, on.length);
  return { rig: out, lights: orderAlong(t, on).map((f, i) => {
    const q = pointAt(t, alongLine(f.p, t.a, t.b).t), off = sub(f.p, q);
    return { id: f.id, p3: rv({ x: pts[i].x + off.x, y: pts[i].y + off.y, z: pts[i].z + off.z }) };
  }) };
}

// a turn in degrees, snapped to TURN_SNAP unless free; -180..180
export function snapTurn(deg: number, free = false): number {
  const d = free ? deg : Math.round(deg / TURN_SNAP) * TURN_SNAP;
  return Math.round((((((d + 180) % 360) + 360) % 360) - 180) * 10) / 10 + 0;
}
// p turned by deg about the vertical axis through c (as three.js turns about +y: x towards -z)
export function turnAbout(p: V3, c: { x: number; z: number }, deg: number): V3 {
  const r = deg * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r), x = p.x - c.x, z = p.z - c.z;
  return { x: r2(c.x + x * cs + z * sn), y: p.y, z: r2(c.z - x * sn + z * cs) };
}
// a yaw turned on by deg (a light's own turn, YXZ: turning it about the vertical adds to its yaw), -180..180
export const yawPlus = (yaw: number, deg: number) => Math.round((((((yaw + deg) + 180) % 360) + 360) % 360 - 180) * 10) / 10 + 0;

// What turning a truss by deg about its middle does: the truss, the towers under its ends (they go
// round with them), and every light that hung on it when the turn began: its place goes round and
// its yaw turns by as much. Like moveRig, each step goes from where it began (`start`).
export function turnRig(rig: RigPiece[], id: string, deg: number, start: { rig: RigPiece[]; lights: { id: string; p: V3; yaw: number }[]; hung: string[]; towers: string[] }): { rig: RigPiece[]; lights: { id: string; p3: V3; yaw: number }[] } {
  const dk = start.rig.find((r): r is RigDeck => r.id === id && r.kind === 'deck');
  if (dk) {
    // (a deck: quarter turns about its middle, w and d swap on an odd one; what stands on it goes round)
    const q = Math.round(deg / 90) * 90, odd = Math.abs(q / 90) % 2 === 1;
    const out = rig.map((r) => r.id === id ? { ...dk, w: odd ? dk.d : dk.w, d: odd ? dk.w : dk.d } : r);
    return { rig: out, lights: start.lights.filter((f) => start.hung.includes(f.id)).map((f) => ({ id: f.id, p3: turnAbout(f.p, dk.at, q), yaw: yawPlus(f.yaw, q) })) };
  }
  const t = start.rig.find((r): r is RigTruss => r.id === id && r.kind === 'truss');
  if (!t) return { rig, lights: [] };
  const c = mid(t), was = new Map(start.rig.map((r) => [r.id, r]));
  const out = rig.map((r) => {
    const w = was.get(r.id);
    if (r.id === id) return { ...t, a: turnAbout(t.a, c, deg), b: turnAbout(t.b, c, deg) };
    if (w?.kind === 'tower' && start.towers.includes(r.id)) { const q = turnAbout({ x: w.at.x, y: 0, z: w.at.z }, c, deg); return { ...w, at: { x: q.x, z: q.z } }; }
    return r;
  });
  const lights = start.lights.filter((f) => start.hung.includes(f.id)).map((f) => ({ id: f.id, p3: turnAbout(f.p, c, deg), yaw: yawPlus(f.yaw, deg) }));
  return { rig: out, lights };
}

// Where a light let go of near one of your trusses hangs: under the nearest point of its line
// (`hang`: how far under the bottom chord its origin sits). Undefined if none is close.
export function snapToRig(p: V3, rig: RigPiece[] | undefined, hang = TRUSS_HANG): { p: V3; d: number } | undefined {
  let best: { p: V3; d: number } | undefined;
  for (const t of rig ?? []) {
    if (t.kind !== 'truss') continue;
    const { t: k } = alongLine({ ...p, y: p.y + hang }, t.a, t.b), kk = Math.max(0, Math.min(1, k));
    const q = { x: t.a.x + (t.b.x - t.a.x) * kk, y: t.a.y + (t.b.y - t.a.y) * kk - hang, z: t.a.z + (t.b.z - t.a.z) * kk };
    const d = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
    if (d < SNAP && (!best || d < best.d)) best = { p: q, d };
  }
  return best;
}

// A new piece of truss: 4 m across the stage over its middle (`z`), its bottom chord at `y`; moved
// back a step for every one of yours already there, so they don't land inside each other
export function newTruss(rig: RigPiece[], y: number, z: number, len = 4, seq?: RigSeq): RigTruss {
  let zz = z;
  while (rig.some((r) => r.kind === 'truss' && Math.abs(r.a.z - zz) < 0.4 && Math.abs(r.b.z - zz) < 0.4 && Math.abs(r.a.y - y) < 0.5)) zz -= 0.75;
  return { id: pieceId(rig, 'truss', seq), kind: 'truss', a: { x: -len / 2, y: r2(y), z: r2(zz) }, b: { x: len / 2, y: r2(y), z: r2(zz) } };
}
// A new tower: under a truss's free end if one is given (its top at the truss's top), else at x, z
export function newTower(rig: RigPiece[], under: RigTruss | undefined, x: number, z: number, h: number, seq?: RigSeq): RigTower {
  const id = pieceId(rig, 'tower', seq);
  if (under) {
    const busy = towersUnder(under, rig).map((t) => rig.find((r) => r.id === t) as RigTower);
    const end = [under.a, under.b].find((e) => !busy.some((t) => Math.hypot(t.at.x - e.x, t.at.z - e.z) < UNDER)) ?? under.a;
    return { id, kind: 'tower', at: { x: r2(end.x), z: r2(end.z) }, h: r2(end.y + 0.3) };
  }
  return { id, kind: 'tower', at: { x: r2(x), z: r2(z) }, h: r2(h) };
}
// A new piece's id: its kind and a number never handed out in this show before (one past the
// highest there is or ever was: settings.stage3d.rigSeq). An id taken by a piece since deleted isn't
// used again: the MVR export's uuids come from the ids, and a new truss with an old one's id was
// that old truss to the CAD program the rig went back to.
export type RigSeq = Partial<Record<RigPiece['kind'], number>>;
const numOf = (id: string, kind: string) => { const m = new RegExp(`^${kind}(\\d+)$`).exec(id); return m ? +m[1] : 0; };
export function pieceId(rig: RigPiece[], kind: RigPiece['kind'], seq?: RigSeq) {
  let n = seq?.[kind] ?? 0;
  for (const r of rig) n = Math.max(n, numOf(r.id, kind));
  return `${kind}${n + 1}`;
}
// the counter after these pieces (each kind's highest number, never lower than it was)
export function seqAfter(rig: RigPiece[], seq?: RigSeq): RigSeq {
  const out: RigSeq = { ...seq };
  for (const r of rig) { const n = numOf(r.id, r.kind); if (n > (out[r.kind] ?? 0)) out[r.kind] = n; }
  return out;
}
// one read from a show file: whole numbers, 0 to 100000, for the kinds there are (or undefined)
export function mendSeq(v: unknown): RigSeq | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const out: RigSeq = {};
  for (const k of ['truss', 'tower', 'deck'] as const) { const n = (v as Record<string, unknown>)[k]; if (typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 100000) out[k] = n; }
  return Object.keys(out).length ? out : undefined;
}

// a piece read from a show file: well-formed, numbers in range, or undefined (left out)
const fin = (v: unknown, lim = 1000): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim;
const v3 = (v: unknown): v is V3 => !!v && typeof v === 'object' && ['x', 'y', 'z'].every((k) => fin((v as Record<string, unknown>)[k]));
export function mendPiece(p: unknown): RigPiece | undefined {
  if (!p || typeof p !== 'object') return undefined;
  const o = p as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id) return undefined;
  if (o.kind === 'truss' && v3(o.a) && v3(o.b) && Math.hypot(o.a.x - o.b.x, o.a.y - o.b.y, o.a.z - o.b.z) >= 0.2)
    return { id: o.id.slice(0, 40), kind: 'truss', a: { x: o.a.x, y: o.a.y, z: o.a.z }, b: { x: o.b.x, y: o.b.y, z: o.b.z } };
  const at = o.at as Record<string, unknown> | undefined;
  if (o.kind === 'tower' && at && fin(at.x) && fin(at.z) && fin(o.h, 50) && o.h >= 0.5) return { id: o.id.slice(0, 40), kind: 'tower', at: { x: at.x, z: at.z }, h: o.h };
  if (o.kind === 'deck' && at && fin(at.x) && fin(at.z) && fin(o.w, 20) && fin(o.d, 20) && fin(o.h, 5) && o.w >= 0.2 && o.d >= 0.2 && o.h >= 0)
    return { id: o.id.slice(0, 40), kind: 'deck', at: { x: at.x, z: at.z }, w: o.w, d: o.d, h: o.h };
  return undefined;
}

// ---- joints: truss ends meeting, box corners
// two truss ends this close are joined (one corner block there)
export const JOINED = 0.05;
// a truss end let go this close to another truss's end snaps onto it
export const JOIN_REACH = 0.3;
// a box corner block: a 0.3 m cube (F34), drawn round where the ends meet
export const CORNER = 0.3;
const dist = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export function trussEnds(rig: RigPiece[]): { id: string; end: 'a' | 'b'; p: V3 }[] {
  return rig.flatMap((r) => r.kind === 'truss' ? [{ id: r.id, end: 'a' as const, p: r.a }, { id: r.id, end: 'b' as const, p: r.b }] : []);
}
// Where your trusses' ends meet (two or more ends within JOINED of each other, of different
// trusses): one corner block each, at the first end's point (the bottom chord's line). Worked out
// from the pieces every time, so a joint pulled apart or a truss deleted takes its corner along.
export function cornersOf(rig: RigPiece[]): V3[] {
  const ends = trussEnds(rig), used = new Set<number>(), out: V3[] = [];
  ends.forEach((e, i) => {
    if (used.has(i)) return;
    const near = ends.map((o, j) => j).filter((j) => j !== i && !used.has(j) && ends[j].id !== e.id && dist(ends[j].p, e.p) <= JOINED);
    if (!near.length) return;
    used.add(i); near.forEach((j) => used.add(j));
    out.push({ ...e.p });
  });
  return out;
}
// a truss's end with no other truss joined to it ('b' if both are free); undefined if both are joined
export function freeEnd(t: RigTruss, rig: RigPiece[]): 'a' | 'b' | undefined {
  const others = trussEnds(rig).filter((e) => e.id !== t.id);
  const joined = (p: V3) => others.some((o) => dist(o.p, p) <= JOINED);
  return !joined(t.b) ? 'b' : !joined(t.a) ? 'a' : undefined;
}
// What holds your trusses up. An end is held by a tower under it; an end joined to another truss
// (a corner) is held by that one, as long as something in the frame they make together stands on
// a tower. What isn't held, by frame (the trusses joined end to end; one on its own is a frame of
// one): `points`, where a chain hoist has to go: every end on nothing, and in a frame with no tower
// at all every joint and free end, each once (a truss on its own: 2, a square of four: its 4
// corners). `none`: nothing in the frame stands on a tower. Frames that are held aren't listed.
export function unheld(rig: RigPiece[]): { ids: string[]; points: V3[]; none: boolean }[] {
  const ts = rig.filter((r): r is RigTruss => r.kind === 'truss'), towers = rig.filter((r): r is RigTower => r.kind === 'tower');
  const up = ts.map((_, i) => i), root = (i: number): number => (up[i] === i ? i : (up[i] = root(up[i])));
  const ends = (t: RigTruss) => [t.a, t.b];
  ts.forEach((t, i) => ts.forEach((o, j) => { if (j > i && ends(t).some((e) => ends(o).some((f) => dist(e, f) <= JOINED))) up[root(j)] = root(i); }));
  const held = (p: V3) => towers.some((w) => towerUnder(w, p));
  const joined = (i: number, p: V3) => ts.some((o, j) => j !== i && ends(o).some((f) => dist(f, p) <= JOINED));
  const out = new Map<number, { ids: string[]; points: V3[]; none: boolean }>();
  const frames = new Map<number, number[]>();
  ts.forEach((_, i) => frames.set(root(i), [...(frames.get(root(i)) ?? []), i]));
  for (const [r, members] of frames) {
    const none = !members.some((i) => ends(ts[i]).some(held));
    const points: V3[] = [];
    for (const i of members) for (const e of ends(ts[i])) {
      if (held(e) || (joined(i, e) && !none) || points.some((q) => dist(q, e) <= JOINED)) continue;
      points.push({ ...e });
    }
    if (points.length) out.set(r, { ids: members.map((i) => ts[i].id), points, none });
  }
  return [...out.values()];
}
// A truss moved to where its ends are now: if one of them is within JOIN_REACH of another truss's
// end (not one of `skip`, those move along), the offset that puts it right on it; the nearest wins
export function snapEnds(t: RigTruss, rig: RigPiece[], skip: string[] = []): V3 | undefined {
  let best: { d: number; v: V3 } | undefined;
  for (const e of [t.a, t.b]) for (const o of trussEnds(rig)) {
    if (o.id === t.id || skip.includes(o.id)) continue;
    const d = dist(o.p, e);
    if (d > 1e-6 && d <= JOIN_REACH && (!best || d < best.d)) best = { d, v: { x: o.p.x - e.x, y: o.p.y - e.y, z: o.p.z - e.z } };
  }
  return best?.v;
}
// "Add truss at its end": a new piece as long as the selected one, from its free end on, flat,
// turned left or right a quarter (as seen from above, going out along it) or straight on. Its first
// end joins the old one's (a corner there); its other end is free, so the next one goes on from it.
export function continueTruss(rig: RigPiece[], id: string, turn: 'left' | 'straight' | 'right', seq?: RigSeq): RigTruss | undefined {
  const t = rig.find((r): r is RigTruss => r.id === id && r.kind === 'truss');
  const end = t && freeEnd(t, rig);
  if (!t || !end) return undefined;
  const from = end === 'b' ? t.b : t.a, back = end === 'b' ? t.a : t.b;
  const hx = from.x - back.x, hz = from.z - back.z, hl = Math.hypot(hx, hz);
  if (hl < 0.05) return undefined;                // (one standing straight up: no way to go on from it)
  const deg = turn === 'left' ? 90 : turn === 'right' ? -90 : 0, len = trussLen(t);
  const dir = turnAbout({ x: hx / hl, y: 0, z: hz / hl }, { x: 0, z: 0 }, deg);
  const dl = Math.hypot(dir.x, dir.z) || 1;
  return { id: pieceId(rig, 'truss', seq), kind: 'truss', a: rv(from), b: rv({ x: from.x + dir.x / dl * len, y: from.y, z: from.z + dir.z / dl * len }) };
}

// ---- stage decks (pro staging: 2 x 1 m, 1 x 1 m and 2 x 0.5 m plates on legs)
export const DECK_SIZES: { w: number; d: number; label: string }[] = [{ w: 2, d: 1, label: '2 x 1 m' }, { w: 1, d: 1, label: '1 x 1 m' }, { w: 2, d: 0.5, label: '2 x 0.5 m' }];
// the standard leg heights (the deck's top over the floor)
export const DECK_HEIGHTS = [0.2, 0.4, 0.6, 0.8, 1];
// a deck's edge let go this close to another's snaps to it (butted, or flush with its edge)
export const DECK_SNAP = 0.3;
export const deckBox = (d: RigDeck) => ({ x0: d.at.x - d.w / 2, x1: d.at.x + d.w / 2, z0: d.at.z - d.d / 2, z1: d.at.z + d.d / 2 });
// its size as the select has it (2 x 1 m turned is still 2 x 1 m), or undefined for one of its own
export const deckSize = (d: RigDeck) => DECK_SIZES.find((s) => (near2(s.w, d.w) && near2(s.d, d.d)) || (near2(s.w, d.d) && near2(s.d, d.w)));
const near2 = (a: number, b: number) => Math.abs(a - b) < 0.005;
// on top of a deck: over it (a couple of cm past its edge still counts), standing on its top (a
// board's middle sits up to a metre higher)
export function standsOn(p: V3, d: RigDeck): boolean {
  const b = deckBox(d);
  return p.x >= b.x0 - 0.02 && p.x <= b.x1 + 0.02 && p.z >= b.z0 - 0.02 && p.z <= b.z1 + 0.02 && p.y >= d.h - 0.05 && p.y <= d.h + 1;
}
// do two decks overlap (more than a centimetre each way)?
function overlaps(a: { x0: number; x1: number; z0: number; z1: number }, b: { x0: number; x1: number; z0: number; z1: number }) {
  return Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.01 && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 0.01;
}
// Where a deck let go of comes to rest: each way (x, z) its edge snaps onto a neighbour's within
// DECK_SNAP, butted against it (edge to edge) or flush with it (front edges in a line); never
// into another deck. The most edges snapped wins, then the least it had to move.
export function snapDeck(d: RigDeck, rig: RigPiece[]): { x: number; z: number } {
  const others = rig.filter((r): r is RigDeck => r.kind === 'deck' && r.id !== d.id);
  if (!others.length) return { ...d.at };
  const xs: number[] = [], zs: number[] = [];
  for (const o of others) {
    const ob = deckBox(o);
    // (near enough the other way that they could touch)
    if (Math.abs(d.at.z - o.at.z) <= (d.d + o.d) / 2 + DECK_SNAP) xs.push(ob.x1 + d.w / 2, ob.x0 - d.w / 2, ob.x0 + d.w / 2, ob.x1 - d.w / 2);
    if (Math.abs(d.at.x - o.at.x) <= (d.w + o.w) / 2 + DECK_SNAP) zs.push(ob.z1 + d.d / 2, ob.z0 - d.d / 2, ob.z0 + d.d / 2, ob.z1 - d.d / 2);
  }
  const cx = [d.at.x, ...xs.filter((x) => Math.abs(x - d.at.x) <= DECK_SNAP)], cz = [d.at.z, ...zs.filter((z) => Math.abs(z - d.at.z) <= DECK_SNAP)];
  let best = { x: d.at.x, z: d.at.z }, score = -Infinity;
  for (const [i, x] of cx.entries()) for (const [j, z] of cz.entries()) {
    const b = deckBox({ ...d, at: { x, z } });
    if (others.some((o) => overlaps(b, deckBox(o)))) continue;
    const s = (i ? 1 : 0) + (j ? 1 : 0) - (Math.abs(x - d.at.x) + Math.abs(z - d.at.z)) / 10;
    if (s > score) { score = s; best = { x, z }; }
  }
  return { x: r2(best.x), z: r2(best.z) };
}
// A new deck: 2 x 1 m, `h` high, at x, z; where that's taken, butted on to the right of the last
// one there (so "Add deck" again and again lays a row)
export function newDeck(rig: RigPiece[], x: number, z: number, h = 0.4, size = DECK_SIZES[0], seq?: RigSeq): RigDeck {
  const d: RigDeck = { id: pieceId(rig, 'deck', seq), kind: 'deck', at: { x: r2(x), z: r2(z) }, w: size.w, d: size.d, h };
  const decks = rig.filter((r): r is RigDeck => r.kind === 'deck');
  for (let i = 0; i < 200 && decks.some((o) => overlaps(deckBox(d), deckBox(o))); i++) {
    const hit = decks.filter((o) => overlaps(deckBox(d), deckBox(o))).sort((a, b) => deckBox(b).x1 - deckBox(a).x1)[0];
    d.at = { x: r2(deckBox(hit).x1 + d.w / 2), z: d.at.z };
  }
  return d;
}
// a deck of another standard size (as turned as it was: one deeper than wide stays that way), its middle kept
export function withDeckSize(d: RigDeck, size: { w: number; d: number }): RigDeck {
  const turned = d.d > d.w + 0.005;
  return { ...d, w: turned ? size.d : size.w, d: turned ? size.w : size.d };
}
