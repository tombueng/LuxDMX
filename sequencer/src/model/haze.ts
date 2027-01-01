// A hazer's own model (R35-5): it runs low all night at a level, not in bursts like a fog machine.
// The level is the show's (settings.haze.level), the Haze button on Live (or the phone) switches it
// on and off. Its limit is how thick, not how long: a live button never hazes past `max` (a hazer is
// made to run for hours; a room filled to the ceiling is what sets off the smoke detector). Fog
// machines keep their own limit, seconds in a few minutes (fogDuty.ts). Pure.
import type { Show } from './types';

export const HAZE_LEVEL = 0.25;          // the level for the night when none is set
export const HAZE_MAX = 0.6;             // the most a live button hazes when none is set
export const HAZE_FAN = 0.5;             // a hazer's fan while it hazes from the button
// Haze for a small room (R61-7): the Haze button hazes `on` seconds in every `per`, not all night (a
// living room fills in minutes, a flat's smoke detector is close). A Small stage gets it when the show
// is made (These are my lights); the palette's Haze in a small room changes or ends it.
export const HAZE_ROOM = { on: 30, per: 300 };
type Haze = Show['settings']['haze'];
/** the small room's on/off (seconds), or null: all night */
export const hazeRoomOf = (h: Haze): { on: number; per: number } | null => {
  const r = h?.room;
  return r && typeof r.on === 'number' && typeof r.per === 'number' && r.on >= 1 && r.per >= 10 && r.per <= 3600 && r.on < r.per ? { on: r.on, per: r.per } : null;
};
/** where the small room's round is `t` seconds after the haze came on: hazing and how long still, or the wait */
export function hazeRoomAt(r: { on: number; per: number }, t: number): { hazing: boolean; left: number } {
  const p = ((t % r.per) + r.per) % r.per;
  return p < r.on ? { hazing: true, left: r.on - p } : { hazing: false, left: r.per - p };
}
/** the most a live button may haze (0..1) */
export const hazeMaxOf = (h: Haze): number => (typeof h?.max === 'number' && h.max >= 0.05 && h.max <= 1 ? h.max : HAZE_MAX);
/** the level the Haze button runs at, within the limit */
export const hazeLevelOf = (h: Haze): number => Math.min(hazeMaxOf(h), typeof h?.level === 'number' && h.level >= 0 && h.level <= 1 ? h.level : HAZE_LEVEL);
