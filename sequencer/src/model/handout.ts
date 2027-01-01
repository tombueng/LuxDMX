// A class handout (R63-3): the teacher's show given to every student's laptop without the
// teacher's box and with its safety limits locked. It plays on the 3D stage only: Add LuxDMX,
// Connect and Go on stage say so and do nothing, nothing goes out. The strobe and fog limits can be
// made stricter, never looser, and the file keeps the locked values (`settings.handout`), so a
// student's copy saved and opened again is the same. The teacher's PIN (kept as a hash, like the
// service lock's) ends it on that laptop. Staff-proofing, not security: a file can be edited.
import type { Show } from './types';
import { DEFAULT_STROBE_MAX, strobeMaxOf } from '../engine/flashLimit';
import { dutyOf, FOG_DUTY, type Duty } from './fogDuty';
import { isPinHash, pinHash } from './pin';

export interface Handout { pin: string; strobeMax: number; fogDuty: Duty }
type Settings = Show['settings'];

export const HANDOUT_SAID = "This is a class handout: it plays on the 3D stage. The teacher's laptop plays the real lights.";

/** the handout lock of a show's settings, when it's a handout and well-formed */
export function handoutOf(s: Pick<Settings, 'handout'> | undefined): Handout | undefined {
  const h = s?.handout;
  if (!h || typeof h !== 'object' || typeof h.pin !== 'string' || !isPinHash(h.pin)) return undefined;
  if (!(typeof h.strobeMax === 'number' && h.strobeMax >= 0 && h.strobeMax <= 1)) return undefined;
  if (!(h.fogDuty && h.fogDuty.on > 0 && h.fogDuty.per >= 60 && h.fogDuty.on < h.fogDuty.per)) return undefined;
  return h;
}
// (the stricter of two fog limits: less fog a second; none is looser than any)
const stricterDuty = (a: Duty | null, b: Duty): Duty => (!a || a.on / a.per > b.on / b.per ? b : a);

/** the lock a handout made from these settings carries: the show's limits, never looser than the defaults */
export function lockFrom(s: Settings, pin: string): Handout {
  return { pin: pinHash(pin), strobeMax: Math.min(strobeMaxOf(s.strobeMax), DEFAULT_STROBE_MAX), fogDuty: { ...stricterDuty(dutyOf(s.fogDuty), FOG_DUTY) } };
}

/** the strobe limit that holds: the show's, under a handout's lock never looser than it */
export function strobeMaxIn(s: Pick<Settings, 'strobeMax' | 'handout'>): number {
  const h = handoutOf(s), m = strobeMaxOf(s.strobeMax);
  return h ? Math.min(m, h.strobeMax) : m;
}
/** the fog limit that holds (null: none), the same way */
export function fogDutyIn(s: Pick<Settings, 'fogDuty' | 'handout'>): Duty | null {
  const h = handoutOf(s), d = dutyOf(s.fogDuty);
  return h ? stricterDuty(d, h.fogDuty) : d;
}
/** would these limits be looser than the handout's lock? (the dialogs refuse them) */
export const looserStrobe = (s: Pick<Settings, 'handout'>, strobeMax: number) => { const h = handoutOf(s); return !!h && strobeMax > h.strobeMax + 1e-9; };
export const looserFog = (s: Pick<Settings, 'handout'>, d: Duty | null) => { const h = handoutOf(s); return !!h && (!d || d.on / d.per > h.fogDuty.on / h.fogDuty.per + 1e-9); };

/** a show file's JSON made into a handout: no boxes, the lock in its settings (the show here unchanged) */
export function handoutFile(json: string, pin: string): string {
  const s = JSON.parse(json) as Show;
  s.outputs = { ...(s.outputs ?? {}), devices: [] };
  s.settings = { ...s.settings, handout: lockFrom(s.settings, pin) };
  // (the limits themselves too, so an app that doesn't know the lock still has them)
  s.settings.strobeMax = s.settings.handout!.strobeMax;
  const d = s.settings.handout!.fogDuty;
  if (d.on === FOG_DUTY.on && d.per === FOG_DUTY.per) delete s.settings.fogDuty; else s.settings.fogDuty = { ...d };
  return JSON.stringify(s, null, 1);
}

/** mend: a broken lock goes (it can't be checked), a good one clamps the show's own limits to it */
export function mendHandout(s: Settings) {
  if (s.handout === undefined) return;
  const h = handoutOf(s);
  if (!h) { delete s.handout; return; }
  if (strobeMaxOf(s.strobeMax) > h.strobeMax) s.strobeMax = h.strobeMax;
  if (looserFog(s, dutyOf(s.fogDuty))) s.fogDuty = { ...h.fogDuty };
}
