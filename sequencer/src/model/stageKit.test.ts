// @vitest-environment happy-dom
// The stage kit on the 3D stage (model/rigPieces.ts): truss ends snapping together, the corner
// blocks where they meet (worked out from the pieces), "Add truss at its end", stage decks (their
// edges snapping together, their top as ground for lights and beams), what the costs count of them,
// and the decks and corners through our own MVR and the DXF plan.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import Ajv2020 from 'ajv/dist/2020';
import { strFromU8, unzipSync } from 'fflate';
import { carriedBy, continueTruss, cornersOf, deckSize, freeEnd, mendPiece, moveRig, newDeck, snapDeck, snapEnds, shifted, turnRig, withDeckSize, DECK_SIZES, type RigDeck, type RigPiece, type RigTruss } from './rigPieces';
import { restAt } from './fixtureSetup';
import { spotOf } from './keepAim';
import { bomOf, buttedEdges } from './bom';
import { emptyShow, parseShow, serializeShow } from './format';
import type { Fixture, Show } from './types';
import { deckTopAt, groundAt, hitFloor, roomOf, type V3 } from '../stage3d/geometry';
import { mvrArchive } from '../export/mvr';
import { toDxf } from '../export/dxf';
import { fromMvrFile } from '../import/mvr';

const tr = (id: string, a: V3, b: V3): RigTruss => ({ id, kind: 'truss', a, b });
const dk = (id: string, x: number, z: number, w = 2, d = 1, h = 0.4): RigDeck => ({ id, kind: 'deck', at: { x, z }, w, d, h });

describe('truss ends join: corners', () => {
  const A = tr('truss1', { x: -2, y: 4, z: 0 }, { x: 2, y: 4, z: 0 });
  it('an end let go within 30 cm of another truss\'s end snaps onto it', () => {
    const B = tr('truss2', { x: 2.2, y: 4.1, z: 0.15 }, { x: 2.2, y: 4.1, z: 4 });
    expect(snapEnds(B, [A, B])).toEqual({ x: expect.closeTo(-0.2, 5), y: expect.closeTo(-0.1, 5), z: expect.closeTo(-0.15, 5) });
    // (too far, or its own other end: no)
    expect(snapEnds(tr('truss2', { x: 2.5, y: 4, z: 0 }, { x: 2.5, y: 4, z: 4 }), [A])).toBeUndefined();
    expect(snapEnds(A, [A])).toBeUndefined();
    // (a truss moving along is skipped)
    expect(snapEnds(B, [A, B], ['truss1'])).toBeUndefined();
  });
  it('a corner wherever two ends meet, gone when they are pulled apart or one is deleted', () => {
    const B = tr('truss2', { x: 2, y: 4, z: 0 }, { x: 2, y: 4, z: 4 });
    expect(cornersOf([A, B])).toEqual([{ x: 2, y: 4, z: 0 }]);
    expect(cornersOf([A])).toEqual([]);
    const apart = moveRig([A, B], 'truss2', { x: 1, y: 0, z: 0 }, { rig: [A, B], lights: [], hung: [], towers: [] }).rig;
    expect(cornersOf(apart)).toEqual([]);
    // (three ends in one place: one corner block)
    expect(cornersOf([A, B, tr('truss3', { x: 2, y: 4, z: 0 }, { x: 6, y: 4, z: 0 })])).toHaveLength(1);
  });
  it('the free end: the one nothing is joined to', () => {
    const B = tr('truss2', { x: 2, y: 4, z: 0 }, { x: 2, y: 4, z: 4 });
    expect(freeEnd(A, [A])).toBe('b');
    expect(freeEnd(A, [A, B])).toBe('a');
    expect(freeEnd(B, [A, B])).toBe('b');
  });
  it('"Add truss at its end": as long, from the free end, left, right or straight; a square in three, four corners', () => {
    let rig: RigPiece[] = [A];
    const s = continueTruss(rig, 'truss1', 'straight')!;
    expect(s.a).toEqual({ x: 2, y: 4, z: 0 }); expect(s.b).toEqual({ x: 6, y: 4, z: 0 });
    // left from going +x (seen from above, the audience at the bottom): upstage, -z; right: +z
    expect(continueTruss(rig, 'truss1', 'left')!.b).toEqual({ x: 2, y: 4, z: -4 });
    expect(continueTruss(rig, 'truss1', 'right')!.b).toEqual({ x: 2, y: 4, z: 4 });
    let sel = 'truss1';
    for (let i = 0; i < 3; i++) { const t = continueTruss(rig, sel, 'left')!; rig = [...rig, t]; sel = t.id; }
    expect(rig.map((r) => r.id)).toEqual(['truss1', 'truss2', 'truss3', 'truss4']);
    expect((rig[3] as RigTruss).b).toEqual(A.a);
    expect(cornersOf(rig)).toHaveLength(4);
    // (closed: no free end left to go on from)
    expect(continueTruss(rig, 'truss4', 'left')).toBeUndefined();
  });
});

describe('stage decks', () => {
  it('the standard sizes; a new one butts on to the right of the one in its way', () => {
    expect(DECK_SIZES.map((s) => s.label)).toEqual(['2 x 1 m', '1 x 1 m', '2 x 0.5 m']);
    const a = newDeck([], 0, 3);
    expect(a).toEqual({ id: 'deck1', kind: 'deck', at: { x: 0, z: 3 }, w: 2, d: 1, h: 0.4 });
    const b = newDeck([a], 0, 3);
    expect(b.at).toEqual({ x: 2, z: 3 });
    expect(newDeck([a, b], 0, 3).at).toEqual({ x: 4, z: 3 });
  });
  it('let go near another: butted edge to edge and flush with its front; never into it', () => {
    const a = dk('deck1', 0, 3);
    expect(snapDeck(dk('deck2', 2.2, 3.15), [a])).toEqual({ x: 2, z: 3 });
    expect(snapDeck(dk('deck2', -1.85, 2.9), [a])).toEqual({ x: -2, z: 3 });
    // (in front of it, a bit to the side: butted to its front, its side edge in line)
    expect(snapDeck(dk('deck2', 0.2, 4.1), [a])).toEqual({ x: 0, z: 4 });
    // (far away: stays)
    expect(snapDeck(dk('deck2', 5, 3), [a])).toEqual({ x: 5, z: 3 });
    // (a 1 x 1 next to a 2 x 1: its front in line)
    expect(snapDeck(dk('deck2', 1.6, 2.8, 1, 1), [a])).toEqual({ x: 1.5, z: 3 });
  });
  it('turning: a quarter swaps w and d; what stands on it goes round', () => {
    const a = dk('deck1', 0, 3), lights = [{ id: 'p', p: { x: 0.5, y: 0.4, z: 3 }, yaw: 0 }];
    const r = turnRig([a], 'deck1', 80, { rig: [a], lights, hung: ['p'], towers: [] });
    expect(r.rig[0]).toEqual({ ...a, w: 1, d: 2 });
    expect(r.lights).toEqual([{ id: 'p', p3: { x: 0, y: 0.4, z: 2.5 }, yaw: 90 }]);
    expect(withDeckSize({ ...a, w: 1, d: 2 }, { w: 2, d: 0.5 })).toMatchObject({ w: 0.5, d: 2 });
    expect(deckSize({ ...a, w: 1, d: 2 })!.label).toBe('2 x 1 m');
  });
  it('what stands on a deck goes along when it moves or goes up', () => {
    const a = dk('deck1', 0, 3), lights = [{ id: 'on', p: { x: 0.8, y: 0.4, z: 3.3 } }, { id: 'off', p: { x: 3, y: 0, z: 3 } }];
    expect(carriedBy(a, lights)).toEqual(['on']);
    const r = moveRig([a], 'deck1', { x: 1, y: 0.2, z: 0 }, { rig: [a], lights, hung: ['on'], towers: [] });
    expect(r.rig[0]).toMatchObject({ at: { x: 1, z: 3 }, h: 0.6 });
    expect(r.lights).toEqual([{ id: 'on', p3: { x: 1.8, y: 0.6, z: 3.3 } }]);
    expect((shifted(a, { x: 0, y: -1, z: 0 }) as RigDeck).h).toBe(0.2);
  });
  it('its top is ground: a light let go on it stands on it, beams over it land on it', () => {
    const room = roomOf('truss'), rig: RigPiece[] = [dk('deck1', 0, 3, 2, 1, 0.6)];
    expect(deckTopAt(0.5, 3.2, rig)).toBe(0.6);
    expect(groundAt(0.5, 3.2, room, rig)).toBe(0.6);
    expect(groundAt(1.5, 3.2, room, rig)).toBe(groundAt(1.5, 3.2, room));
    // a PAR on the floor dragged over the deck and let go: up on its top
    expect(restAt({ x: 0.5, y: 0, z: 3 }, 'par', undefined, room, rig)).toEqual({ p: { x: 0.5, y: 0.6, z: 3 }, on: 'deck' });
    // next to it: on the floor
    expect(restAt({ x: 1.5, y: 0.1, z: 3 }, 'par', undefined, room, rig).on).toBe('floor');
    // a beam straight down over it stops on its top
    expect(hitFloor({ x: 0.2, y: 5, z: 3 }, { x: 0, y: -1, z: 0 }, room, rig)).toEqual({ x: 0.2, y: 0.6, z: 3 });
    expect(hitFloor({ x: 3, y: 5, z: 3 }, { x: 0, y: -1, z: 0 }, room, rig)!.y).toBe(0);
  });
  it('keepAim: a head\'s spot over a deck is on the deck\'s top', () => {
    const room = roomOf('truss');
    const f: Fixture = { id: 'h', name: 'H', typeId: 'gen-mover16', mode: '16 ch', universe: 0, address: 1, x: 0.5, y: 0.5, p3: { x: 0, y: 5, z: 3 }, rot: { yaw: 0, pitch: 0, roll: 180 } };
    const r = { fixtures: [f], typeOf: () => undefined, kindOf: () => 'mover' as const, room, marks: [] };
    const bare = spotOf(f, r, { pan: 0.5, tilt: 0.5 });
    const on = spotOf(f, { ...r, pieces: [dk('deck1', bare.x, bare.z, 2, 2, 0.8)] }, { pan: 0.5, tilt: 0.5 });
    expect(bare.y).toBeCloseTo(0, 5);
    expect(on.y).toBeCloseTo(0.8, 5);
  });
  it('in the show file: decks come through, broken ones are left out; the schema takes them', () => {
    const schema = JSON.parse(fs.readFileSync('schema/luxdmx-show.schema.json', 'utf8'));
    const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema);
    const s = emptyShow('Gig') as any, good = dk('deck1', 1, 2, 2, 0.5, 0.8);
    s.settings.stage3d = { rig: [good, { id: 'tiny', kind: 'deck', at: { x: 0, z: 0 }, w: 0.1, d: 1, h: 0.4 }, { id: 'nohigh', kind: 'deck', at: { x: 0, z: 0 }, w: 1, d: 1 }] };
    const back = parseShow(JSON.stringify(s), []);
    expect(back.settings.stage3d?.rig).toEqual([good]);
    expect(validate(JSON.parse(serializeShow(back))), JSON.stringify(validate.errors)).toBe(true);
    expect(mendPiece({ ...good, h: 9 })).toBeUndefined();
  });
});

// a show with a square frame of your truss, two decks butted and a 1 x 1 on its own
function kit(): Show {
  const s = emptyShow('Kit');
  let rig: RigPiece[] = [tr('truss1', { x: -2, y: 4, z: 0 }, { x: 2, y: 4, z: 0 })];
  let sel = 'truss1';
  for (let i = 0; i < 3; i++) { const t = continueTruss(rig, sel, 'left')!; rig = [...rig, t]; sel = t.id; }
  rig.push(dk('deck1', 0, 5), dk('deck2', 2, 5), dk('deck3', -4, 5, 1, 1, 1));
  s.settings.stage3d = { room: 'truss', rig };
  s.fixtures = [{ id: 'p', name: 'PAR', typeId: 'gen-drgbw', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5, p3: { x: 0, y: 0.4, z: 5 } }];
  return s;
}
const qty = (s: Show, key: string) => bomOf(s).rows.filter((r) => r.key === key).reduce((a, r) => a + r.qty, 0);

describe('costs', () => {
  it('a box corner where the ends meet (and a coupler on every end there); decks by size, legs by height, clamps where they butt', () => {
    const s = kit();
    expect(qty(s, 'truss.corner')).toBe(4);
    expect(qty(s, 'deck.2x1')).toBe(2);
    expect(qty(s, 'deck.1x1')).toBe(1);
    expect(qty(s, 'deck.leg.40')).toBe(2);
    expect(qty(s, 'deck.leg.100')).toBe(1);
    expect(buttedEdges((s.settings.stage3d!.rig as RigPiece[]).filter((r): r is RigDeck => r.kind === 'deck'))).toBe(1);
    expect(qty(s, 'deck.clamp')).toBe(2);
    // four 4 m pieces (3 + 1 each: a joint in each), and the 8 ends that meet the corners
    expect(qty(s, 'truss.coupler')).toBe(4 + 8);
    const crew = bomOf(s).rows.find((r) => r.key === 'crew.truss')!;
    expect(crew.item).toBe('Truss, towers, hoists and decks');
    expect(crew.note).toContain('3 decks');
  });
  it('pulled apart: no corner counted', () => {
    const s = kit(), rig = s.settings.stage3d!.rig!;
    s.settings.stage3d!.rig = rig.map((r) => r.id === 'truss2' ? shifted(r, { x: 1, y: 0, z: 0 }) : r);
    expect(qty(s, 'truss.corner')).toBe(2);
  });
});

describe('MVR and DXF', () => {
  it('decks as scene objects in a Staging layer, corners as truss objects; back in, the decks come back and the corners from the trusses', async () => {
    const s = kit(), { bytes, decks } = mvrArchive(s);
    expect(decks).toBe(3);
    const files = unzipSync(bytes), xml = strFromU8(files['GeneralSceneDescription.xml']);
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const layers = [...doc.getElementsByTagName('Layer')].map((l) => l.getAttribute('name'));
    expect(layers).toEqual(['Lights', 'Rigging', 'Staging']);
    const objs = [...doc.getElementsByTagName('SceneObject')];
    expect(objs.map((o) => o.getAttribute('name'))).toEqual(['Stage deck 2 x 1 m, 0.4 m high', 'Stage deck 2 x 1 m, 0.4 m high', 'Stage deck 1 x 1 m, 1 m high']);
    // its corner on the floor, downstage left, in mm, Z up, Y upstage
    expect(objs[0].getElementsByTagName('Matrix')[0].textContent).toBe('{1,0,0}{0,1,0}{0,0,1}{-1000,-5500,0}');
    expect(Object.keys(files)).toContain('deck_2000x1000x400mm.glb');
    const corners = [...doc.getElementsByTagName('Truss')].filter((t) => t.getAttribute('name') === 'Box corner 0.3 m');
    expect(corners).toHaveLength(4);
    expect(Object.keys(files)).toContain('corner_300mm.glb');

    const { show, report } = await fromMvrFile(bytes, async () => undefined);
    expect(report.decks).toBe(3);
    expect(report.trusses).toBe(4);
    const rig = show.settings.stage3d!.rig!;
    expect(rig.filter((r) => r.kind === 'deck')).toEqual([dk('deck1', 0, 5), dk('deck2', 2, 5), dk('deck3', -4, 5, 1, 1, 1)]);
    expect(cornersOf(rig)).toHaveLength(4);
  });
  it('a deck turned a quarter in the file comes back turned (w and d swapped)', async () => {
    const s = kit();
    s.settings.stage3d!.rig = [dk('deck1', 1, 2, 1, 2, 0.6)];
    const back = await fromMvrFile(mvrArchive(s).bytes, async () => undefined);
    expect(back.show.settings.stage3d!.rig).toEqual([dk('deck1', 1, 2, 1, 2, 0.6)]);
  });
  it('DXF: each deck a rectangle on its own layer with its size; the corners as squares', () => {
    const d = toDxf(kit()), lines = d.split('\r\n');
    expect(d).toContain('DECKS');
    const onLayer = (layer: string, kind: string) => lines.filter((l, i) => l === kind && lines[i - 1] === '0' && lines[i + 2] === layer).length;
    expect(onLayer('DECKS', 'LINE')).toBe(12);
    expect(d).toContain('2 x 1 m, 0.4 m');
    // 4 trusses x 4 lines + 4 corners x 4
    expect(onLayer('TRUSS', 'LINE')).toBe(16 + 16);
  });
});
