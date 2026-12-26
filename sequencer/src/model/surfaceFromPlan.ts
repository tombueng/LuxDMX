// A surface laid out from where the lights hang (R39-5), and a row of strips put up as a wall or
// stacked (R39-10). Where a light hangs and which way it runs come from the 3D stage's placing (its
// own place and turn, else where its plan position puts it); the surface is that picture seen from
// the front (or from above, for lights lying on one level), packed: the lights in columns and rows by
// where they are, gaps between them left out (sixteen strips a hand apart are sixteen columns side
// by side, not sixteen columns with fifteen blank ones between).
import type { Fixture, FixtureMode, Group, Show, SurfacePlace } from './types';
import { kindOf } from './library';
import { placesOfLight, shapeSize, shapeStanding } from './pixelLayout';
import { lightGrid, turnedSize, TURNS } from './pixelSurface';
import { defaultPlace, groundAt, planToWorld, roomFor, toWorld, worldToPlan, type Rot, type V3 } from '../stage3d/geometry';
import { barLength } from '../stage3d/lightSize';

// where it hangs and how it's turned, as the 3D stage puts it
function hungOf(f: Fixture, m: FixtureMode | undefined, room: ReturnType<typeof roomFor>): { p: V3; rot: Rot } {
  const shape = placesOfLight(f, m), def = defaultPlace(f, kindOf(m), room);
  const st = shape ? shapeStanding(def.p, shape) : undefined;
  return { p: f.p3 ? { ...f.p3 } : st ? st.p : def.p, rot: f.rot ? { ...f.rot } : st ? st.rot : def.rot };
}
// its length (a strip, a bar) or width (a ring, a matrix) in metres, roughly
function sizeOf(f: Fixture, m: FixtureMode | undefined, cells: number): number {
  const shape = placesOfLight(f, m);
  return f.dims?.w ?? (shape ? shapeSize(shape) : cells > 1 ? barLength(cells) : 0.3);
}

// The turn and mirror that bring a light's own right (+x) and down (+y) closest to the directions
// they point on the surface (`r`, `d`: the projected axes, screen coordinates, y down).
function bestTurn(r: [number, number], d: [number, number], line: boolean): { turn: 0 | 90 | 180 | 270; flip: boolean } {
  let best = { turn: 0 as 0 | 90 | 180 | 270, flip: false }, score = -Infinity;
  for (const turn of TURNS) for (const flip of line ? [false] : [false, true]) {
    // (+x mirrored first, then turned clockwise: (x, y) -> (-y, x) each quarter)
    let ax: [number, number] = [flip ? -1 : 1, 0], ay: [number, number] = [0, 1];
    for (let k = 0; k < turn / 90; k++) { ax = [-ax[1], ax[0]]; ay = [-ay[1], ay[0]]; }
    const s = r[0] * ax[0] + r[1] * ax[1] + (line ? 0 : d[0] * ay[0] + d[1] * ay[1]);
    if (s > score + 1e-6) { score = s; best = { turn, flip }; }
  }
  return best;
}

// (lights closer than this, in metres along a direction, are in the same column or row)
const SAME = 0.03;
function clusters(vals: number[]): number[] {
  const order = vals.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(vals.length);
  let k = -1, last = -Infinity;
  for (const [v, i] of order) { if (v - last > SAME) k++; out[i] = k; last = v; }
  return out;
}

// Where each light of `g` goes on its surface, from the stage.
export function surfaceFromPlan(show: Show, g: Group, modeOf: (id: string) => FixtureMode | undefined): Record<string, SurfacePlace> {
  const room = roomFor(show.settings.stage3d);
  const lights = g.fixtures.map((id) => show.fixtures.find((f) => f.id === id)).filter((f): f is Fixture => !!f && !!modeOf(f.id));
  if (!lights.length) return {};
  const info = lights.map((f) => {
    const m = modeOf(f.id), grid = lightGrid(f, m), h = hungOf(f, m, room);
    return { f, grid, h, right: toWorld({ x: 1, y: 0, z: 0 }, h.rot), down: toWorld({ x: 0, y: 0, z: 1 }, h.rot), len: sizeOf(f, m, grid.gx.length) };
  });
  // seen from the front, or from above when they lie on one level (bars on the deck, as the plan has them)
  const span = (vals: number[]) => Math.max(...vals) - Math.min(...vals);
  const ends = (pick: (v: V3) => number) => info.flatMap((i) => [pick(i.h.p) - (pick(i.right) * i.len) / 2, pick(i.h.p) + (pick(i.right) * i.len) / 2]);
  const front = span(ends((v) => v.y)) >= span(ends((v) => v.z));
  const sy = (v: V3) => (front ? -v.y : v.z);
  const placed = info.map((i) => {
    const line = i.grid.h === 1;
    const t = bestTurn([i.right.x, sy(i.right)], [i.down.x, sy(i.down)], line);
    const [w, h] = turnedSize(i.grid.w, i.grid.h, t.turn);
    return { id: i.f.id, cx: i.h.p.x, cy: sy(i.h.p), w, h, ...t };
  });
  // columns by where they are across, rows by where they are up and down; each as wide (high) as
  // its widest (highest) light, one after the other
  const col = clusters(placed.map((p) => p.cx)), row = clusters(placed.map((p) => p.cy));
  const nc = Math.max(...col) + 1, nr = Math.max(...row) + 1;
  // (two lights on the same spot: side by side in it)
  const inCell = new Map<string, number>(), cw = new Array<number>(nc).fill(0), rh = new Array<number>(nr).fill(0), offIn: number[] = [];
  placed.forEach((p, i) => {
    const key = `${col[i]},${row[i]}`, o = inCell.get(key) ?? 0;
    offIn[i] = o; inCell.set(key, o + p.w);
    cw[col[i]] = Math.max(cw[col[i]], o + p.w); rh[row[i]] = Math.max(rh[row[i]], p.h);
  });
  const cx0: number[] = [], ry0: number[] = [];
  cw.reduce((a, w, k) => ((cx0[k] = a), a + w), 0);
  rh.reduce((a, h, k) => ((ry0[k] = a), a + h), 0);
  const out: Record<string, SurfacePlace> = {};
  placed.forEach((p, i) => {
    const s: SurfacePlace = { x: cx0[col[i]] + offIn[i], y: ry0[row[i]] };
    if (p.turn) s.turn = p.turn;
    if (p.flip) s.flip = true;
    out[p.id] = s;
  });
  return out;
}

// ---------------------------------------------------------------- strips put up together (R39-10)

// Several strips or bars added at once: `wall` side by side, standing up, facing the audience (the
// first on the left, its first LED at the bottom); `rows` one above the other, lying across (the
// first at the top). `gap`: metres from one to the next. Where each goes on the plan and in 3D.
export type StripLay = 'wall' | 'rows';
export function layStrips(show: Show, count: number, cells: number, how: StripLay, gap: number, row: number): { x: number; y: number; p3: V3; rot: Rot }[] {
  const room = roomFor(show.settings.stage3d), len = barLength(cells);
  const mid = planToWorld(0.5, row, room);
  // (no wider than the stage: closer together if they wouldn't fit)
  const g = how === 'wall' ? Math.min(gap, (room.W * 0.9) / Math.max(1, count)) : gap;
  const out: { x: number; y: number; p3: V3; rot: Rot }[] = [];
  for (let i = 0; i < count; i++) {
    if (how === 'wall') {
      const x = (i - (count - 1) / 2) * g, ground = groundAt(x, mid.z, room);
      const plan = worldToPlan(x, mid.z, room);
      // (its length along its x, up; its LEDs facing the audience: yaw 90, roll 90)
      out.push({ x: Math.round(plan.x * 1000) / 1000, y: Math.round(plan.y * 1000) / 1000, p3: { x, y: ground + len / 2 + 0.1, z: mid.z }, rot: { yaw: 90, pitch: 0, roll: 90 } });
    } else {
      const ground = groundAt(0, mid.z, room), y = ground + 0.3 + (count - 1 - i) * g;
      // (on the plan one under the other, a little apart, so each can be picked)
      const py = Math.min(0.95, row + i * 0.035);
      const p = planToWorld(0.5, py, room);
      out.push({ x: 0.5, y: Math.round(py * 1000) / 1000, p3: { x: 0, y, z: p.z }, rot: { yaw: 0, pitch: 90, roll: 0 } });
    }
  }
  return out;
}
