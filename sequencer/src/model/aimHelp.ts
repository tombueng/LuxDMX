// Helpers for hanging and pointing the rig (the 3D stage's Aim, its Footprints):
// - can a head get to a spot at all: within its pan and tilt range, and with no truss in the way
//   of its beam (a head under the mid truss told to light the back of the stage would shine
//   straight into the back truss); `reachTo` says which, instead of a head quietly staying put
// - where a beam lands on the floor: the ellipse a cone makes on a level plane, worked out exactly
//   (`footprint`), so the 3D stage can lay every lit light's pool on the deck and show the coverage
//   and the gaps between them
import { sendTo, beamNow, type Rig } from './lineUp';
import type { PanTilt } from './fixtureSetup';
import type { Fixture } from './types';
import { RAD, type Seg, type V3 } from '../stage3d/geometry';
import type { RigPiece } from './rigPieces';

// ---- reach
export type Miss = 'range' | 'truss';
export interface Reach { v?: PanTilt; miss?: Miss; truss?: V3 }

// a truss is a 0.3 m box: a beam passing closer than this to its middle line goes through it
export const TRUSS_HIT = 0.2;
// (the first stretch of the beam is the head's own truss, the one it hangs from: not in the way)
const OWN = 0.8;

const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
const v3 = (p: [number, number, number]): V3 => ({ x: p[0], y: p[1], z: p[2] });

// closest points of two segments p0..p1 and q0..q1: how far apart, and how far along the first (0..1)
export function segGap(p0: V3, p1: V3, q0: V3, q1: V3): { d: number; s: number; at: V3 } {
  const u = sub(p1, p0), v = sub(q1, q0), w = sub(p0, q0);
  const a = dot(u, u), b = dot(u, v), c = dot(v, v), d = dot(u, w), e = dot(v, w), D = a * c - b * b;
  let s: number, t: number;
  if (D < 1e-9) { s = 0; t = c > 1e-9 ? e / c : 0; }
  else { s = (b * e - c * d) / D; t = (a * e - b * d) / D; }
  // (clamped to both segments, the other one worked out again for it)
  if (s < 0) s = 0; else if (s > 1) s = 1;
  t = c > 1e-9 ? (b * s + e) / c : 0;
  if (t < 0) { t = 0; s = a > 1e-9 ? Math.max(0, Math.min(1, -d / a)) : 0; }
  else if (t > 1) { t = 1; s = a > 1e-9 ? Math.max(0, Math.min(1, (b - d) / a)) : 0; }
  const P = { x: p0.x + u.x * s, y: p0.y + u.y * s, z: p0.z + u.z * s }, Q = { x: q0.x + v.x * t, y: q0.y + v.y * t, z: q0.z + v.z * t };
  return { d: Math.hypot(P.x - Q.x, P.y - Q.y, P.z - Q.z), s, at: P };
}

// every truss in the room as middle lines: the room's own (director.ts trussOf) and your own pieces
// (whose a..b is the bottom chord: the middle is 0.15 m above it)
export function trussLines(room: Seg[], own: RigPiece[] = []): [V3, V3][] {
  const out: [V3, V3][] = room.map(([a, b]) => [v3(a), v3(b)]);
  for (const p of own) if (p.kind === 'truss') out.push([{ ...p.a, y: p.a.y + 0.15 }, { ...p.b, y: p.b.y + 0.15 }]);
  return out;
}

// where on the beam from `from` to `at` a truss gets in the way, or undefined
export function blockedBy(from: V3, at: V3, truss: [V3, V3][]): V3 | undefined {
  const L = Math.hypot(at.x - from.x, at.y - from.y, at.z - from.z);
  if (L < 1e-6) return undefined;
  const s0 = Math.min(0.5, OWN / L);
  for (const [a, b] of truss) {
    const g = segGap(from, at, a, b);
    if (g.d < TRUSS_HIT && g.s > s0 && g.s < 1 - Math.min(0.5, 0.1 / L)) return g.at;
  }
  return undefined;
}

// Can head f point at `at`? Its pan and tilt for it if it can (the way the show sends them, `now`
// picks the nearest of the ways round); `miss` says why not: past its range, or a truss in the way
// (then `v` is there too: it can point there, the light just doesn't get through).
export function reachTo(f: Fixture, r: Rig, at: V3, now: PanTilt | undefined, truss: [V3, V3][]): Reach {
  const v = sendTo(f, r, at, now);
  if (!v) return { miss: 'range' };
  const hit = blockedBy(beamNow(f, r, v).from, at, truss);
  return hit ? { v, miss: 'truss', truss: hit } : { v };
}

// ---- footprints
// The pool of a cone of light on a level floor at height y: its middle (not where the beam's axis
// lands: the far half of the pool is longer than the near half), its half-lengths along and across
// (a: along the way the light shines, b: across), and which way `a` lies (yaw, radians, from +z to +x).
// A beam shining so flat that its far edge never comes down (the cone's edge level or above) has no
// ellipse: its far edge is cut at `reach` metres from the light's foot (open: true).
export interface Foot { c: V3; a: number; b: number; yaw: number; open?: boolean }
export function footprint(from: V3, dir: V3, deg: number, y: number, reach = 40): Foot | undefined {
  const h = from.y - y, n = Math.hypot(dir.x, dir.y, dir.z) || 1, dx = dir.x / n, dy = dir.y / n, dz = dir.z / n;
  if (h <= 0.01 || dy >= -0.02) return undefined;
  const al = Math.min(85, Math.max(0.2, deg / 2)) * RAD, th = Math.acos(Math.min(1, -dy));
  const L = Math.hypot(dx, dz), ux = L > 1e-6 ? dx / L : 0, uz = L > 1e-6 ? dz / L : 1;
  const yaw = Math.atan2(ux, uz);
  // (the two edges in the plane of the beam and the plumb line: from the light's foot, the near one
  // at h tan(th - al) (behind the foot when it leans less than half the beam), the far one at h tan(th + al))
  const near = h * Math.tan(th - al);
  let far: number, open = false;
  if (th + al >= 89.5 * RAD) { far = reach; open = true; }
  else far = Math.min(reach, h * Math.tan(th + al));
  if (far >= reach) open = true;
  const a = (far - near) / 2, mid = (far + near) / 2;
  // across: a cone's section at its middle (exact for an ellipse; an open one is given the width
  // the beam has where the axis lands)
  const cc = Math.cos(th - al) * Math.cos(th + al);
  const b = !open && cc > 1e-6 ? (h * Math.sin(al)) / Math.sqrt(cc) : (h / Math.cos(th)) * Math.tan(al);
  return { c: { x: from.x + ux * mid, y, z: from.z + uz * mid }, a, b, yaw, ...(open ? { open } : {}) };
}
// is p (on the floor) inside the pool: 0 the middle, 1 its edge
export function footAt(f: Foot, p: { x: number; z: number }): number {
  const dx = p.x - f.c.x, dz = p.z - f.c.z, s = Math.sin(f.yaw), c = Math.cos(f.yaw);
  const along = dx * s + dz * c, across = dx * c - dz * s;
  return Math.hypot(along / f.a, across / f.b);
}
