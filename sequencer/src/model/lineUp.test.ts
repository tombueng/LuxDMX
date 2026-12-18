// Heads lined up from few marks: how good one, two, three and four of them make it, what earlier
// heads teach, and that what was measured can be put right later.
import { describe, expect, it } from 'vitest';
import { aimAt, beamDir, pivotOf, roomFor, roomOf, type Optics, type Rot, type V3 } from '../stage3d/geometry';
import { calMarks, opticsOf, placeOf } from './fixtureSetup';
import { beamNow, edgeAngle, fromHere, fromWire, guessOf, makeMarkPresets, marksSeen, movedSince, poolOf, refreshMarkPresets, seeMark, sendTo, standingOf, toWire, unseeMark, type Rig } from './lineUp';
import type { Fixture, Preset } from './types';

const room = roomOf(undefined);
const marks = calMarks(room);
const O: Optics = { panDeg: 540, tiltDeg: 270, panOffset: 0, tiltOffset: 0, invertPan: false, invertTilt: false };
interface Truth { p: V3; rot: Rot; panOffset: number; tiltOffset: number; rev?: boolean; panDeg?: number; tiltDeg?: number }
const head = (id: string, x: number, more: Partial<Fixture> = {}): Fixture => ({ id, name: id, typeId: 't', mode: 'm', universe: 0, address: 1, x, y: 0.5, ...more });
const rigOf = (fixtures: Fixture[], ms = marks): Rig => ({ fixtures, typeOf: () => undefined, kindOf: () => 'mover', room, marks: ms });
const realO = (t: Truth): Optics => ({ ...O, panDeg: (t.panDeg ?? 540) * (t.rev ? -1 : 1), tiltDeg: t.tiltDeg ?? 270, panOffset: t.panOffset, tiltOffset: t.tiltOffset });
// (a person: the wire value that puts the real beam on it, a little off)
const steer = (f: Fixture, t: Truth, at: V3, off = 0) => { const a = aimAt(t.p, t.rot, at, realO(t))!; return fromWire(f, { pan: a.pan + off / 540, tilt: a.tilt - off / 270 }); };
// how far from a spot the real beam goes by when the show sends the head there
function missed(f: Fixture, r: Rig, t: Truth, at: V3): number {
  const v = sendTo(f, r, at); if (!v) return Infinity;
  const w = toWire(f, v), d = beamDir(w.pan, w.tilt, t.rot, realO(t)), p = pivotOf(t.p, t.rot), to = { x: at.x - p.x, y: at.y - p.y, z: at.z - p.z };
  const k = to.x * d.x + to.y * d.y + to.z * d.z;
  return k <= 0 ? 99 : Math.hypot(to.x - d.x * k, to.y - d.y * k, to.z - d.z * k);
}
const worst = (f: Fixture, r: Rig, t: Truth) => Math.max(...marks.map((m) => missed(f, r, t, m.p)));
// hung 40 cm lower and half a metre along from where the show says, a clamp turned by anything
const truthOf = (f: Fixture, i = 0, o: Partial<Truth> = {}): Truth => { const s = placeOf(f, 'mover', room);
  return { p: { x: s.p.x + (i % 2 ? -0.45 : 0.5), y: s.p.y - 0.4, z: s.p.z + 0.25 }, rot: { yaw: s.rot.yaw, pitch: s.rot.pitch + 1.5, roll: s.rot.roll - 1 }, panOffset: 37, tiltOffset: 2, ...o }; };

describe('lined up from few marks', () => {
  it('every mark makes it better: one for the direction, two for most of the place, four are exact', () => {
    const f = head('a', 0.3), r = rigOf([f]), t = truthOf(f), got = [worst(f, r, t)];
    for (const i of [0, 3, 1, 2]) { seeMark(f, r, marks[i].id, steer(f, t, marks[i].p)); got.push(worst(f, r, t)); }
    expect(got[0]).toBeGreaterThan(3);
    expect(got[1]).toBeLessThan(1.5);
    expect(got[2]).toBeLessThan(0.5);
    expect(got[4]).toBeLessThan(0.06);
    expect(standingOf(f, r).level).toBe('good');
  });
  it('says honestly how far off it may be, and which mark would help most', () => {
    const f = head('a', 0.3), r = rigOf([f]), t = truthOf(f);
    expect(standingOf(f, r)).toMatchObject({ n: 0, level: 'none' });
    seeMark(f, r, 'fl', steer(f, t, marks[0].p));
    const one = standingOf(f, r);
    expect(one.level).toBe('rough');
    expect(one.off).toBeGreaterThan(worst(f, r, t) / 3);              // (one sigma: not three times better than it is)
    expect(one.next).toBe('br');                                     // the one across the stage
    seeMark(f, r, 'br', steer(f, t, marks[3].p));
    expect(standingOf(f, r).off).toBeLessThan(one.off);
  });
  it('a place that was measured needs one mark', () => {
    const f = head('a', 0.3), r = rigOf([f]), t = { ...truthOf(f), p: { ...placeOf(f, 'mover', room).p }, rot: { yaw: 0, pitch: 0, roll: 180 } };
    const v = steer(f, t, marks[0].p);
    seeMark(f, r, 'fl', v); f.lined!.sure = true; unseeMark(f, r, 'none'); 
    expect(worst(f, r, t)).toBeLessThan(0.15);
  });
  it('the next heads on the same truss start right and need fewer marks', () => {
    const fs = [0.2, 0.4, 0.6, 0.8].map((x, i) => head(`h${i}`, x)), r = rigOf(fs), ts = fs.map((f, i) => truthOf(f, i));
    const before = missed(fs[1], r, ts[1], marks[0].p);
    for (const i of [0, 3, 1]) seeMark(fs[0], r, marks[i].id, steer(fs[0], ts[0], marks[i].p));
    expect(missed(fs[1], r, ts[1], marks[0].p)).toBeLessThan(before / 3);     // (its first try lands near the tape already)
    for (const i of [1, 2, 3]) { seeMark(fs[i], r, 'fl', steer(fs[i], ts[i], marks[0].p)); seeMark(fs[i], r, 'br', steer(fs[i], ts[i], marks[3].p)); expect(worst(fs[i], r, ts[i]), fs[i].id).toBeLessThan(0.35); }
  });
  it('steered by eye, a little off each time: still within a hand of every mark', () => {
    const f = head('a', 0.7), r = rigOf([f]), t = truthOf(f);
    for (const [k, i] of [0, 3, 1, 2].entries()) seeMark(f, r, marks[i].id, steer(f, t, marks[i].p, k % 2 ? 0.3 : -0.3));
    expect(worst(f, r, t)).toBeLessThan(0.2);
  });
  it('a pan that really turns the other way round is found from two marks', () => {
    const f = head('a', 0.4), r = rigOf([f]), t = { ...truthOf(f), rev: true };
    seeMark(f, r, 'fl', steer(f, t, marks[0].p)); seeMark(f, r, 'br', steer(f, t, marks[3].p)); seeMark(f, r, 'fr', steer(f, t, marks[1].p));
    expect(f.panReversed).toBe(true);
    expect(worst(f, r, t)).toBeLessThan(0.5);
  });
  it('a head that stands where the show has it hung is found from four marks, and said', () => {
    const f = head('a', 0.4), r = rigOf([f], [...marks.slice(0, 4), { ...marks[4], p: { ...marks[4].p, y: marks[4].p.y + 1 } }]);
    const t: Truth = { p: { x: -1, y: 1.2, z: -3 }, rot: { yaw: 10, pitch: 0, roll: 0 }, panOffset: 5, tiltOffset: 0 };
    for (const m of r.marks) seeMark(f, r, m.id, steer(f, t, m.p));
    expect(standingOf(f, r)).toMatchObject({ level: 'good', odd: true });
  });
  it('invert and swap change what is sent, not what was measured', () => {
    const f = head('a', 0.3, { invertPan: true, swapPanTilt: true }), r = rigOf([f]), t = truthOf(f);
    for (const i of [0, 3, 1, 2]) seeMark(f, r, marks[i].id, steer(f, t, marks[i].p));
    expect(worst(f, r, t)).toBeLessThan(0.06);
    delete f.invertPan; delete f.swapPanTilt; f.invertTilt = true;
    expect(worst(f, r, t)).toBeLessThan(0.06);
    expect(fromWire(f, toWire(f, { pan: 0.2, tilt: 0.7 }))).toEqual({ pan: 0.2, tilt: expect.closeTo(0.7, 9) });
  });
});

// What the guide promises, over a few dozen heads that really hang up to 60 cm and 3 degrees off, steered
// by eye to within 0.3 degrees: how far from any mark nine out of ten beams land.
it('how good so many marks make it', () => {
  let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const got: number[][] = [[], [], [], []], said: number[][] = [[], [], [], []];
  for (let k = 0; k < 24; k++) {
    const f = head(`k${k}`, 0.5 + rnd() * 0.45), r = rigOf([f]), s = placeOf(f, 'mover', room);
    const t: Truth = { p: { x: s.p.x + rnd() * 0.6, y: s.p.y + rnd() * 0.5, z: s.p.z + rnd() * 0.4 }, rot: { yaw: 0, pitch: rnd() * 3, roll: 180 + rnd() * 3 }, panOffset: rnd() * 180, tiltOffset: rnd() * 5 };
    for (const n of [0, 1, 2, 3]) { const next = standingOf(f, r).next ?? 'fl', m = marks.find((x) => x.id === next)!; seeMark(f, r, next, steer(f, t, m.p, rnd() * 0.3)); got[n].push(worst(f, r, t)); said[n].push(standingOf(f, r).off); }
  }
  const p90 = got.map((g) => g.sort((a, b) => a - b)[Math.floor(g.length * 0.9)]), mid = got.map((g) => g[12]);
  process.stderr.write(`usual median ${mid.map((x) => x.toFixed(2))} p90 ${p90.map((x) => x.toFixed(2))} said ${said.map((x) => (x.reduce((a, b) => a + b, 0) / x.length).toFixed(2))}\n`);
  // (measured 2026-12: half of them within 0.76, 0.35, 0.07, 0.05 m; nine of ten within 2.2, 0.67, 0.15, 0.07 m)
  expect(mid[2]).toBeLessThan(0.12);
  expect(p90[1]).toBeLessThan(0.8);
  expect(p90[3]).toBeLessThan(0.25);
});

// A head that really goes 630 and 250 degrees on a type that doesn't say: found from four marks, and
// never called good while it's far off
it('other ranges than the type has: not called good until they are found', () => {
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const got: number[][] = [[], [], [], [], []], lied: string[] = [];
  for (let k = 0; k < 24; k++) {
    const f = head(`k${k}`, 0.5 + rnd() * 0.45), r = rigOf([f]), s = placeOf(f, 'mover', room), [panDeg, tiltDeg] = [[630, 250], [630, 270], [360, 270], [540, 220]][k % 4];
    const t: Truth = { p: { x: s.p.x + rnd() * 0.6, y: s.p.y + rnd() * 0.5, z: s.p.z + rnd() * 0.4 }, rot: { yaw: 0, pitch: rnd() * 3, roll: 180 + rnd() * 3 }, panOffset: rnd() * 180, tiltOffset: rnd() * 5, panDeg, tiltDeg };
    for (const n of [0, 1, 2, 3, 4]) { const st = standingOf(f, r), next = st.next ?? 'c', m = marks.find((x) => x.id === next) ?? marks[4]; seeMark(f, r, m.id, steer(f, t, m.p, rnd() * 0.3)); const w = worst(f, r, t); got[n].push(w); const now = standingOf(f, r); if (now.level === 'good' && w > 0.5) lied.push(`${k} ${n + 1} marks ${w.toFixed(2)} said ${now.off.toFixed(2)}`); }
  }
  const p90 = got.map((g) => g.sort((a, b) => a - b)[Math.floor(g.length * 0.9)]), mid = got.map((g) => g[12]);
  process.stderr.write(`ranges median ${mid.map((x) => x.toFixed(2))} p90 ${p90.map((x) => x.toFixed(2))} lied ${lied.length}: ${lied.slice(0, 5).join('; ')}\n`);
  expect(lied).toEqual([]);
  expect(p90[4]).toBeLessThan(0.4);
});

// A small stage with a low truss, steered by hand to within 5 cm of the tape: nine of ten heads are
// within what it says, all over the stage (it counted the hand's error in degrees only, and said
// 5 cm where it was up to 12)
it('what it says holds on a small stage too', () => {
  let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const small = roomFor({ room: 'custom', size: { w: 6, d: 4, trussY: 3 } }), ms = calMarks(small), within = [0, 0, 0, 0, 0], N = 60;
  for (let k = 0; k < N; k++) {
    const f = head(`k${k}`, 0.5 + rnd() * 0.45), r: Rig = { ...rigOf([f], ms), room: small }, s = placeOf(f, 'mover', small);
    const t: Truth = { p: { x: s.p.x + rnd() * 0.5, y: s.p.y + rnd() * 0.4, z: s.p.z + rnd() * 0.4 }, rot: { yaw: 0, pitch: rnd() * 3, roll: 180 + rnd() * 3 }, panOffset: rnd() * 180, tiltOffset: rnd() * 5 };
    for (const n of [0, 1, 2, 3, 4]) {
      const next = standingOf(f, r).next ?? 'c', m = ms.find((x) => x.id === next)!, a = rnd() * Math.PI, e = 0.05 * Math.sqrt(Math.abs(rnd()));
      seeMark(f, r, m.id, steer(f, t, { x: m.p.x + Math.cos(a) * e, y: m.p.y, z: m.p.z + Math.sin(a) * e }));
      if (Math.max(...ms.map((x) => missed(f, r, t, x.p))) <= standingOf(f, r).off) within[n]++;
    }
  }
  for (const n of [1, 2, 3, 4]) expect(within[n] / N, `${n + 1} marks: ${within}`).toBeGreaterThanOrEqual(0.88);
});

describe('put right later', () => {
  it('one mark steered wrongly is named; steered again it is good; all forgotten it is as before', () => {
    const f = head('a', 0.3), r = rigOf([f]), t = truthOf(f);
    for (const i of [0, 1, 2, 3, 4]) seeMark(f, r, marks[i].id, steer(f, t, i === 2 ? { ...marks[i].p, x: marks[i].p.x + 1.5 } : marks[i].p));
    expect(standingOf(f, r).level).toBe('rough');
    seeMark(f, r, 'bl', steer(f, t, marks[2].p));
    expect(standingOf(f, r).level).toBe('good');
    for (const m of marks) unseeMark(f, r, m.id);
    expect(f.lined).toBeUndefined();
    expect(f.panOffset).toBeUndefined();
    expect(f.p3).toEqual(placeOf(head('a', 0.3), 'mover', room).p);
  });
  it('moved by hand in the app: said; what was measured is kept when only the app was wrong, or forgotten', () => {
    const f = head('a', 0.3), r = rigOf([f]), t = truthOf(f);
    for (const i of [0, 3, 1]) seeMark(f, r, marks[i].id, steer(f, t, marks[i].p));
    f.p3 = { ...f.p3!, x: f.p3!.x + 0.5 };
    expect(movedSince(f, r)).toBe(true);
    expect(standingOf(f, r)).toMatchObject({ level: 'rough', moved: true });
    const g = JSON.parse(JSON.stringify(f)) as Fixture;
    fromHere(f, r, true);
    expect(f.p3).toEqual(f.lined!.at!.p);
    expect(worst(f, r, t)).toBeLessThan(0.3);
    // (hung by mistake the other way up, and back: not under the floor)
    const p = { ...f.p3! }; f.rot = { yaw: 0, pitch: 0, roll: 0 }; f.p3 = { ...p, y: 1.2 }; fromHere(f, r, true);
    expect(f.p3).toEqual(p);
    fromHere(g, rigOf([g]), false);
    expect(g.lined).toBeUndefined();
    expect(marksSeen(g, marks)).toEqual([]);
  });
  it('presets on the marks follow when a head is lined up again', () => {
    const f = head('a', 0.3), r = rigOf([f]), t = truthOf(f), ps: Preset[] = []; let n = 0;
    makeMarkPresets(ps, [f], r, () => `p${n++}`);
    expect(ps.map((p) => p.name)).toEqual(marks.map((m) => m.name));
    const was = ps[0].perFixture!.a.pan;
    for (const i of [0, 3, 1, 2]) seeMark(f, r, marks[i].id, steer(f, t, marks[i].p));
    refreshMarkPresets(ps, ['a'], r);
    expect(ps[0].perFixture!.a.pan).not.toBe(was);
    expect(ps[0].perFixture!.a.pan).toBeCloseTo(steer(f, t, marks[0].p).pan as number, 6);      // (steered: just that)
    const c = ps[4].perFixture!.a, real = steer(f, t, marks[4].p);                                     // (never steered: worked out)
    expect(Math.abs((c.pan as number) - real.pan) * 540).toBeLessThan(1);
    makeMarkPresets(ps, [f], r, () => 'new');
    expect(ps.length).toBe(marks.length);
  });
});

describe('the beam', () => {
  it('both edges put on a mark: the angle, whatever the place', () => {
    const f = head('a', 0.5), r = rigOf([f]), g = guessOf(f, r), o = opticsOf(f);
    const c = sendTo(f, r, marks[0].p)!, w = toWire(f, c);
    const one = { pan: w.pan, tilt: w.tilt - 6 / o.tiltDeg }, two = { pan: w.pan, tilt: w.tilt + 6 / o.tiltDeg };
    expect(g.panOffset).toBe(0);
    expect(edgeAngle(f, r, one, two)).toBeCloseTo(12, 1);
    expect(edgeAngle(f, r, c, c)).toBeUndefined();
  });
  it('where it lands: round straight down, long on a slant, as wide across as the angle says', () => {
    const down = poolOf({ x: 0, y: 5, z: 0 }, { x: 0, y: -1, z: 0 }, 20, 0)!;
    expect(down.wide).toBeCloseTo(2 * 5 * Math.tan(10 * Math.PI / 180), 5);
    expect(Math.hypot(down.edge[3].x, down.edge[3].z)).toBeCloseTo(down.wide / 2, 5);
    const s = Math.SQRT1_2, slant = poolOf({ x: 0, y: 5, z: 0 }, { x: 0, y: -s, z: s }, 20, 0)!;
    const zs = slant.edge.map((e) => e.z), xs = slant.edge.map((e) => e.x);
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(1.3 * (Math.max(...xs) - Math.min(...xs)));
    expect(poolOf({ x: 0, y: 5, z: 0 }, { x: 0, y: 1, z: 0 }, 20, 0)).toBeUndefined();
    expect(beamNow(head('a', 0.5), rigOf([]), { pan: 0.5, tilt: 0.5 }).dir.y).toBeCloseTo(-1, 5);
  });
});
