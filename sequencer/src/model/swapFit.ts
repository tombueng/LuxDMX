// What a light's looks mean on another model (review 57, the rental company swapped the lights):
// gobos and macros go over by their name, colours land on the new wheel's nearest slot, and what a
// swap couldn't carry is counted, so it can be said once, after it (app.svelte.ts retype).
//
// A gobo is kept as its slot's place in the wheel's list (types.ts Values). On another wheel that
// place is another gobo: Ring was the 3rd of 5 on one head and Dots the 3rd on the other. Here the
// slot's label is looked up on the new wheel (case and spaces folded) and its place there is the new
// value. No slot of that name: the value stays, and the swap says which gobo that is now.
import type { Channel, Color, FixtureMode, Values } from './types';

// the channels picked by their ranges' place (render.ts SLOTTED), and what a person calls them
export const BY_NAME = ['gobo', 'gobo2', 'colorMacro', 'effectMacro'] as const;
export type ByName = (typeof BY_NAME)[number];

// a wheel's slots as render.ts picks them: a gobo wheel's slot ranges, a macro channel's all ranges
export const slotsOfCh = (c: Channel) => (c.attr === 'gobo' || c.attr === 'gobo2' ? (c.ranges ?? []).filter((r) => r.kind === 'slot' || r.kind === undefined) : c.ranges ?? []);
export const fold = (s: string | undefined) => (s ?? '').toLowerCase().replace(/[\s_-]+/g, '');
// the whole light's channel for an attribute (not a fine byte, not a cell's)
export const chOf = (m: FixtureMode | undefined, attr: string) => m?.channels.find((c) => c.attr === attr && !c.fine && c.cell === undefined);

// the slot a value picks (render.ts: the nearest place in the list)
function slotAt(slots: { label: string }[], x: number) { return Math.min(slots.length - 1, Math.max(0, Math.round(Math.min(1, Math.max(0, x)) * (slots.length - 1)))); }

export interface SlotMove { x: number; label: string; found: boolean; now: string }
// one value of a slot channel from the old channel onto the new one, by the slot's name. Undefined:
// nothing to do (no slots on one side, or no label to go by)
export function slotByName(from: Channel | undefined, to: Channel | undefined, x: number): SlotMove | undefined {
  const a = from ? slotsOfCh(from) : [], b = to ? slotsOfCh(to) : [];
  if (!a.length || !b.length) return undefined;
  const label = a[slotAt(a, x)].label;
  if (!fold(label)) return undefined;
  const j = b.findIndex((r) => fold(r.label) === fold(label));
  if (j >= 0) return { x: b.length > 1 ? +(j / (b.length - 1)).toFixed(6) : 0, label, found: true, now: b[j].label };
  return { x, label, found: false, now: b[slotAt(b, x)].label };
}

// One light's values made on another model, for one of this one's (Bring in, R57-F1): gobos, a second
// gobo wheel and the program channels by their slot's name, as a swap does (app.svelte.ts noteLooks).
// What has no slot of that name keeps its value and goes into `n` (`cue`: the cue it's in).
export function slotsAcross(v: Values, from: FixtureMode | undefined, to: FixtureMode | undefined, n: SwapNote, model: string, cue?: string) {
  if (!from || !to || from === to) return;
  for (const a of BY_NAME) {
    const x = v[a];
    if (typeof x !== 'number') continue;
    const m = slotByName(chOf(from, a), chOf(to, a), x);
    if (!m) continue;
    n.model = model;
    if (m.found) { n.gobosFound.add(fold(m.label)); v[a] = m.x; continue; }
    const g = n.gobos.get(m.label) ?? { now: m.now, cues: new Set<string>() };
    if (cue) g.cues.add(cue);
    n.gobos.set(m.label, g);
  }
}

// the colour wheel slot a colour lands on (render.ts nearestSlot), by its label
export function wheelSlot(c: Channel | undefined, want: Color): string | undefined {
  let best: string | undefined, bestD = Infinity;
  for (const r of c?.ranges ?? []) {
    if (!r.color) continue;
    const n = parseInt(r.color.replace('#', ''), 16), s = { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
    const d = (s.r - want.r) ** 2 + (s.g - want.g) ** 2 + (s.b - want.b) ** 2;
    if (d < bestD) { bestD = d; best = r.label; }
  }
  return best;
}
// a mode that makes its colour with a wheel only (no mixing): the wheel is all it has
export const wheelOnly = (m: FixtureMode | undefined) => !!chOf(m, 'colorWheel') && !m!.channels.some((c) => ['red', 'green', 'blue', 'cyan', 'magenta', 'yellow'].includes(c.attr));

// What the swaps of one step changed, to say after it (R57-7). Cue ids per line, for the count.
export interface SwapNote {
  model: string;                                               // the new light's name (the last one swapped to)
  gobos: Map<string, { now: string; cues: Set<string> }>;    // a gobo the new wheel hasn't: what plays instead
  gobosFound: Set<string>;                                     // gobos found on the new wheel by name
  colours: Map<string, { now: string; cues: Set<string>; gone: boolean }>;  // a wheel colour that lands on another slot now (gone: no slot of that name there)
  rawDropped: Map<string, Set<string>>;                        // a channel set by number with no match: cues
  rawKept: number;                                             // values set by number that found their channel
  beyond: number;                                              // positions past the new head's reach
  effects: { lights: Set<string>; pct: Set<number>; model: string };   // heads in an effect, moving by their range, on a wider/narrower head
}
export const newNote = (): SwapNote => ({ model: '', gobos: new Map(), gobosFound: new Set(), colours: new Map(), rawDropped: new Map(), rawKept: 0, beyond: 0, effects: { lights: new Set(), pct: new Set(), model: '' } });

// (ids: the cues the line is about, for Show them, R57-F1; cues: how many)
export interface SwapLine { key: 'gobo' | 'colour' | 'raw' | 'beyond' | 'effects'; text: string; cues: number; ids: string[] }
const inCues = (n: number) => (n ? ` (${n} cue${n === 1 ? '' : 's'})` : '');
const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0] ?? '');
// the note as lines a person reads: what to check after the swap
export function swapLines(n: SwapNote, names: (ids: string[]) => string = (ids) => `${ids.length} lights`): SwapLine[] {
  const out: SwapLine[] = [];
  const on = n.model || 'the new light';
  const goboCues = new Set([...n.gobos.values()].flatMap((g) => [...g.cues]));
  if (n.gobos.size) out.push({ key: 'gobo', cues: goboCues.size, ids: [...goboCues], text: `Gobos${n.gobosFound.size ? `: ${n.gobosFound.size} found by name` : ''}${n.gobosFound.size ? '; ' : ': '}${list([...n.gobos].map(([l, g]) => `${l} isn't on ${on} (now ${g.now})`))}${inCues(goboCues.size)}` });
  else if (n.gobosFound.size) out.push({ key: 'gobo', cues: 0, ids: [], text: `Gobos: all ${n.gobosFound.size} found on ${on} by name` });
  for (const [l, c] of n.colours) out.push({ key: 'colour', cues: c.cues.size, ids: [...c.cues], text: `${l}: ${c.gone ? `no slot on ${on}, now` : 'lands on'} ${c.now}${inCues(c.cues.size)}` });
  if (n.rawDropped.size) {
    const cues = new Set([...n.rawDropped.values()].flatMap((s) => [...s]));
    const k = n.rawDropped.size;
    out.push({ key: 'raw', cues: cues.size, ids: [...cues], text: `${k} channel${k === 1 ? '' : 's'} set by number had no match on ${on}: ${list([...n.rawDropped.keys()])}${inCues(cues.size)}` });
  }
  if (n.beyond) out.push({ key: 'beyond', cues: 0, ids: [], text: `${n.beyond} position${n.beyond === 1 ? '' : 's'} in the looks ${n.beyond === 1 ? 'is' : 'are'} past what the new head can reach: ${n.beyond === 1 ? 'it goes' : 'they go'} as far as it can` });
  if (n.effects.lights.size) {
    const p = [...n.effects.pct], pct = p.length === 1 ? `${Math.abs(p[0])} % ${p[0] > 0 ? 'bigger' : 'smaller'}` : 'another size';
    out.push({ key: 'effects', cues: 0, ids: [], text: `Effects on ${names([...n.effects.lights])} move by a part of their range: ${pct} on ${n.effects.model}` });
  }
  return out;
}
