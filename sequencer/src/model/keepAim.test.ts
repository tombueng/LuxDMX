// A light moved: its beams stay on their spots, or move with it (the user's pick).
import { describe, expect, it } from 'vitest';
import { roomOf } from '../stage3d/geometry';
import { calMarks, placeOf } from './fixtureSetup';
import { sendTo, type Rig } from './lineUp';
import { keepAims, spotOf } from './keepAim';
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
    expect(keepAims(show, prog, [was], r1, r0)).toBe(2);
    const c = show.cueLists[0].cues[0].values.h as { pan: number; tilt: number };
    const back = spotOf(now, r1, c);
    expect(Math.hypot(back.x - spot.x, back.y - spot.y, back.z - spot.z)).toBeLessThan(0.05);
    expect(prog.h.pan).toBeCloseTo(c.pan, 4);
  });
});
