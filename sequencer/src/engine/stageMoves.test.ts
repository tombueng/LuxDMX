// The same effect on heads that hang, stand, face the other way and have other ranges: by the stage
// their beams go the same way, by the motors they don't.
import { describe, expect, it } from 'vitest';
import { aimAt, beamDir, type Rot, type V3 } from '../stage3d/geometry';
import { opticsOf } from '../model/fixtureSetup';
import type { Fixture } from '../model/types';
import { stageMoveOf, turnMove } from './stageMoves';

const f = (more: Partial<Fixture>): Fixture => ({ id: 'a', name: 'a', typeId: 't', mode: 'm', universe: 0, address: 1, x: 0.5, y: 0.5, ...more });
const HUNG: Rot = { yaw: 0, pitch: 0, roll: 180 }, BACK: Rot = { yaw: 180, pitch: 0, roll: 180 }, STANDS: Rot = { yaw: 0, pitch: 0, roll: 0 };
const heads: Record<string, Fixture> = {
  hung: f({ rot: HUNG }), 'its front to the back': f({ rot: BACK }), standing: f({ rot: STANDS }), 'standing, turned': f({ rot: { yaw: 130, pitch: 0, roll: 0 } }),
  '630 and 250 degrees': f({ rot: HUNG, panDeg: 630, tiltDeg: 250 }), 'pan the other way round': f({ rot: HUNG, panReversed: true }), swapped: f({ rot: HUNG, swapPanTilt: true }),
};
const unit = (v: V3) => { const l = Math.hypot(v.x, v.y, v.z); return { x: v.x / l, y: v.y / l, z: v.z / l }; };
// where its beam goes from a direction, moved by (pan, tilt) of the effect
function moved(h: Fixture, dir: V3, dp: number, dt: number, stage = true): V3 {
  const o = { ...opticsOf(h), swap: !!h.swapPanTilt }, p = { x: 0, y: 0, z: 0 }, d = unit(dir);
  const v = aimAt(p, h.rot!, { x: d.x * 1e6, y: d.y * 1e6, z: d.z * 1e6 }, o)!;
  const m = stage ? turnMove(stageMoveOf(h, undefined), v.pan, v.tilt, dp, dt) : { pan: dp, tilt: dt };
  return beamDir(v.pan + m.pan, v.tilt + m.tilt, h.rot!, o);
}
const apart = (a: V3, b: V3) => (Math.acos(Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z)) * 180) / Math.PI;

describe('moves by the stage', () => {
  // out over the audience, at a side wall, up at the roof, down at the band
  for (const [where, dir] of Object.entries({ audience: { x: 0.2, y: -0.4, z: 1 }, side: { x: -1, y: -0.5, z: 0.2 }, up: { x: 0.3, y: 0.6, z: 1 }, 'the back wall': { x: 0.1, y: -0.3, z: -1 } }))
    it(`${where}: every head's beam goes where the first one's goes`, () => {
      for (const [dp, dt] of [[0.05, 0], [0, 0.06], [-0.04, 0.05]]) {
        const want = moved(heads.hung, dir, dp, dt);
        for (const [name, h] of Object.entries(heads)) expect(apart(moved(h, dir, dp, dt), want), `${name} ${dp} ${dt}`).toBeLessThan(0.01);
      }
      // (and by the motors they part)
      expect(Math.max(...Object.values(heads).map((h) => apart(moved(h, dir, 0.05, 0.06, false), moved(heads.hung, dir, 0.05, 0.06, false))))).toBeGreaterThan(10);
    });
  it('plus tilt is up', () => { for (const h of Object.values(heads)) expect(moved(h, { x: 0, y: -0.3, z: 1 }, 0, 0.05).y).toBeGreaterThan(unit({ x: 0, y: -0.3, z: 1 }).y); });
  it('straight down, plus tilt is towards the audience', () => {
    for (const h of [heads.hung, heads['its front to the back'], heads['630 and 250 degrees']]) {
      const o = opticsOf(h), m = turnMove(stageMoveOf(h, undefined), 0.5, 0.5, 0, 0.05);
      expect(beamDir(0.5 + m.pan, 0.5 + m.tilt, h.rot!, o).z).toBeCloseTo(Math.sin((13.5 * Math.PI) / 180), 5);
    }
  });
  it('an inverted head stays the mirror image', () => {
    const a = turnMove(stageMoveOf(f({ rot: HUNG }), undefined), 0.5, 0.6, 0.1, 0), b = turnMove(stageMoveOf(f({ rot: HUNG, invertPan: true }), undefined), 0.5, 0.6, 0.1, 0);
    expect(a.pan).toBe(b.pan);
  });
  it('a head the way most are hung moves as it always did', () => {
    const m = turnMove(stageMoveOf(f({}), undefined), 0.5, 0.65, 0.1, 0.1);
    expect(m.pan).toBeCloseTo(0.1, 9); expect(m.tilt).toBeCloseTo(0.1, 9);
  });
});
