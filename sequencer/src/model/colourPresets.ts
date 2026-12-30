// Late colour changes across cues (R55-4): "all blue cues to teal" at 18:30.
//
// Make colours into presets: colours typed into the looks as plain values (a quick wheel tweak)
// become references to colour presets. Nothing plays differently: a light only gets a reference to
// a preset that gives it exactly the colour it had. The same rule as positionsToPresets:
//  1. a colour an existing colour preset already gives that light exactly: that preset;
//  2. what's left, a colour two cues or more have: one new preset for it, named after the colour
//     ("Blue 2" when there's a Blue), and every cue with it refers to it;
//  3. a colour only one cue has stays a value.
//
// Swap a preset for another: every reference to one, in every cue or only the chosen ones, is
// rewritten to the other. Optionally the plain colours like it go too (the wheel blues next to a
// palette blue): a plain colour whose hue is within 20 degrees of the preset's, saturated (over
// 50 %). The same show and the same choice always give the same result.
import type { Color, Preset, Show, Values } from './types';
import { toHsv } from './values';
import { ColourName } from './colourName';

export interface ColourPass { presets: Preset[]; refs: number; cues: number }
export interface SwapPass { refs: number; plain: number; cues: number; lights: number }

const isCol = (c: unknown): c is Color => !!c && typeof c === 'object' && 'r' in c && 'g' in c && 'b' in c;
const key = (c: Color) => `${c.r}|${c.g}|${c.b}`;
const ownColour = (p: Preset, id: string): unknown => (p.perFixture?.[id] as Values | undefined)?.color ?? p.values.color;

// what it would do, without changing the show (`newId` names the new presets)
export function coloursToPresets(show: Show, newId: (prefix: string) => string, apply = false): ColourPass {
  const existing = show.presets.filter((p) => p.kind === 'color');
  const cues = show.cueLists.flatMap((l) => l.cues);
  const byExisting = (id: string, c: Color) => existing.find((p) => { const o = ownColour(p, id); return isCol(o) && key(o) === key(c); })?.id;
  // 2. how many cues have each colour (on any light) that no preset gives
  const count = new Map<string, Set<string>>();
  for (const q of cues) for (const [id, v] of Object.entries(q.values)) {
    if (!isCol(v.color) || byExisting(id, v.color)) continue;
    const k = key(v.color);
    if (!count.has(k)) count.set(k, new Set());
    count.get(k)!.add(q.id);
  }
  const made: Preset[] = [], of = new Map<string, Preset>(), names = new Set(show.presets.map((p) => p.name));
  for (const q of cues) for (const v of Object.values(q.values)) {
    if (!isCol(v.color)) continue;
    const k = key(v.color);
    if ((count.get(k)?.size ?? 0) < 2 || of.has(k)) continue;
    let name = ColourName(v.color) || 'Colour';
    for (let n = 2, base = name; names.has(name); n++) name = `${base} ${n}`;
    names.add(name);
    const p: Preset = { id: newId('pc'), name, kind: 'color', values: { color: { r: v.color.r, g: v.color.g, b: v.color.b } } };
    made.push(p); of.set(k, p);
  }
  let refs = 0;
  const touched = new Set<string>();
  for (const q of cues) for (const [id, v] of Object.entries(q.values)) {
    if (!isCol(v.color)) continue;
    const pid = byExisting(id, v.color) ?? of.get(key(v.color))?.id;
    if (!pid) continue;
    refs++; touched.add(q.id);
    if (apply) v.color = { preset: pid };
  }
  if (apply) show.presets.push(...made);
  return { presets: made, refs, cues: touched.size };
}

// a plain colour that looks like the preset's: within 20 degrees of hue, both saturated
export function likeColour(c: Color, of: Color): boolean {
  const [h, s] = toHsv(c), [h0, s0] = toHsv(of);
  if (s < 0.5 || s0 < 0.5) return false;
  const d = Math.abs(h - h0) * 360;
  return Math.min(d, 360 - d) <= 20;
}

// Every reference to `from` in the cues (`only`: these cue ids; none: every cue) goes to `to`,
// the cells' too; `plain`: and plain colours like `from`'s (colour presets only)
export function swapPresets(show: Show, from: string, to: string, opt: { only?: Set<string>; plain?: boolean } = {}, apply = false): SwapPass {
  const a = show.presets.find((p) => p.id === from), b = show.presets.find((p) => p.id === to);
  const out: SwapPass = { refs: 0, plain: 0, cues: 0, lights: 0 };
  if (!a || !b || a.id === b.id) return out;
  const like = opt.plain && a.kind === 'color' && isCol(a.values.color) ? a.values.color : undefined;
  const lights = new Set<string>();
  const swapIn = (v: Record<string, unknown>, fid: string): boolean => {
    let hit = false;
    for (const [k, x] of Object.entries(v)) {
      if (x && typeof x === 'object' && (x as { preset?: string }).preset === from) { out.refs++; hit = true; if (apply) v[k] = { preset: to }; }
    }
    if (like && isCol(v.color) && likeColour(v.color, like)) { out.plain++; hit = true; if (apply) v.color = { preset: to }; }
    if (hit) lights.add(fid);
    return hit;
  };
  for (const l of show.cueLists) for (const q of l.cues) {
    if (opt.only && !opt.only.has(q.id)) continue;
    let hit = false;
    for (const [fid, v] of Object.entries(q.values)) {
      if (swapIn(v as Record<string, unknown>, fid)) hit = true;
      for (const cv of Object.values(v.cells ?? {})) if (swapIn(cv as Record<string, unknown>, fid)) hit = true;
    }
    if (hit) out.cues++;
  }
  out.lights = lights.size;
  return out;
}
