// What a venue keeps beyond the patch (R27-5, R27-1): how each light hangs there, the room and its
// marks, and its own focus (the position presets as they were set up there). Saved with the venue,
// put back when it's picked; a venue saved before (no `h`, `room`, `focus`) leaves those as they are.
import type { Fixture, Hang, Preset, Show, Venue, VenueRoom } from './types';

const copy = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

// how a light hangs: its place (plan and 3D), turn, inversion and swap, offsets, and its line-up
export const HANG_KEYS = ['x', 'y', 'p3', 'rot', 'invertPan', 'invertTilt', 'swapPanTilt', 'panReversed', 'tiltReversed', 'panOffset', 'tiltOffset', 'lined'] as const;

export function hangOf(f: Fixture): Hang {
  const h: Record<string, unknown> = {};
  for (const k of HANG_KEYS) {
    const v = f[k];
    // (a flag that's off, an offset of 0: the same as not set)
    if (v === undefined || v === false || ((k === 'panOffset' || k === 'tiltOffset') && v === 0)) continue;
    h[k] = copy(v);
  }
  return h as Hang;
}
export function putHang(f: Fixture, h: Hang) {
  const r = f as unknown as Record<string, unknown>;
  for (const k of HANG_KEYS) {
    if (h[k] !== undefined) r[k] = copy(h[k]);
    else if (k !== 'x' && k !== 'y') delete r[k];
  }
}
export const sameHang = (a: Hang, b: Hang) => JSON.stringify(hangOf(a as Fixture)) === JSON.stringify(hangOf(b as Fixture));

// the room: the 3D stage's settings without the camera views (those stay the show's), and the marks
export function roomOf(s: Show): VenueRoom | undefined {
  const st = s.settings.stage3d ? (copy(s.settings.stage3d) as Record<string, unknown>) : undefined;
  if (st) { delete st.views; for (const k of Object.keys(st)) if (st[k] === undefined) delete st[k]; }
  const room: VenueRoom = {};
  if (st && Object.keys(st).length) room.stage3d = st as VenueRoom['stage3d'];
  if (s.settings.marks?.length) room.marks = copy(s.settings.marks);
  return Object.keys(room).length ? room : undefined;
}
export function putRoom(s: Show, room: VenueRoom) {
  const views = s.settings.stage3d?.views;
  const st = { ...(copy(room.stage3d) ?? {}), ...(views ? { views } : {}) };
  if (Object.keys(st).length) s.settings.stage3d = st; else delete s.settings.stage3d;
  if (room.marks?.length) s.settings.marks = copy(room.marks); else delete s.settings.marks;
}

// the focus: every position preset's values and its own values per light
export const focusEntry = (p: Preset): NonNullable<Venue['focus']>[string] => ({ values: copy(p.values), ...(p.perFixture && Object.keys(p.perFixture).length ? { perFixture: copy(p.perFixture) } : {}) });
export function focusOf(s: Show): Venue['focus'] | undefined {
  const out: NonNullable<Venue['focus']> = {};
  for (const p of s.presets) if (p.kind === 'position') out[p.id] = focusEntry(p);
  return Object.keys(out).length ? out : undefined;
}
export function putFocus(p: Preset, k: NonNullable<Venue['focus']>[string]) {
  p.values = copy(k.values) ?? {};
  if (k.perFixture && Object.keys(k.perFixture).length) p.perFixture = copy(k.perFixture); else delete p.perFixture;
}
