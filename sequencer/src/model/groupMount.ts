// A whole group mounted in one go (the Mounting tab): put in a row, an arc, a circle or a column on a
// truss or on the floor, all pointed the same way, at one place, or fanned out.
import { aimRot, groundAt, toWorld, TRUSS_HANG, type Room, type Rot, type V3 } from '../stage3d/geometry';

export interface Placed { id: string; p: V3; rot: Rot }
export type GroupShape = 'row' | 'arc' | 'circle' | 'column';
// `on`: a truss of the room (its index, back to front), the stage or the floor under them, or a height (m)
export interface GroupPlace { shape: GroupShape; on: { truss: number } | 'ground' | { y: number }; x: number; z: number; width: number; order: 'now' | 'list' }
const r2 = (v: number) => Math.round(v * 100) / 100 + 0;

const inOrder = (ls: Placed[], order: 'now' | 'list') => (order === 'list' ? ls : ls.map((l, i) => ({ l, i })).sort((a, b) => a.l.p.x - b.l.p.x || a.i - b.i).map((x) => x.l));
// Where each goes. `width`: from the first to the last (a circle: across it; a column: from its foot to its top).
export function placeGroup(ls: Placed[], g: GroupPlace, room: Room): Map<string, V3> {
  const out = new Map<string, V3>(), n = ls.length, s = inOrder(ls, g.order);
  const truss = typeof g.on === 'object' && 'truss' in g.on ? room.truss[Math.min(room.truss.length - 1, g.on.truss)] : undefined;
  s.forEach((l, i) => {
    const u = n > 1 ? i / (n - 1) - 0.5 : 0, a = (2 * Math.PI * i) / n;
    const x = g.shape === 'column' ? g.x : g.shape === 'circle' ? g.x + Math.sin(a) * g.width / 2 : g.shape === 'arc' ? g.x + Math.sin(u * Math.PI * 0.8) / Math.sin(0.4 * Math.PI) * g.width / 2 : g.x + u * g.width;
    // (an arc's ends come towards the audience; on a truss a row or a column stays on it)
    const z0 = truss && (g.shape === 'row' || g.shape === 'column') ? truss.z : g.z;
    const z = g.shape === 'circle' ? z0 - Math.cos(a) * g.width / 2 : g.shape === 'arc' ? z0 + (1 - Math.cos(u * Math.PI * 0.8)) * g.width * 0.35 : z0;
    const base = truss ? truss.y - TRUSS_HANG : g.on === 'ground' ? groundAt(x, z, room) : (g.on as { y: number }).y;
    const y = g.shape === 'column' ? (truss ? base - i * (g.width / Math.max(1, n - 1)) : base + i * (g.width / Math.max(1, n - 1))) : base;
    out.set(l.id, { x: r2(x), y: r2(Math.max(0, y)), z: r2(z) });
  });
  return out;
}
// where they are now, as a place to start from
export function placeNow(ls: Placed[], room: Room): GroupPlace {
  const xs = ls.map((l) => l.p.x), a = Math.min(...xs), b = Math.max(...xs), ys = ls.map((l) => l.p.y), zs = ls.map((l) => l.p.z), avg = (v: number[]) => v.reduce((s, x) => s + x, 0) / Math.max(1, v.length);
  const y = avg(ys), z = avg(zs), t = room.truss.findIndex((q) => Math.abs(q.z - z) < 0.3 && Math.abs(q.y - TRUSS_HANG - y) < 0.3);
  const onGround = ls.every((l) => Math.abs(l.p.y - groundAt(l.p.x, l.p.z, room)) < 0.1);
  return { shape: 'row', on: t >= 0 ? { truss: t } : onGround ? 'ground' : { y: r2(y) }, x: r2((a + b) / 2), z: r2(z), width: r2(Math.max(0.5, b - a)), order: 'now' };
}

const r1 = (v: number) => Math.round(v * 10) / 10 + 0;
const round = (r: Rot): Rot => ({ yaw: r1(r.yaw), pitch: r1(r.pitch), roll: r1(r.roll) });
// Fixed lights, all at one place: each turned so its own beam goes there
export const pointAll = (ls: Placed[], at: V3): Map<string, Rot> => new Map(ls.map((l) => [l.id, round(aimRot(l.p, at))]));
// Heads (and bars): each turned about the vertical so its front faces the place; how it hangs stays
export function faceAll(ls: Placed[], at: V3): Map<string, Rot> {
  return new Map(ls.map((l) => {
    const f = toWorld({ x: 0, y: 0, z: 1 }, l.rot), want = Math.atan2(at.x - l.p.x, at.z - l.p.z), now = Math.atan2(f.x, f.z);
    // (its front straight up or down, a head on its side: nothing to turn)
    if (Math.hypot(f.x, f.z) < 0.1) return [l.id, l.rot] as const;
    let yaw = l.rot.yaw + ((want - now) * 180) / Math.PI;
    while (yaw > 180) yaw -= 360; while (yaw < -180) yaw += 360;
    return [l.id, round({ ...l.rot, yaw })] as const;
  }));
}
// Fanned out: the one in the middle as it is, the outermost turned outwards by `deg` (negative:
// inwards), the ones between their share. `base`: the turn all of them start from.
export function fanAll(ls: Placed[], base: Rot, deg: number, fixed: boolean): Map<string, Rot> {
  const s = inOrder(ls, 'now'), n = s.length;
  return new Map(s.map((l, i) => {
    const a = n > 1 ? ((i / (n - 1)) * 2 - 1) * deg : 0;
    const d = toWorld({ x: 0, y: 1, z: 0 }, base), side = { x: 1 - d.x * d.x, y: -d.x * d.y, z: -d.x * d.z }, len = Math.hypot(side.x, side.y, side.z);
    if (!fixed || len < 0.1) {
      // (a head's front: seen from above, outwards is the same way round whether it hangs or stands)
      const f = toWorld({ x: 0, y: 0, z: 1 }, base);
      return [l.id, round({ ...base, yaw: base.yaw + (f.z >= 0 ? a : -a) })] as const;
    }
    const r = (a * Math.PI) / 180, c = Math.cos(r), k = Math.sin(r) / len;
    return [l.id, a === 0 ? round(base) : round(aimRot({ x: 0, y: 0, z: 0 }, { x: d.x * c + side.x * k, y: d.y * c + side.y * k, z: d.z * c + side.z * k }))] as const;
  }));
}
