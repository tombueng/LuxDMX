// A quiet room (a service, a play): the Live page keeps Blinder, Drop and strobe flashes off the keys,
// and no light strobes faster than a fifth of its fastest, for the photosensitive guest in row three.
// Only a new show from a template or from These are my lights: a saved show stays as it is, and
// Find anything (Strobe limit) changes the limit (review 28).
import type { Show } from '../model/types';

export const QUIET_STROBE_MAX = 0.2;
export function quietRoom(s: Show) { s.settings.quiet = true; s.settings.strobeMax = QUIET_STROBE_MAX; }
