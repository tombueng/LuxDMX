import { describe, expect, it } from 'vitest';
import { ROOMS, toWorld, TRUSS_HANG, type V3 } from '../stage3d/geometry';
import { faceAll, fanAll, placeGroup, placeNow, pointAll, type Placed } from './groupMount';

const room = ROOMS.hall, H = { yaw: 0, pitch: 0, roll: 180 }, D = { yaw: 0, pitch: 180, roll: 0 };
const ls = (n: number, rot = H): Placed[] => Array.from({ length: n }, (_, i) => ({ id: `${i}`, p: { x: i - (n - 1) / 2, y: 5, z: 0 }, rot: { ...rot } }));
const up = (r: typeof H) => toWorld({ x: 0, y: 1, z: 0 }, r), front = (r: typeof H) => toWorld({ x: 0, y: 0, z: 1 }, r);
describe('a whole group placed and turned', () => {
  it('a row on a truss: evenly over the width, under it, left to right as they are', () => {
    const m = placeGroup([...ls(5)].reverse(), { shape: 'row', on: { truss: 0 }, x: 1, z: 9, width: 8, order: 'now' }, room);
    expect([0, 1, 2, 3, 4].map((i) => m.get(`${i}`)!.x)).toEqual([-3, -1, 1, 3, 5]);
    for (const p of m.values()) { expect(p.z).toBeCloseTo(room.truss[0].z); expect(p.y).toBeCloseTo(room.truss[0].y - TRUSS_HANG); }
  });
  it('a circle: all as far from its middle; a column: one above the other; a row read back is the same row', () => {
    const c = placeGroup(ls(6), { shape: 'circle', on: { y: 3 }, x: 1, z: 2, width: 4, order: 'list' }, room);
    for (const p of c.values()) expect(Math.hypot(p.x - 1, p.z - 2)).toBeCloseTo(2, 1);
    const k = [...placeGroup(ls(3), { shape: 'column', on: { y: 1 }, x: 2, z: 0, width: 2, order: 'list' }, room).values()];
    expect(k).toEqual([{ x: 2, y: 1, z: 0 }, { x: 2, y: 2, z: 0 }, { x: 2, y: 3, z: 0 }]);
    const g = { shape: 'row' as const, on: { truss: 1 }, x: 0, z: room.truss[1].z, width: 6, order: 'now' as const }, at = placeGroup(ls(4), g, room);
    expect(placeNow(ls(4).map((l) => ({ ...l, p: at.get(l.id)! })), room)).toEqual(g);
  });
  it('fixed lights point at the place, heads turn their front to it and keep hanging', () => {
    const at: V3 = { x: 0, y: 1, z: 3 };
    for (const l of ls(3, D)) { const d = up(pointAll(ls(3, D), at).get(l.id)!), w = { x: at.x - l.p.x, y: at.y - l.p.y, z: at.z - l.p.z }, n = Math.hypot(w.x, w.y, w.z); expect(d.x * w.x + d.y * w.y + d.z * w.z).toBeCloseTo(n, 2); }
    for (const l of ls(3)) { const r = faceAll(ls(3), at).get(l.id)!, f = front(r); expect(Math.atan2(f.x, f.z)).toBeCloseTo(Math.atan2(-l.p.x, 3), 2); expect(up(r).y).toBeCloseTo(-1); }
  });
  it('fanned out: the outer ones outwards by as much, the middle one as it was, hung or standing', () => {
    for (const base of [H, { yaw: 180, pitch: 0, roll: 180 }, { yaw: 0, pitch: 0, roll: 0 }]) {
      const m = fanAll(ls(5, base), base, 30, false);
      expect(m.get('2')).toEqual(base);
      expect(front(m.get('4')!).x).toBeCloseTo(0.5, 2); expect(front(m.get('0')!).x).toBeCloseTo(-0.5, 2);
    }
    const m = fanAll(ls(5, D), D, 30, true);
    expect(up(m.get('4')!).x).toBeCloseTo(0.5, 2); expect(up(m.get('0')!).x).toBeCloseTo(-0.5, 2); expect(up(m.get('4')!).y).toBeLessThan(0);
  });
});
