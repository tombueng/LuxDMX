// The picture matched to the real light: its beam's opening angle from a tape measure, and how
// bright it is next to another light (Fixture.beamDeg, Fixture.bright).
import type { Fixture } from './types';

const r1 = (v: number) => Math.round(v * 10) / 10;
const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
// The angle of a beam that makes a circle `wide` across, `far` away (both in metres, measured square on)
export function angleOf(far: number, wide: number): number | undefined {
  if (!(far > 0 && wide > 0)) return undefined;
  return cl(r1((2 * Math.atan(wide / 2 / far) * 180) / Math.PI), 0.5, 180);
}
// and back: how wide a beam of `deg` is, `far` away
export const widthAt = (deg: number, far: number) => Math.round(2 * far * Math.tan((Math.min(170, deg) * Math.PI) / 360) * 100) / 100;

// How bright it's drawn at a dimmer level 0..1: `full` at full (1: as drawn), `half` at 50 % (0.5:
// straight; a lamp that looks dark for long has less)
export type Bright = NonNullable<Fixture['bright']>;
export function brightAt(b: Bright | undefined, level: number): number {
  if (!b || level <= 0) return Math.max(0, level);
  const h = b.half, x = h !== undefined && h !== 0.5 ? Math.pow(level, Math.log(h) / Math.log(0.5)) : level;
  return x * (b.full ?? 1);
}
// Two lights that look the same on the wall, this one at `level`, the other at `otherLevel`: how
// bright this one is at full, as the picture counts it
export function matchFull(mine: Bright | undefined, level: number, other: Bright | undefined, otherLevel: number): number | undefined {
  const own = brightAt({ ...mine, full: 1 }, level), o = brightAt(other, otherLevel);
  return own > 0.005 && o > 0.005 ? Math.round(cl(o / own, 0.05, 4) * 100) / 100 : undefined;
}
// as it's kept: what's as drawn isn't
export function cleanBright(x: unknown): Bright | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const { full, half } = x as Record<string, unknown>, out: Bright = {};
  if (typeof full === 'number' && full >= 0.05 && full <= 4 && full !== 1) out.full = full;
  if (typeof half === 'number' && half >= 0.02 && half <= 0.98 && half !== 0.5) out.half = half;
  return Object.keys(out).length ? out : undefined;
}
