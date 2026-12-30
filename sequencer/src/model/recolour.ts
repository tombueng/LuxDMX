// A colour preset changed on the wheel (R55-3, R55-9): the lights' own versions of it moved by the
// same hue (and the same saturation and brightness, as a ratio), and colours as hex for a brand sheet.
import type { Color } from './types';
import { toHsv } from './values';
import { hsv } from '../engine/fxkit';

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const round = (x: number) => Math.round(x * 1e4) / 1e4;
// `own` moved the way `from` moved to `to`: the hue turned by the same angle, saturation and
// brightness scaled by the same ratio (a deeper blue stays a deeper version of the new colour)
export function shiftColour(own: Color, from: Color, to: Color): Color {
  const [h0, s0, v0] = toHsv(from), [h1, s1, v1] = toHsv(to), [h, s, v] = toHsv(own);
  const ratio = (a: number, b: number, x: number) => (a > 1e-6 ? clamp01(x * b / a) : b);
  const c = hsv(h + (h1 - h0), ratio(s0, s1, s), ratio(v0, v1, v));
  return { r: round(c.r), g: round(c.g), b: round(c.b) };
}
// "#00a39b" or "00a39b" or "#0ab": the colour, or undefined when it isn't one
export function fromHexColour(t: string): Color | undefined {
  let s = t.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) s = s.split('').map((x) => x + x).join('');
  if (!/^[0-9a-f]{6}$/i.test(s)) return undefined;
  const n = parseInt(s, 16);
  return { r: round(((n >> 16) & 255) / 255), g: round(((n >> 8) & 255) / 255), b: round((n & 255) / 255) };
}
export function hexOf(c: Color): string {
  const b = (x: number) => Math.round(clamp01(x) * 255).toString(16).padStart(2, '0');
  return `#${b(c.r)}${b(c.g)}${b(c.b)}`;
}
// hue in degrees (0..359) and saturation in % (0..100), as the fields under the wheel show them
export function hueSatOf(c: Color): [number, number] {
  const [h, s] = toHsv(c);
  return [Math.round(h * 360) % 360, Math.round(s * 100)];
}
export function fromHueSat(deg: number, pct: number): Color {
  const c = hsv(((deg % 360) + 360) % 360 / 360, clamp01(pct / 100), 1);
  return { r: round(c.r), g: round(c.g), b: round(c.b) };
}
