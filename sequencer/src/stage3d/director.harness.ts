// Shared by the camera crews' tests (director*.test.ts): the rooms and modes, a four minute song
// that goes quiet, loud and drops, a run of the director over it, and "every mode in every room"
// for a few rooms. The matrix is split over several files by room so they run side by side (it
// was one file of about 70 s that set the whole suite's wall time); MATRIX_ROOMS says which file
// has which rooms, and director.test.ts checks that every room is in one of them.
import { describe, expect, it } from 'vitest';
import { blocked, castOf, CAM_MODES, CROWDS, direct, newMemory, partAt, spaceOf, type CamMode, type Cast, type Music, type Part, type Shot } from './director';
import { DECK, ROOMS, type Room, type RoomId, type V3 } from './geometry';

export const IDS = Object.keys(ROOMS) as Exclude<RoomId, 'custom'>[];
export const MODES = CAM_MODES.map((m) => m.id).filter((m) => m !== 'tour') as Exclude<CamMode, 'tour'>[];
export const FPS = 30, BPM = 126;
// how fast the real thing goes: m/s and degrees a second (Broadcast and Band cam within a shot)
export const LIMIT: Record<Exclude<CamMode, 'tour'>, { v: number; w: number }> = {
  broadcast: { v: 1.0, w: 15 }, crane: { v: 2.5, w: 30 }, steadicam: { v: 1.5, w: 45 }, drone: { v: 12, w: 45 }, bandcam: { v: 0.2, w: 10 },
};
// a song of four minutes: quiet, building, loud with a drop, a break, and again (the lights' energy)
export function energyAt(t: number) {
  const ph = (t % 120) / 120;
  return ph < 0.2 ? 0.12 : ph < 0.4 ? 0.4 + 0.3 * ((ph - 0.2) / 0.2) : ph < 0.65 ? 0.92 : ph < 0.8 ? 0.2 : 0.55;
}
export const PARTS: Part[] = [{ name: 'Intro', at: 0, energy: 0.3 }, { name: 'Verse', at: 30.48, energy: 0.6 }, { name: 'Build', at: 53.33, energy: 0.7 }, { name: 'Drop', at: 68.57, energy: 0.95 },
  { name: 'Break', at: 99.05, energy: 0.35 }, { name: 'Chorus', at: 129.52, energy: 0.9 }, { name: 'Verse 2', at: 160, energy: 0.6 }, { name: 'Drop 2', at: 190.48, energy: 1 }, { name: 'Outro', at: 220.95, energy: 0.3 }];
export interface Frame { t: number; beat: number; s: Shot }
export function run(mode: CamMode, id: RoomId, o: { secs?: number; parts?: boolean; cast?: Cast; t0?: number; energy?: (t: number) => number } = {}) {
  const r = ROOMS[id as Exclude<RoomId, 'custom'>], cast = o.cast ?? castOf(id), mem = newMemory(), out: Frame[] = [], t0 = o.t0 ?? 500;
  for (let i = 0; i < (o.secs ?? 240) * FPS; i++) {
    const t = t0 + i / FPS, song = i / FPS, beat = (song * BPM) / 60;
    const m: Music = { t, beat, energy: (o.energy ?? energyAt)(song), part: o.parts ? partAt(PARTS, song) : null };
    out.push({ t, beat, s: direct(mode, r, m, cast, mem) });
  }
  return { out, mem, r, cast };
}
export const sub = (a: V3, b: V3) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const len = (a: V3) => Math.hypot(a.x, a.y, a.z);
export const dirOf = (s: Shot) => { const d = sub(s.at, s.pos), l = len(d) || 1; return { x: d.x / l, y: d.y / l, z: d.z / l }; };
// a point's distance from a piece of truss
export function segDist(p: V3, a: number[], b: number[]) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
  const k = Math.max(0, Math.min(1, ((p.x - a[0]) * ab[0] + (p.y - a[1]) * ab[1] + (p.z - a[2]) * ab[2]) / l2));
  return Math.hypot(p.x - a[0] - ab[0] * k, p.y - a[1] - ab[1] * k, p.z - a[2] - ab[2] * k);
}
// where the act is (the band's area, the DJ, the test truss and its machines) and where the crowd is
export function onAction(r: Room, p: V3) {
  const b = r.band, crowd = CROWDS[r.id];
  // (the front of the stage and the pit in front of it count: the front rows are there)
  const act = Math.abs(p.x) <= b.x + 1.5 && p.z >= b.z0 - 1.5 && p.z <= b.z1 + 3 && p.y >= 0 && p.y <= 6;
  const people = !!crowd && p.z >= crowd.z0 - 1 && p.z <= crowd.z1 + 1 && Math.abs(p.x) <= crowd.half(p.z) + 1 && p.y <= 4;
  return act || people;
}

// the rooms of each matrix file (director.rooms-<first>-<second>.test.ts), about as long as each other
export const MATRIX_ROOMS: Exclude<RoomId, 'custom'>[][] = [['club', 'bar'], ['party', 'church'], ['theatre', 'pub'], ['truss', 'cinema'], ['ballroom', 'hall']];

export function matrix(ids: Exclude<RoomId, 'custom'>[]) {
  describe('every mode in every room', () => {
    for (const id of ids) for (const mode of MODES) for (const parts of [false, true]) {
      it(`${mode} in the ${id}${parts ? ' (the timeline playing)' : ''}: inside, clear of everything, on the action, real speeds`, () => {
        const { out, mem, r } = run(mode, id, { parts });
        const sp = spaceOf(r, castOf(id)), w = r.walls;
        let vmax = 0, wmax = 0;
        out.forEach(({ s }, i) => {
          const where = `${s.cam} at ${i / FPS}s (${s.pos.x.toFixed(2)}, ${s.pos.y.toFixed(2)}, ${s.pos.z.toFixed(2)})`;
          expect([s.pos.x, s.pos.y, s.pos.z, s.at.x, s.at.y, s.at.z, s.fov, s.roll].every(Number.isFinite), where).toBe(true);
          expect(blocked(sp, s.pos), where).toBe('');
          // (and from the room's own numbers: inside the walls, under the ceiling, over the floor and the deck, off the truss)
          expect(Math.abs(s.pos.x) < w.x - 0.3 && s.pos.z > w.z0 + 0.3 && s.pos.z < w.z1 - 0.3 && s.pos.y < r.ceiling - 0.5 && s.pos.y > 1, where).toBe(true);
          if (Math.abs(s.pos.x) <= r.deck.x && s.pos.z >= r.deck.z0 && s.pos.z <= r.deck.z1) expect(s.pos.y, where).toBeGreaterThan(DECK + 0.5);
          for (const [a, b] of r.frame ?? []) expect(segDist(s.pos, a, b), where).toBeGreaterThan(0.4);
          // looking at the stage or the crowd, from a little way off, through a real lens
          expect(onAction(r, s.at), `${where} looks at (${s.at.x.toFixed(1)}, ${s.at.y.toFixed(1)}, ${s.at.z.toFixed(1)})`).toBe(true);
          expect(len(sub(s.at, s.pos)), where).toBeGreaterThan(0.6);
          expect(s.fov).toBeGreaterThanOrEqual(10); expect(s.fov).toBeLessThanOrEqual(55);
          expect(Math.abs(s.roll)).toBeLessThanOrEqual(8);
          if (i && !s.cut) {
            const p = out[i - 1].s, v = len(sub(s.pos, p.pos)) * FPS, d1 = dirOf(p), d2 = dirOf(s);
            const wv = (Math.acos(Math.min(1, d1.x * d2.x + d1.y * d2.y + d1.z * d2.z)) * 180) / Math.PI * FPS;
            vmax = Math.max(vmax, v); wmax = Math.max(wmax, wv);
          }
        });
        expect(vmax, 'm/s').toBeLessThan(LIMIT[mode].v);
        expect(wmax, '°/s').toBeLessThan(LIMIT[mode].w);
        // (the last resort never had to move it: every crew's places are clear by themselves)
        expect(mem.nudged).toBe(0);
      });
    }
  });
}
