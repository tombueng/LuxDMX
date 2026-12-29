// R50-2: white and amber on a light without that LED are made from its colours (engine/render.ts
// emitters: white onto red, green and blue, amber onto red and some green), as UV is shown as violet.
// After a swap, a fit to another rig, Bring in or My looks the message says on how many lights.
import type { FixtureMode, Values } from './types';

type Has = { white: boolean; amber: boolean; rgb: boolean };
export const ledsOf = (m: FixtureMode | undefined): Has => {
  const ch = m?.channels ?? [];
  const has = (a: string) => ch.some((c) => c.attr === a && !c.fine);
  return { white: has('white'), amber: has('amber'), rgb: has('red') && has('green') && has('blue') };
};
// does this look ask for white (amber) by hand, there or on a cell?
const asks = (v: Values | undefined, a: 'white' | 'amber'): boolean => {
  if (!v) return false;
  const x = v[a];
  if (typeof x === 'number' && x > 0) return true;
  return Object.values(v.cells ?? {}).some((c) => { const y = (c as Values | undefined)?.[a]; return typeof y === 'number' && y > 0; });
};
// The lights of these whose looks ask for white or amber their LEDs don't have (and that have the
// red, green and blue to make it from): which lights, for each.
export function madeFrom(lights: { id: string; mode: FixtureMode | undefined }[], looks: Iterable<Record<string, Values>>): { white: string[]; amber: string[] } {
  const all = [...looks], white: string[] = [], amber: string[] = [];
  for (const { id, mode } of lights) {
    const h = ledsOf(mode);
    if (!h.rgb) continue;
    if (!h.white && all.some((l) => asks(l[id], 'white'))) white.push(id);
    if (!h.amber && all.some((l) => asks(l[id], 'amber'))) amber.push(id);
  }
  return { white, amber };
}
const lights = (n: number) => `${n} light${n === 1 ? '' : 's'}`;
// "white made from RGB on 3 lights, amber made from red and green on 1 light" ('' when nothing)
export function madeFromSaid(m: { white: string[]; amber: string[] }): string {
  const out: string[] = [];
  if (m.white.length) out.push(`white made from RGB on ${lights(m.white.length)}`);
  if (m.amber.length) out.push(`amber made from red and green on ${lights(m.amber.length)}`);
  return out.join(', ');
}
