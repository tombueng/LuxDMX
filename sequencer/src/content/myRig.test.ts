import { describe, expect, it } from 'vitest';
import { across, fitRig, myRig, patchOf, SIZES, type Have } from './myRig';
import { GENERIC } from '../model/library';
import { emptyShow } from '../model/format';

const t = (id: string) => GENERIC.find((g) => g.id === id)!;
const have = (id: string, count: number, name: string, spot: Have['spot'], start?: number): Have => ({ type: t(id), count, name, spot, ...(start ? { start } : {}) });
let n = 0;
const id = (p: string) => `${p}${++n}`;

describe('these are my lights', () => {
  it('addresses run on, a start of its own is kept, what does not fit goes to the next universe', () => {
    const p = patchOf([have('gen-drgbsms', 4, 'PAR', 'front'), have('gen-mover16', 2, 'Head', 'back')]).lights;
    expect(p.map((x) => x.address)).toEqual([1, 8, 15, 22, 29, 40]);
    expect(patchOf([have('gen-drgbsms', 2, 'PAR', 'front', 101), have('gen-fog', 1, 'Fog', 'floor')]).lights.map((x) => x.address)).toEqual([101, 108, 115]);
    const bars = patchOf([have('gen-bar24', 8, 'Bar', 'floor')]).lights;
    expect(bars.every((x) => x.last <= 512)).toBe(true);
    expect(bars[7]).toMatchObject({ universe: 1, address: 1 });
    expect(patchOf([have('gen-rgb', 2, 'PAR', 'front', 1), have('gen-rgb', 2, 'Back', 'back', 5)]).clash).toBe('PAR 2 and Back 1 share channel 5');
    expect(patchOf([have('gen-rgb', 2, 'PAR', 'front')]).clash).toBe('');
    expect(patchOf([have('gen-drgbsms', 4, 'PAR', 'front', 510)]).clash).toBe("4 × PAR don't fit from address 510: the last that works is 485");
    expect(patchOf([have('gen-drgbsms', 4, 'PAR', 'front', 485)]).clash).toBe('');
  });
  it('512 moving heads: every one addressed, none sharing a channel, on as many universes as it takes', () => {
    const { lights, clash } = patchOf([have('gen-mover16', 512, 'Head', 'both')]);
    expect(clash).toBe('');
    expect(lights).toHaveLength(512);
    const per = Math.floor(512 / lights[0].channels);
    expect(Math.max(...lights.map((l) => l.universe))).toBe(Math.ceil(512 / per) - 1);
    expect(lights.every((l) => l.last <= 512)).toBe(true);
    const show = emptyShow();
    myRig(show, [have('gen-mover16', 512, 'Head', 'both')], {}, (() => { let n = 0; return (p: string) => `${p}${n++}`; })());
    expect(show.fixtures).toHaveLength(512);
  });
  it('lights on one truss never share a place, and each kind is symmetric', () => {
    for (const kinds of [[4, 2], [2, 2], [4, 4], [6, 2, 2]]) {
      const xs = across(kinds), all = xs.flat().sort((a, b) => a - b);
      for (let i = 1; i < all.length; i++) expect(all[i] - all[i - 1]).toBeGreaterThan(0.03);
      for (const l of xs) l.forEach((x, i) => expect(x + l[l.length - 1 - i], kinds.join()).toBeCloseTo(1, 5));
    }
    expect(across([1])).toEqual([[0.5]]);
  });
  it('each light inside the stage, groups and effects per kind, heads on the floor stand', () => {
    for (const { size } of SIZES) {
      const s = emptyShow();
      myRig(s, [have('gen-drgbsms', 6, 'PAR', 'both'), have('gen-mover16', 2, 'Head', 'floor'), have('gen-bar16', 2, 'Bar', 'floor'), have('gen-fog', 1, 'Fog', 'floor')], size, id);
      expect(s.fixtures).toHaveLength(11);
      expect(s.groups.map((g) => [g.name, g.fixtures.length])).toEqual([['PAR', 6], ['Head', 2], ['Bar', 2]]);
      expect(s.effects.map((e) => e.name)).toEqual(['PAR chase', 'PAR rainbow', 'Head circle', 'Head sweep', 'Bar wave', 'Bar rainbow']);
      for (const f of s.fixtures) { expect(f.x).toBeGreaterThan(0); expect(f.x).toBeLessThan(1); expect(f.y).toBeGreaterThanOrEqual(0); expect(f.y).toBeLessThanOrEqual(1); }
      const places = new Set(s.fixtures.map((f) => `${f.x}/${f.y}`));
      expect(places.size).toBe(11);
      const head = s.fixtures.find((f) => f.name === 'Head 1')!;
      expect(head.p3!.y).toBe(size.riser ? 1.2 : 0);
      expect(Math.abs(head.p3!.x)).toBeLessThanOrEqual(size.w / 2);
      expect(s.settings.stage3d?.room).toBe('custom');
      const up = emptyShow();
      myRig(up, [have('gen-bar16', 2, 'Bar', 'front')], size, id);
      for (const f of up.fixtures) { expect(f.p3!.y).toBeCloseTo(size.trussY - 0.35, 5); expect(f.rot!.pitch).toBeGreaterThan(90); }   // (hung, shining down)
    }
  });
  it('512 heads: in rows on trusses one behind the other, on a stage that grows to fit them, none on top of another (R39-7)', () => {
    const medium = SIZES[1].size, s = emptyShow();
    const fit = fitRig([have('gen-mover16', 512, 'Head', 'both')], medium);
    expect(fit.grew).toBe(true);
    expect(fit.size.w).toBeGreaterThan(medium.w);
    expect(fit.size.trusses).toBe(4);
    myRig(s, [have('gen-mover16', 512, 'Head', 'both')], medium, id);
    expect(s.settings.stage3d?.size).toEqual(fit.size);
    // (the places on the plan: none shared, none closer than a head takes)
    const rows = new Map<number, number[]>();
    for (const f of s.fixtures) rows.set(f.y, [...(rows.get(f.y) ?? []), f.x]);
    expect(rows.size).toBe(fit.rows.front + fit.rows.back);
    expect(rows.size).toBeGreaterThan(2);
    for (const xs of rows.values()) {
      xs.sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) expect((xs[i] - xs[i - 1]) * fit.size.w).toBeGreaterThan(0.4);
    }
    expect(new Set(s.fixtures.map((f) => `${f.x}/${f.y}`)).size).toBe(512);
    // a rig that fits is left as it was: one row on each truss
    const small = fitRig([have('gen-drgbsms', 8, 'PAR', 'front'), have('gen-mover16', 4, 'Head', 'back')], medium);
    expect(small).toMatchObject({ grew: false, size: medium, rows: { front: 1, back: 1, floor: 0, floorfront: 0 } });
    // 24 PARs on a 6 m front truss: two rows (the back truss takes the second), the stage as it was
    const two = fitRig([have('gen-drgbsms', 24, 'PAR', 'front')], medium);
    expect(two).toMatchObject({ grew: false, rows: { front: 2 } });
  });
});
