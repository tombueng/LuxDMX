// Setting up a fixture type on the real light: the usual channel layouts to start from, what every
// other channel sends while one is tried (so there's light to see it by), what the light should do,
// and the values of a wheel or a shutter found one after the other.
import { GENERIC } from './library';
import type { Channel, ChannelAttr, ChannelRange, FixtureType } from './types';

// ---- the usual layouts (the built-in types): copied into the editor, then put right channel by channel
export const STARTS: { label: string; ids: string[] }[] = [
  { label: 'PARs and washes', ids: ['gen-dimmer', 'gen-rgb', 'gen-drgb', 'gen-rgbd', 'gen-rgbw', 'gen-rgbwd', 'gen-drgbw', 'gen-drgbws', 'gen-rgbwds', 'gen-drgbsms', 'gen-rgbdsms', 'gen-rgbwdsm', 'gen-drgbwsms', 'gen-rgbwauv', 'gen-drgbwauvs', 'gen-cct', 'gen-wwcw'] },
  { label: 'Moving heads', ids: ['gen-mover8', 'gen-mover16', 'gen-wash', 'gen-spotgobo', 'gen-profile', 'gen-endless'] },
  { label: 'Others', ids: ['gen-strobe', 'gen-blinder2', 'gen-fog', 'gen-hazer'] },
];
export const startTypes = (ids: string[]): FixtureType[] => ids.flatMap((id) => GENERIC.find((t) => t.id === id) ?? []);
export function startFrom(id: string): { channels: Channel[]; physical?: FixtureType['physical'] } | undefined {
  const t = GENERIC.find((x) => x.id === id);
  return t ? JSON.parse(JSON.stringify({ channels: t.modes[0].channels, physical: t.physical })) : undefined;
}

// ---- trying them
// never tried from here, whatever the slider says: machines, smoke and anything that moves a load
const NEVER = new Set<ChannelAttr>(['confetti', 'bubbles', 'flame', 'sparks', 'co2', 'enable', 'hoist', 'fog', 'haze']);
export const neverTried = (a: ChannelAttr) => NEVER.has(a);
// the values found one by one: a wheel's slots, a shutter's open, closed and strobe
export const WALKED = new Set<ChannelAttr>(['shutter', 'gobo', 'gobo2', 'colorWheel']);
const EMITTERS = new Set<ChannelAttr>(['red', 'green', 'blue', 'white', 'warmWhite', 'coolWhite', 'amber', 'uv', 'lime']);
const MIXERS = new Set<ChannelAttr>(['cyan', 'magenta', 'yellow']);
const mid = (r: ChannelRange) => Math.round((r.from + r.to) / 2);

// Where a channel starts being tried: a colour or a dimmer at full, a head well off its middle (it
// was at the middle: it moves), a mode channel at 0 (a high value can be a reset, or lamp off).
export function tryAt(c: Channel | undefined): number {
  if (!c) return 255;
  if (neverTried(c.attr) || c.attr === 'control' || c.attr === 'raw') return 0;
  if (c.attr === 'pan' || c.attr === 'tilt') return c.fine ? 255 : 178;
  if (c.attr === 'shutter') { const open = c.ranges?.find((r) => r.kind === 'open'); return open ? mid(open) : c.default ?? 255; }
  return 255;
}
// What channel `i`'s neighbours send while it's tried: the dimmer up and the shutter open, the light
// white unless it's a colour that's tried (then only that one lights), heads in the middle, the rest
// at their defaults.
export function restValues(chs: (Channel | undefined)[], i: number): number[] {
  const on = chs[i]?.attr, colour = !!on && EMITTERS.has(on);
  return chs.map((c) => {
    if (!c || c.fine || neverTried(c.attr)) return 0;
    if (c.attr === 'intensity') return 255;
    if (c.attr === 'shutter') return tryAt(c);
    if (EMITTERS.has(c.attr)) return colour ? 0 : c.attr === 'uv' ? 0 : 255;
    if (MIXERS.has(c.attr)) return 0;
    if (c.attr === 'pan' || c.attr === 'tilt') return 128;
    return c.default ?? 0;
  });
}
// Gently, for a light nobody knows yet (in a living room, a strobe or a laser among them): what
// makes light at 40 %, a channel not known yet at 40 % too, a strobe slow. `full`: as it is.
export const GENTLE = 0.4, GENTLE_STROBE = 50;
// `real`: a channel sent as it is all the same (a dimmer's walk over its whole range, R44-2: at 40 %
// the strobe half of a "dimmer / strobe" channel was never reached, the light looked like a plain dimmer)
export function gentle(v: number[], chs: (Channel | undefined)[], step: number, full = false, real?: number): number[] {
  if (full) return v;
  return v.map((x, i) => {
    if (i === real) return x;
    const a = chs[i]?.attr;
    if (chs[i]?.fine) return x;
    if (a === 'strobe') return Math.min(x, GENTLE_STROBE);
    if (a === 'intensity' || (a && EMITTERS.has(a)) || (!a && i === step)) return Math.round(x * GENTLE);
    return x;
  });
}
// what to see when it's the one (undefined: nothing much to say)
export function expectWords(c: Channel): string {
  if (neverTried(c.attr)) return "Not tried from here: nothing is sent to it. Check it with the manual.";
  if (c.fine) return 'The low byte of a 16-bit pair: at most it moves by a hair.';
  const w: Partial<Record<ChannelAttr, string>> = {
    intensity: 'The light comes up and goes down with the slider.', strobe: 'It flashes, faster the further the slider is up; at 0 it is steady.',
    shutter: 'The light is on and steady now; elsewhere on the slider it goes dark or flashes.',
    red: 'Only red lights.', green: 'Only green lights.', blue: 'Only blue lights.', white: 'Only white lights.', warmWhite: 'Only warm white lights.', coolWhite: 'Only cool white lights.',
    amber: 'Only amber lights.', uv: 'Only UV lights (hard to see: hold something white in it).', lime: 'Only lime lights.',
    cyan: 'The light turns cyan.', magenta: 'The light turns magenta.', yellow: 'The light turns yellow.', cct: 'The white goes from warm to cool.',
    colorWheel: 'The colour changes in steps.', pan: 'The head turns to one side.', tilt: 'The head tips forwards or back.', speed: 'Nothing to see while it stands still.',
    gobo: 'A pattern comes into the beam, another one further up.', gobo2: 'A pattern of the second wheel comes into the beam.', goboRotation: 'The pattern turns (needs a gobo in the beam).', gobo2Rotation: 'The pattern turns (needs a gobo in the beam).',
    prism: 'The beam splits into several.', prismRotation: 'The split beam turns (needs the prism in).', zoom: 'The beam gets wider or narrower.', focus: 'The edge gets sharp or soft.',
    iris: 'The beam closes down.', frost: 'The edge goes soft.', control: 'Stays at 0: a high value can be a reset, or lamp off.', raw: 'Nothing it has to do: it stays at 0.',
  };
  return w[c.attr] ?? '';
}

// ---- a dimmer's values (R44-2): where it's off, dims, flashes, is at full. To begin with the whole
// channel dims; walked once to the top, a strobe or a full range found on the way is said there
export const DIM_START: ChannelRange[] = [{ from: 0, to: 255, label: 'Dimmer', kind: 'other' }];
// (nothing found on the way: a plain dimmer, no ranges)
export const plainDimmer = (rs: ChannelRange[] | undefined) => !rs?.length || (rs.length === 1 && rs[0].from <= 0 && rs[0].to >= 255 && (rs[0].kind ?? 'other') === 'other');
export const dimWalked = (c: Channel) => c.attr === 'intensity' && !c.fine && c.cell === undefined;

// ---- a wheel's values
export const kindFor = (a: ChannelAttr): ChannelRange['kind'] => (a === 'shutter' ? 'open' : 'slot');
// a new one starts at `at`: the one it lies in ends just before it, and it goes on to where that ended
export function startRange(rs: ChannelRange[], at: number, fresh: Omit<ChannelRange, 'from' | 'to'>): ChannelRange[] {
  const s = [...rs].sort((a, b) => a.from - b.from);
  if (s.some((r) => r.from === at)) return s;
  const inside = s.find((r) => at > r.from && at <= r.to), next = s.find((r) => r.from > at);
  const to = inside ? inside.to : next ? next.from - 1 : 255;
  return [...s.map((r) => (r === inside ? { ...r, to: at - 1 } : r)), { ...fresh, from: at, to }].sort((a, b) => a.from - b.from);
}
// the usual wheel: n of them, each so many values wide from 0 on, the first one open
export function evenRanges(n: number, wide: number, what: string): ChannelRange[] {
  const k = Math.max(1, Math.min(64, Math.floor(n) || 1)), w = Math.max(1, Math.min(255, Math.floor(wide) || 1));
  return Array.from({ length: k }, (_, i) => ({ from: i * w, to: i * w + w - 1, label: i ? `${what} ${i}` : 'Open', kind: 'slot' as const })).filter((r) => r.to <= 255);
}
