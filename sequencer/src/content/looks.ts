// Starter looks for any rig: a cue list of moods made from what the fixtures can do (colour, white,
// position, plain dimmers), laid out across the stage the way a designer would start: a warm wash,
// a cool one, gradients left to right, two-colour splits, a party look with a rainbow running.
// Colours come from the show's colour presets when they're there, so the looks follow the presets.
import { caps as capsOf, kindOf, modeOf, typeMap } from '../model/library';
import { aimHead, opticsOf } from '../model/fixtureSetup';
import { defaultPlace, groundAt, roomFor } from '../stage3d/geometry';
import type { Color, Cue, CueList, Effect, Fixture, Show, Values } from '../model/types';

export interface RigCaps { color: boolean; position: boolean; cct: boolean; light: boolean; aim?: Aim }
// pan and tilt that point a head at the stage, or out over the crowd, from where it hangs or stands
export interface Aim { stage?: { pan: number; tilt: number }; crowd?: { pan: number; tilt: number } }

const lerp = (a: Color, b: Color, t: number): Color => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t });
const C = {
  warm: { r: 1, g: 0.72, b: 0.42 }, cool: { r: 0.8, g: 0.9, b: 1 }, red: { r: 1, g: 0, b: 0 }, orange: { r: 1, g: 0.45, b: 0 },
  magenta: { r: 1, g: 0, b: 0.75 }, purple: { r: 0.55, g: 0, b: 1 }, deepBlue: { r: 0.05, g: 0, b: 0.6 }, blue: { r: 0, g: 0.15, b: 1 },
  cyan: { r: 0, g: 0.9, b: 1 }, green: { r: 0, g: 1, b: 0.1 }, amber: { r: 1, g: 0.65, b: 0.1 },
} satisfies Record<string, Color>;

// `heads` (R45-6): what moving heads do in it: fanned out or crossed over the stage (a share of a turn
// either side, by where they hang), and an effect that moves them on the beat. Without heads in the rig
// none of it is made.
interface Look { name: string; mood: (f: Fixture, u: number, k: number) => { color?: Color; intensity: number; preset?: string }; fx?: string; tilt?: number; crowd?: boolean;
  heads?: { fan?: number; move?: keyof typeof HEAD_FX } }
// the moves the starter looks share (one effect each, made once): slow drifts, a sweep, a circle
const HEAD_FX = {
  drift: { kind: 'circle', name: 'Heads drift', params: { size: 0.12, speed: 16 } },
  sweep: { kind: 'pan', name: 'Heads sweep', params: { size: 0.3, speed: 8 } },
  circle: { kind: 'circle', name: 'Heads circle', params: { size: 0.25, speed: 4 } },
} satisfies Record<string, { kind: string; name: string; params: Record<string, unknown> }>;

// u: where the light is across the stage (0 left .. 1 right), k: its index among the coloured ones
// of its type (counted over all of them, four PARs and two heads mixed came out red, red, blue, red).
const LOOKS: Look[] = [
  { name: 'Warm wash', mood: () => ({ color: C.warm, intensity: 0.85, preset: 'Warm white' }) },
  { name: 'Cool wash', mood: () => ({ color: C.cool, intensity: 0.75, preset: 'Cool white' }) },
  { name: 'Sunset', mood: (_, u) => ({ color: lerp(C.orange, C.magenta, u), intensity: 0.9 }), heads: { fan: 0.08, move: 'sweep' } },
  { name: 'Ocean', mood: (_, u) => ({ color: lerp(C.deepBlue, C.cyan, u), intensity: 0.8 }), heads: { move: 'drift' } },
  { name: 'Red and blue', mood: (_, __, k) => ({ color: k % 2 ? C.blue : C.red, intensity: 1, preset: k % 2 ? 'Blue' : 'Red' }), heads: { fan: -0.1 } },
  { name: 'Purple haze', mood: (_, u) => ({ color: lerp(C.purple, C.deepBlue, Math.abs(u - 0.5) * 2), intensity: 0.7 }), crowd: true, heads: { move: 'drift' } },
  { name: 'Forest', mood: (_, __, k) => ({ color: k % 3 === 1 ? C.amber : C.green, intensity: 0.75 }) },
  // (two with room in them: every other light, and a low one; all the others light every lamp, so a
  // verse looked as full as its chorus)
  { name: 'Every other', mood: (_, __, k) => (k % 2 ? { intensity: 0, color: C.amber } : { color: C.amber, intensity: 0.8 }) },
  { name: 'Low blue', mood: () => ({ color: C.blue, intensity: 0.25 }) },
  // (a colour of its own under the rainbow: with the effect stopped it kept the last look's)
  { name: 'Party', mood: (_, __, k) => ({ color: k % 2 ? C.cyan : C.magenta, intensity: 1 }), fx: 'rainbow', tilt: 0.75, crowd: true, heads: { fan: 0.12, move: 'circle' } },
];

// Where each head has to point for that, in the show's room (one that can't reach it: left out, the
// look takes the usual middle)
export function aimsOf(show: Show): (id: string) => Aim | undefined {
  const room = roomFor(show.settings.stage3d), types = typeMap(show), byId = new Map(show.fixtures.map((f) => [f.id, f]));
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  return (id) => {
    const f = byId.get(id), t = f && types.get(f.typeId), m = f && modeOf(t, f.mode);
    if (!f || !m || !capsOf(m).position) return undefined;
    const def = defaultPlace(f, kindOf(m), room), p = f.p3 ?? def.p, rot = f.rot ?? def.rot, o = opticsOf(f, t), now = { pan: 0.5, tilt: 0.5 };
    const at = (x: number, y: number, z: number) => { const a = aimHead(f, p, rot, o, { x, y, z }, now); return a && { pan: r3(a.pan), tilt: r3(a.tilt) }; };
    const z = room.zc, hung = p.y > groundAt(p.x, p.z, room) + 1.5;
    // (from above onto the floor of the stage; from the floor up through the air over it)
    return { stage: at(p.x * 0.5, groundAt(0, z, room) + (hung ? 0.1 : 3), z), crowd: at(p.x * 1.3, (hung ? 1.5 : 4), z + room.D / 2 + 6) };
  };
}

// Where a head points in a look: by the show's Stage / Audience position preset when that preset has
// this head on exactly that spot (so the look plays the same, and refocusing the preset at the next
// venue moves every look with it, R27-1), else the numbers.
export function aimValues(show: Show, id: string, aim: { pan: number; tilt: number } | undefined, crowd: boolean, fallback: { pan: number; tilt: number }): Values {
  if (!aim) return { ...fallback };
  const pid = crowd ? 'pp-audience' : 'pp-stage', own = show.presets.find((p) => p.id === pid && p.kind === 'position')?.perFixture?.[id];
  return own && own.pan === aim.pan && own.tilt === aim.tilt ? { pan: { preset: pid }, tilt: { preset: pid } } : { ...aim };
}

// Fixtures with `caps`, presets by name; returns the list and the effects it needs.
export function starterLooks(show: Show, caps: (id: string) => RigCaps, newId: (prefix: string) => string, name = 'Starter looks'): { list: CueList; effects: Effect[] } {
  const fx = [...show.fixtures].filter((f) => caps(f.id).light).sort((a, b) => a.x - b.x);
  const colored = fx.filter((f) => caps(f.id).color);
  const nth = new Map<string, number>(), perType = new Map<string, number>();
  for (const f of colored) { const n = perType.get(f.typeId) ?? 0; nth.set(f.id, n); perType.set(f.typeId, n + 1); }
  const byName = new Map(show.presets.filter((p) => p.kind === 'color').map((p) => [p.name.toLowerCase(), p.id]));
  const xs = fx.map((f) => f.x), x0 = Math.min(...xs), x1 = Math.max(...xs);
  const list: CueList = { id: newId('l'), name, cues: [], end: 'stop' };
  const effects: Effect[] = [];
  // the heads, left to right (a fan goes out from the middle by where each hangs), and their moves
  // (by where they hang, left to right; two on the same spot by their order in the patch)
  const heads = fx.filter((f) => caps(f.id).position);
  const rank = new Map([...heads].map((f, i) => ({ f, i })).sort((a, b) => a.f.x - b.f.x || a.i - b.i).map(({ f }, k) => [f.id, heads.length > 1 ? k / (heads.length - 1) - 0.5 : 0]));
  const moves = new Map<string, string>();
  const moveFor = (k: keyof typeof HEAD_FX): string => {
    let id = moves.get(k);
    if (!id) { const d = HEAD_FX[k]; id = newId('e'); effects.push({ id, name: d.name, kind: d.kind, fixtures: heads.map((f) => f.id), params: { ...d.params } }); moves.set(k, id); }
    return id;
  };
  const r3 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000;
  LOOKS.forEach((look, li) => {
    if (!colored.length && li > 1) return;                 // dimmers only: a warm and a cool level is all there is
    const values: Record<string, Values> = {};
    for (const f of fx) {
      const u = x1 > x0 ? (f.x - x0) / (x1 - x0) : 0.5;
      const m = look.mood(f, u, nth.get(f.id) ?? 0);
      const v: Values = { intensity: m.intensity };
      const c = caps(f.id);
      if (c.color && m.color) {
        const pid = m.preset && byName.get(m.preset.toLowerCase());
        v.color = pid ? { preset: pid } : m.color;
      }
      if (c.cct && !c.color && m.color) v.cct = look.name.startsWith('Cool') ? 0.8 : 0.25;
      if (c.position) {
        Object.assign(v, aimValues(show, f.id, look.crowd ? c.aim?.crowd : c.aim?.stage, !!look.crowd, { pan: 0.5, tilt: look.tilt ?? 0.62 }));
        // (fanned out or crossed: each head a little to its side of where it aims, by where it hangs;
        // the pan only, the tilt stays on the venue's Stage or Audience)
        const fan = look.heads?.fan, at = rank.get(f.id) ?? 0;
        if (fan && heads.length > 1) {
          const base = typeof v.pan === 'number' ? v.pan : c.aim?.[look.crowd ? 'crowd' : 'stage']?.pan ?? 0.5;
          v.pan = r3(base + fan * at * 2);
        }
      }
      values[f.id] = v;
    }
    const cue: Cue = { id: newId('c'), name: look.name, values, fade: 2, advance: { mode: 'manual' } };
    const ids: string[] = [];
    if (look.fx && colored.length) {
      const e: Effect = { id: newId('e'), name: `${look.name}: rainbow`, kind: look.fx, fixtures: colored.map((f) => f.id), params: {} };
      effects.push(e);
      ids.push(e.id);
    }
    if (look.heads?.move && heads.length) ids.push(moveFor(look.heads.move));
    if (ids.length) cue.effects = ids;
    list.cues.push(cue);
  });
  return { list, effects };
}

// ---- a DJ's looks (These are my lights, for a DJ): what Auto GO goes through by the music's energy.
// Calm ones for a breakdown (low, slow drifts, long fades), medium ones for the groove (two colours,
// heads sweeping, a chase), big ones for the drop (everything up, the heads out over the crowd, fast).
// Every look moves something; fades in beats, so a 1-bar Auto GO's fade lands at any tempo.
interface DjLook { name: string; energy: 'calm' | 'medium' | 'big'; beats: number; mood: Look['mood']; crowd?: boolean;
  fx: { on: 'heads' | 'pars' | 'bars' | 'colored'; kind: string }[] }
const DJ_LOOKS: DjLook[] = [
  { name: 'Deep blue', energy: 'calm', beats: 8, mood: (_, u) => ({ color: lerp(C.deepBlue, C.purple, u), intensity: 0.45 }), fx: [{ on: 'heads', kind: 'drift' }] },
  { name: 'Warm glow', energy: 'calm', beats: 8, mood: () => ({ color: C.amber, intensity: 0.4 }), fx: [{ on: 'heads', kind: 'pan' }] },
  { name: 'Ocean', energy: 'calm', beats: 8, mood: (_, u) => ({ color: lerp(C.deepBlue, C.cyan, u), intensity: 0.55 }), fx: [{ on: 'heads', kind: 'drift' }, { on: 'bars', kind: 'wave' }] },
  { name: 'Magenta and cyan', energy: 'medium', beats: 2, mood: (_, __, k) => ({ color: k % 2 ? C.cyan : C.magenta, intensity: 0.85 }), fx: [{ on: 'heads', kind: 'pan' }] },
  { name: 'Sunset chase', energy: 'medium', beats: 2, mood: (_, u) => ({ color: lerp(C.orange, C.magenta, u), intensity: 0.9 }), fx: [{ on: 'pars', kind: 'chase' }, { on: 'heads', kind: 'circle' }] },
  { name: 'Green and amber', energy: 'medium', beats: 2, mood: (_, __, k) => ({ color: k % 3 === 1 ? C.amber : C.green, intensity: 0.85 }), fx: [{ on: 'bars', kind: 'wave' }, { on: 'heads', kind: 'circle' }] },
  { name: 'Red and blue', energy: 'medium', beats: 2, mood: (_, __, k) => ({ color: k % 2 ? C.blue : C.red, intensity: 1, preset: k % 2 ? 'Blue' : 'Red' }), fx: [{ on: 'heads', kind: 'pan' }, { on: 'pars', kind: 'chase' }] },
  { name: 'Party', energy: 'big', beats: 1, crowd: true, mood: (_, __, k) => ({ color: k % 2 ? C.cyan : C.magenta, intensity: 1 }), fx: [{ on: 'colored', kind: 'rainbow' }, { on: 'heads', kind: 'ballyhoo' }] },
  { name: 'Red storm', energy: 'big', beats: 0, crowd: true, mood: () => ({ color: C.red, intensity: 1, preset: 'Red' }), fx: [{ on: 'pars', kind: 'chase' }, { on: 'bars', kind: 'wave' }, { on: 'heads', kind: 'ballyhoo' }] },
  { name: 'Purple rain', energy: 'big', beats: 1, crowd: true, mood: (_, __, k) => ({ color: k % 2 ? C.cool : C.purple, intensity: 1 }), fx: [{ on: 'colored', kind: 'colorChase' }, { on: 'heads', kind: 'circle' }] },
];
// the effects the looks share (one each, so the Live page gets a handful of buttons, not one per look):
// the rig's own (content/myRig.ts: Head circle, Head sweep, PAR chase, Bar wave...) where there is
// one, else made here
const DJ_FX: Record<string, { kind: string; name: string; params: Record<string, unknown> }> = {
  drift: { kind: 'circle', name: 'Heads drift', params: { size: 0.15, speed: 16 } },
  pan: { kind: 'pan', name: 'Heads sweep', params: { size: 0.3, speed: 8 } },
  circle: { kind: 'circle', name: 'Heads circle', params: { size: 0.25, speed: 4 } },
  ballyhoo: { kind: 'ballyhoo', name: 'Heads ballyhoo', params: { size: 0.4, speed: 8 } },
  chase: { kind: 'chase', name: 'Chase', params: { speed: 1, low: 0.15 } },
  wave: { kind: 'wave', name: 'Wave', params: { low: 0.2, speed: 4 } },
  rainbow: { kind: 'rainbow', name: 'Rainbow', params: { speed: 8 } },
  colorChase: { kind: 'colorChase', name: 'Colour chase', params: { speed: 2 } },
};

/** `bpm`: the show's tempo (a fade in beats keeps its seconds at it too, for what reads only seconds) */
export function djLooks(show: Show, caps: (id: string) => RigCaps & { cells?: boolean }, newId: (prefix: string) => string, name = 'Looks', bpm = show.settings.bpm): { list: CueList; effects: Effect[] } {
  const fx = [...show.fixtures].filter((f) => caps(f.id).light).sort((a, b) => a.x - b.x);
  const colored = fx.filter((f) => caps(f.id).color);
  if (!colored.length) return starterLooks(show, caps, newId, name);       // (dimmers only: a warm and a cool level)
  const on = {
    heads: fx.filter((f) => caps(f.id).position), bars: fx.filter((f) => caps(f.id).cells),
    pars: colored.filter((f) => !caps(f.id).position && !caps(f.id).cells), colored,
  };
  const nth = new Map<string, number>(), perType = new Map<string, number>();
  for (const f of colored) { const n = perType.get(f.typeId) ?? 0; nth.set(f.id, n); perType.set(f.typeId, n + 1); }
  const byName = new Map(show.presets.filter((p) => p.kind === 'color').map((p) => [p.name.toLowerCase(), p.id]));
  const xs = fx.map((f) => f.x), x0 = Math.min(...xs), x1 = Math.max(...xs);
  const list: CueList = { id: newId('l'), name, cues: [], end: 'stop' };
  const effects: Effect[] = [], made = new Map<string, string>();
  const groupOf = (e: Effect) => (e.group ? show.groups.find((g) => g.id === e.group)?.fixtures ?? [] : e.fixtures ?? []);
  // an effect on these lights: the rig's own of that kind on exactly them, or one made once
  const effectFor = (role: keyof typeof on, key: string): string | undefined => {
    const ids = on[role], def = DJ_FX[key];
    if (!ids.length || !def) return undefined;
    const want = new Set(ids.map((f) => f.id)), k = `${role}:${key}`;
    if (made.has(k)) return made.get(k);
    const same = key !== 'drift' && show.effects.find((e) => e.kind === def.kind && groupOf(e).length === want.size && groupOf(e).every((id) => want.has(id)));
    const id = same ? same.id : newId('e');
    if (!same) effects.push({ id, name: role === 'heads' || role === 'colored' ? def.name : `${def.name} (${role === 'pars' ? 'PARs' : 'bars'})`, kind: def.kind, fixtures: ids.map((f) => f.id), params: { ...def.params } });
    made.set(k, id);
    return id;
  };
  for (const look of DJ_LOOKS) {
    const values: Record<string, Values> = {};
    for (const f of fx) {
      const u = x1 > x0 ? (f.x - x0) / (x1 - x0) : 0.5, m = look.mood(f, u, nth.get(f.id) ?? 0), c = caps(f.id);
      const v: Values = { intensity: m.intensity };
      if (c.color && m.color) { const pid = m.preset && byName.get(m.preset.toLowerCase()); v.color = pid ? { preset: pid } : m.color; }
      if (c.cct && !c.color && m.color) v.cct = look.energy === 'calm' ? 0.25 : 0.6;
      if (c.position) Object.assign(v, aimValues(show, f.id, look.crowd ? c.aim?.crowd : c.aim?.stage, !!look.crowd, { pan: 0.5, tilt: look.crowd ? 0.75 : 0.62 }));
      values[f.id] = v;
    }
    const ids = look.fx.map((x) => effectFor(x.on, x.kind)).filter((x): x is string => !!x);
    list.cues.push({ id: newId('c'), name: look.name, values, fade: Math.round(look.beats * 60 / bpm * 100) / 100, fadeBeats: look.beats, advance: { mode: 'manual' }, energy: look.energy, ...(ids.length ? { effects: [...new Set(ids)] } : {}) });
  }
  return { list, effects };
}
