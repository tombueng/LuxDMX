// Aim helpers: can a head get to a spot (its range, a truss in the way), and the pool a beam makes
// on the floor (the Footprints on the 3D stage).
import { describe, expect, it } from 'vitest';
import { roomOf, DECK, type V3 } from '../stage3d/geometry';
import { trussOf } from '../stage3d/director';
import { calMarks, placeOf } from './fixtureSetup';
import { poolOf, type Rig } from './lineUp';
import { spotOf } from './keepAim';
import { blockedBy, footAt, footprint, reachTo, segGap, trussLines } from './aimHelp';
import type { Fixture } from './types';

const room = roomOf(undefined), marks = calMarks(room);
const head = (x: number, y = 0.5, more: Partial<Fixture> = {}): Fixture => ({ id: 'h', name: 'Head 1', typeId: 't', mode: 'm', universe: 0, address: 1, x, y, ...more });
const rigOf = (fixtures: Fixture[]): Rig => ({ fixtures, typeOf: () => undefined, kindOf: () => 'mover', room, marks });
const far = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('reach', () => {
  const truss = trussLines(trussOf(room));
  it('a head on the mid truss gets to every mark, its own truss not in the way', () => {
    const f = head(0.4), r = rigOf([f]);
    for (const m of marks) {
      const q = reachTo(f, r, m.p, undefined, truss);
      expect(q.miss, m.name).toBeUndefined();
      expect(far(spotOf(f, r, q.v!), m.p)).toBeLessThan(0.05);
    }
  });
  it('past its tilt range it says so and gives no pan/tilt', () => {
    // (40° of tilt: 20° either side of straight down; the far corner of the room is well past that)
    const f = head(0.5, 0.5, { tiltDeg: 40 }), r = rigOf([f]);
    const q = reachTo(f, r, { x: 9, y: 0, z: 12 }, undefined, truss);
    expect(q).toEqual({ miss: 'range' });
    // (straight under it is fine)
    const p = placeOf(f, 'mover', room).p;
    expect(reachTo(f, r, { x: p.x, y: DECK, z: p.z }, undefined, truss).miss).toBeUndefined();
  });
  it('a truss between the head and the spot: it can point there, the light does not get through', () => {
    const f = head(0.5), r = rigOf([f]), p = placeOf(f, 'mover', room).p;
    const at = { x: p.x, y: DECK, z: p.z - 4 };
    // (a truss of your own across the stage halfway down that beam)
    const mid = { x: p.x, y: (p.y + DECK) / 2 - 0.15, z: p.z - 2 };
    const own = trussLines([], [{ id: 't1', kind: 'truss', a: { ...mid, x: -3 }, b: { ...mid, x: 3 } }]);
    const q = reachTo(f, r, at, undefined, own);
    expect(q.miss).toBe('truss');
    expect(q.v).toBeDefined();
    expect(Math.abs(q.truss!.z - mid.z)).toBeLessThan(0.3);
    // (the same truss a metre higher is out of the way)
    const up = trussLines([], [{ id: 't1', kind: 'truss', a: { ...mid, x: -3, y: mid.y + 1.5 }, b: { ...mid, x: 3, y: mid.y + 1.5 } }]);
    expect(reachTo(f, r, at, undefined, up).miss).toBeUndefined();
  });
  it('the first stretch of the beam (the truss it hangs from) and a truss beside the line do not count', () => {
    const from = { x: 0, y: 7, z: 0 }, at = { x: 0, y: 0, z: 5 };
    expect(blockedBy(from, at, [[{ x: -5, y: 7.2, z: 0 }, { x: 5, y: 7.2, z: 0 }]])).toBeUndefined();
    expect(blockedBy(from, at, [[{ x: -5, y: 3.5, z: 2.5 }, { x: 5, y: 3.5, z: 2.5 }]])).toBeDefined();
    expect(blockedBy(from, at, [[{ x: -5, y: 3.5, z: 3.2 }, { x: 5, y: 3.5, z: 3.2 }]])).toBeUndefined();
  });
  it('segGap: crossing, parallel and end-to-end segments', () => {
    expect(segGap({ x: -1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: -1 }, { x: 0, y: 1, z: 1 }).d).toBeCloseTo(1, 6);
    expect(segGap({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 2, z: 0 }, { x: 1, y: 2, z: 0 }).d).toBeCloseTo(2, 6);
    const g = segGap({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 3, y: 0, z: 0 }, { x: 4, y: 0, z: 0 });
    expect(g.d).toBeCloseTo(2, 6); expect(g.s).toBeCloseTo(1, 6);
  });
});

describe('footprint', () => {
  it('straight down: a circle under the light, h tan(half the beam) round', () => {
    const f = footprint({ x: 1, y: 6, z: 2 }, { x: 0, y: -1, z: 0 }, 20, 0)!;
    expect(f.c.x).toBeCloseTo(1, 6); expect(f.c.z).toBeCloseTo(2, 6);
    expect(f.a).toBeCloseTo(6 * Math.tan(10 * Math.PI / 180), 6);
    expect(f.b).toBeCloseTo(f.a, 6);
    expect(f.open).toBeUndefined();
  });
  it('leaning: an ellipse, longer along the beam, its middle past where the axis lands; every edge point of the cone is on it', () => {
    const from = { x: -2, y: 7, z: -1 }, d0 = { x: 0.5, y: -1, z: 0.6 }, n = Math.hypot(d0.x, d0.y, d0.z), dir = { x: d0.x / n, y: d0.y / n, z: d0.z / n };
    for (const [deg, y] of [[15, 0], [30, DECK], [8, 0.5]] as const) {
      const f = footprint(from, dir, deg, y)!, pool = poolOf(from, dir, deg, y, 48)!;
      expect(f.a).toBeGreaterThan(f.b);
      // (the axis lands nearer the light than the pool's middle)
      const k = (from.y - y) / -dir.y, axis = { x: from.x + dir.x * k, z: from.z + dir.z * k };
      expect(Math.hypot(f.c.x - from.x, f.c.z - from.z)).toBeGreaterThan(Math.hypot(axis.x - from.x, axis.z - from.z));
      for (const p of pool.edge) expect(footAt(f, p)).toBeCloseTo(1, 3);
      expect(footAt(f, axis)).toBeLessThan(1);
      // (across the middle: as wide as poolOf says at the axis, give or take the lean)
      expect(2 * f.b).toBeGreaterThanOrEqual(pool.wide * 0.98);
    }
  });
  it('pointing at the horizon: no closed ellipse, cut off and said so; pointing up: none', () => {
    const f = footprint({ x: 0, y: 5, z: 0 }, { x: 0, y: -0.3, z: 1 }, 40, 0, 30)!;
    expect(f.open).toBe(true);
    expect(f.a).toBeGreaterThan(5);
    expect(footprint({ x: 0, y: 5, z: 0 }, { x: 0, y: 0.5, z: 1 }, 20, 0)).toBeUndefined();
    expect(footprint({ x: 0, y: 0.5, z: 0 }, { x: 0, y: -1, z: 0 }, 20, 1.2)).toBeUndefined();
  });
});
