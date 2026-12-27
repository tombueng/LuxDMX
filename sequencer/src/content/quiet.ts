// A quiet room (a service, a play): the Live page keeps Blinder, Drop and strobe flashes off the keys,
// and no light flashes more than twice a second, for the photosensitive guest in row three.
// Only a new show from a template or from These are my lights: a saved show stays as it is, and
// Find anything (Strobe limit) changes the limit (review 28).
import type { Show } from '../model/types';

// (a share of 20 flashes a second, engine/flashLimit.ts: 0.1 is 2 a second)
export const QUIET_STROBE_MAX = 0.1;
export function quietRoom(s: Show) { s.settings.quiet = true; s.settings.strobeMax = QUIET_STROBE_MAX; }
