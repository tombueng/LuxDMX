// Check the patch, the colours (R32-9). Full white comes on in nearly every mode of a cheap PAR, so a
// light left in its 3 or 4 channel mode passed, and the first red look came out dark or yellow.
// Red, green and blue each on its own (then white, amber and UV if it has them, and the dimmer at a
// quarter) show it: in another mode the light listens to its channels in another order, and one of
// these comes out as a different colour, or not at all.
import type { FixtureMode, Values } from './types';

export type ColourKey = 'red' | 'green' | 'blue' | 'white' | 'amber' | 'uv' | 'dim';
export interface ColourStep { key: ColourKey; label: string; look: Values; swatch: string }

const OFF = { white: 0, amber: 0, uv: 0 };
// what the light should show for each step: only that one emitter (the white not made from RGB)
export function colourSteps(m: FixtureMode | undefined): ColourStep[] {
  if (!m) return [];
  const has = (a: string) => m.channels.some((c) => c.attr === a && c.cell === undefined);
  if (m.channels.some((c) => c.cell !== undefined)) return [];               // (a pixel bar: its cells, not this)
  const rgb = has('red') && has('green') && has('blue');
  const out: ColourStep[] = [];
  if (rgb) {
    out.push({ key: 'red', label: 'Red', look: { intensity: 1, color: { r: 1, g: 0, b: 0 }, ...OFF }, swatch: '#ff2a2a' });
    out.push({ key: 'green', label: 'Green', look: { intensity: 1, color: { r: 0, g: 1, b: 0 }, ...OFF }, swatch: '#22e04a' });
    out.push({ key: 'blue', label: 'Blue', look: { intensity: 1, color: { r: 0, g: 0, b: 1 }, ...OFF }, swatch: '#2f5bff' });
  }
  const dark = { r: 0, g: 0, b: 0 };
  if (has('white')) out.push({ key: 'white', label: 'White (its white LEDs alone)', look: { intensity: 1, color: dark, ...OFF, white: 1 }, swatch: '#f4f4ff' });
  if (has('amber')) out.push({ key: 'amber', label: 'Amber', look: { intensity: 1, color: dark, ...OFF, amber: 1 }, swatch: '#ffa516' });
  if (has('uv')) out.push({ key: 'uv', label: 'UV (deep violet, faint)', look: { intensity: 1, color: dark, ...OFF, uv: 1 }, swatch: '#6a2cff' });
  // (the dimmer: a light in a mode without one shows this bright, or in a colour)
  if (out.length && has('intensity')) out.push({ key: 'dim', label: 'White, dimmed to about a quarter', look: { intensity: 0.25, color: { r: 1, g: 1, b: 1 } }, swatch: '#5c5c62' });
  return out;
}
