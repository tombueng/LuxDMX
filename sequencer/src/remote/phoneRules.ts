// What the phones get (R41-7): which live page, and on a guest phone (the DJ's) which of the
// masters. Without it a phone gets every live page and every control, as before (your own phone);
// a show locked for the service gives only its lock page either way.
//
// A guest phone never gets the machines (confetti, flames, sparks, CO2, a laser, a winch: a button
// whose cue or list fires one, an effect on one) nor pyro, whatever is ticked; the Grand master,
// Blackout and Fade out (with Release all) only when ticked; nor the party's feel (Tempo and Tap, FX
// speed and size, Haze, the Autopilot's energy) unless ticked (R61-3: what a guest changes there
// outlived the guest, the party slow and hazy at one in the morning). What it doesn't get isn't on its page
// and a press for it is ignored here (the phone's page is the box's, so the host decides).
import type { Show, Widget } from '../model/types';

export interface PhoneRules {
  page?: string;      // only this live page (none: all of them)
  guest?: true;       // a guest phone: no machines, no pyro; the masters below only when true
  gm?: true;          // the Grand master fader
  blackout?: true;    // Blackout (its button, and the phone's own Blackout)
  fadeOut?: true;     // Fade out and Release all
  feel?: true;        // (1.25.0, R61-3) the party's feel: Tempo (and Tap), FX speed and size, Haze, the Autopilot's energy
}

/** the preset for a DJ: their page's looks, flashes, Tap and FX, none of the masters, no machines */
export const GUEST_PHONE: PhoneRules = { guest: true };

export const validRules = (r: unknown): r is PhoneRules => !!r && typeof r === 'object' && !Array.isArray(r);
/** mend: what a file holds, only the keys that mean something (true or a page id) */
export function mendRules(r: unknown): PhoneRules | undefined {
  if (!validRules(r)) return undefined;
  const o = r as Record<string, unknown>, out: PhoneRules = {};
  if (typeof o.page === 'string' && o.page) out.page = o.page;
  if (o.guest === true) out.guest = true;
  if (out.guest) for (const k of ['gm', 'blackout', 'fadeOut', 'feel'] as const) if (o[k] === true) out[k] = true;
  return Object.keys(out).length ? out : undefined;
}

export type Machine = (fixtureId: string) => boolean;
/** may a phone under these rules see and play this control (`risk`: what its face says it fires) */
export function phoneMay(rules: PhoneRules | undefined, w: Widget, show: Show, machine: Machine, risk?: string): boolean {
  if (!rules?.guest) return true;
  if (risk) return false;                                                      // machines, pyro (ui/risk.ts)
  const inGroup = (id?: string) => show.groups.find((x) => x.id === id)?.fixtures ?? [];
  if (w.type === 'effect') { const e = show.effects.find((x) => x.id === w.effect); if (e && (e.fixtures ?? inGroup(e.group)).some(machine)) return false; }
  if (w.type === 'group' && inGroup(w.group).some(machine)) return false;
  if (w.type === 'fader' && w.target === 'grand') return !!rules.gm;
  if (w.type === 'fader' && FEEL_FADERS.has(w.target)) return !!rules.feel;
  if (w.type === 'special') {
    if (w.do === 'blackout') return !!rules.blackout;
    if (w.do === 'fadeOut' || w.do === 'releaseAll') return !!rules.fadeOut;
    if (FEEL_SPECIALS.has(w.do)) return !!rules.feel;
  }
  return true;
}
const FEEL_FADERS = new Set<string>(['bpm', 'fxSpeed', 'fxSize', 'haze']), FEEL_SPECIALS = new Set<string>(['tap', 'energy', 'haze']);
/** may the phone's own Tap (its tempo) do anything */
export const phoneTempo = (rules: PhoneRules | undefined) => !rules?.guest || !!rules.feel;
/** the rules for one phone: a phone marked as the host's own ("This is mine", R61-4) isn't a guest */
export const rulesOf = (rules: PhoneRules | undefined, mine: boolean): PhoneRules | undefined => (rules?.guest && mine ? (rules.page ? { page: rules.page } : undefined) : rules);
/** may the phone's own Blackout (its top bar) do anything */
export const phoneBlackout = (rules: PhoneRules | undefined) => !rules?.guest || !!rules.blackout;
/** said in a word: "every page, everything" / "the DJ page, a guest phone" */
export function rulesSaid(rules: PhoneRules | undefined, pages: { id: string; name: string }[]): string {
  const p = rules?.page ? pages.find((x) => x.id === rules.page)?.name : undefined;
  return `${p ? `the ${p} page` : 'every live page'}, ${rules?.guest ? 'a guest phone' : 'everything on it'}`;
}
