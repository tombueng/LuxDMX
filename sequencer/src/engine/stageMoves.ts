// Pan and tilt effects that go by the stage (settings.stageMoves).
//
// An effect's move is a part of a head's range: 10 % of pan is 54 degrees on one head and 63 on
// another, to the left on one that hangs, to the right on one that stands, up or down depending on
// which way round its front is. Ten heads that point at the same spot then swing every which way.
// Here the same move means the same thing for all of them: as many degrees as on a usual head
// (540 / 270), pan the same way round seen from above, tilt plus always up, or towards the audience
// for a beam that goes straight down (or straight up). Only the size and the sign of the move
// change, so a head never jumps and the effect keeps its shape.
//
// Inverted heads stay mirrored: that's what invert is for.
import { headAngles, toWorld, type Optics, type Rot, type V3 } from '../stage3d/geometry';
import { opticsOf, upOf } from '../model/fixtureSetup';
import type { Fixture, FixtureType } from '../model/types';

const RAD = Math.PI / 180;
const REF_PAN = 540, REF_TILT = 270;
// what counts as "up" for a tilt: mostly up, a little towards the audience (which decides straight down)
const UP: V3 = { x: 0, y: 0.894, z: 0.447 };
// around the one direction where up and down trade places the move gets small instead of turning over at once
const SOFT = 0.05;

export interface StageMove { pan: number; optics: Optics; rot: Rot; swap: boolean }
export function stageMoveOf(f: Fixture, t: FixtureType | undefined): StageMove {
  // (a head without a turn of its own hangs: geometry.ts defaultPlace)
  const rot = f.rot ?? { yaw: 0, pitch: 0, roll: 180 }, optics = opticsOf(f, t), up = upOf(rot).y;
  // (on its side it pans up and down: no left or right to agree on, only as far as the others)
  const way = Math.abs(up) < 0.35 ? 1 : -Math.sign(up);
  return { pan: (way * REF_PAN) / optics.panDeg, optics, rot, swap: !!f.swapPanTilt };
}
// The move for what its motors have now (`pan`, `tilt`: a cue's values), as a cue's values
export function turnMove(m: StageMove, pan: number, tilt: number, dPan: number, dTilt: number): { pan: number; tilt: number } {
  let k = 0;
  if (dTilt) {
    const a = headAngles(pan, tilt, { ...m.optics, swap: m.swap }), p = a.p * RAD, t = a.t * RAD;
    // which way the beam goes when the tilt angle grows
    const e = toWorld({ x: Math.cos(t) * Math.sin(p), y: -Math.sin(t), z: Math.cos(t) * Math.cos(p) }, m.rot);
    const d = e.x * UP.x + e.y * UP.y + e.z * UP.z;
    k = Math.max(-1, Math.min(1, d / SOFT)) * (REF_TILT / m.optics.tiltDeg);
  }
  const x = dPan * m.pan, y = dTilt * k;
  return m.swap ? { pan: y, tilt: x } : { pan: x, tilt: y };
}
