// @vitest-environment happy-dom
// Your own stage: the room built from its size (geometry.ts customRoom), and the camera crews for it.
import { describe, expect, it } from 'vitest';
import { customRoom, defaultPlace, DECK, planToWorld, roomFor, stageSize, STAGE_SIZE, TRUSS_HANG } from './geometry';
import * as THREE from 'three';
import { buildVenue } from './venue';
import { crewOf } from './director';

describe('your own stage', () => {
  it('its deck, trusses, walls and frame from its size', () => {
    const r = customRoom({ w: 10, d: 6, riser: true, trussY: 6, trusses: 3 });
    expect(r.id).toBe('custom');
    expect(r.deck).toEqual({ x: 5, z0: -3, z1: 3 });
    expect([r.W, r.D]).toEqual([10, 6]);
    expect(r.truss.map((t) => t.y)).toEqual([6, 6, 6]);
    expect(r.truss[0].z).toBeLessThan(r.truss[2].z);                       // back to front
    expect(r.truss.every((t) => t.z >= -3 && t.z <= 3)).toBe(true);
    expect(r.frame!.length).toBe(3 * 3);                                   // a span and two towers each
    expect(r.walls.x).toBeGreaterThan(5);
    expect(r.walls.z1).toBeGreaterThan(3);
    expect(r.ceiling).toBeGreaterThan(6);
    // on the floor: no deck
    expect(customRoom({ w: 10, d: 6, riser: false }).deck.x).toBeLessThan(0);
  });
  it('the plan is the stage: its corners are the deck\'s; a head hangs under the nearest truss', () => {
    const r = customRoom({ w: 8, d: 4, trussY: 5, trusses: 2 });
    expect(planToWorld(0, 0, r)).toEqual({ x: -4, z: -2 });
    expect(planToWorld(1, 1, r)).toEqual({ x: 4, z: 2 });
    const h = defaultPlace({ x: 0.5, y: 0.1 }, 'mover', r);
    expect(h.p.y).toBeCloseTo(5 - TRUSS_HANG);
    expect(h.p.z).toBeCloseTo(r.truss[0].z);
    // a bar stands on the deck
    expect(defaultPlace({ x: 0.5, y: 0.5 }, 'bar', r).p.y).toBe(DECK);
  });
  it('sizes are kept sensible, the same size is the same room, a new one a new room', () => {
    expect(stageSize({ w: 500, d: -3, trusses: 9.6, trussY: 1 })).toEqual({ ...STAGE_SIZE, w: 40, d: 1.5, trusses: 4, trussY: 2.5 });
    expect(stageSize(undefined)).toEqual(STAGE_SIZE);
    expect(customRoom({ w: 8, d: 4 })).toBe(customRoom({ w: 8, d: 4 }));
    expect(customRoom({ w: 8, d: 4 }).key).not.toBe(customRoom({ w: 9, d: 4 }).key);
    expect(roomFor({ room: 'custom', size: { w: 7, d: 3 } }).W).toBe(7);
    expect(roomFor({ room: 'pub' }).id).toBe('pub');
    expect(roomFor(undefined).id).toBe('hall');
  });
  it('the camera crews go round it, in front of it and over it', () => {
    const small = crewOf(customRoom({ w: 6, d: 4 })), big = crewOf(customRoom({ w: 24, d: 12 }));
    expect(big.wide.pos[2]).toBeGreaterThan(small.wide.pos[2]);           // further back for a bigger stage
    expect(big.drone.rx).toBeGreaterThan(small.drone.rx);
    for (const c of [small, big]) expect(c.wide.pos[2]).toBeGreaterThan(0);  // out front
  });
});

describe('the band on your own stage', () => {
  const on = (w: number, d: number, act?: 'none') => buildVenue({ room: 'custom', custom: customRoom({ w, d }), crowd: 10, act });
  it.each([[3, 2.5, 1], [4, 3, 2], [6, 4, 4], [8, 5, 5], [10, 6, 5], [14, 9, 5]])('%s x %s m: %s of them, each standing on it, nobody inside anybody', (w, d, n) => {
    const v = on(w, d), at = v.band!.map((p) => p.group.getWorldPosition(new THREE.Vector3()));
    expect(v.band!.length).toBe(n);
    for (const p of at) { expect(Math.abs(p.x)).toBeLessThan(w / 2 - 0.4); expect(Math.abs(p.z)).toBeLessThan(d / 2 - 0.4); expect(p.y).toBeGreaterThan(1.15); }
    at.forEach((a, i) => at.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1)));
  }, 60_000);
  it('plays with the music, stands still without it, and stays away from a show nobody plays in', () => {
    const v = on(8, 5), white = new THREE.Color(1, 1, 1), singer = v.band![1];
    const at = (t: number, beat: number, music: boolean) => { v.animate(t, beat, 0.9, white, music); v.group.updateMatrixWorld(true); return singer.head.getWorldPosition(new THREE.Vector3()); };
    for (let i = 0; i < 40; i++) at(i * 0.05, i * 0.1, true);
    expect(at(3, 4, true).distanceTo(at(3.2, 4.5, true))).toBeGreaterThan(0.002);
    expect(at(4, 5, false).distanceTo(at(4.3, 5.6, false))).toBe(0);
    expect(on(8, 5, 'none').band).toBeUndefined();
  }, 60_000);
});
