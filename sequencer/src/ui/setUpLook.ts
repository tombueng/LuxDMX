// What a light shows while it's set up on the real stage (ui/SetUpLights.svelte): lit or not, white
// where it has colour, its strobe off. Any light that gives light lights: a warm/cool white panel, a UV
// or an amber bar stayed dark and looked broken, review 15.
import type { Values } from '../model/types';

type Caps = { intensity?: boolean; color?: boolean; white?: boolean; cct?: boolean; uv?: boolean; amber?: boolean };
export function setUpLook(c: Caps, lit: number, base: Values = {}): Values {
  const v: Values = { ...base };
  if (c.intensity || c.color || c.white || c.cct || c.uv || c.amber) { v.intensity = lit; v.strobe = 0; }
  if (c.color) v.color = { r: 1, g: 1, b: 1 };
  if (!c.color && !c.white) { if (c.uv) v.uv = lit; if (c.amber) v.amber = lit; }
  return v;
}
