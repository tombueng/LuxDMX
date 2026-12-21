// Your own truss on the 3D stage: what hangs on a piece, moving it with what hangs on it (and the
// towers under its ends), lights snapping onto it, new pieces, and pieces read from a file.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import Ajv2020 from 'ajv/dist/2020';
import { connectedSet, continueTruss, hangsOn, lowestDrop, moveSet, setCentre, towersForEnds, trussTurn, turnSet, hungOn, mendPiece, mendSeq, newDeck, pieceId, seqAfter, moveRig, newTower, newTruss, orderAlong, resizeRig, snapToRig, snapTurn, spreadAlong, towersUnder, trussLen, turnAbout, turnRig, withLength, yawPlus, TRUSS_LENGTHS, type RigPiece, type RigTower, type RigTruss } from './rigPieces';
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

describe('length', () => {
  it('the standard F34 lengths', () => { expect(TRUSS_LENGTHS).toEqual([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12]); });
  it('a new length keeps its middle and its direction', () => {
    const n = withLength(T, 6);
    expect(n.a).toEqual({ x: -3, y: 5, z: 1 }); expect(n.b).toEqual({ x: 3, y: 5, z: 1 });
    const d: RigTruss = { id: 'd', kind: 'truss', a: { x: 0, y: 4, z: 0 }, b: { x: 3, y: 4, z: 4 } };     // (5 m, at an angle)
    const s = withLength(d, 2.5);
    expect(trussLen(s)).toBeCloseTo(2.5, 2);
    expect(s.a).toEqual({ x: 0.75, y: 4, z: 1 }); expect(s.b).toEqual({ x: 2.25, y: 4, z: 3 });
  });
  const tw = (id: string, x: number): RigTower => ({ id, kind: 'tower', at: { x, z: 1 }, h: 5.3 });
  it('the towers under its ends go to the new ends', () => {
    const r = resizeRig([T, tw('w1', -2), tw('w2', 2)], 'truss1', 8, []);
    expect(r.rig.map((p) => p.kind === 'tower' ? p.at.x : null)).toEqual([null, -4, 4]);
  });
  it('longer, or shorter with every light still on it: the lights stay where they are', () => {
    const lights = [{ id: 'a', p: { x: -1, y: 4.65, z: 1 } }, { id: 'b', p: { x: 0.5, y: 4.65, z: 1 } }];
    expect(resizeRig([T], 'truss1', 10, lights).lights).toEqual([]);
    expect(resizeRig([T], 'truss1', 3, lights).lights).toEqual([]);
  });
  it('shorter with one past the new end: they spread out over the new length, in their order, as far under it as they were', () => {
    const lights = [{ id: 'b', p: { x: 1.8, y: 4.65, z: 1 } }, { id: 'a', p: { x: -1.8, y: 4.65, z: 1 } }, { id: 'c', p: { x: 0, y: 4.5, z: 1 } }, { id: 'off', p: { x: 0, y: 0, z: 0 } }];
    const r = resizeRig([T], 'truss1', 2, lights);
    expect(r.lights).toEqual([{ id: 'a', p3: { x: -0.75, y: 4.65, z: 1 } }, { id: 'c', p3: { x: 0, y: 4.5, z: 1 } }, { id: 'b', p3: { x: 0.75, y: 4.65, z: 1 } }]);
  });
});

describe('spreading lights on a truss', () => {
  it('evenly, the outer two a quarter metre in from the ends', () => {
    const p = spreadAlong(T, 5);
    expect(p.map((q) => q.x)).toEqual([-1.75, -0.875, 0, 0.875, 1.75].map((v) => Math.round(v * 100) / 100));
    expect(p.every((q) => q.y === 5 && q.z === 1)).toBe(true);
    expect(spreadAlong(T, 1)).toEqual([{ x: 0, y: 5, z: 1 }]);
    expect(spreadAlong(T, 2).map((q) => q.x)).toEqual([-1.75, 1.75]);
  });
  it('the spacing is equal on a truss at an angle too', () => {
    const d: RigTruss = { id: 'd', kind: 'truss', a: { x: 0, y: 4, z: 0 }, b: { x: 3, y: 4, z: 4 } };
    const p = spreadAlong(d, 4), gaps = p.slice(1).map((q, i) => Math.hypot(q.x - p[i].x, q.z - p[i].z));
    gaps.forEach((g) => expect(g).toBeCloseTo(1.5, 1));
    expect(Math.hypot(p[0].x, p[0].z)).toBeCloseTo(0.25, 2);
  });
  it('they keep their order along it', () => {
    expect(orderAlong(T, [{ id: 'r', p: { x: 3, y: 0, z: 0 } }, { id: 'l', p: { x: -5, y: 0, z: 9 } }, { id: 'm', p: { x: 0, y: 1, z: 1 } }]).map((f) => f.id)).toEqual(['l', 'm', 'r']);
  });
});

describe('turning a truss', () => {
  it('snaps to 15°, free with Shift, always -180..180', () => {
    expect(snapTurn(22)).toBe(15); expect(snapTurn(23)).toBe(30); expect(snapTurn(-8)).toBe(-15);
    expect(snapTurn(22.4, true)).toBe(22.4);
    expect(snapTurn(270)).toBe(-90); expect(snapTurn(-200, true)).toBe(160);
    expect(yawPlus(170, 30)).toBe(-160); expect(yawPlus(-90, 90)).toBe(0);
  });
  it('turnAbout turns as three.js does about +y (90°: +x goes to -z)', () => {
    expect(turnAbout({ x: 1, y: 3, z: 0 }, { x: 0, z: 0 }, 90)).toEqual({ x: 0, y: 3, z: -1 });
    expect(turnAbout({ x: 2, y: 0, z: 1 }, { x: 1, z: 1 }, 180)).toEqual({ x: 0, y: 0, z: 1 });
  });
  const rig: RigPiece[] = [T, { id: 'w1', kind: 'tower', at: { x: -2, z: 1 }, h: 5.3 }, { id: 'far', kind: 'tower', at: { x: 6, z: 1 }, h: 5.3 }];
  const lights = [{ id: 'h', p: { x: 1, y: 4.65, z: 1 }, yaw: 10 }, { id: 'floor', p: { x: 0, y: 0, z: 3 }, yaw: 0 }];
  const start = { rig, lights, hung: ['h'], towers: ['w1'] };
  it('round its middle: the truss, its towers, what hangs on it (place and yaw); the rest stays', () => {
    const r = turnRig(rig, 'truss1', 90, start);
    const t = r.rig[0] as RigTruss;
    expect(t.a).toEqual({ x: 0, y: 5, z: 3 }); expect(t.b).toEqual({ x: 0, y: 5, z: -1 });
    expect(trussLen(t)).toBeCloseTo(4, 3);
    expect((r.rig[1] as RigTower).at).toEqual({ x: 0, z: 3 });
    expect(r.rig[2]).toEqual(rig[2]);
    expect(r.lights).toEqual([{ id: 'h', p3: { x: 0, y: 4.65, z: 0 }, yaw: 100 }]);
    expect(hangsOn(r.lights[0].p3, t)).toBe(true);
  });
  it('each step of the drag from where it began; back to 0 is where it was', () => {
    let now = rig;
    for (const d of [15, 30, 45]) now = turnRig(now, 'truss1', d, start).rig;
    expect((now[0] as RigTruss).a.x).toBeCloseTo(-1.41, 2);
    expect(turnRig(now, 'truss1', 0, start).rig[0]).toEqual(T);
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

// review 20: a deleted piece's id isn't handed out again (the MVR export's uuids come from the ids)
describe('piece ids', () => {
  it('one past the highest, not the first gap', () => {
    const rig: RigPiece[] = [newTruss([], 6, 0)];
    rig.push(newTruss(rig, 6, 0)); rig.push(newTruss(rig, 6, 0));
    expect(rig.map((r) => r.id)).toEqual(['truss1', 'truss2', 'truss3']);
    const without2 = rig.filter((r) => r.id !== 'truss2');
    expect(pieceId(without2, 'truss')).toBe('truss4');
    expect(pieceId(without2, 'tower')).toBe('tower1');
  });
  it('the counter keeps the ids of pieces deleted since: the highest one deleted is not given out again', () => {
    const rig: RigPiece[] = [newTruss([], 6, 0)];
    rig.push(newTruss(rig, 6, 0));
    const seq = seqAfter(rig);
    expect(seq).toEqual({ truss: 2 });
    const left = rig.filter((r) => r.id !== 'truss2');
    expect(seqAfter(left, seq)).toEqual({ truss: 2 });            // (never lower than it was)
    expect(newTruss(left, 6, 0, 4, seq).id).toBe('truss3');
    expect(continueTruss(left, 'truss1', 'left', seq)!.id).toBe('truss3');
    expect(newTower(left, undefined, 0, 0, 4, { tower: 5 }).id).toBe('tower6');
    expect(newDeck(left, 0, 3, 0.4, undefined, { deck: 2 }).id).toBe('deck3');
    // (an MVR import's truss1..N: the counter starts past them)
    expect(seqAfter([{ id: 'truss7', kind: 'truss', a: { x: 0, y: 5, z: 0 }, b: { x: 2, y: 5, z: 0 } }], { truss: 3, deck: 1 })).toEqual({ truss: 7, deck: 1 });
  });
  it('mendSeq: whole numbers per kind, the rest dropped', () => {
    expect(mendSeq({ truss: 4, tower: 1.5, deck: -1, other: 3 })).toEqual({ truss: 4 });
    expect(mendSeq({ truss: 'x' })).toBeUndefined();
    expect(mendSeq(7)).toBeUndefined();
  });
});


// review 20: a whole structure moved or turned at once (a square frame on its towers, with what hangs on it)
describe('structures', () => {
  // a 4 x 4 m square on four towers, its middle at (0, 0); a fifth truss off on its own; two decks butted, one apart
  const sq = (id: string, a: [number, number], b: [number, number]): RigTruss => ({ id, kind: 'truss', a: { x: a[0], y: 5, z: a[1] }, b: { x: b[0], y: 5, z: b[1] } });
  const tw = (id: string, x: number, z: number): RigTower => ({ id, kind: 'tower', at: { x, z }, h: 5.3 });
  const rig: RigPiece[] = [
    sq('truss1', [-2, 2], [2, 2]), sq('truss2', [2, 2], [2, -2]), sq('truss3', [2, -2], [-2, -2]), sq('truss4', [-2, -2], [-2, 2]),
    tw('tower1', -2, 2), tw('tower2', 2, 2), tw('tower3', 2, -2), tw('tower4', -2, -2),
    sq('truss5', [5, 2], [9, 2]), tw('tower5', 12, 0),
    { id: 'deck1', kind: 'deck', at: { x: 0, z: 6 }, w: 2, d: 1, h: 0.4 }, { id: 'deck2', kind: 'deck', at: { x: 2, z: 6 }, w: 2, d: 1, h: 0.4 }, { id: 'deck3', kind: 'deck', at: { x: 6, z: 6 }, w: 2, d: 1, h: 0.4 },
  ];
  const frame = ['truss1', 'truss2', 'truss3', 'truss4', 'tower1', 'tower2', 'tower3', 'tower4'];
  it('from any piece of the frame: all four trusses and the towers under them, nothing else', () => {
    expect(connectedSet(rig, 'truss3').sort()).toEqual([...frame].sort());
    expect(connectedSet(rig, 'tower1').sort()).toEqual([...frame].sort());
    expect(connectedSet(rig, 'truss3')[0]).toBe('truss3');
  });
  it('a truss or a tower on its own is just itself; butted decks go together, one apart not', () => {
    expect(connectedSet(rig, 'truss5')).toEqual(['truss5']);
    expect(connectedSet(rig, 'tower5')).toEqual(['tower5']);
    expect(connectedSet(rig, 'deck2').sort()).toEqual(['deck1', 'deck2']);
    expect(connectedSet(rig, 'deck3')).toEqual(['deck3']);
    expect(connectedSet(rig, 'nope')).toEqual([]);
  });
  it('a corner pulled apart: the frame falls into two', () => {
    const open = rig.map((r) => r.id === 'truss4' ? { ...r, a: { x: -2.5, y: 5, z: -2 }, b: { x: -2.5, y: 5, z: 2 } } : r);
    expect(connectedSet(open, 'truss4')).toEqual(['truss4']);
    expect(connectedSet(open, 'truss1')).toContain('truss3');
  });
  it('the middle of the frame', () => {
    expect(setCentre(rig, frame)).toEqual({ x: 0, z: 0 });
    expect(setCentre(rig, ['deck1', 'deck2'])).toEqual({ x: 1, z: 6 });
  });
  const lights = [{ id: 'h1', p: { x: 0, y: 4.65, z: 2 }, yaw: 0 }, { id: 'h2', p: { x: 2, y: 4.65, z: 0 }, yaw: 30 }, { id: 'floor', p: { x: 0, y: 0, z: 8 }, yaw: 0 }];
  const start = { rig, lights, hung: ['h1', 'h2'] };
  it('moved: every piece of it and every light on it by the same offset, corners still closed', () => {
    const r = moveSet(rig, frame, { x: 1, y: 0.5, z: -3 }, start);
    const t1 = r.rig.find((p) => p.id === 'truss1') as RigTruss, t4 = r.rig.find((p) => p.id === 'truss4') as RigTruss;
    expect(t1.a).toEqual({ x: -1, y: 5.5, z: -1 }); expect(t4.b).toEqual(t1.a);
    expect(r.rig.find((p) => p.id === 'tower3')).toEqual({ id: 'tower3', kind: 'tower', at: { x: 3, z: -5 }, h: 5.8 });
    expect(r.rig.find((p) => p.id === 'truss5')).toEqual(rig[8]);
    expect(r.lights).toEqual([{ id: 'h1', p3: { x: 1, y: 5.15, z: -1 } }, { id: 'h2', p3: { x: 3, y: 5.15, z: -3 } }]);
    expect(connectedSet(r.rig, 'truss1').sort()).toEqual([...frame].sort());
  });
  it('down: no piece into the floor (the lowest drop allowed)', () => {
    expect(lowestDrop(rig, frame)).toBeCloseTo(-4.5, 5);
    expect(lowestDrop(rig, ['deck1'])).toBeCloseTo(-0.2, 5);
  });
  it('turned round its middle: the trusses, the towers and what hangs on them go round, the lights turn as much', () => {
    const r = turnSet(rig, frame, 90, start);
    const t1 = r.rig.find((p) => p.id === 'truss1') as RigTruss;
    expect(t1.a).toEqual({ x: 2, y: 5, z: 2 }); expect(t1.b).toEqual({ x: 2, y: 5, z: -2 });
    expect((r.rig.find((p) => p.id === 'tower1') as RigTower).at).toEqual({ x: 2, z: 2 });
    expect(r.lights).toEqual([{ id: 'h1', p3: { x: 2, y: 4.65, z: 0 }, yaw: 90 }, { id: 'h2', p3: { x: 0, y: 4.65, z: -2 }, yaw: 120 }]);
    // (still closed, every tower still under a corner)
    expect(connectedSet(r.rig, 'truss1')).toHaveLength(8);
    // 30°: the frame stays square, each step from where it began
    const r30 = turnSet(r.rig, frame, 30, start), a = r30.rig.find((p) => p.id === 'truss1') as RigTruss;
    expect(trussTurn(a)).toBeCloseTo(30, 0);
    expect(connectedSet(r30.rig, 'truss2')).toHaveLength(8);
    expect(turnSet(r30.rig, frame, 0, start).rig).toEqual(rig);
  });
  it('decks in a set: their middles go round, an odd quarter swaps them', () => {
    const r = turnSet(rig, ['deck1', 'deck2'], 90, { rig, lights: [], hung: [] });
    expect(r.rig.find((p) => p.id === 'deck1')).toEqual({ id: 'deck1', kind: 'deck', at: { x: 1, z: 7 }, w: 1, d: 2, h: 0.4 });
    expect(r.rig.find((p) => p.id === 'deck2')).toEqual({ id: 'deck2', kind: 'deck', at: { x: 1, z: 5 }, w: 1, d: 2, h: 0.4 });
    expect(connectedSet(r.rig, 'deck1').sort()).toEqual(['deck1', 'deck2']);
  });
  it('which way a truss runs', () => {
    expect(trussTurn(T)).toBe(0);
    expect(trussTurn(sq('x', [0, 0], [0, -3]))).toBe(90);
    expect(trussTurn(sq('x', [0, 0], [-3, 0]))).toBe(180);
  });
  it('towers under both ends: only where there is none, its top at the truss top', () => {
    const one: RigPiece[] = [T, { id: 'tower2', kind: 'tower', at: { x: -2, z: 1 }, h: 5.3 }];
    expect(towersForEnds(one, 'truss1')).toEqual([{ id: 'tower3', kind: 'tower', at: { x: 2, z: 1 }, h: 5.3 }]);
    expect(towersForEnds([T], 'truss1', { tower: 4 }).map((w) => [w.id, w.at.x])).toEqual([['tower5', -2], ['tower6', 2]]);
    expect(towersForEnds(rig, 'truss1')).toEqual([]);
  });
});
