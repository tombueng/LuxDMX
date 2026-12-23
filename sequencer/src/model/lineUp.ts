// Lining moving heads up with the real stage from as few marks as possible (ui/LineUp.svelte).
//
// calibrate.ts finds a head from its marks alone, so it needs four of them. Here what's known anyway
// counts too: where the show says it hangs (off by half a metre, say, or a few centimetres when that
// was measured), that a clamped head hangs within a few degrees of straight, how heads that were
// lined up before on the same truss turned out. Each mark then only has to put right what's still
// unsure: one mark gets the direction, two the place as well, a third and a fourth make it exact.
// How sure it is comes out of the same sums (the spread of the answer), and with it which mark
// would help most next.
//
// What's kept on the light (Fixture.lined) is what was measured, not only the answer: a mark that
// turns out to be somewhere else, or one head bumped in the afternoon, is one thing to put right and
// everything is worked out again.
import { beamDir, pivotOf, type DeckTop, type Optics, type Room, type Rot, type V3 } from '../stage3d/geometry';
import { aimAt } from '../stage3d/geometry';
import { beamOf, lm, matOf, missOf, poseOf, solveLinear, sub3, tidy, wrap, type Pose, type Sighting } from './calibrate';
import { opticsOf, placeOf, upOf, type PanTilt } from './fixtureSetup';
import { worldToPlan } from '../stage3d/geometry';
import type { FixtureKind } from './library';
import type { Fixture, FixtureType, Preset, StageMark, Values } from './types';

const RAD = Math.PI / 180;
type P = { x: number; y: number; z: number };

// ---- what the motors get, 0..1 on the wire: kept instead of a cue's value, so a later change of
// invert or swap doesn't make the measurement mean something else
type Wired = Pick<Fixture, 'swapPanTilt' | 'invertPan' | 'invertTilt'>;
export function toWire(f: Wired, v: PanTilt): PanTilt {
  const p = f.swapPanTilt ? v.tilt : v.pan, t = f.swapPanTilt ? v.pan : v.tilt;
  return { pan: f.invertPan ? 1 - p : p, tilt: f.invertTilt ? 1 - t : t };
}
export function fromWire(f: Wired, w: PanTilt): PanTilt {
  const p = f.invertPan ? 1 - w.pan : w.pan, t = f.invertTilt ? 1 - w.tilt : w.tilt;
  return f.swapPanTilt ? { pan: t, tilt: p } : { pan: p, tilt: t };
}

// ---- one head
// how well what's known is known (one sigma): the place in metres, its turns in degrees
// (`range`: how far pan and tilt go, as a part of it: a generic type says 540 and 270 for a head that
// may well do 630 and 250)
export interface Known { place: number; height: number; turn: number; pan: number; tilt: number; way: number; range: number }
export const ROUGH: Known = { place: 0.6, height: 0.4, turn: 3, pan: 120, tilt: 5, way: 4, range: 0.01 };
export const ANY_RANGE = 0.07;
export const MEASURED: Known = { ...ROUGH, place: 0.08, height: 0.08 };
// steering a beam onto a piece of tape by eye: in degrees from afar, and never better than a hand's
// width on the floor (m): on a small stage under a low truss that's a degree and more
const EYE = 0.4, HAND = 0.05;

export interface Lined extends Pose {
  errs: number[];                 // how far off each mark it still is (m)
  spread: (at: V3) => number;     // how far off it may be at a spot (m, one sigma)
  far?: boolean;                  // it's well away from what was known: not sure before a fifth mark says so too
  odd?: boolean;                  // it only fits hung quite differently from what the show says
  panDeg?: number; tiltDeg?: number;   // its real ranges, when the marks could tell
}

// `start` is where the show says it is, `expect` what its offsets are likely to be (other heads of the rig)
// (the same head asked about again and again while its dialog is open: the last few hundred answers kept)
const memo = new Map<string, Lined>();
export function lineUp(start: Pose, o: Optics, seen: Sighting[], known: Known = ROUGH): Lined | undefined {
  if (!seen.length) return undefined;
  const key = JSON.stringify([start, o.panDeg, o.tiltDeg, seen, known]), had = memo.get(key);
  if (had) return had;
  const q = work(start, o, seen, known);
  if (memo.size > 400) memo.delete(memo.keys().next().value!);
  if (q) memo.set(key, q);
  return q;
}
const FREE = [true, true, true, true, true, true, true, false, false], RANGES = [...FREE.slice(0, 7), true, true];
const TURNED = { yaw: 0, pitch: 180, roll: 0 };
// what it costs: how far the beams miss the marks, and how far it is from what's known
function costOf(start: Pose, r0: number[][], o: Optics, seen: Sighting[], known: Known, rev: [boolean, boolean], place = true) {
  return (q: number[]): number[] => {
    const pose = poseOf(q, r0, [false, false], rev), out: number[] = [];
    for (const s of seen) {
      const { from, dir } = beamOf(pose, o, s), to = sub3(s.mark, from), l = Math.hypot(to.x, to.y, to.z) || 1, eye = Math.max(EYE * RAD, HAND / l);
      out.push((dir.x - to.x / l) / eye, (dir.y - to.y / l) / eye, (dir.z - to.z / l) / eye);
    }
    if (place) out.push((q[0] - start.p.x) / known.place, (q[1] - start.p.y) / known.height, (q[2] - start.p.z) / known.place,
      q[3] / known.turn, q[4] / known.turn, wrap(q[5] - start.panOffset) / known.pan, (q[6] - start.tiltOffset) / known.tilt, q[7] / known.range, q[8] / known.range);
    return out;
  };
}
type Best = { q: number[]; ss: number; rev: [boolean, boolean]; r0: number[][] };
function solve(start: Pose, r0: number[][], o: Optics, seen: Sighting[], known: Known): Best {
  let best: Best | undefined;
  const was: [boolean, boolean] = [!!start.panReversed, !!start.tiltReversed];
  for (const rev of [was, [!was[0], was[1]]] as [boolean, boolean][]) {
    const f = costOf(start, r0, o, seen, known, rev), pay = rev[0] !== was[0] ? known.way * known.way : 0;
    for (const dp of [0, 90, 180, -90]) {
      const r = lm([start.p.x, start.p.y, start.p.z, 0, 0, start.panOffset + dp, start.tiltOffset, 0, 0], FREE, f, 1e-6);
      if (!best || r.ss + pay < best.ss) best = { q: r.q, ss: r.ss + pay, rev, r0 };
    }
  }
  return best!;
}
function work(start: Pose, o: Optics, seen: Sighting[], known: Known): Lined | undefined {
  const oo: Optics = { ...o, invertPan: false, invertTilt: false }, r0 = matOf(start.rot);
  let best = solve(start, r0, oo, seen, known), k = known;
  // Its ranges: only other than what its type says when the marks clearly want it (four marks or
  // more: three can always be met by moving it a little)
  const ranged = (b: Best, kn: Known): Best => {
    if (seen.length < 4 || b.ss < 20) return b;
    const pay = b.rev[0] !== !!start.panReversed ? kn.way * kn.way : 0;
    const r = lm(b.q, RANGES, costOf(start, b.r0, oo, seen, { ...kn, range: Math.max(kn.range, ANY_RANGE) }, b.rev), 1e-7);
    return r.ss + pay < b.ss * 0.5 ? { ...b, q: r.q, ss: r.ss + pay } : b;
  };
  const worst = (b: Best) => { const ps = poseOf(b.q, b.r0, [false, false], b.rev); return Math.max(...seen.map((s) => missOf(ps, oo, s))); };
  best = ranged(best, known);
  // Marks that still don't meet with what's known: perhaps it isn't so. It may hang metres away, or
  // stand where the show has it hung; taken only when that's much better.
  if (seen.length >= 4 && (worst(best) > 0.2 || best.ss > 25)) {
    const far: Known = { ...known, place: 3, height: 3, turn: 15, tilt: 10 }, over = matOf(start.rot).map((r) => [0, 1, 2].map((j) => r[0] * F[0][j] + r[1] * F[1][j] + r[2] * F[2][j]));
    for (const r of [r0, over]) {
      const b = ranged(solve(start, r, oo, seen, far), far);
      if (worst(b) < worst(best) * 0.5) { best = b; k = far; }
    }
  }
  const raw = poseOf(best.q, best.r0, [false, false], best.rev), ks = raw.ks!;
  const panDeg = Math.round(Math.abs(oo.panDeg) * ks[0]), tiltDeg = Math.round(Math.abs(oo.tiltDeg) * ks[1]);
  const measured = Math.abs(best.q[7]) > 1e-9 || Math.abs(best.q[8]) > 1e-9;
  const op: Optics = measured ? { ...oo, panDeg, tiltDeg } : { ...oo, panDeg: Math.abs(oo.panDeg), tiltDeg: Math.abs(oo.tiltDeg) };
  const { ks: _k, ...plain } = raw, pose = tidy(plain);
  const ua = upOf(start.rot), ub = upOf(pose.rot), odd = ua.x * ub.x + ua.y * ub.y + ua.z * ub.z < 0.5;
  const errs = seen.map((s) => missOf(pose, op, s));
  // The spread of the answer: the inverse of J'J at the solution, carried over to where the beam
  // lands when the head is sent to a spot.
  const rev = best.rev, rp = matOf(pose.rot), q0 = [pose.p.x, pose.p.y, pose.p.z, 0, 0, pose.panOffset, pose.tiltOffset, 0, 0];
  const jac = (f: (q: number[]) => number[]) => H.map((h, i) => { const a = [...q0], b = [...q0]; a[i] += h; b[i] -= h; const ra = f(a), rb = f(b); return ra.map((v, m) => (v - rb[m]) / (2 * h)); });
  const sig = [k.place, k.height, k.place, k.turn, k.turn, k.pan, k.tilt, k.range, k.range];
  const J = jac(costOf(start, rp, op, seen, k, rev, false));
  const N = H.map((_, i) => H.map((__, j) => J[i].reduce((s, v, m) => s + v * J[j][m], 0) + (i === j ? 1 / (sig[i] * sig[i]) : 0)));
  const C = H.map((_, i) => solveLinear(N, H.map((__, j) => (i === j ? 1 : 0))) ?? H.map(() => 0));
  const spread = (at: V3): number => {
    const a = aimAt(pose.p, pose.rot, at, { ...op, panDeg: op.panDeg * (rev[0] ? -1 : 1), tiltDeg: op.tiltDeg * (rev[1] ? -1 : 1), panOffset: pose.panOffset, tiltOffset: pose.tiltOffset });
    if (!a) return Infinity;
    const G = jac((q) => {
      const { from, dir } = beamOf(poseOf(q, rp, [false, false], rev), op, { mark: at, ...a }), to = sub3(at, from), m = to.x * dir.x + to.y * dir.y + to.z * dir.z;
      return [to.x - dir.x * m, to.y - dir.y * m, to.z - dir.z * m];
    });
    let v = 0;
    for (let d = 0; d < 3; d++) for (let i = 0; i < H.length; i++) for (let j = 0; j < H.length; j++) v += G[i][d] * C[i][j] * G[j][d];
    return Math.sqrt(Math.max(0, v));
  };
  return { ...pose, errs, spread, ...(odd ? { odd } : {}), ...(best.ss > 25 || k !== known ? { far: true } : {}), ...(measured ? { panDeg, tiltDeg } : {}) };
}
const H = [1e-4, 1e-4, 1e-4, 1e-3, 1e-3, 1e-3, 1e-3, 1e-5, 1e-5];
const F = matOf(TURNED);

// ---- the heads of a show
// pieces: your own rig on the 3D stage (settings.stage3d.rig): its decks are ground where beams land
export interface Rig { fixtures: Fixture[]; typeOf: (id: string) => FixtureType | undefined; kindOf: (id: string) => FixtureKind; room: Room; marks: StageMark[]; pieces?: readonly DeckTop[] }
const near = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.005;
const sameTurn = (a: Rot, b: Rot) => { const u = matOf(a), v = matOf(b); return u.every((r, i) => r.every((x, j) => Math.abs(x - v[i][j]) < 0.002)); };
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

// moved or turned by hand since it was lined up: what was measured is for another place
export function movedSince(f: Fixture, r: Rig): boolean {
  if (!f.lined?.at) return false;
  const now = placeOf(f, r.kindOf(f.id), r.room);
  return !near(now.p, f.lined.at.p) || !sameTurn(now.rot, f.lined.at.rot);
}
const seenOf = (f: Fixture, marks: StageMark[]): { id: string; s: Sighting }[] =>
  marks.flatMap((m) => { const w = f.lined?.seen[m.id]; return w ? [{ id: m.id, s: { mark: m.p, pan: w.pan, tilt: w.tilt } }] : []; });
export const marksSeen = (f: Fixture, marks: StageMark[]) => seenOf(f, marks).map((x) => x.id);

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };
// What the heads lined up so far say about one that isn't: hung the same way at about the same
// height, they're usually off by the same (the truss is lower than the plan says, every clamp
// turned alike).
export function learned(f: Fixture, r: Rig): { dy: number; dz: number; pan: number; tilt: number; reversed: boolean; n: number } | undefined {
  const me = f.lined?.base ?? placeOf(f, r.kindOf(f.id), r.room), up = upOf(me.rot);
  const like = r.fixtures.filter((g) => g.id !== f.id && g.typeId === f.typeId && g.lined?.at && marksSeen(g, r.marks).length >= 2).filter((g) => {
    const b = g.lined!.base, u = upOf(b.rot);
    return Math.abs(b.p.y - me.p.y) < 0.3 && Math.abs(b.p.z - me.p.z) < 0.5 && u.x * up.x + u.y * up.y + u.z * up.z > 0.95 && sameTurn(b.rot, me.rot);
  });
  if (!like.length) return undefined;
  const pans = like.map((g) => g.panOffset ?? 0), p0 = pans[0];
  // (they must agree on the pan: a rig with clamps every which way says nothing about the next one)
  const agree = pans.every((p) => Math.abs(wrap(p - p0)) < 25);
  return { dy: median(like.map((g) => g.lined!.at!.p.y - g.lined!.base.p.y)), dz: median(like.map((g) => g.lined!.at!.p.z - g.lined!.base.p.z)),
    pan: agree ? p0 + median(pans.map((p) => wrap(p - p0))) : 0, tilt: agree ? median(like.map((g) => g.tiltOffset ?? 0)) : 0, reversed: agree && like.every((g) => !!g.panReversed), n: agree ? like.length : 0 };
}

// where the show should look for a head that isn't lined up yet: as it's placed, put right by what
// the others taught
export function guessOf(f: Fixture, r: Rig): Pose {
  const now = placeOf(f, r.kindOf(f.id), r.room), was = !f.lined?.at && Object.keys(f.lined?.seen ?? {}).length === 0 ? learned(f, r) : undefined;
  const pose: Pose = { ...now, panOffset: f.panOffset ?? 0, tiltOffset: f.tiltOffset ?? 0, invertPan: false, invertTilt: false, panReversed: !!f.panReversed, tiltReversed: !!f.tiltReversed };
  if (!was || f.panOffset || f.tiltOffset) return pose;
  return { ...pose, p: { ...pose.p, y: pose.p.y + was.dy, z: pose.p.z + was.dz }, ...(was.n ? { panOffset: was.pan, tiltOffset: was.tilt, panReversed: was.reversed } : {}) };
}
// what a cue sends to point a head at a spot, by the best the show knows
export function sendTo(f: Fixture, r: Rig, at: V3, now: PanTilt = { pan: 0.5, tilt: 0.5 }): PanTilt | undefined {
  const g = guessOf(f, r), o = opticsOf({ ...f, invertPan: false, invertTilt: false, panReversed: g.panReversed, tiltReversed: g.tiltReversed, panOffset: g.panOffset, tiltOffset: g.tiltOffset }, r.typeOf(f.id));
  const w = aimAt(g.p, g.rot, at, o, toWire(f, now));
  return w && fromWire(f, w);
}
// where its beam goes for what a cue sends
export function beamNow(f: Fixture, r: Rig, v: PanTilt): { from: V3; dir: V3 } {
  const g = guessOf(f, r), o = opticsOf({ ...f, invertPan: false, invertTilt: false, panReversed: g.panReversed, tiltReversed: g.tiltReversed, panOffset: g.panOffset, tiltOffset: g.tiltOffset }, r.typeOf(f.id)), w = toWire(f, v);
  return { from: pivotOf(g.p, g.rot), dir: beamDir(w.pan, w.tilt, g.rot, o) };
}

function fitOf(f: Fixture, r: Rig): Lined | undefined {
  const l = f.lined;
  if (!l) return undefined;
  const seen = seenOf(f, r.marks).map((x) => x.s);
  if (!seen.length) return undefined;
  // (its ranges as they were before the marks measured them, unless they were set by hand since)
  const g = l.range && f.panDeg === l.range.now[0] && f.tiltDeg === l.range.now[1] ? { ...f, panDeg: l.range.was[0], tiltDeg: l.range.was[1] } : f;
  const t = r.typeOf(f.id), says = (!!g.panDeg && !!g.tiltDeg) || (t?.source !== 'generic' && !!t?.physical?.panDeg && !!t.physical.tiltDeg);   // (a generic head's range is a typical one: still a guess)
  // (what the others taught: only while it has few marks of its own)
  const had = seen.length < 3 ? learned(f, r) : undefined, k = { ...(l.sure ? MEASURED : ROUGH), ...(says ? {} : { range: ANY_RANGE }) };
  const start: Pose = { p: { ...l.base.p }, rot: { ...l.base.rot }, panOffset: 0, tiltOffset: 0, invertPan: false, invertTilt: false, panReversed: !!l.rev, tiltReversed: !!f.tiltReversed };
  let known = k;
  if (had && !l.sure) {
    start.p.y += had.dy; start.p.z += had.dz;
    known = { ...known, height: 0.15, place: 0.4 };
  }
  if (had?.n) { start.panOffset = had.pan; start.tiltOffset = had.tilt; known = { ...known, pan: 40 }; if (had.reversed) start.panReversed = true; }
  return lineUp(start, opticsOf({ ...g, panReversed: false, tiltReversed: false, invertPan: false, invertTilt: false, panOffset: 0, tiltOffset: 0 }, t), seen, known);
}

// Works a head out again from everything it was seen on, and writes it on the light. With nothing
// seen it's back where it was before.
export function workOut(f: Fixture, r: Rig): Lined | undefined {
  const l = f.lined;
  if (!l) return undefined;
  if (!Object.keys(l.seen).length) {
    if (l.range && f.panDeg === l.range.now[0] && f.tiltDeg === l.range.now[1]) giveRange(f, l.range.was);
    f.p3 = copy(l.base.p); f.rot = copy(l.base.rot); delete f.panOffset; delete f.tiltOffset; delete f.lined;
    if (l.rev) f.panReversed = true; else delete f.panReversed;
    onPlan(f, r.room);
    return undefined;
  }
  const q = fitOf(f, r);
  if (!q) return undefined;
  f.p3 = { ...q.p }; f.rot = { ...q.rot };
  if (q.panOffset) f.panOffset = q.panOffset; else delete f.panOffset;
  if (q.tiltOffset) f.tiltOffset = q.tiltOffset; else delete f.tiltOffset;
  if (q.panReversed) f.panReversed = true; else delete f.panReversed;
  if (q.tiltReversed) f.tiltReversed = true; else delete f.tiltReversed;
  const mine = l.range && f.panDeg === l.range.now[0] && f.tiltDeg === l.range.now[1];
  if (mine) giveRange(f, l.range!.was);
  if (q.panDeg && q.tiltDeg) { l.range = { was: [f.panDeg ?? 0, f.tiltDeg ?? 0], now: [q.panDeg, q.tiltDeg] }; giveRange(f, l.range.now); } else delete l.range;
  l.at = { p: { ...q.p }, rot: { ...q.rot } };
  onPlan(f, r.room);
  return q;
}
const giveRange = (f: Fixture, [p, t]: [number, number]) => { if (p) f.panDeg = p; else delete f.panDeg; if (t) f.tiltDeg = t; else delete f.tiltDeg; };
function onPlan(f: Fixture, room: Room) { if (f.p3) { const pl = worldToPlan(f.p3.x, f.p3.z, room); f.x = pl.x; f.y = pl.y; } }

// "it's on the mark": kept, and worked out
export function seeMark(f: Fixture, r: Rig, mark: string, v: PanTilt): Lined | undefined {
  if (!f.lined || movedSince(f, r)) {
    const now = placeOf(f, r.kindOf(f.id), r.room);
    f.lined = { base: copy(now), seen: {}, ...(f.panReversed ? { rev: true } : {}) };
  }
  f.lined.seen[mark] = toWire(f, v);
  return workOut(f, r);
}
export function unseeMark(f: Fixture, r: Rig, mark: string) { if (f.lined) { delete f.lined.seen[mark]; workOut(f, r); } }
// Moved in the show since: the real one too (`keep` false: what was measured is for another place), or
// not (it goes back to where the marks have it)
export function fromHere(f: Fixture, r: Rig, keep: boolean) {
  if (!f.lined) return;
  if (!keep || !f.lined.at) { delete f.lined; return; }
  f.p3 = copy(f.lined.at.p); f.rot = copy(f.lined.at.rot);
  workOut(f, r);
}

// How good it is: what a person would see as "off" on the stage, over all the marks
export interface Standing { n: number; off: number; level: 'none' | 'rough' | 'good'; bad?: string; next?: string; odd?: boolean; moved?: boolean }
// (a hand: less than a fifth of what a usual beam is wide down there, nobody sees two of them apart)
export const GOOD = 0.2;
export function standingOf(f: Fixture, r: Rig): Standing {
  const seen = seenOf(f, r.marks);
  if (!seen.length) return { n: 0, off: Infinity, level: 'none' };
  if (movedSince(f, r)) return { n: seen.length, off: Infinity, level: 'rough', moved: true };
  const q = fitOf(f, r);
  if (!q) return { n: 0, off: Infinity, level: 'none' };
  const worst = Math.max(...q.errs), bad = worst > 0.2 ? seen[q.errs.indexOf(worst)].id : undefined;
  const spreads = r.marks.map((m) => ({ id: m.id, s: q.spread(m.p) })).filter((x) => Number.isFinite(x.s));
  const off = Math.max(HAND, worst, ...spreads.map((x) => x.s)), left = spreads.filter((x) => !seen.some((y) => y.id === x.id)).sort((a, b) => b.s - a.s);
  return { n: seen.length, off, level: off <= GOOD && (!q.far || seen.length > 4) ? 'good' : 'rough', ...(bad ? { bad } : {}), ...(left[0] ? { next: left[0].id } : {}), ...(q.odd ? { odd: true } : {}) };
}

// ---- position presets on the marks ("everybody on Front left"), kept right: a head lined up again
// or a mark moved, and every cue that uses them follows
const PRESET = (m: StageMark) => m.name;
export function presetValues(m: StageMark, heads: Fixture[], r: Rig): Record<string, Values> {
  const out: Record<string, Values> = {};
  for (const f of heads) {
    // (steered there by hand: just that; else where the show works it out to be)
    const w = !movedSince(f, r) ? f.lined?.seen[m.id] : undefined, v = w ? fromWire(f, w) : sendTo(f, r, m.p);
    if (v) out[f.id] = { pan: v.pan, tilt: v.tilt };
  }
  return out;
}
export function makeMarkPresets(presets: Preset[], heads: Fixture[], r: Rig, newId: () => string): number {
  let n = 0;
  for (const m of r.marks) {
    const per = presetValues(m, heads, r), ids = Object.keys(per);
    if (!ids.length) continue;
    let p = presets.find((x) => x.kind === 'position' && x.mark === m.id) ?? presets.find((x) => x.kind === 'position' && !x.mark && x.name === PRESET(m));
    if (!p) { p = { id: newId(), name: PRESET(m), kind: 'position', values: { ...per[ids[0]] } }; presets.push(p); p = presets[presets.length - 1]; }
    p.mark = m.id;
    p.perFixture = { ...(p.perFixture ?? {}), ...per };
    n++;
  }
  return n;
}
// (only the heads that are in them already, and their marks that are still there)
export function refreshMarkPresets(presets: Preset[], changed: string[], r: Rig) {
  for (const p of presets) {
    const m = p.mark ? r.marks.find((x) => x.id === p.mark) : undefined;
    if (!m || !p.perFixture) continue;
    const heads = r.fixtures.filter((f) => changed.includes(f.id) && p.perFixture![f.id]), per = presetValues(m, heads, r);
    for (const [id, v] of Object.entries(per)) p.perFixture[id] = { ...p.perFixture[id], ...v };
  }
}

// ---- the beam's size, with no more than the tape on the floor
export const between = (a: V3, b: V3) => Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z))) / RAD;
// The head turned until one edge of its circle touches a mark, then until the other one does: the
// beam is as wide as it turned. Needs no distance and no tape measure.
export function edgeAngle(f: Fixture, r: Rig, one: PanTilt, two: PanTilt): number | undefined {
  const d = between(beamNow(f, r, one).dir, beamNow(f, r, two).dir);
  return d >= 0.5 && d < 120 ? Math.round(d * 10) / 10 : undefined;
}
// Where a beam lands on a level floor: its outline, and how wide it is across (the short way)
export function poolOf(from: V3, dir: V3, deg: number, floor: number, n = 28): { at: V3; far: number; wide: number; edge: V3[] } | undefined {
  if (dir.y > -0.05 || from.y <= floor) return undefined;
  const far = (from.y - floor) / -dir.y, at = { x: from.x + dir.x * far, y: floor, z: from.z + dir.z * far };
  const h = Math.tan(Math.min(80, deg / 2) * RAD), L = Math.hypot(dir.x, dir.z);
  const u = L > 1e-4 ? { x: dir.z / L, y: 0, z: -dir.x / L } : { x: 1, y: 0, z: 0 };            // level, across the beam
  const w = { x: u.y * dir.z - u.z * dir.y, y: u.z * dir.x - u.x * dir.z, z: u.x * dir.y - u.y * dir.x };
  const edge: V3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n, c = Math.cos(a) * h, s = Math.sin(a) * h;
    const d = { x: dir.x + u.x * c + w.x * s, y: dir.y + u.y * c + w.y * s, z: dir.z + u.z * c + w.z * s };
    const k = d.y < -0.02 ? Math.min(60, (from.y - floor) / -d.y) : 60;
    edge.push({ x: from.x + d.x * k, y: floor, z: from.z + d.z * k });
  }
  return { at, far, wide: 2 * far * h, edge };
}
