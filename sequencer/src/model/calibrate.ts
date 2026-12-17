// The sums behind lining heads up (lineUp.ts): a head's pose as numbers, where its beam goes for what
// its motors get, how far that is from a mark, and least squares (Levenberg-Marquardt).
import { headAngles, headLocal, pivotOf, toWorld, type Optics, type Rot, type V3 } from '../stage3d/geometry';

export interface Sighting { mark: V3; pan: number; tilt: number }   // the motors' pan and tilt, 0..1
// (panReversed, tiltReversed: the light's pan or tilt turns the other way round from its type's: the
// model's range counts backwards, the DMX stays)
export interface Pose { p: V3; rot: Rot; panOffset: number; tiltOffset: number; invertPan: boolean; invertTilt: boolean; panReversed?: boolean; tiltReversed?: boolean }
type M3 = number[][];
const RAD = Math.PI / 180;
const mul = (a: M3, b: M3): M3 => a.map((r) => [0, 1, 2].map((j) => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j]));
const rx = (a: number): M3 => { const c = Math.cos(a * RAD), s = Math.sin(a * RAD); return [[1, 0, 0], [0, c, -s], [0, s, c]]; };
const ry = (a: number): M3 => { const c = Math.cos(a * RAD), s = Math.sin(a * RAD); return [[c, 0, s], [0, 1, 0], [-s, 0, c]]; };
const rz = (a: number): M3 => { const c = Math.cos(a * RAD), s = Math.sin(a * RAD); return [[c, -s, 0], [s, c, 0], [0, 0, 1]]; };
// (geometry.ts' toWorld: roll, then pitch, then yaw)
export const matOf = (r: Rot): M3 => mul(ry(r.yaw), mul(rx(r.pitch), rz(r.roll)));
export function rotOf(m: M3): Rot {
  const sp = Math.max(-1, Math.min(1, -m[1][2])), pitch = Math.asin(sp) / RAD;
  if (Math.abs(sp) > 0.99999) return { yaw: (sp > 0 ? Math.atan2(m[0][1], m[0][0]) : Math.atan2(-m[0][1], m[0][0])) / RAD, pitch, roll: 0 };
  return { yaw: Math.atan2(m[0][2], m[2][2]) / RAD, pitch, roll: Math.atan2(m[1][0], m[1][1]) / RAD };
}

export const sub3 = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const len3 = (a: V3) => Math.hypot(a.x, a.y, a.z);
// q: [x, y, z, turn about own x, turn about own z, pan offset, tilt offset, pan range, tilt range]
// (the ranges as u: the range is the given one times e^tanh(u), so 0.37 to 2.7 times it, and 1 at 0)
const rangeOf = (u: number) => Math.exp(Math.tanh(u));
export type Ranged = Pose & { ks?: [number, number] };
export function poseOf(q: number[], r0: M3, inv: [boolean, boolean], rev: [boolean, boolean]): Ranged {
  return { p: { x: q[0], y: q[1], z: q[2] }, rot: rotOf(mul(r0, mul(rx(q[3]), rz(q[4])))), panOffset: q[5], tiltOffset: q[6], invertPan: inv[0], invertTilt: inv[1], panReversed: rev[0], tiltReversed: rev[1],
    ks: [rangeOf(q[7] ?? 0), rangeOf(q[8] ?? 0)] };
}
// (o's ranges as the light has them now, or as the fit has them; the pose says whether they count backwards)
function opticsFor(pose: Ranged, o: Optics): Optics {
  const [kp, kt] = pose.ks ?? [1, 1];
  return { ...o, panDeg: Math.abs(o.panDeg) * kp * (pose.panReversed ? -1 : 1), tiltDeg: Math.abs(o.tiltDeg) * kt * (pose.tiltReversed ? -1 : 1),
    panOffset: pose.panOffset, tiltOffset: pose.tiltOffset, invertPan: pose.invertPan, invertTilt: pose.invertTilt, swap: false };
}
export function beamOf(pose: Ranged, o: Optics, s: Sighting): { from: V3; dir: V3 } {
  const a = headAngles(s.pan, s.tilt, opticsFor(pose, o));
  return { from: pivotOf(pose.p, pose.rot), dir: toWorld(headLocal(a.p, a.t), pose.rot) };
}
// How far from the mark the model's beam goes by (m): the miss at the mark's distance.
export function missOf(pose: Ranged, o: Optics, s: Sighting): number {
  const { from, dir } = beamOf(pose, o, s), to = sub3(s.mark, from), along = to.x * dir.x + to.y * dir.y + to.z * dir.z;
  if (along <= 0) return len3(to) * 2;
  return len3(sub3(to, { x: dir.x * along, y: dir.y * along, z: dir.z * along }));
}

export function solveLinear(a: number[][], b: number[]): number[] | undefined {
  const n = b.length, m = a.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-14) return undefined;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = m[r][c] / m[c][c];
      for (let j = c; j <= n; j++) m[r][j] -= k * m[c][j];
    }
  }
  return m.map((r, i) => r[n] / r[i]);
}

// (`tol`: stop when a step gains less than this part of what's left)
export function lm(q0: number[], free: boolean[], cost: (q: number[]) => number[], tol = 0): { q: number[]; ss: number } {
  let q = [...q0], r = cost(q), ss = r.reduce((s, v) => s + v * v, 0), lambda = 1e-3;
  const H = [1e-5, 1e-5, 1e-5, 1e-4, 1e-4, 1e-4, 1e-4, 1e-5, 1e-5];
  const idx = free.map((f, i) => (f ? i : -1)).filter((i) => i >= 0);
  for (let it = 0; it < 200; it++) {
    const J = idx.map((i) => { const a = [...q], b = [...q]; a[i] += H[i]; b[i] -= H[i]; const ra = cost(a), rb = cost(b); return ra.map((v, k) => (v - rb[k]) / (2 * H[i])); });
    const JtJ = idx.map((_, i) => idx.map((_, j) => J[i].reduce((s, v, k) => s + v * J[j][k], 0)));
    const Jtr = idx.map((_, i) => J[i].reduce((s, v, k) => s + v * r[k], 0));
    let stepped = false;
    for (let tries = 0; tries < 12 && !stepped; tries++) {
      const A = JtJ.map((row, i) => row.map((v, j) => (i === j ? v + lambda * (v || 1e-9) : v)));
      const d = solveLinear(A, Jtr.map((v) => -v));
      if (!d) { lambda *= 10; continue; }
      const qn = [...q];
      idx.forEach((i, k) => (qn[i] += d[k]));
      const rn = cost(qn), sn = rn.reduce((s, v) => s + v * v, 0);
      if (sn < ss) {
        const done = (ss - sn < 1e-16 * (1 + ss) && Math.max(...d.map(Math.abs)) < 1e-9) || ss - sn < tol * (ss + 1e-3);
        q = qn; r = rn; ss = sn; lambda = Math.max(1e-9, lambda / 3); stepped = true;
        if (done) return { q, ss };
      } else lambda *= 8;
    }
    if (!stepped) break;
  }
  return { q, ss };
}

export const wrap = (a: number) => { const w = ((a % 360) + 540) % 360 - 180; return w === -180 ? 180 : w; };
const r3 = (v: number) => Math.round(v * 1000) / 1000 + 0;
const r2 = (v: number) => Math.round(v * 100) / 100 + 0;
// Rounded to what a show file keeps (mm, a hundredth of a degree); the offsets within a turn.
export function tidy(p: Pose): Pose {
  return {
    ...p, p: { x: r3(p.p.x), y: r3(p.p.y), z: r3(p.p.z) },
    rot: { yaw: r2(wrap(p.rot.yaw)), pitch: r2(p.rot.pitch), roll: r2(wrap(p.rot.roll)) },
    panOffset: r2(wrap(p.panOffset)), tiltOffset: r2(wrap(p.tiltOffset)),
  };
}
