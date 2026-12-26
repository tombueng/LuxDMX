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

// ---- not only the colours (R37-6): "my moving head spins when I touch colour" had no way in. Check
// the patch walks what else a light does, one part at a time: its dimmer, its colour wheel, a gobo,
// pan, tilt. Each step names the channel it moves, so "that's not what it did" goes straight to
// that channel in the channel list (the library's type stays, the lights get a copy).
export type StepKey = ColourKey | 'wheel' | 'gobo' | 'pan' | 'tilt';
export interface CheckStep { key: StepKey; label: string; look: Values; swatch?: string; ch: number; what: string; colour: boolean }
const COLOUR_ATTR: Partial<Record<ColourKey, string>> = { red: 'red', green: 'green', blue: 'blue', white: 'white', amber: 'amber', uv: 'uv', dim: 'intensity' };
const hex = (h: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(h.trim()); if (!m) return null; const n = parseInt(m[1], 16); return { r: (n >> 16 & 255) / 255, g: (n >> 8 & 255) / 255, b: (n & 255) / 255 }; };
export function checkSteps(m: FixtureMode | undefined): CheckStep[] {
  if (!m || m.channels.some((c) => c.cell !== undefined)) return [];
  const at = (a: string) => m.channels.findIndex((c) => c.attr === a && c.cell === undefined && !c.fine);
  const out: CheckStep[] = colourSteps(m).map((s) => ({ ...s, ch: at(COLOUR_ATTR[s.key] ?? s.key), what: s.key === 'dim' ? 'the dimmer' : s.label.split(' (')[0].toLowerCase(), colour: true }));
  const off = { white: 0, amber: 0, uv: 0 };
  // a light without RGB (a head with a colour wheel): its dimmer at a quarter. Not for a light with
  // nothing but a dimmer: coming on already showed its one channel works
  const dim = at('intensity');
  const more = m.channels.filter((c) => c.cell === undefined && !c.fine).length > 1;
  if (!out.length && dim >= 0 && more) out.push({ key: 'dim', label: 'Dimmed to about a quarter, nothing else changes', look: { intensity: 0.25 }, swatch: '#5c5c62', ch: dim, what: 'the dimmer', colour: false });
  // the colour wheel on a colour that isn't white (the engine picks the slot nearest the colour asked)
  const wheel = at('colorWheel');
  // (only a light that doesn't mix its colours: one with RGB or CMY keeps its wheel open for them)
  const mixes = ['red', 'green', 'blue', 'cyan', 'magenta', 'yellow'].some((a) => at(a) >= 0);
  const slot = wheel >= 0 && !mixes ? (m.channels[wheel].ranges ?? []).find((r) => { const c = r.color ? hex(r.color) : null; return c && (Math.min(c.r, c.g, c.b) < 0.7); }) : undefined;
  const sc = slot?.color ? hex(slot.color) : null;
  if (slot && sc) out.push({ key: 'wheel', label: `Its colour wheel on ${slot.label || 'a colour'}`, look: { intensity: 1, color: sc, ...off }, swatch: slot.color, ch: wheel, what: 'the colour wheel', colour: false });
  // a gobo: the wheel's second slot (the first is mostly "open"), the beam with a pattern in it
  const gobo = at('gobo');
  const slots = gobo >= 0 ? (m.channels[gobo].ranges ?? []).filter((r) => r.kind === 'slot' || r.kind === undefined) : [];
  if (slots.length >= 2) out.push({ key: 'gobo', label: `A pattern in the beam (gobo: ${slots[1].label || 'the second one'})`, look: { intensity: 1, gobo: 1 / (slots.length - 1) }, ch: gobo, what: 'the gobo wheel', colour: false });
  // pan and tilt, each on its own: a quarter turn off the middle
  const pan = at('pan'), tilt = at('tilt');
  if (pan >= 0) out.push({ key: 'pan', label: 'It turns to one side (pan), nothing else moves', look: { intensity: 1, pan: 0.75, tilt: 0.5 }, ch: pan, what: 'pan', colour: false });
  if (tilt >= 0) out.push({ key: 'tilt', label: 'It tips up or down (tilt), nothing else moves', look: { intensity: 1, pan: 0.5, tilt: 0.75 }, ch: tilt, what: 'tilt', colour: false });
  for (const s of out) if (s.ch < 0) s.ch = 0;
  return out;
}
