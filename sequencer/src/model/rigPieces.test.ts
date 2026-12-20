// Your own truss on the 3D stage: what hangs on a piece, moving it with what hangs on it (and the
// towers under its ends), lights snapping onto it, new pieces, and pieces read from a file.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import Ajv2020 from 'ajv/dist/2020';
import { hangsOn, hungOn, mendPiece, moveRig, newTower, newTruss, snapToRig, towersUnder, type RigPiece, type RigTruss } from './rigPieces';
import { restAt } from './fixtureSetup';
import { roomOf, TRUSS_HANG } from '../stage3d/geometry';
import { emptyShow, parseShow, serializeShow } from './format';

const T: RigTruss = { id: 'truss1', kind: 'truss', a: { x: -2, y: 5, z: 1 }, b: { x: 2, y: 5, z: 1 } };

describe('what hangs on a truss', () => {
  it('a head clamped under it, anywhere between its ends, hangs on it', () => {
    expect(hangsOn({ x: 0, y: 5 - TRUSS_HANG, z: 1 }, T)).toBe(true);
    expect(hangsOn({ x: 1.9, y: 5 - TRUSS_HANG, z: 1.1 }, T)).toBe(true);
    expect(hangsOn({ x: -2.05, y: 5 - TRUSS_HANG, z: 1 }, T)).toBe(true);     // (a few cm past the end)
  });
  it('past its ends, a metre under it or on the next truss: not', () => {
    expect(hangsOn({ x: 2.6, y: 5 - TRUSS_HANG, z: 1 }, T)).toBe(false);
    expect(hangsOn({ x: 0, y: 4, z: 1 }, T)).toBe(false);
    expect(hangsOn({ x: 0, y: 5 - TRUSS_HANG, z: 2 }, T)).toBe(false);
  });
  it('a sloped truss: along its line', () => {
    const s: RigTruss = { ...T, b: { x: 2, y: 6, z: 1 } };
    expect(hangsOn({ x: 1, y: 5.75 - TRUSS_HANG, z: 1 }, s)).toBe(true);
    expect(hangsOn({ x: 1, y: 5 - TRUSS_HANG, z: 1 }, s)).toBe(false);
  });
  it('hungOn picks those out of the rig', () => {
    expect(hungOn(T, [{ id: 'a', p: { x: -1, y: 4.65, z: 1 } }, { id: 'b', p: { x: 0, y: 1.2, z: 0 } }, { id: 'c', p: { x: 1, y: 4.65, z: 1 } }])).toEqual(['a', 'c']);
  });
});

describe('moving a truss', () => {
  const tower = (id: string, x: number): RigPiece => ({ id, kind: 'tower', at: { x, z: 1 }, h: 5.3 });
  const rig: RigPiece[] = [T, tower('tower1', -2), tower('tower2', 2), tower('tower3', 6)];
  const lights = [{ id: 'h1', p: { x: -1, y: 4.65, z: 1 } }, { id: 'h2', p: { x: 1.5, y: 4.65, z: 1 } }, { id: 'floor', p: { x: 0, y: 0, z: 3 } }];
  it('the towers under its ends stand under it, not one further off', () => {
    expect(towersUnder(T, rig)).toEqual(['tower1', 'tower2']);
  });
  it('what hangs on it and its towers go along by the same offset; the rest stays', () => {
    const start = { rig, lights, hung: hungOn(T, lights), towers: towersUnder(T, rig) };
    const r = moveRig(rig, 'truss1', { x: 1.5, y: 0.5, z: -2 }, start);
    const t = r.rig.find((p) => p.id === 'truss1') as RigTruss;
    expect(t.a).toEqual({ x: -0.5, y: 5.5, z: -1 }); expect(t.b).toEqual({ x: 3.5, y: 5.5, z: -1 });
    expect(r.rig.find((p) => p.id === 'tower1')).toEqual({ id: 'tower1', kind: 'tower', at: { x: -0.5, z: -1 }, h: 5.8 });
    expect(r.rig.find((p) => p.id === 'tower3')).toEqual(tower('tower3', 6));
    expect(r.lights).toEqual([{ id: 'h1', p3: { x: 0.5, y: 5.15, z: -1 } }, { id: 'h2', p3: { x: 3, y: 5.15, z: -1 } }]);
  });
  it('each step of a drag goes from where it began (no drift)', () => {
    const start = { rig, lights, hung: ['h1'], towers: [] };
    let now = rig;
    for (const dx of [0.1, 0.4, 0.75, 1]) now = moveRig(now, 'truss1', { x: dx, y: 0, z: 0 }, start).rig;
    expect((now.find((p) => p.id === 'truss1') as RigTruss).a.x).toBe(-1);
  });
});

describe('lights let go near your truss', () => {
  const room = roomOf('truss');     // (one truss of its own at z 1.5, y 4)
  const rig: RigPiece[] = [{ id: 't', kind: 'truss', a: { x: -2, y: 3, z: 5 }, b: { x: 2, y: 3, z: 5 } }];
  it('hang under it, on the nearest point of its line', () => {
    expect(snapToRig({ x: 0.5, y: 2.5, z: 5.2 }, rig)!.p).toEqual({ x: 0.5, y: 3 - TRUSS_HANG, z: 5 });
    expect(snapToRig({ x: 0.5, y: 1.5, z: 5 }, rig)).toBeUndefined();
    // (past an end: onto the end, if that's close)
    expect(snapToRig({ x: 2.2, y: 2.65, z: 5 }, rig)!.p.x).toBe(2);
  });
  it('restAt: on your truss when it is the one nearby, the room\'s truss still works', () => {
    expect(restAt({ x: 0, y: 2.6, z: 5.1 }, 'mover', undefined, room, rig)).toEqual({ p: { x: 0, y: 3 - TRUSS_HANG, z: 5 }, on: 'truss' });
    expect(restAt({ x: 0, y: 4 - TRUSS_HANG, z: 1.6 }, 'mover', undefined, room, rig)).toEqual({ p: { x: 0, y: 4 - TRUSS_HANG, z: 1.5 }, on: 'truss' });
    expect(restAt({ x: 0, y: 2.6, z: 5.1 }, 'mover', undefined, room).on).toBe('air');
  });
});

describe('new pieces', () => {
  it('a truss: 4 m across the middle; a second one a step back', () => {
    const a = newTruss([], 6, 0);
    expect(a).toEqual({ id: 'truss1', kind: 'truss', a: { x: -2, y: 6, z: 0 }, b: { x: 2, y: 6, z: 0 } });
    const b = newTruss([a], 6, 0);
    expect(b.id).toBe('truss2'); expect(b.a.z).toBe(-0.75);
  });
  it('a tower: under a truss\'s free end, its top at the truss\'s top', () => {
    const t = newTruss([], 6, 0), w1 = newTower([t], t, 0, 0, 4);
    expect(w1).toEqual({ id: 'tower1', kind: 'tower', at: { x: -2, z: 0 }, h: 6.3 });
    expect(newTower([t, w1], t, 0, 0, 4).at.x).toBe(2);
    expect(newTower([], undefined, 1, 2, 4)).toEqual({ id: 'tower1', kind: 'tower', at: { x: 1, z: 2 }, h: 4 });
  });
});

describe('in the show file', () => {
  const schema = JSON.parse(fs.readFileSync('schema/luxdmx-show.schema.json', 'utf8'));
  const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema);
  it('pieces come through; broken ones are left out with a note', () => {
    const s = emptyShow('Gig') as any;
    s.settings.stage3d = { rig: [T, { id: 'w', kind: 'tower', at: { x: 1, z: 2 }, h: 4 }, { id: 'bad', kind: 'truss', a: { x: 0, y: 0, z: 0 } }, { id: 'truss1', kind: 'tower', at: { x: 0, z: 0 }, h: 3 }, 'x'] };
    const notes: string[] = [];
    const back = parseShow(JSON.stringify(s), notes);
    expect(back.settings.stage3d?.rig).toEqual([T, { id: 'w', kind: 'tower', at: { x: 1, z: 2 }, h: 4 }]);
    expect(notes.join()).toMatch(/3 of the 3D stage's truss pieces/);
    expect(validate(JSON.parse(serializeShow(back))), JSON.stringify(validate.errors)).toBe(true);
  });
  it('mendPiece: a truss too short or a tower too low is no piece', () => {
    expect(mendPiece({ ...T, b: { x: -1.9, y: 5, z: 1 } })).toBeUndefined();
    expect(mendPiece({ id: 'w', kind: 'tower', at: { x: 0, z: 0 }, h: 0.2 })).toBeUndefined();
    expect(mendPiece({ id: 'w', kind: 'tower', at: { x: 0, z: 0 }, h: 2 })).toEqual({ id: 'w', kind: 'tower', at: { x: 0, z: 0 }, h: 2 });
  });
});
