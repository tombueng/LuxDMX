// A light moved: its beams stay on their spots, or move with it (the user's pick).
import { describe, expect, it } from 'vitest';
import { customRoom, roomOf } from '../stage3d/geometry';
import type { RigPiece } from './rigPieces';
import { calMarks, placeOf } from './fixtureSetup';
import { sendTo, type Rig } from './lineUp';
import { keepAims, keptNote, spotOf } from './keepAim';
import { emptyShow } from './format';
import type { Fixture } from './types';

const room = roomOf(undefined), marks = calMarks(room);
const head = (x: number): Fixture => ({ id: 'h', name: 'h', typeId: 't', mode: 'm', universe: 0, address: 1, x, y: 0.5 });
const rigOf = (fixtures: Fixture[]): Rig => ({ fixtures, typeOf: () => undefined, kindOf: () => 'mover', room, marks });

describe('keep aims when a light moves', () => {
  it('a head moved 2 m along the truss: its cue still lands on the same spot, a programmer value too', () => {
    const was = head(0.3), r0 = rigOf([was]);
    const spot = marks[0].p, v = sendTo(was, r0, spot)!;
    const show = emptyShow();
    show.cueLists.push({ id: 'L', name: 'L', end: 'stop', cues: [{ id: 'q', name: 'q', values: { h: { intensity: 1, pan: v.pan, tilt: v.tilt } }, effects: [], fade: 0, advance: { mode: 'manual' } }] });
    const prog = { h: { pan: v.pan, tilt: v.tilt } };
    const p = placeOf(was, 'mover', room).p;
    const now: Fixture = { ...was, p3: { x: p.x + 2, y: p.y, z: p.z }, rot: placeOf(was, 'mover', room).rot };
    const r1 = rigOf([now]);
    // before: moved with it, about 2 m off
    const off = spotOf(now, r1, v);
    expect(Math.hypot(off.x - spot.x, off.z - spot.z)).toBeGreaterThan(1.5);
    expect(keepAims(show, prog, [was], r1, r0)).toEqual({ changed: 2, unreachable: 0, shared: 0 });
    const c = show.cueLists[0].cues[0].values.h as { pan: number; tilt: number };
    const back = spotOf(now, r1, c);
    expect(Math.hypot(back.x - spot.x, back.y - spot.y, back.z - spot.z)).toBeLessThan(0.05);
    expect(prog.h.pan).toBeCloseTo(c.pan, 4);
  });

  // review 20: what didn't follow is counted, not dropped silently
  it('an aim out of the head\'s reach from its new place keeps its values and is counted', () => {
    const was: Fixture = { ...head(0.5), tiltDeg: 60 }, r0 = rigOf([was]);
    const p = placeOf(was, 'mover', room);
    const spot = { x: p.p.x + 0.3, y: 1.2, z: p.p.z }, v = sendTo(was, r0, spot)!;
    expect(v).toBeTruthy();
    const show = emptyShow();
    show.cueLists.push({ id: 'L', name: 'L', end: 'stop', cues: [{ id: 'q', name: 'q', values: { h: { pan: v.pan, tilt: v.tilt } }, effects: [], fade: 0, advance: { mode: 'manual' } }] });
    const now: Fixture = { ...was, p3: { x: p.p.x + 5, y: p.p.y, z: p.p.z }, rot: p.rot };
    const k = keepAims(show, {}, [was], rigOf([now]), r0);
    expect(k).toEqual({ changed: 0, unreachable: 1, shared: 0 });
    expect(show.cueLists[0].cues[0].values.h).toEqual({ pan: v.pan, tilt: v.tilt });
    expect(keptNote(k)).toBe('1 aim out of reach');
  });
  it('a shared position preset (one pan/tilt for all) is left alone and counted once', () => {
    const was = head(0.3), r0 = rigOf([was]), v = sendTo(was, r0, marks[0].p)!;
    const show = emptyShow();
    show.presets.push({ id: 'P', name: 'Centre', kind: 'position', values: { pan: v.pan, tilt: v.tilt } } as never);
    show.cueLists.push({ id: 'L', name: 'L', end: 'stop', cues: [
      { id: 'q', name: 'q', values: { h: { pan: { preset: 'P' }, tilt: { preset: 'P' } } }, effects: [], fade: 0, advance: { mode: 'manual' } },
      { id: 'q2', name: 'q2', values: { h: { pan: { preset: 'P' }, tilt: { preset: 'P' } } }, effects: [], fade: 0, advance: { mode: 'manual' } },
    ] });
    const p = placeOf(was, 'mover', room), now: Fixture = { ...was, p3: { x: p.p.x + 2, y: p.p.y, z: p.p.z }, rot: p.rot };
    const k = keepAims(show, {}, [was], rigOf([now]), r0);
    expect(k).toEqual({ changed: 0, unreachable: 0, shared: 1 });
    expect(show.presets[0].values).toEqual({ pan: v.pan, tilt: v.tilt });
    expect(keptNote({ changed: 1, unreachable: 2, shared: 1 })).toBe('2 aims out of reach, 1 shared preset left as it was');
    expect(keptNote({ changed: 3, unreachable: 0, shared: 0 })).toBe('');
  });
  it('a deck that moved: the old spot is worked out on the deck where it was (beforeRig\'s pieces)', () => {
    // a custom room without a riser, one of your decks 1 m high under the head's beam
    const cr = customRoom({ w: 8, d: 5, riser: false, trusses: 0 }), cm = calMarks(cr);
    const rigIn = (fixtures: Fixture[], pieces: RigPiece[]): Rig => ({ fixtures, typeOf: () => undefined, kindOf: () => 'mover', room: cr, marks: cm, pieces });
    const deckAt: RigPiece = { id: 'deck1', kind: 'deck', at: { x: 0, z: 0 }, w: 2, d: 2, h: 1 };
    const deckGone: RigPiece = { ...deckAt, at: { x: 3, z: 0 } };
    const was: Fixture = { ...head(0.5), p3: { x: -1, y: 5, z: 0 }, rot: { yaw: 0, pitch: 0, roll: 180 } };
    const r0 = rigIn([was], [deckAt]);
    const target = { x: 0, y: 1, z: 0 }, v = sendTo(was, r0, target)!;
    expect(spotOf(was, r0, v).y).toBeCloseTo(1, 2);                     // (it lands on the deck's top)
    const show = emptyShow();
    show.cueLists.push({ id: 'L', name: 'L', end: 'stop', cues: [{ id: 'q', name: 'q', values: { h: { pan: v.pan, tilt: v.tilt } }, effects: [], fade: 0, advance: { mode: 'manual' } }] });
    const now: Fixture = { ...was, p3: { x: 1, y: 5, z: 0 } };
    // the old spot with the old deck: the head now points at the deck's top where the beam hit it
    // (with the moved deck it would aim at the floor further on, 0.4 m off at the deck's height)
    keepAims(show, {}, [was], rigIn([now], [deckGone]), r0);
    const c = show.cueLists[0].cues[0].values.h as { pan: number; tilt: number }, after = spotOf(now, rigIn([now], [deckAt]), c);
    expect(Math.hypot(after.x - target.x, after.y - target.y, after.z - target.z)).toBeLessThan(0.05);
  });
});
