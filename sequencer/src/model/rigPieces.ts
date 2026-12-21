// Your own rig on the 3D stage (settings.stage3d.rig): pieces of truss and towers you put up and
// move round, besides (or instead of) the room's own. Metres, the 3D stage's frame (y up, the
// audience at +z).
// - a truss: straight 0.3 m box truss, `a` to `b` along its bottom chord (lights hang TRUSS_HANG
//   under that line, as on the room's trusses)
// - a tower: ground support at `at` on the floor, `h` high (its top), with a base plate
// Moving a truss takes what hangs on it along (every light within reach of its line, between its
// ends) and the towers standing under its ends. What happens to the hung heads' beams is the app's
// (app.lightsMoved: they stay on their spots, or move with it).
import { TRUSS_HANG, type V3 } from '../stage3d/geometry';

export interface RigTruss { id: string; kind: 'truss'; a: V3; b: V3 }
export interface RigTower { id: string; kind: 'tower'; at: { x: number; z: number }; h: number }
export type RigPiece = RigTruss | RigTower;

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

// the towers standing under a truss's ends
export function towersUnder(t: RigTruss, rig: RigPiece[]): string[] {
  return rig.filter((r): r is RigTower => r.kind === 'tower' && [t.a, t.b].some((e) => Math.hypot(r.at.x - e.x, r.at.z - e.z) < UNDER && Math.abs(r.h - (e.y + 0.3)) < UNDER)).map((r) => r.id);
}

// a piece moved by d (a tower slides over the floor; up or down makes it taller or shorter: under a
// truss that went up, it goes up with it)
export function shifted(p: RigPiece, d: V3): RigPiece {
  if (p.kind === 'truss') return { ...p, a: { x: r2(p.a.x + d.x), y: r2(p.a.y + d.y), z: r2(p.a.z + d.z) }, b: { x: r2(p.b.x + d.x), y: r2(p.b.y + d.y), z: r2(p.b.z + d.z) } };
  return { ...p, at: { x: r2(p.at.x + d.x), z: r2(p.at.z + d.z) }, h: r2(Math.max(0.5, p.h + d.y)) };
}

// what moving a piece by d does: the piece (and towers under a truss's ends) where they go, every
// light hanging on it where it goes. `hung`: the lights found on it before the move (hungOn).
export function moveRig(rig: RigPiece[], id: string, d: V3, start: { rig: RigPiece[]; lights: { id: string; p: V3 }[]; hung: string[]; towers: string[] }): { rig: RigPiece[]; lights: { id: string; p3: V3 }[] } {
  const was = new Map(start.rig.map((r) => [r.id, r]));
  const out = rig.map((r) => (r.id === id || start.towers.includes(r.id)) && was.has(r.id) ? shifted(was.get(r.id)!, d) : r);
  const lights = start.lights.filter((f) => start.hung.includes(f.id)).map((f) => ({ id: f.id, p3: { x: r2(f.p.x + d.x), y: r2(Math.max(0, f.p.y + d.y)), z: r2(f.p.z + d.z) } }));
  return { rig: out, lights };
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
export function newTruss(rig: RigPiece[], y: number, z: number, len = 4): RigTruss {
  let zz = z;
  while (rig.some((r) => r.kind === 'truss' && Math.abs(r.a.z - zz) < 0.4 && Math.abs(r.b.z - zz) < 0.4 && Math.abs(r.a.y - y) < 0.5)) zz -= 0.75;
  return { id: pieceId(rig, 'truss'), kind: 'truss', a: { x: -len / 2, y: r2(y), z: r2(zz) }, b: { x: len / 2, y: r2(y), z: r2(zz) } };
}
// A new tower: under a truss's free end if one is given (its top at the truss's top), else at x, z
export function newTower(rig: RigPiece[], under: RigTruss | undefined, x: number, z: number, h: number): RigTower {
  const id = pieceId(rig, 'tower');
  if (under) {
    const busy = towersUnder(under, rig).map((t) => rig.find((r) => r.id === t) as RigTower);
    const end = [under.a, under.b].find((e) => !busy.some((t) => Math.hypot(t.at.x - e.x, t.at.z - e.z) < UNDER)) ?? under.a;
    return { id, kind: 'tower', at: { x: r2(end.x), z: r2(end.z) }, h: r2(end.y + 0.3) };
  }
  return { id, kind: 'tower', at: { x: r2(x), z: r2(z) }, h: r2(h) };
}
function pieceId(rig: RigPiece[], kind: string) {
  for (let i = 1; ; i++) if (!rig.some((r) => r.id === `${kind}${i}`)) return `${kind}${i}`;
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
  return undefined;
}
