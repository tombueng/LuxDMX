// Move in black (auto-mark, review 22 R22-6). In a play with `markMoves` on, a light that's dark in
// a cue already takes the position, colour and beam it has in the next cue where it comes up, so it
// doesn't swing in while it fades up. A pure function of the list (like trackedLook): GO, Back, a
// jump and a reload all land on the same look.
//
// What's moved: position (pan, tilt and their rotations, roll), colour (colour, cct, colour wheel)
// and the beam (zoom, focus, iris, frost, prism, gobos, animation). Never a level, fog, haze or a
// machine, never a winch (hoist), never raw channels (one may be a dimmer).
// What's never moved: a light that's lit in the cue (any level of its own or of a cell), a light one
// of the cue's effects runs on (it may light it), a light that never comes up again in the list.
// Lights lit by another list at the GO are left alone by the player (see ListPlayer.jump).
import type { CueList, Preset, Resolved } from '../model/types';
import { isPlay } from '../model/library';
import { overlay, resolveValues, TIME_FAMILY, topLevel } from './resolve';

// attributes that are marked (hoist is a winch: it moves only when a cue says so)
export const MARK_KEYS: readonly string[] = [...Object.keys(TIME_FAMILY).filter((k) => k !== 'hoist'), 'colorMacro'];
const CELL_MARK = ['pan', 'tilt'] as const;
export const DEFAULT_MARK_DELAY = 1;

// the list moves its dark lights in black (only a play does)
export const marksMoves = (l: CueList) => !!l.markMoves && isPlay(l);
// seconds after a light has gone out before it's moved
export const markDelayOf = (l: CueList) => (typeof l.markDelay === 'number' && Number.isFinite(l.markDelay) && l.markDelay >= 0 ? l.markDelay : DEFAULT_MARK_DELAY);

// dark: no level of its own or of any cell, of any kind of light
export function isDark(r: Resolved | undefined): boolean {
  if (!r) return true;
  for (const k of ['intensity', 'white', 'amber', 'uv'] as const) if (topLevel(r, k) > 0.002) return false;
  return true;
}

// what of `up` (the light where it comes up) is to be marked, only what differs from `now`
// (undefined: nothing to move)
export function markPart(now: Resolved | undefined, up: Resolved): Resolved | undefined {
  const out: Resolved = {};
  let any = false;
  for (const k of MARK_KEYS) {
    const y = (up as Record<string, unknown>)[k];
    if (typeof y !== 'number') continue;
    const x = (now as Record<string, unknown> | undefined)?.[k];
    if (typeof x === 'number' && Math.abs(x - y) < 1e-6) continue;
    (out as Record<string, number>)[k] = y; any = true;
  }
  if (up.color) {
    const c = now?.color, d = up.color;
    if (!c || Math.abs(c.r - d.r) > 1e-6 || Math.abs(c.g - d.g) > 1e-6 || Math.abs(c.b - d.b) > 1e-6) { out.color = { ...d }; any = true; }
  }
  // (a moving bar's heads: each head's own pan and tilt, and a cell's colour)
  if (up.cellVals) {
    const cv: Record<string, Resolved> = {};
    for (const [k, c] of Object.entries(up.cellVals)) {
      const was = now?.cellVals?.[k], o: Resolved = {};
      let diff = false;
      for (const a of CELL_MARK) if (typeof c[a] === 'number') { o[a] = c[a]; if (typeof was?.[a] !== 'number' || Math.abs(was[a]! - c[a]!) > 1e-6) diff = true; }
      if (c.color) { o.color = { ...c.color }; const w = was?.color; if (!w || Math.abs(w.r - c.color.r) > 1e-6 || Math.abs(w.g - c.color.g) > 1e-6 || Math.abs(w.b - c.color.b) > 1e-6) diff = true; }
      if (diff) cv[k] = o;
    }
    if (Object.keys(cv).length) { out.cellVals = cv; any = true; }
  }
  return any ? out : undefined;
}

export interface Mark { to: Resolved; cue: number }   // what to move it to, and the cue it comes up in
// The lights cue n moves in black: those dark in its tracked look (`base`, trackedLook(list, n)),
// with what they have in the next cue where they come up. Only what differs from `base`.
export function marksAt(list: CueList, n: number, presets: Map<string, Preset>, base: Record<string, Resolved>, fxLights?: (effect: string) => string[]): Record<string, Mark> {
  const out: Record<string, Mark> = {};
  const cue = list.cues[n];
  if (!cue) return out;
  const fx = new Set<string>();
  if (fxLights) for (const e of cue.effects ?? []) for (const f of fxLights(e)) fx.add(f);
  const acc = new Map<string, Resolved | undefined>(), done = new Set<string>();
  for (let k = n + 1; k < list.cues.length; k++) {
    for (const [id, v] of Object.entries(list.cues[k].values)) {
      if (done.has(id)) continue;
      if (!acc.has(id)) {
        // (first time it's met after n: only a light that's dark in n and not under an effect)
        if (fx.has(id) || !isDark(base[id])) { done.add(id); continue; }
        acc.set(id, base[id]);
      }
      const r = overlay(acc.get(id), resolveValues(v, id, presets));
      acc.set(id, r);
      if (isDark(r)) continue;
      done.add(id);
      const part = markPart(base[id], r);
      if (part) out[id] = { to: part, cue: k };
    }
  }
  return out;
}

// Every cue's marks at once, for the cards and the cue sheet: by cue index, the lights it moves in
// black and the cue they come up in. Empty when the list doesn't move in black.
export function markPlan(list: CueList, presets: Map<string, Preset>, fxLights?: (effect: string) => string[]): Record<string, Mark>[] {
  if (!marksMoves(list)) return list.cues.map(() => ({}));
  const out: Record<string, Mark>[] = [];
  const base: Record<string, Resolved> = {};
  for (let n = 0; n < list.cues.length; n++) {
    // (trackedLook built up one cue at a time; fog and haze don't matter here)
    for (const [id, v] of Object.entries(list.cues[n].values)) base[id] = overlay(base[id], resolveValues(v, id, presets));
    out.push(marksAt(list, n, presets, base, fxLights));
  }
  return out;
}
