// Where a head points, from one head onto another of another pan/tilt range (R27-7): by its angle,
// so the beam lands where it did. A head of 630/230 at pan 0.25 is 0.2083 on a 540/270 head. A range
// nobody knows (neither the light nor its type says) keeps the fractions. Used by a type swap, a
// venue, Play on another rig (app.svelte.ts rescaleAim), Bring in and My looks (R50-5).
import type { FixtureType, Values } from './types';

export interface Range { pan: number; tilt: number }       // degrees (0: not known)
export type AimScale = { pan: number; tilt: number };      // what a fraction's distance from the middle is multiplied by

// a head's range: its own (set on the light), else its type's
export const rangeOf = (f: { panDeg?: number; tiltDeg?: number } | undefined, t: FixtureType | undefined): Range =>
  ({ pan: f?.panDeg || t?.physical?.panDeg || 0, tilt: f?.tiltDeg || t?.physical?.tiltDeg || 0 });

// from a head of range `from` onto one of range `to` (undefined: nothing to change)
export function scaleBetween(from: Range, to: Range): AimScale | undefined {
  const k = { pan: from.pan && to.pan && from.pan !== to.pan ? from.pan / to.pan : 1, tilt: from.tilt && to.tilt && from.tilt !== to.tilt ? from.tilt / to.tilt : 1 };
  return k.pan !== 1 || k.tilt !== 1 ? k : undefined;
}

// one fraction by k around the middle; `beyond` is told when it falls past what the head reaches
export function aimAt(x: number, k: number, beyond?: () => void): number {
  const y = 0.5 + (x - 0.5) * k;
  if (y < -1e-6 || y > 1 + 1e-6) beyond?.();
  return +Math.min(1, Math.max(0, y)).toFixed(6);
}

// a light's values (and its cells') in place; preset references stay as they are
export function aimValues(v: Values | undefined, k: AimScale, beyond?: () => void) {
  const one = (o: { pan?: unknown; tilt?: unknown } | undefined) => {
    if (!o) return;
    if (typeof o.pan === 'number' && k.pan !== 1) o.pan = aimAt(o.pan, k.pan, beyond);
    if (typeof o.tilt === 'number' && k.tilt !== 1) o.tilt = aimAt(o.tilt, k.tilt, beyond);
  };
  one(v);
  for (const c of Object.values(v?.cells ?? {})) one(c as { pan?: unknown; tilt?: unknown });
}
