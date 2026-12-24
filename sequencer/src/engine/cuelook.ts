// What every cue of a list looks like on its own, without playing it: for the cue cards and the
// QLC+ export. In a play a cue keeps what the cues before it set for fixtures it doesn't mention,
// as playback does (player.ts trackedLook): fog, haze and the machines only in the cue that sets
// them, never carried on (an exported scene after a flame cue fired the flame again, and QLC+ has
// no Arm). In a list of looks (`own`) a look is what it names, so that's its picture.
import { FOGGY, type Color, type CueList, type Preset, type Resolved } from '../model/types';
import { overlay, resolveValues, topLevel } from './resolve';

export function cueLooks(list: CueList, presets: Map<string, Preset>, own = false): Record<string, Resolved>[] {
  const out: Record<string, Resolved>[] = [];
  let left: Record<string, Resolved> = {};          // what the cues so far leave for the next ones
  for (const c of list.cues) {
    if (own) { out.push(Object.fromEntries(Object.entries(c.values).map(([id, v]) => [id, resolveValues(v, id, presets)]))); continue; }
    const look = { ...left }, next = { ...left };
    for (const [id, v] of Object.entries(c.values)) {
      const r = overlay(left[id], resolveValues(v, id, presets)), kept = { ...r };
      for (const f of FOGGY) delete kept[f];
      look[id] = r; next[id] = kept;
    }
    out.push(look);
    left = next;
  }
  return out;
}

// How bright a light is right now: a pixel bar by its brightest cell (what its dimmer channel gets,
// render.ts), whatever its own intensity says (a pixel chase lights a bar that's at 0; a cue that
// lights only its rim lights a ring).
export function levelOf(l: Resolved | undefined): number {
  return l ? topLevel(l) : 0;
}

// the colour of a look's brightest cell (undefined: no cell has one)
function brightestCell(l: Resolved): Color | undefined {
  let cell: Color | undefined, best = -1;
  if (l.cells) for (const c of l.cells) { if (c.color && (c.intensity ?? 0) > best) { best = c.intensity ?? 0; cell = c.color; } }
  else for (const k in l.cellVals ?? {}) { const c = l.cellVals![k]; const x = l.cellLvl?.[+k] ?? c.intensity ?? 1; if (c.color && x > best) { best = x; cell = c.color; } }
  return cell;
}

// A look as one light (a beam in 3D, a dot on a plan): lit by its cells more than by itself, at
// its brightest cell's level and colour.
export function wholeLook(l: Resolved | undefined): Resolved | undefined {
  if (!l || !(l.cellVals || l.cells || l.cellLvl)) return l;
  const d = topLevel(l);
  if (d <= (l.intensity ?? 0) + 1e-3) return l;
  const cell = brightestCell(l);
  return { ...l, intensity: d, ...(cell ? { color: cell } : {}) };
}

// The colour a look shows (for drawing it): colour times intensity, white added on top.
export function lookColor(l: Resolved | undefined): { css: string; glow: number } {
  if (!l) return { css: 'rgb(0,0,0)', glow: 0 };
  const d = lookRgb(l, RGB, 0);
  return { css: `rgb(${RGB[0]},${RGB[1]},${RGB[2]})`, glow: d };
}
const RGB = new Uint8ClampedArray(3);
// The same colour as lookColor, as 0-255 into `out` at `o` (r, g, b); returns how lit it is
export function lookRgb(l: Resolved, out: Uint8ClampedArray, o: number): number {
  const d = levelOf(l), w = l.white ?? 0;
  // (a look lit by its cells more than by itself: the colour of its brightest cell)
  const cell = (l.cellVals || l.cells) && d > (l.intensity ?? 0) + 1e-3 ? brightestCell(l) : undefined;
  const { r, g, b } = l.draw ?? cell ?? l.color ?? WHITE;
  out[o] = Math.round(Math.min(1, (r + w) * d) * 255); out[o + 1] = Math.round(Math.min(1, (g + w) * d) * 255); out[o + 2] = Math.round(Math.min(1, (b + w) * d) * 255);
  return d;
}
const WHITE = { r: 1, g: 1, b: 1 };
