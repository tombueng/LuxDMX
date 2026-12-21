// The rig's parts list and costs (model/bom.ts): what it counts from a show, how truss and cables
// are cut into stock pieces, the show's own prices, the totals, and the table for a spreadsheet.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import Ajv2020 from 'ajv/dist/2020';
import { emptyShow, parseShow, serializeShow } from './format';
import type { Fixture, Show } from './types';
import { BOM_PRICES, DMX_LENGTHS, POWER_LENGTHS, bomOf, bomTable, bomTotals, cablePieces, priceOf, rowTotal, trussSegments } from './bom';
import { ROOMS, TRUSS_HANG } from '../stage3d/geometry';
import { bomSheetHtml } from '../export/bomsheet';

let n = 0;
const fx = (typeId: string, address: number, more: Partial<Fixture> = {}): Fixture => ({ id: `f${++n}`, name: `L${n}`, typeId, mode: '', universe: 0, address, x: 0.5, y: 0.5, ...more });
function show(fixtures: Fixture[], settings: Partial<Show['settings']> = {}): Show {
  const s = emptyShow('Rig');
  s.fixtures = fixtures; Object.assign(s.settings, settings);
  return s;
}
const row = (b: ReturnType<typeof bomOf>, key: string) => b.rows.find((r) => r.key === key);
const qty = (b: ReturnType<typeof bomOf>, key: string) => b.rows.filter((r) => r.key === key).reduce((a, r) => a + r.qty, 0);

describe('stock pieces', () => {
  it('truss is cut into 3 m segments and one of 0.5 to 2.5 m for the rest, rounded up to the half metre', () => {
    const z = { 0.5: 0, 1: 0, 1.5: 0, 2: 0, 2.5: 0, 3: 0 };
    expect(trussSegments(4)).toEqual({ ...z, 3: 1, 1: 1 });
    expect(trussSegments(5)).toEqual({ ...z, 3: 1, 2: 1 });
    expect(trussSegments(6)).toEqual({ ...z, 3: 2 });
    expect(trussSegments(15.8)).toEqual({ ...z, 3: 5, 1: 1 });      // the hall's 15.8 m span: 16 m
    expect(trussSegments(0.3)).toEqual({ ...z, 0.5: 1 });
    expect(trussSegments(3.02)).toEqual({ ...z, 3: 1 });            // (a hair over doesn't take another piece)
    // review 20: 2.5 m isn't billed as 3 m, 1.5 m not as 2 m
    expect(trussSegments(2.5)).toEqual({ ...z, 2.5: 1 });
    expect(trussSegments(1.5)).toEqual({ ...z, 1.5: 1 });
    expect(trussSegments(3.5)).toEqual({ ...z, 3: 1, 0.5: 1 });
    expect(trussSegments(5.3)).toEqual({ ...z, 3: 1, 2.5: 1 });
    expect(trussSegments(9.2)).toEqual({ ...z, 3: 3, 0.5: 1 });
  });
  it('a cable run is the next stock length up, 50 m pieces while it is longer', () => {
    expect(cablePieces(0.4, DMX_LENGTHS)).toEqual([1]);
    expect(cablePieces(4, DMX_LENGTHS)).toEqual([5]);
    expect(cablePieces(10, DMX_LENGTHS)).toEqual([10]);
    expect(cablePieces(22, POWER_LENGTHS)).toEqual([25]);
    expect(cablePieces(120, DMX_LENGTHS)).toEqual([50, 50, 20]);
  });
});

describe('what the rig needs', () => {
  it('lights by type with a price class each; one clamp and safety per hung light, none for the floor', () => {
    const b = bomOf(show([fx('gen-spotgobo', 1), fx('gen-spotgobo', 20), fx('gen-wash', 40), fx('gen-drgbw', 60), fx('gen-drgbw', 65), fx('gen-drgbw', 70), fx('gen-fog', 80), fx('gen-bar12', 100), fx('gen-hazer', 140)]));
    expect(row(b, 'light.spot')).toMatchObject({ group: 'lights', qty: 2, rent: BOM_PRICES['light.spot'].rent, buy: BOM_PRICES['light.spot'].buy });
    expect(row(b, 'light.spot')!.note).toContain('Spot moving head');
    expect(qty(b, 'light.wash')).toBe(1);
    expect(qty(b, 'light.par')).toBe(3);
    expect(qty(b, 'light.fog')).toBe(1);
    expect(qty(b, 'light.haze')).toBe(1);
    expect(qty(b, 'light.bar')).toBe(1);
    // heads and PARs hang on the hall's trusses (6), fog, hazer and bar stand
    expect(b.hung).toBe(6);
    expect(qty(b, 'rig.clamp')).toBe(6);
    expect(qty(b, 'rig.safety')).toBe(6);
    // the dearest first
    expect(b.rows.filter((r) => r.group === 'lights')[0].key).toBe('light.spot');
  });
  it('each kind its class: beam, basic head, moving bar, strobe, blinder, matrix, machines, winch', () => {
    const b = bomOf(show([fx('gen-roll', 1), fx('gen-mover8', 20), fx('gen-headbar4', 40), fx('gen-strobe', 70), fx('gen-blinder2', 80), fx('gen-matrix8x8', 100, { universe: 1 }),
      fx('gen-flame', 90), fx('gen-sparks', 91), fx('gen-confetti', 92), fx('gen-co2', 93), fx('gen-winch', 200), fx('gen-dimmer', 300), fx('gen-cct', 301)]));
    for (const k of ['light.beam', 'light.head', 'light.movebar', 'light.strobe', 'light.blinder', 'light.matrix', 'sfx.flame', 'sfx.sparks', 'sfx.confetti', 'sfx.co2', 'light.winch', 'light.conventional', 'light.white'])
      expect(qty(b, k), k).toBe(1);
  });
  it('a named type is listed by its maker and model, a generic one by what it stands for', () => {
    const s = show([fx('my-head', 1), fx('my-head', 30)]);
    s.fixtureTypes = [{ id: 'my-head', manufacturer: 'Robe', model: 'Esprite', source: 'ofl', modes: [{ name: 'std', channels: [{ name: 'Pan', attr: 'pan' }, { name: 'Tilt', attr: 'tilt' }, { name: 'Gobo', attr: 'gobo' }, { name: 'Dim', attr: 'intensity' }] }] } as any];
    const b = bomOf(s);
    expect(row(b, 'light.spot')).toMatchObject({ item: 'Robe Esprite', qty: 2 });
  });
  it('a light not here tonight is left out, and said', () => {
    const b = bomOf(show([fx('gen-drgbw', 1), fx('gen-drgbw', 10, { absent: true })]));
    expect(qty(b, 'light.par')).toBe(1);
    expect(b.notes.join(' ')).toContain('1 light not here tonight');
  });
});

describe('truss', () => {
  it('the hall: only the trusses that carry lights, 15.8 m each (16 m: 5 x 3 + 1), two towers and two hoists each', () => {
    const t = ROOMS.hall.truss;
    const at = (i: number, x: number) => fx('gen-wash', 1 + n, { p3: { x, y: t[i].y - TRUSS_HANG, z: t[i].z } });
    const one = bomOf(show([at(1, -2), at(1, 2)]));
    expect(qty(one, 'truss.3')).toBe(5 + 4);              // the span (16 m: 5 x 3 + 1) and its two towers' masts (7.9 m: 3 + 3 + 2 each)
    expect(qty(one, 'truss.2')).toBe(2);
    expect(qty(one, 'truss.1')).toBe(1);
    expect(qty(one, 'truss.base')).toBe(2);
    expect(qty(one, 'truss.hoist')).toBe(2);
    expect(qty(one, 'truss.hoistctl')).toBe(1);
    const two = bomOf(show([at(0, 0), at(2, 0)]));
    expect(qty(two, 'truss.base')).toBe(4);
    expect(qty(two, 'truss.hoist')).toBe(4);
    expect(two.metres.truss).toBeGreaterThan(one.metres.truss);
  });
  it('no light on a truss, nothing hung: no truss at all', () => {
    const b = bomOf(show([fx('gen-fog', 1), fx('gen-bar12', 10)]));
    expect(b.rows.filter((r) => r.group === 'truss')).toEqual([]);
  });
  it('your own stage: the spans carrying lights with the towers under their ends, from the frame', () => {
    const s = show([fx('gen-wash', 1, { x: 0.3, y: 0 }), fx('gen-wash', 20, { x: 0.7, y: 0 })], { stage3d: { room: 'custom', size: { w: 8, d: 5, trussY: 5, trusses: 2 } } });
    const b = bomOf(s);
    // the back span: 9.2 m (9.5 m: 3 x 3 + 0.5), on two towers 5.3 m high (5.5 m: 3 + 2.5 each)
    expect(qty(b, 'truss.base')).toBe(2);
    expect(qty(b, 'truss.3')).toBe(3 + 2);
    expect(qty(b, 'truss.0.5')).toBe(1);
    expect(qty(b, 'truss.2.5')).toBe(2);
    expect(qty(b, 'truss.hoist')).toBe(0);
  });
  it('your own truss pieces and towers come on top; a light on your truss hangs (clamp)', () => {
    const rig = [{ id: 'truss1', kind: 'truss' as const, a: { x: -2, y: 3, z: 6 }, b: { x: 2, y: 3, z: 6 } }, { id: 'tower1', kind: 'tower' as const, at: { x: -2, z: 6 }, h: 3.3 }, { id: 'tower2', kind: 'tower' as const, at: { x: 2, z: 6 }, h: 3.3 }];
    const b = bomOf(show([fx('gen-drgbw', 1, { p3: { x: 0, y: 3 - TRUSS_HANG, z: 6 } })], { stage3d: { rig } }));
    // 4 m (3 + 1) and two 3.3 m masts (3.5 m: 3 + 0.5 each)
    expect(qty(b, 'truss.3')).toBe(3);
    expect(qty(b, 'truss.1')).toBe(1);
    expect(qty(b, 'truss.0.5')).toBe(2);
    expect(qty(b, 'truss.base')).toBe(2);
    expect(qty(b, 'truss.top')).toBe(2);
    expect(qty(b, 'truss.coupler')).toBe(3 + 2);           // a joint in each, and where the truss sits on the towers
    expect(qty(b, 'rig.clamp')).toBe(1);
    expect(b.metres.truss).toBe(11);
    expect(qty(b, 'truss.hoist')).toBe(0);                 // (it stands on its towers)
    expect(b.notes.join(' ')).not.toContain('nothing');
  });
  // review 20
  it('your truss with nothing under it hangs from hoists, 2 of them, and the list says so', () => {
    const rig = [{ id: 'truss1', kind: 'truss' as const, a: { x: -2, y: 4, z: 0 }, b: { x: 2, y: 4, z: 0 } }];
    const b = bomOf(show([fx('gen-drgbw', 1, { p3: { x: 0, y: 4 - TRUSS_HANG, z: 0 } })], { stage3d: { room: 'custom', size: { w: 8, d: 6, riser: false, trusses: 0 }, rig } }));
    expect(qty(b, 'truss.hoist')).toBe(2);
    expect(qty(b, 'truss.hoistctl')).toBe(1);
    expect(qty(b, 'truss.base')).toBe(0);
    expect(b.notes).toContain('Truss 1 hangs from nothing: 2 hoists counted (or add towers).');
    // one end on a tower, the other on nothing: one hoist
    const half = bomOf(show([], { stage3d: { room: 'custom', size: { w: 8, d: 6, riser: false, trusses: 0 }, rig: [...rig, { id: 'tower1', kind: 'tower' as const, at: { x: -2, z: 0 }, h: 4.3 }] } }));
    expect(qty(half, 'truss.hoist')).toBe(1);
    expect(half.notes.join(' ')).toContain('Truss 1 has an end on nothing: a hoist counted');
    // a square frame of four, joined at its corners, no tower: one hoist a corner
    const P = (x: number, z: number) => ({ x, y: 4, z });
    const frame = [[P(-2, -2), P(2, -2)], [P(2, -2), P(2, 2)], [P(2, 2), P(-2, 2)], [P(-2, 2), P(-2, -2)]].map(([a, b2], i) => ({ id: `truss${i + 1}`, kind: 'truss' as const, a, b: b2 }));
    const sq = bomOf(show([], { stage3d: { room: 'custom', size: { w: 8, d: 6, riser: false, trusses: 0 }, rig: frame } }));
    expect(qty(sq, 'truss.hoist')).toBe(4);
    expect(sq.notes).toContain('Trusses 1, 2, 3 and 4 hang from nothing: 4 hoists counted (or add towers).');
  });
  it('a frame on towers with corners: each side the real span (corner halves off), a corner on a tower is its top, its mast shorter', () => {
    const P = (x: number, z: number) => ({ x, y: 4, z });
    // centre lines 4.3 m: the pieces between the corners 4.0 m (3 + 1), the masts 4.3 - 0.3 m = 4 m (3 + 1)
    const frame = [[P(-2.15, -2.15), P(2.15, -2.15)], [P(2.15, -2.15), P(2.15, 2.15)], [P(2.15, 2.15), P(-2.15, 2.15)], [P(-2.15, 2.15), P(-2.15, -2.15)]].map(([a, b2], i) => ({ id: `truss${i + 1}`, kind: 'truss' as const, a, b: b2 }));
    const towers = [[-2.15, -2.15], [2.15, -2.15], [2.15, 2.15], [-2.15, 2.15]].map(([x, z], i) => ({ id: `tower${i + 1}`, kind: 'tower' as const, at: { x, z }, h: 4.3 }));
    const b = bomOf(show([], { stage3d: { room: 'custom', size: { w: 8, d: 6, riser: false, trusses: 0 }, rig: [...frame, ...towers] } }));
    expect(qty(b, 'truss.3')).toBe(4 + 4);
    expect(qty(b, 'truss.1')).toBe(4 + 4);
    expect(qty(b, 'truss.1.5') + qty(b, 'truss.2') + qty(b, 'truss.0.5')).toBe(0);
    expect(qty(b, 'truss.corner')).toBe(4);
    expect(qty(b, 'truss.top')).toBe(0);                    // (the corners are the towers' tops)
    expect(qty(b, 'truss.base')).toBe(4);
    expect(qty(b, 'truss.hoist')).toBe(0);
    expect(b.metres.truss).toBe(32);
    // 2.5 m and 1.5 m pieces on their own: billed as such, not as 3 m and 2 m
    const two = bomOf(show([], { stage3d: { room: 'custom', size: { w: 8, d: 6, riser: false, trusses: 0 }, rig: [
      { id: 'truss1', kind: 'truss' as const, a: { x: -1.25, y: 4, z: 0 }, b: { x: 1.25, y: 4, z: 0 } },
      { id: 'truss2', kind: 'truss' as const, a: { x: -0.75, y: 4, z: 2 }, b: { x: 0.75, y: 4, z: 2 } }] } }));
    expect([qty(two, 'truss.2.5'), qty(two, 'truss.1.5'), qty(two, 'truss.3'), qty(two, 'truss.2')]).toEqual([1, 1, 0, 0]);
    expect(two.metres.truss).toBe(4);
  });
  it('a theatre\'s bars are the venue\'s: clamps, but no truss, and it says so', () => {
    const s = show([fx('gen-wash', 1, { x: 0.5, y: 0.3 })], { stage3d: { room: 'theatre' } });
    const b = bomOf(s);
    expect(qty(b, 'truss.3') + qty(b, 'truss.2') + qty(b, 'truss.1')).toBe(0);
    expect(qty(b, 'rig.clamp')).toBe(1);
    expect(b.notes.join(' ')).toContain("venue's own");
  });
});

describe('cables', () => {
  it('a DMX chain per universe in address order from the box, a terminator each; power in feeds of about 1.5 kW', () => {
    const heads = Array.from({ length: 6 }, (_, i) => fx('gen-spotgobo', 1 + i * 20, { p3: { x: -5 + i * 2, y: 7.25, z: 0 } }));
    const pars = Array.from({ length: 10 }, (_, i) => fx('gen-drgbw', 1 + i * 5, { universe: 1, p3: { x: -5 + i, y: 6.65, z: 3.4 } }));
    const b = bomOf(show([...heads, ...pars]));
    expect(b.universes).toBe(2);
    expect(qty(b, 'dmx.term')).toBe(2);
    const dmxPieces = b.rows.filter((r) => r.key.startsWith('dmx.') && r.key !== 'dmx.term').reduce((a, r) => a + r.qty, 0);
    expect(dmxPieces).toBe(16);                                // one cable into each light
    // the run from the box to the first light is the long one; the hops along a truss short
    expect(qty(b, 'dmx.3')).toBeGreaterThanOrEqual(14);
    expect(b.metres.dmx).toBeGreaterThan(2 * 16);
    expect(b.metres.dmx).toBeLessThan(200);
    // 6 heads at 550 W: 2 a feed, 3 feeds; 10 PARs at 150 W: 1500 W, the last head's feed has 400 W
    // left (2 PARs), the 8 others one more
    expect(b.feeds).toBe(4);
    expect(qty(b, 'power.distro')).toBe(1);
    expect(qty(b, 'node')).toBe(1);
    // the line from front of house to the stage
    expect(b.rows.some((r) => r.key.startsWith('net.'))).toBe(true);
    // stock lengths only
    for (const r of b.rows.filter((x) => /^(dmx|power)\.\d+$/.test(x.key))) expect([...DMX_LENGTHS, ...POWER_LENGTHS]).toContain(Number(r.key.split('.')[1]));
  });
  // review 20: the load isn't started again for each universe
  it('power is planned across all the lights: 4 PARs on 4 universes (600 W) are one feed', () => {
    const b = bomOf(show([0, 1, 2, 3].map((u) => fx('gen-drgb', 1, { universe: u, p3: { x: u, y: 1.2, z: 0 } }))));
    expect(b.universes).toBe(4);
    expect(b.feeds).toBe(1);
    expect(qty(b, 'dmx.term')).toBe(4);
    // (one power chain: the box to the first, then light to light; DMX one chain per universe)
    const pieces = (k: string) => b.rows.filter((r) => new RegExp(`^${k}\\.\\d+$`).test(r.key)).reduce((a, r) => a + r.qty, 0);
    expect(pieces('power')).toBe(4);
    expect(b.metres.power).toBeLessThan(b.metres.dmx);
  });
  it('a longer chain needs more cable: spread out lights take more metres', () => {
    const close = bomOf(show(Array.from({ length: 4 }, (_, i) => fx('gen-drgbw', 1 + i * 5, { p3: { x: i * 0.5, y: 1.2, z: 0 } }))));
    const far = bomOf(show(Array.from({ length: 4 }, (_, i) => fx('gen-drgbw', 1 + i * 5, { p3: { x: i * 6, y: 1.2, z: 0 } }))));
    expect(far.metres.dmx).toBeGreaterThan(close.metres.dmx + 15);
  });
});

describe('prices and totals', () => {
  it('the show\'s own prices win over the defaults, rent and buy each on its own', () => {
    expect(priceOf('light.par')).toEqual({ rent: BOM_PRICES['light.par'].rent, buy: BOM_PRICES['light.par'].buy });
    expect(priceOf('light.par', { 'light.par': { rent: 10 } })).toEqual({ rent: 10, buy: BOM_PRICES['light.par'].buy });
    const b = bomOf(show([fx('gen-drgbw', 1), fx('gen-drgbw', 10)], { bomPrices: { 'light.par': { rent: 10, buy: 400 }, 'dmx.10': { buy: 1 } } }));
    expect(row(b, 'light.par')).toMatchObject({ rent: 10, buy: 400 });
    expect(priceOf('dmx.10', { 'dmx.10': { buy: 1 } }).buy).toBe(1);
  });
  it('a cable piece costs more the longer it is', () => {
    expect(priceOf('dmx.20').buy).toBeGreaterThan(priceOf('dmx.5').buy);
    expect(priceOf('power.50').rent).toBeGreaterThan(priceOf('power.1').rent);
  });
  it('rent is per day, buy once; crew at its rate, the operator every show day', () => {
    const b = bomOf(show([fx('gen-drgbw', 1), fx('gen-spotgobo', 10)]), { rate: 50 });
    const one = bomTotals(b.rows, 'rent', 1), three = bomTotals(b.rows, 'rent', 3), bought = bomTotals(b.rows, 'buy', 3);
    expect(three.equipment).toBeCloseTo(one.equipment * 3, 6);
    expect(bought.equipment).toBeGreaterThan(three.equipment);
    expect(bought.equipment).toBe(bomTotals(b.rows, 'buy', 1).equipment);      // (bought: the days don't matter)
    const op = b.rows.find((r) => r.key === 'crew.op')!;
    expect(op).toMatchObject({ qty: 10, rent: 50, unit: 'h' });
    expect(rowTotal(op, 'rent', 3)).toBe(1500);
    expect(three.crew - one.crew).toBe(2 * 10 * 50);
    expect(one.total).toBeCloseTo(one.equipment + one.crew, 6);
    // the parts add up to the groups
    expect(one.lights).toBeCloseTo(b.rows.filter((r) => r.group === 'lights').reduce((a, r) => a + r.qty * r.rent, 0), 6);
  });
  it('setup hours grow with the rig: more lights and truss, more crew; heads take focus time', () => {
    // (both on the hall's middle truss: the same truss, more lights)
    const small = bomOf(show([fx('gen-drgbw', 1)])), big = bomOf(show(Array.from({ length: 12 }, (_, i) => fx('gen-spotgobo', 1 + i * 20, { x: i / 12 }))));
    const h = (b: typeof small) => b.rows.filter((r) => r.group === 'crew' && r.key !== 'crew.op').reduce((a, r) => a + r.qty, 0);
    expect(big.metres.truss).toBe(small.metres.truss);
    expect(h(big)).toBeGreaterThan(h(small) + 4);
    const lone = bomOf(show([fx('gen-drgbw', 1, { p3: { x: 0, y: 1.2, z: 0 } })]));
    expect(h(lone)).toBeLessThan(h(small) / 3);                // (a light on the floor: no truss to put up)
    expect(row(big, 'crew.focus')!.qty).toBeGreaterThanOrEqual(2);
    expect(bomOf(show([])).rows).toEqual([]);
  });
});

describe('export', () => {
  it('CSV: a header, a line per row, the totals; quotes where needed; a German spreadsheet gets ; and 2,50', () => {
    const b = bomOf(show([fx('gen-drgbw', 1), fx('gen-spotgobo', 10)]));
    const csv = bomTable(b, 'rent', 2);
    const lines = csv.trim().split('\r\n');
    expect(lines[0]).toBe('Group,Item,Note,Quantity,Unit,Rent a day (EUR),"Total, 2 days (EUR)"');
    expect(lines.length).toBe(1 + b.rows.length + 3);
    expect(csv).toContain('Lights,LED PAR (RGBW / 6-in-1)');
    expect(lines[lines.length - 1]).toBe(`,"Total (estimate, net)",,,,,${bomTotals(b.rows, 'rent', 2).total.toFixed(2)}`);
    const de = bomTable(b, 'buy', 1, ';', ',');
    expect(de.split('\r\n')[0]).toContain('Buy (EUR);Total (EUR)');
    expect(de).toContain(`;${BOM_PRICES['light.par'].buy},00;`);
    const tsv = bomTable(b, 'rent', 1, '\t');
    expect(tsv.split('\r\n')[1].split('\t')).toHaveLength(7);
  });
});

describe('on paper', () => {
  it('the print sheet: the show\'s name (escaped), every group with its rows, the totals, the estimate note', () => {
    const s = show([fx('gen-drgbw', 1), fx('gen-spotgobo', 10)]); s.meta.name = 'Rock <&> Roll';
    const b = bomOf(s), html = bomSheetHtml(s, b, 'rent', 2, 45);
    expect(html).toContain('Rock &lt;&amp;&gt; Roll: rig costs and parts list');
    for (const g of ['Lights', 'Truss and rigging', 'Cables and power', 'Crew']) expect(html).toContain(`<th colspan="4">${g}</th>`);
    expect(html).toContain('rented for 2 days');
    expect(html).toContain('An estimate');
    expect(html).toContain('LED PAR (RGBW / 6-in-1)');
  });
});

describe('in the show file', () => {
  const schema = JSON.parse(fs.readFileSync('schema/luxdmx-show.schema.json', 'utf8'));
  const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema);
  it('own prices and the list\'s settings kept, pass the schema', () => {
    const s = show([], { bomPrices: { 'light.par': { rent: 12, buy: 500 }, 'dmx.10': { buy: 30 } }, bom: { days: 3, rate: 55, buy: true } });
    const notes: string[] = [];
    const back = parseShow(serializeShow(s), notes);
    expect(back.settings.bomPrices).toEqual({ 'light.par': { rent: 12, buy: 500 }, 'dmx.10': { buy: 30 } });
    expect(back.settings.bom).toEqual({ days: 3, rate: 55, buy: true });
    expect(notes).toEqual([]);
    expect(validate(JSON.parse(serializeShow(back))), JSON.stringify(validate.errors)).toBe(true);
  });
  it('unknown keys, negative or silly prices go (said); days and rate brought into range', () => {
    const s = show([]) as any;
    s.settings.bomPrices = { 'light.par': { rent: -5, buy: 300 }, 'nope': { rent: 1 }, 'light.spot': { rent: 'x' }, 'dmx.7': { buy: 1 } };
    s.settings.bom = { days: 0, rate: 5000, buy: 'yes' };
    const notes: string[] = [];
    const back = parseShow(JSON.stringify(s), notes);
    expect(back.settings.bomPrices).toEqual({ 'light.par': { buy: 300 } });
    expect(back.settings.bom).toEqual({ days: 1, rate: 1000 });
    expect(notes.join(' ')).toContain("parts list's own prices");
    const junk = parseShow(JSON.stringify({ ...s, settings: { bpm: 120, bomPrices: 'cheap', bom: [] } }));
    expect(junk.settings.bomPrices).toBeUndefined();
    expect(junk.settings.bom).toBeUndefined();
  });
});

// R20-9: a light type's price on its own (not every type of its class), what you own, quantities of your own
describe('per row: prices, own, quantities', () => {
  const rig = (settings: Partial<Show['settings']> = {}) => show([fx('gen-drgbw', 1), fx('gen-drgbw', 10), fx('gen-drgb', 20), fx('gen-spotgobo', 30)], settings);
  const byId = (b: ReturnType<typeof bomOf>, id: string) => b.rows.find((r) => r.id === id)!;
  it('each light type is its own row, priced by its type id; the other type of the class keeps the estimate', () => {
    const b = bomOf(rig({ bomPrices: { 'type:gen-drgbw': { buy: 400 } } }));
    const par = BOM_PRICES['light.par'];
    expect(byId(b, 'type:gen-drgbw')).toMatchObject({ key: 'light.par', qty: 2, buy: 400, rent: par.rent });
    expect(byId(b, 'type:gen-drgb')).toMatchObject({ key: 'light.par', qty: 1, buy: par.buy });
    expect(byId(b, 'dmx.term').id).toBe('dmx.term');
    expect(priceOf('light.par', { 'type:x': { rent: 3 } }, 'type:x')).toEqual({ rent: 3, buy: par.buy });
  });
  it('an older show\'s class price still counts for every type of the class without its own; a type\'s own wins', () => {
    const b = bomOf(rig({ bomPrices: { 'light.par': { rent: 10, buy: 300 }, 'type:gen-drgb': { buy: 200 } } }));
    expect(byId(b, 'type:gen-drgbw')).toMatchObject({ rent: 10, buy: 300 });
    expect(byId(b, 'type:gen-drgb')).toMatchObject({ rent: 10, buy: 200 });
  });
  it('own: listed, costs nothing rented or bought; "own" in the CSV and on the print sheet', () => {
    const plain = bomOf(rig()), b = bomOf(rig({ bomPrices: { 'type:gen-drgbw': { own: true }, 'truss.3': { own: true } } }));
    const r = byId(b, 'type:gen-drgbw');
    expect(r.own).toBe(true);
    expect(r.qty).toBe(2);
    expect(rowTotal(r, 'rent', 3)).toBe(0);
    expect(rowTotal(r, 'buy', 1)).toBe(0);
    const saved = 2 * BOM_PRICES['light.par'].buy + qty(plain, 'truss.3') * BOM_PRICES['truss.3'].buy;
    expect(bomTotals(b.rows, 'buy', 1).equipment).toBeCloseTo(bomTotals(plain.rows, 'buy', 1).equipment - saved, 6);
    const csv = bomTable(b, 'buy', 1);
    expect(csv).toContain('Lights,LED PAR (RGBW / 6-in-1),"own; stands in for ""Dimmer + RGBW""",2.00,pc,0.00,0.00');
    const html = bomSheetHtml(rig(), b, 'rent', 1, 45);
    expect(html).toContain('<b class="own">own</b>');
    // (nobody owns the crew)
    expect(bomOf(rig({ bomPrices: { 'crew.rig': { own: true } as never } })).rows.find((x) => x.key === 'crew.rig')!.own).toBeUndefined();
  });
  it('a quantity of its own: two spare cables, the crew\'s hours; the worked-out one kept as auto', () => {
    const plain = bomOf(rig()), term = byId(plain, 'dmx.term');
    const b = bomOf(rig({ bomPrices: { 'dmx.term': { qty: term.qty + 2 }, 'crew.rig': { qty: 7 }, 'crew.op': { qty: 3 } } }));
    expect(byId(b, 'dmx.term')).toMatchObject({ qty: term.qty + 2, auto: term.qty });
    expect(byId(b, 'crew.rig')).toMatchObject({ qty: 7 });
    expect(byId(b, 'crew.op').qty).toBe(10);                          // (the operator: a show day each)
    expect(bomTotals(b.rows, 'buy', 1).cables - bomTotals(plain.rows, 'buy', 1).cables).toBeCloseTo(2 * BOM_PRICES['dmx.term'].buy, 6);
    // (0: still listed, nothing counted)
    const z = bomOf(rig({ bomPrices: { 'type:gen-spotgobo': { qty: 0 } } }));
    expect(byId(z, 'type:gen-spotgobo')).toMatchObject({ qty: 0, auto: 1 });
  });
  it('kept in the file, through the schema; type ids, own and quantities mended', () => {
    const schema = JSON.parse(fs.readFileSync('schema/luxdmx-show.schema.json', 'utf8'));
    const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema);
    const bp = { 'type:gen-drgbw': { buy: 400, own: true as const }, 'dmx.10': { qty: 3 }, 'crew.rig': { qty: 6.5 }, 'light.par': { rent: 12 } };
    const notes: string[] = [];
    const back = parseShow(serializeShow(rig({ bomPrices: bp })), notes);
    expect(back.settings.bomPrices).toEqual(bp);
    expect(notes).toEqual([]);
    expect(validate(JSON.parse(serializeShow(back))), JSON.stringify(validate.errors)).toBe(true);
    const s = rig() as any;
    s.settings.bomPrices = { 'type:': { buy: 1 }, 'dmx.10': { qty: -1, own: 'yes' }, 'crew.rig': { rent: 5 }, 'crew.out': { qty: 2.25, own: true, rent: 3 }, 'type:gen-drgb': { own: true, qty: 2e6 } };
    const n2: string[] = [];
    const m = parseShow(JSON.stringify(s), n2);
    expect(m.settings.bomPrices).toEqual({ 'crew.out': { qty: 2.3 }, 'type:gen-drgb': { own: true } });
    expect(n2.join(' ')).toContain("3 of the parts list's own prices");
  });
});
