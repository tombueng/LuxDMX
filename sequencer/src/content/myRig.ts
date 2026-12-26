// "These are my lights": what someone has (four PARs, two heads, a bar) made into a show: each light
// where such a light usually is on a stage of that size, addressed one after another, a group and a
// couple of effects per kind. The looks come from content/looks.ts, the Live page builds itself.
import type { CueList, Effect, Fixture, FixtureType, Group, Show, Values } from '../model/types';
import { caps, kindOf, modeOf, typeMap } from '../model/library';
import { isProgramChannel } from '../model/safety';
import { numberFixtures } from '../model/numbers';
import { aimRot, customRoom, groundAt, nearestTruss, stageSize, TRUSS_HANG, worldToPlan, type StageSize } from '../stage3d/geometry';

// where they are: on the truss (or stands) at the front or the back, or standing on the floor
export type Spot = 'front' | 'back' | 'both' | 'floor' | 'floorfront';
export const SPOT_LABEL: Record<Spot, string> = { front: 'Up at the front', back: 'Up at the back', both: 'Half front, half back', floor: 'On the floor, at the back', floorfront: 'On the floor, at the front' };
export interface Have { type: FixtureType; mode?: string; count: number; name: string; spot: Spot; start?: number }

export interface SizeChoice { id: string; name: string; said: string; size: Required<StageSize> }
export const SIZES: SizeChoice[] = [
  { id: 'small', name: 'Small', said: 'a corner of a pub, a living room', size: { w: 4, d: 3, riser: false, trussY: 2.5, trusses: 2 } },
  { id: 'medium', name: 'Medium', said: 'a club, a school hall', size: { w: 6, d: 4, riser: true, trussY: 3.5, trusses: 2 } },
  { id: 'big', name: 'Big', said: 'a town hall, an open air', size: { w: 10, d: 6, riser: true, trussY: 5, trusses: 2 } },
];

export interface Patched { name: string; universe: number; address: number; last: number; channels: number; mode?: string; have: number }
// The addresses: one after another from 1, each kind from its own start when one is given. Lights
// that don't fit go on to the next universe. `clash`: why they can't go there (two on the
// same channels, or past the end of a universe from the address given).
export function patchOf(haves: Have[]): { lights: Patched[]; clash: string } {
  let clash = '';
  const lights: Patched[] = [], used = new Map<number, number>();      // (universe: its next free address)
  haves.forEach((h, k) => {
    const n = modeOf(h.type, h.mode ?? '')?.channels.length ?? 1;
    let u = 0, at = h.start;
    // (they don't slip on to another universe by themselves: someone with one DMX line never found them)
    if (at !== undefined && at + n * h.count - 1 > 512) {
      const last = 513 - n * h.count;
      clash ||= last >= 1 ? `${h.count === 1 ? `${h.name} doesn't` : `${h.count} × ${h.name} don't`} fit from address ${at}: the last that works is ${last}` : `${h.count} × ${h.name} need more than one universe: leave their first address empty`;
      at = undefined;
    }
    const own = at !== undefined;
    for (let i = 0; i < h.count; i++) {
      if (at === undefined) { while ((used.get(u) ?? 1) + n - 1 > 512) u++; at = used.get(u) ?? 1; }
      lights.push({ name: h.count > 1 ? `${h.name} ${i + 1}` : h.name, universe: u, address: at, last: at + n - 1, channels: n, ...(h.type.source !== 'generic' && h.mode ? { mode: h.mode } : {}), have: k });
      used.set(u, Math.max(used.get(u) ?? 1, at + n));
      at = own ? at + n : undefined;
    }
  });
  for (let i = 0; i < lights.length && !clash; i++) for (let j = i + 1; j < lights.length; j++) {
    const a = lights[i], b = lights[j];
    if (a.universe === b.universe && a.address <= b.last && b.address <= a.last) { clash = `${a.name} and ${b.name} share channel ${Math.max(a.address, b.address)}`; break; }
  }
  return { lights, clash };
}

// Where each stands across: on one line (a truss, the floor's edge) all lights evenly, the kinds
// mixed in so each is as symmetric as it can be. 0 left .. 1 right, in the order given.
export function across(kinds: number[]): number[][] {
  const all = kinds.flatMap((n, k) => Array.from({ length: n }, (_, i) => ({ k, i, want: (i + 0.5) / n })));
  // (the same place wanted: on the left half the earlier kind is outside, on the right half too)
  all.sort((a, b) => a.want - b.want || (a.want < 0.5 ? a.k - b.k : b.k - a.k));
  const out = kinds.map((n) => new Array<number>(n));
  all.forEach((x, slot) => { out[x.k][x.i] = all.length === 1 ? 0.5 : 0.08 + (0.84 * slot) / (all.length - 1); });
  return out;
}

// ---- a big rig on the stage (R39-7: 512 heads sat on one line of a 6 m stage, one grey bar)
// How much of a truss (or the floor's edge) a light takes, in metres, with room to hang it
const ROOM_EACH: Partial<Record<ReturnType<typeof kindOf>, number>> = { par: 0.3, dimmer: 0.3, mover: 0.45, bar: 1.1, strobe: 0.4, fog: 0.6, laser: 0.4 };
const roomOf = (h: Have) => ROOM_EACH[kindOf(modeOf(h.type, h.mode ?? ''))] ?? 0.35;
type Line = 'front' | 'back' | 'floor' | 'floorfront';
const LINES: Line[] = ['front', 'back', 'floor', 'floorfront'];
// (a line's lights, by what each has: `both` half at the front, the rest at the back)
function lineCounts(haves: Have[]): Record<Line, { h: Have; n: number }[]> {
  const out: Record<Line, { h: Have; n: number }[]> = { front: [], back: [], floor: [], floorfront: [] };
  for (const h of haves) {
    if (h.spot === 'both') { const n = Math.ceil(h.count / 2); out.front.push({ h, n }); if (h.count > n) out.back.push({ h, n: h.count - n }); }
    else out[h.spot].push({ h, n: h.count });
  }
  return out;
}
export interface RigFit {
  size: Required<StageSize>;         // the stage they fit on (as given, or wider, deeper, more trusses)
  rows: Record<Line, number>;        // rows on each line (on the trusses from the back and the front, on the floor)
  grew: boolean;                     // the stage had to grow
  gap: number;                       // metres between neighbours on the tightest row (Infinity: none share one)
  per: number;                       // most lights on one row
}
// How these lights fit on that stage: as many as fit on a row of a line, the rest on more rows
// (trusses one behind the other from the back and the front, rows on the floor). Too many even so:
// the stage grows, wider (up to 40 m), deeper, up to 4 trusses. A rig that fits is left as it is.
export function fitRig(haves: Have[], given: Partial<StageSize>): RigFit {
  const s0 = stageSize(given), lines = lineCounts(haves);
  const need = Object.fromEntries(LINES.map((l) => [l, lines[l].reduce((m, x) => m + x.n * roomOf(x.h), 0)])) as Record<Line, number>;
  const rowsAt = (w: number, l: Line) => (need[l] > 0 ? Math.ceil(need[l] / (0.84 * w) - 1e-9) : 0);
  const hung = (w: number) => rowsAt(w, 'front') + rowsAt(w, 'back');
  let w = s0.w;
  while (w < 40 && (hung(w) > Math.max(2, s0.trusses) && hung(w) > 2 || rowsAt(w, 'floor') > 2 || rowsAt(w, 'floorfront') > 2)) w = Math.min(40, w + 1);
  const rows = Object.fromEntries(LINES.map((l) => [l, rowsAt(w, l)])) as Record<Line, number>;
  const allRows = LINES.reduce((m, l) => m + rows[l], 0);
  const trusses = s0.trusses === 0 ? 0 : Math.max(s0.trusses, Math.min(4, hung(w)));
  // (deeper with the width, and with room for the rows: about 0.8 m each)
  let d = s0.d;
  if (w > s0.w) d = Math.max(d, Math.min(25, Math.round(s0.d * w / s0.w * 2) / 2));
  if (allRows > 4) d = Math.max(d, Math.min(25, Math.round(allRows * 0.8 + 2)));
  const size = stageSize({ ...s0, w, d, trusses });
  let gap = Infinity, per = 0;
  for (const l of LINES) {
    const n = lines[l].reduce((m, x) => m + x.n, 0);
    if (!n || !rows[l]) continue;
    const most = Math.ceil(n / rows[l]);
    per = Math.max(per, most);
    if (most > 1) gap = Math.min(gap, (0.84 * w) / (most - 1));
  }
  return { size, rows, grew: size.w !== s0.w || size.d !== s0.d || size.trusses !== s0.trusses, gap, per };
}
const EFFECTS: Partial<Record<ReturnType<typeof kindOf>, [string, string, Record<string, unknown>][]>> = {
  mover: [['circle', 'circle', { size: 0.25, speed: 4 }], ['sweep', 'pan', { size: 0.3, speed: 8 }]],
  par: [['chase', 'chase', { speed: 1, low: 0.15 }], ['rainbow', 'rainbow', { speed: 8 }]],
  bar: [['wave', 'wave', { low: 0.2, speed: 4 }], ['rainbow', 'rainbow', { speed: 8 }]],
};

// Into an empty show. The caller adds the presets and the looks (they need the app).
export function myRig(show: Show, haves: Have[], given: Partial<StageSize>, newId: (prefix: string) => string): void {
  // (a rig too big for one row of each line: more rows, on a stage that fits them, R39-7)
  const fit = fitRig(haves, given), size = fit.size;
  const room = customRoom(size), z = room.truss, back = z[0]?.z ?? -room.D / 2, front = z[z.length - 1]?.z ?? room.D / 2;
  show.settings.stage3d = { ...show.settings.stage3d, room: 'custom', size };
  const { lights } = patchOf(haves);
  const fx: Fixture[] = lights.map((p) => {
    const h = haves[p.have];
    return { id: newId('f'), name: p.name, typeId: h.type.id, mode: modeOf(h.type, h.mode ?? '')?.name ?? '', universe: p.universe, address: p.address, x: 0.5, y: 0.5 };
  });
  const of = haves.map((_, k) => fx.filter((_, i) => lights[i].have === k));
  // each line's lights (half and half: the first half at the front)
  const lines: Record<'front' | 'back' | 'floor' | 'floorfront', Fixture[][]> = { front: [], back: [], floor: [], floorfront: [] };
  of.forEach((l, k) => {
    const s = haves[k].spot;
    if (s === 'both') { const n = Math.ceil(l.length / 2); lines.front.push(l.slice(0, n)); lines.back.push(l.slice(n)); } else lines[s].push(l);
  });
  const at = { front, back, floor: -room.D / 2 + room.zc + 0.7, floorfront: room.D / 2 + room.zc - 0.3 };
  // each row's depth: the hung rows evenly from the back truss to the front one (the back line's
  // from the back, the front line's from the front; two rows are the two trusses, as always), the
  // floor's rows 0.7 m apart from their edge inwards
  const R = fit.rows.back + fit.rows.front, step = R > 1 ? (front - back) / (R - 1) : 0;
  const rowZ = (line: keyof typeof lines, r: number) => line === 'back' ? (R > 1 ? back + r * step : back) : line === 'front' ? (R > 1 ? front - r * step : front)
    : line === 'floor' ? at.floor + r * 0.7 : at.floorfront - r * 0.7;
  for (const line of Object.keys(lines) as (keyof typeof lines)[]) {
    // (each kind's lights split evenly over the rows, the kinds mixed on each row as before)
    const nr = Math.max(1, fit.rows[line]);
    for (let r = 0; r < nr; r++) {
      const sub = lines[line].map((l) => l.filter((_, i) => Math.floor((i * nr) / l.length) === r));
      const xs = across(sub.map((l) => l.length)), zr = rowZ(line, r);
      sub.forEach((l, k) => l.forEach((f, i) => place(line, f, xs[k][i], zr)));
    }
  }
  function place(line: keyof typeof lines, f: Fixture, xAcross: number, zAt: number) {
    {
      f.x = Math.round(xAcross * 1000) / 1000;
      f.y = Math.round(worldToPlan(0, zAt, room).y * 1000) / 1000;
      const kind = kindOf(modeOf(show.fixtureTypes.find((t) => t.id === f.typeId) ?? haves[lights[fx.indexOf(f)].have].type, f.mode));
      // (heads and PARs hang unless told: on the floor they stand, and look up)
      if (line.startsWith('floor') && (kind === 'mover' || kind === 'par' || kind === 'strobe')) {
        const x = (f.x - 0.5) * room.W;
        f.p3 = { x, y: groundAt(x, zAt, room), z: zAt };
        // (from the front edge up at who stands on the stage, from behind it up and out past them)
        f.rot = kind === 'mover' ? { yaw: 0, pitch: 0, roll: 0 } : line === 'floorfront' ? { yaw: 180, pitch: 55, roll: 0 } : { yaw: 0, pitch: 25, roll: 0 };
      }
      // (a bar stands by itself: up there it hangs, shining down on the stage)
      if (!line.startsWith('floor') && kind === 'bar') {
        const x = (f.x - 0.5) * room.W, p = { x, y: nearestTruss(zAt, room).y - TRUSS_HANG, z: zAt };
        f.p3 = p; f.rot = aimRot(p, { x, y: groundAt(x, room.zc, room), z: room.zc + (line === 'front' ? -0.3 : 0.6) });
      }
    }
  }
  show.fixtures.push(...fx);
  numberFixtures(show.fixtures);
  of.forEach((l, k) => {
    // (a strobe gets its button on Live by its group: one is enough for that)
    if (l.length < 2 && !(l.length === 1 && kindOf(modeOf(haves[k].type, haves[k].mode ?? '')) === 'strobe')) return;
    const g: Group = { id: newId('g'), name: haves[k].name, fixtures: l.map((f) => f.id), num: show.groups.length + 1 };
    show.groups.push(g);
    const m = modeOf(haves[k].type, haves[k].mode ?? ''), c = caps(m);
    for (const [name, kind, params] of EFFECTS[kindOf(m)] ?? []) {
      if (kind === 'rainbow' && !c.color) continue;
      const e: Effect = { id: newId('e'), name: `${g.name} ${name}`, kind, group: g.id, params: { ...params } };
      show.effects.push(e);
    }
  });
}

// The lasers' own button (R35-1): a list "Laser" with one cue that puts each laser on its Sound active
// (else its Auto), never in a look. On Live it's a button under Effect machines: a tap turns it on,
// a tap off, and it only shines while the machines are armed. A laser whose channels name neither
// gets nothing here (its own programming, by hand). Undefined: no laser to run.
const SOUND = /\b(sound|music)\b/i, AUTO = /\bauto\b/i;
export function laserList(show: Show, newId: (prefix: string) => string): CueList | undefined {
  const types = typeMap(show), values: Record<string, Values> = {};
  for (const f of show.fixtures) {
    const m = modeOf(types.get(f.typeId), f.mode);
    if (!m?.laser) continue;
    for (const re of [SOUND, AUTO]) {
      const i = m.channels.findIndex((c) => isProgramChannel(c) && c.ranges?.some((r) => re.test(r.label)));
      if (i < 0) continue;
      const c = m.channels[i], rs = c.ranges ?? [], k = rs.findIndex((r) => re.test(r.label));
      // (a program channel by its slot, as a look stores it; one set by number by its range's middle)
      values[f.id] = c.attr === 'effectMacro' || c.attr === 'colorMacro' ? { [c.attr]: rs.length > 1 ? k / (rs.length - 1) : 0 } : { raw: { [i]: Math.round((rs[k].from + rs[k].to) / 2) } };
      break;
    }
  }
  if (!Object.keys(values).length) return undefined;
  return { id: newId('l'), name: 'Laser', end: 'stop', releaseTime: 0, cues: [{ id: newId('c'), name: 'Laser on', values, fade: 0, advance: { mode: 'manual' } }] };
}
