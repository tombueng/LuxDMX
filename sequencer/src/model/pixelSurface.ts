// A surface (pixel map, R39-5): several lights with LEDs played as one picture. Sixteen strips side
// by side are a 16-column wall, two 16x16 panels next to each other one 32x16 panel: text, pictures,
// plasma and the pixel shows run across all of them instead of on each light alone.
//
// A group carries it (`Group.surface`): where each of its lights sits on the surface, in LEDs from
// the top left, how it's turned and whether it's mirrored. Worked out from the plan once
// (`surfaceFromPlan`, the stage3d placing: where each light hangs and which way it runs), then the
// group's Surface dialog moves them by hand. The engine (engine.ts setupOf) turns it into one set of
// places, the same as a matrix's, so every effect that draws on a matrix draws on the surface.
// Pure data in the show: the page, the output thread and a render get the same picture.
import type { FixtureMode, Group, SurfacePlace } from './types';
import { placesOfLight, type Places } from './pixelLayout';
import { capsOf } from './library';

export const SURFACE_MAX = 4096;          // columns and rows: the most a surface spans either way
export const TURNS = [0, 90, 180, 270] as const;

// A light's LEDs on its own little grid as you look at it, before it's turned: column, row from the
// top. A ring or a matrix by its places, a strip or a bar in a row (left to right, or from the right
// when it hangs the other way), a light without cells one pixel.
export interface LightGrid { w: number; h: number; gx: Uint16Array; gy: Uint16Array }
export function lightGrid(l: { layout?: import('./types').PixelLayout; reversed?: true } | undefined, m: FixtureMode | undefined): LightGrid {
  const at = m ? placesOfLight(l ?? {}, m) : undefined;
  if (at) {
    const gx = new Uint16Array(at.n), gy = new Uint16Array(at.n);
    for (let i = 0; i < at.n; i++) { gx[i] = at.gx[i]; gy[i] = at.gh - 1 - at.gy[i]; }
    return { w: at.gw, h: at.gh, gx, gy };
  }
  const n = Math.max(1, capsOf(m).cells), gx = new Uint16Array(n), gy = new Uint16Array(n);
  for (let i = 0; i < n; i++) gx[i] = l?.reversed === true ? n - 1 - i : i;
  return { w: n, h: 1, gx, gy };
}

// Turned clockwise (as you look at it) and mirrored left to right first: where LED (x, y) of a w x h
// grid lands, and how big it is then.
export function turned(x: number, y: number, w: number, h: number, turn = 0, flip = false): [number, number] {
  if (flip) x = w - 1 - x;
  switch (turn) {
    case 90: return [h - 1 - y, x];
    case 180: return [w - 1 - x, h - 1 - y];
    case 270: return [y, w - 1 - x];
    default: return [x, y];
  }
}
export const turnedSize = (w: number, h: number, turn = 0): [number, number] => (turn === 90 || turn === 270 ? [h, w] : [w, h]);

// The surface as the effects use it: one set of places for all its LEDs (lights in the group's order,
// each light's cells one after the other), where each light's first one is.
export interface SurfaceMap { places: Places; first: Map<string, number>; cells: Map<string, number>; w: number; h: number }

// Where each light of the group is on the surface: its own place, or (a light added to the group since)
// to the right of the others, top-aligned.
type Placed = { x: number; y: number; turn: number; flip: boolean };
export function surfacePlaces(g: Group, grids: Map<string, LightGrid>): Map<string, Placed> {
  const out = new Map<string, Placed>();
  let right = 0;
  for (const id of g.fixtures) {
    const p = g.surface?.at?.[id], gr = grids.get(id);
    if (!p || !gr) continue;
    const turn = TURNS.includes(p.turn as 0) ? (p.turn ?? 0) : 0, [w] = turnedSize(gr.w, gr.h, turn);
    out.set(id, { x: p.x, y: p.y, turn, flip: p.flip === true });
    right = Math.max(right, p.x + w);
  }
  for (const id of g.fixtures) {
    const gr = grids.get(id);
    if (out.has(id) || !gr) continue;
    out.set(id, { x: right, y: 0, turn: 0, flip: false });
    right += gr.w;
  }
  return out;
}

export function buildSurface(g: Group, lights: Map<string, { layout?: import('./types').PixelLayout; reversed?: true }>, modes: Map<string, FixtureMode | undefined>): SurfaceMap {
  const grids = new Map<string, LightGrid>();
  for (const id of g.fixtures) { const m = modes.get(id); if (m) grids.set(id, lightGrid(lights.get(id), m)); }
  const at = surfacePlaces(g, grids);
  // (each LED's place, the surface's corner at the smallest column and row anything uses)
  let n = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const first = new Map<string, number>(), cells = new Map<string, number>(), xs: number[] = [], ys: number[] = [], firsts: number[] = [];
  for (const id of g.fixtures) {
    const gr = grids.get(id), p = at.get(id);
    if (!gr || !p || first.has(id)) continue;
    first.set(id, n); cells.set(id, gr.gx.length);
    for (let i = 0; i < gr.gx.length; i++, n++) {
      const [tx, ty] = turned(gr.gx[i], gr.gy[i], gr.w, gr.h, p.turn, p.flip);
      const x = p.x + tx, y = p.y + ty;
      xs.push(x); ys.push(y); firsts.push(i === 0 ? 1 : 0);
      if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
    }
  }
  if (!n) { x0 = y0 = 0; x1 = y1 = 0; }
  const w = Math.min(SURFACE_MAX, x1 - x0 + 1), h = Math.min(SURFACE_MAX, y1 - y0 + 1), big = Math.max(w, h);
  const scale = big > 1 ? 2 / (big - 1) : 0;
  const far = Math.hypot(w - 1, h - 1) / 2 * scale || 1;
  const places: Places = {
    n, round: false, dot: big > 1 ? 0.84 / (big - 1) : 0.8, lanes: h, gw: w, gh: h,
    x: new Float32Array(n), y: new Float32Array(n), rad: new Float32Array(n), ang: new Float32Array(n),
    lane: new Uint16Array(n), gx: new Uint16Array(n), gy: new Uint16Array(n), first: new Uint8Array(n),
  };
  for (let c = 0; c < n; c++) {
    const col = Math.min(w - 1, xs[c] - x0), up = h - 1 - Math.min(h - 1, ys[c] - y0);
    places.gx[c] = col; places.gy[c] = up; places.lane[c] = up; places.first[c] = firsts[c];
    const x = (col - (w - 1) / 2) * scale, y = (up - (h - 1) / 2) * scale;
    places.x[c] = x; places.y[c] = y;
    places.rad[c] = Math.hypot(x, y) / far;
    places.ang[c] = ((Math.atan2(x, y) / (Math.PI * 2)) % 1 + 1) % 1;
  }
  return { places, first, cells, w, h };
}

// (made once per group, its lights and their wiring as they are: the page's show changes in place, so
// by what it says, not by the object)
const made = new Map<string, SurfaceMap>();
export function surfaceOf(g: Group, lights: Map<string, { typeId?: string; mode?: string; layout?: import('./types').PixelLayout; reversed?: true }>, modes: Map<string, FixtureMode | undefined>): SurfaceMap {
  let key = JSON.stringify(g.surface ?? null) + '|';
  for (const id of g.fixtures) { const l = lights.get(id), m = modes.get(id); key += `${id}:${l?.typeId}:${l?.mode}:${m ? m.channels.length : 0}:${l?.reversed ? 1 : 0}:${l?.layout ? JSON.stringify(l.layout) : ''};`; }
  let s = made.get(key);
  if (s) { made.delete(key); made.set(key, s); return s; }
  s = buildSurface(g, lights, modes);
  made.set(key, s);
  if (made.size > 32) made.delete(made.keys().next().value!);
  return s;
}

// A place read from a file: whole LEDs, a quarter turn, nothing else.
export function cleanSurface(v: unknown, ids: Set<string>): Group['surface'] | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const at = (v as { at?: unknown }).at, out: Record<string, SurfacePlace> = {};
  if (at && typeof at === 'object') for (const [id, p] of Object.entries(at as Record<string, unknown>)) {
    if (!ids.has(id) || !p || typeof p !== 'object') continue;
    const q = p as Record<string, unknown>;
    if (!Number.isInteger(q.x) || !Number.isInteger(q.y) || (q.x as number) < 0 || (q.y as number) < 0 || (q.x as number) >= SURFACE_MAX || (q.y as number) >= SURFACE_MAX) continue;
    const s: SurfacePlace = { x: q.x as number, y: q.y as number };
    if (q.turn === 90 || q.turn === 180 || q.turn === 270) s.turn = q.turn;
    if (q.flip === true) s.flip = true;
    out[id] = s;
  }
  return { at: out };
}
