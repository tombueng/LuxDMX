// "My manual's list is different" (ui/ManualOrder.svelte): a cheap PAR's channel table as its paper
// manual has it (CH1 Red, CH2 Green...), each channel picked from a short list in plain words, made
// into a light type. A list that is one of the built-in ones gives that one, no new type.
import { GENERIC } from './library';
import type { Channel, ChannelAttr, FixtureType } from './types';

// what a cheap PAR's channel can be, as its manual says it
export const DOES: { key: string; label: string; attr: ChannelAttr; name: string }[] = [
  { key: 'intensity', label: 'Dimmer (brightness)', attr: 'intensity', name: 'Dimmer' },
  { key: 'red', label: 'Red', attr: 'red', name: 'Red' },
  { key: 'green', label: 'Green', attr: 'green', name: 'Green' },
  { key: 'blue', label: 'Blue', attr: 'blue', name: 'Blue' },
  { key: 'white', label: 'White', attr: 'white', name: 'White' },
  { key: 'amber', label: 'Amber', attr: 'amber', name: 'Amber' },
  { key: 'uv', label: 'UV (purple)', attr: 'uv', name: 'UV' },
  { key: 'lime', label: 'Lime', attr: 'lime', name: 'Lime' },
  { key: 'strobe', label: 'Strobe (flashing)', attr: 'strobe', name: 'Strobe' },
  { key: 'mode', label: 'Mode, programs, auto, sound', attr: 'control', name: 'Mode' },
  { key: 'speed', label: 'Speed of the programs', attr: 'raw', name: 'Program speed' },
  { key: 'other', label: 'Something else', attr: 'raw', name: '' },
];
export const MAX_ORDER = 16;
// a channel of a layout as one of the picks (the editor starts from the order picked in the row)
export const keyOf = (c: Channel): string => c.attr === 'raw' ? (/speed/i.test(c.name) ? 'speed' : 'other') : c.attr === 'control' ? 'mode' : DOES.some((d) => d.key === c.attr) ? c.attr : 'other';
const LIGHTS = new Set(['intensity', 'red', 'green', 'blue', 'white', 'amber', 'uv', 'lime']);
// (two channels the same: likely a slip, said but allowed)
export const twice = (picks: string[]): string[] => DOES.filter((d) => d.key !== 'other' && picks.filter((p) => p === d.key).length > 1).map((d) => d.label.split(' (')[0]);

export function orderChannels(picks: string[]): Channel[] {
  return picks.map((k, i) => { const d = DOES.find((x) => x.key === k) ?? DOES[DOES.length - 1]; return { name: d.name || `Channel ${i + 1}`, attr: d.attr, ...(d.attr === 'control' ? { default: 0 } : {}) }; });
}
// the light type for these picks, or why not; `name` is what the row calls them ("PAR")
export function fromManual(picks: string[], name: string, id: () => string): FixtureType | string {
  if (!picks.some((k) => LIGHTS.has(k))) return 'Which one is the brightness or a colour? Without one the looks have nothing to light.';
  const chs = orderChannels(picks);
  const same = (t: FixtureType) => t.modes[0].channels.length === chs.length && t.modes[0].channels.every((c, i) => c.attr === chs[i].attr && (c.attr !== 'raw' || keyOf(c) === picks[i]));
  const known = GENERIC.find((t) => t.source === 'generic' && t.modes.length === 1 && !t.modes[0].channels.some((c) => c.cell !== undefined) && same(t));
  return known ?? { id: id(), manufacturer: 'My fixtures', model: `${name} from my manual (${chs.length} ch)`, source: 'user', modes: [{ name: `${chs.length} ch`, channels: chs }] };
}
