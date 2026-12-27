// Starter shows. Each one is a typical rig with fixtures where they'd hang, groups, and cues that
// already look right, so the first light is one click away. Every fixture is a generic type, so the
// template works with whatever cheap PAR you own; patch addresses can be changed later. They're
// generous on purpose (movers, pixel bars, strobes, blinders, haze and the effect machines): it's
// quicker to delete what you don't have than to build what you'd like to try.
// The first lights, groups, effects and cues of each are the small rig these started as (the
// tests lean on those), everything else comes after them.
import { emptyShow } from '../model/format';
import { quietRoom } from './quiet';
import { GENERIC, modeOf } from '../model/library';
import { slotsOf } from '../engine/render';
import type { ChannelAttr, Color, Cue, CueList, Effect, Fixture, Group, Show, Values } from '../model/types';
import { D, DECK, aimRot, defaultPlace, planToWorld } from '../stage3d/geometry';
import { BAR, CINEMA, THEATRE } from '../stage3d/sceneSizes';
import { addStandardPresets } from './presets';
import { positionsToPresets } from '../model/positionPresets';
import { placeIn } from './scenePlaces';
import { onlyChanges } from '../model/tracking';

export const C = {
  red: { r: 1, g: 0, b: 0 }, orange: { r: 1, g: 0.45, b: 0 }, amber: { r: 1, g: 0.65, b: 0.1 }, yellow: { r: 1, g: 0.9, b: 0 },
  green: { r: 0, g: 1, b: 0.1 }, cyan: { r: 0, g: 0.9, b: 1 }, blue: { r: 0, g: 0.15, b: 1 }, deepBlue: { r: 0.05, g: 0, b: 0.6 },
  purple: { r: 0.55, g: 0, b: 1 }, magenta: { r: 1, g: 0, b: 0.75 }, pink: { r: 1, g: 0.3, b: 0.6 },
  warm: { r: 1, g: 0.72, b: 0.42 }, white: { r: 1, g: 1, b: 1 }, cool: { r: 0.8, g: 0.9, b: 1 },
  lavender: { r: 0.6, g: 0.45, b: 1 }, teal: { r: 0, g: 0.75, b: 0.6 }, gold: { r: 1, g: 0.78, b: 0.3 }, ice: { r: 0.55, g: 0.85, b: 1 },
} satisfies Record<string, Color>;

// The gobo wheel of the generic spot (library.ts, gen-spotgobo): a cue stores the slot as a fraction.
// The templates' stage machinery (curtains, fly bars) on a universe of its own that no box plays
// until someone gives it one: it moves on the 3D stage with the show, a real motor gets nothing
export const MACHINERY_UNIVERSE = 15;
const GOBOS = ['Open', 'Dots', 'Star', 'Ring', 'Bars', 'Flower', 'Triangles', 'Spiral'] as const;
export const gobo = (name: (typeof GOBOS)[number]) => GOBOS.indexOf(name) / (GOBOS.length - 1);

// A generic type's slot or named range as the value a cue stores, by its name (a name it doesn't
// have is a mistake in the demo, said at once): a slot (a gobo, a colour) is its place on its wheel;
// a range is a point in it (`at`: 0 its start, 1 its end), as the channel sends it.
function channelOf(typeId: string, attr: ChannelAttr) {
  const c = modeOf(GENERIC.find((g) => g.id === typeId), '')?.channels.find((x) => x.attr === attr && !x.fine && x.cell === undefined);
  if (!c) throw new Error(`${typeId} has no ${attr} channel`);
  return c;
}
export function slotValue(typeId: string, attr: ChannelAttr, label: string): number {
  const slots = slotsOf(channelOf(typeId, attr)), i = slots.findIndex((r) => r.label === label);
  if (i < 0) throw new Error(`${typeId} ${attr}: no slot "${label}"`);
  return slots.length > 1 ? i / (slots.length - 1) : 0;
}
export function rangeValue(typeId: string, attr: ChannelAttr, label: string, at = 0.5): number {
  const r = channelOf(typeId, attr).ranges?.find((x) => x.label === label);
  if (!r) throw new Error(`${typeId} ${attr}: no range "${label}"`);
  return Math.round(r.from + (r.to - r.from) * Math.max(0, Math.min(1, at))) / 255;
}

// the slot names of a generic type's wheel, in order (the test truss walks through them)
export const slotNames = (typeId: string, attr: ChannelAttr) => slotsOf(channelOf(typeId, attr)).map((r) => r.label ?? '');

// How a gobo head is dressed in a look: its gobos (by the slot's name), turning (-1..1: CCW..CW, how
// fast), a prism (its range's name) turning too, the animation wheel (how far in), iris and frost.
// Every look dresses all its gobo heads (unset: open, no prism, still), so nothing carries over from
// the look before.
export interface Dress { gobo?: string; gobo2?: string; spin?: number; prism?: string; prismSpin?: number; anim?: number; iris?: number; frost?: number; shake?: number; scroll?: number }
const spinOf = (typeId: string, attr: ChannelAttr, spin?: number) =>
  !spin ? rangeValue(typeId, attr, 'Stop') : spin > 0 ? rangeValue(typeId, attr, 'Rotation CW fast..slow', 1 - Math.min(1, spin)) : rangeValue(typeId, attr, 'Rotation CCW slow..fast', Math.min(1, -spin));
// the Profile spot (gen-profile): two wheels, prisms, animation, iris, frost
export const profile = (d: Dress = {}): Values => ({
  gobo: slotValue('gen-profile', 'gobo', d.gobo ?? 'Open'), gobo2: slotValue('gen-profile', 'gobo2', d.gobo2 ?? 'Open'),
  goboRotation: spinOf('gen-profile', 'goboRotation', d.spin), prism: rangeValue('gen-profile', 'prism', d.prism ?? 'Open'),
  prismRotation: spinOf('gen-profile', 'prismRotation', d.prism ? d.prismSpin : 0),
  animation: d.anim ? rangeValue('gen-profile', 'animation', 'In (how far)', d.anim) : 0,
  animationRotation: spinOf('gen-profile', 'animationRotation', d.anim ? 0.5 : 0), iris: d.iris ?? 0, frost: d.frost ?? 0,
  goboShake: d.shake ?? 0, goboScroll: d.scroll ?? 0,
});
// the generic gobo spot (gen-spotgobo): one wheel turning either way, a plain prism that turns too
export const spotGobo = (d: Dress = {}): Values => ({
  gobo: slotValue('gen-spotgobo', 'gobo', d.gobo ?? 'Open'), goboRotation: spinOf('gen-spotgobo', 'goboRotation', d.spin), prism: d.prism ? 1 : 0,
  prismRotation: spinOf('gen-spotgobo', 'prismRotation', d.prism ? d.prismSpin : 0),
});
// a gobo turning on a head (-1..1: CCW .. CW, how fast), as its rotation channel's ranges send it
export const turn = (typeId: string, spin: number) => spinOf(typeId, 'goboRotation', spin);

// The effect machines, each as a one-shot cue list: a GO (a tap on the live page, a cue's action,
// the timeline) fires it for a few seconds and it ends by itself. Nothing in a template leaves a
// machine running.
export type Machine = 'confetti' | 'co2' | 'sparks' | 'flame' | 'bubbles';
const SHOTS: { attr: Machine; list: string; cue: string; secs: number; color: string; also?: Values }[] = [
  { attr: 'confetti', list: 'Confetti', cue: 'Shot', secs: 0.5, color: '#ff4fd8' },
  { attr: 'co2', list: 'CO2', cue: '1.5 s jet', secs: 1.5, color: '#bfe9ff' },
  { attr: 'sparks', list: 'Sparks', cue: '3 s of sparks', secs: 3, color: '#ffd23f' },
  { attr: 'flame', list: 'Flames', cue: 'A short shot', secs: 0.4, color: '#ff6a1a' },
  { attr: 'bubbles', list: 'Bubbles', cue: '20 s of bubbles', secs: 20, color: '#7fd8ff', also: { fan: 1 } },
];

export class Builder {
  s: Show;
  private next = new Map<number, number>();
  private n = 0;
  constructor(name: string) { this.s = emptyShow(name); }
  // `count` fixtures of a generic type in a row across the stage at height y. `from`: the number
  // the names start at (a second row of "Side 3", "Side 4").
  add(typeId: string, count: number, name: string, y: number, opts: { universe?: number; x0?: number; x1?: number; from?: number } = {}): string[] {
    const t = GENERIC.find((g) => g.id === typeId)!;
    const width = modeOf(t, '')!.channels.length;
    const u = opts.universe ?? 0, x0 = opts.x0 ?? 0.12, x1 = opts.x1 ?? 0.88, from = opts.from ?? 1;
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const address = this.next.get(u) ?? 1;
      this.next.set(u, address + width);
      const id = `f${++this.n}`;
      const f: Fixture = { id, name: count > 1 || from > 1 ? `${name} ${i + from}` : name, typeId, mode: t.modes[0].name, universe: u, address,
        x: count > 1 ? x0 + (x1 - x0) * i / (count - 1) : (x0 + x1) / 2, y };
      this.s.fixtures.push(f);
      ids.push(id);
    }
    return ids;
  }
  fx(ids: string[]) { return ids.map((id) => this.s.fixtures.find((f) => f.id === id)!); }
  // put lights on the plan by hand: at height y, at these x (a row shared by several kinds)
  at(ids: string[], y: number, xs: number[]) { this.fx(ids).forEach((f, i) => { f.y = y; f.x = xs[i]; }); return ids; }
  // where they really are in 3D (when hung or stood somewhere the plan can't say)
  place(ids: string[], fn: (f: Fixture, i: number, n: number) => void) { this.fx(ids).forEach((f, i, a) => fn(f, i, a.length)); }
  // standing on the deck at its front edge, tipped up and back towards the band (uplights)
  uplights(ids: string[]) { this.place(ids, (f) => { f.p3 = { x: planToWorld(f.x, f.y).x, y: DECK, z: D / 2 - 0.25 }; f.rot = { yaw: 180, pitch: 25, roll: 0 }; }); }
  group(name: string, fixtures: string[]): string {
    const g: Group = { id: `g${this.s.groups.length + 1}`, name, fixtures };
    this.s.groups.push(g);
    return g.id;
  }
  list(name: string, extra: Partial<CueList> = {}): CueList {
    const l: CueList = { id: `l${this.s.cueLists.length + 1}`, name, cues: [], end: 'stop', ...extra };
    this.s.cueLists.push(l);
    return l;
  }
  effect(name: string, kind: string, group: string, params: Record<string, unknown> = {}): string {
    const e: Effect = { id: `e${this.s.effects.length + 1}`, name, kind, group, params };
    this.s.effects.push(e);
    return e.id;
  }
  // (head positions by position presets, as colours go by colour presets: a spot two looks share gets a
  // "<look> focus" preset, so the show is refocused at a venue in a few presets, R27-1)
  done(): Show { addStandardPresets(this.s); let n = 0; positionsToPresets(this.s, () => `pf${++n}`, true); return this.s; }
  cue(l: CueList, name: string, parts: [string[], Values][], extra: Partial<Cue> = {}): Cue {
    const values: Record<string, Values> = {};
    for (const [ids, v] of parts) for (const id of ids) values[id] = { ...values[id], ...v };
    const c: Cue = { id: `${l.id}c${l.cues.length + 1}`, name, values, fade: 2, advance: { mode: 'manual' }, ...extra };
    l.cues.push(c);
    return c;
  }
  // The fixtures with a channel for `attr`.
  having(attr: ChannelAttr) { return this.s.fixtures.filter((f) => modeOf(GENERIC.find((g) => g.id === f.typeId), f.mode)?.channels.some((c) => c.attr === attr)).map((f) => f.id); }
  // A one-shot list: one cue that sets `values` for `secs` seconds, then the list lets go at once.
  shot(name: string, ids: string[], values: Values, secs: number, cue: string, color: string): CueList {
    const l = this.list(name, { end: 'release', releaseTime: 0, color });
    this.cue(l, cue, [[ids, values]], { fade: 0, advance: { mode: 'wait', time: secs } });
    return l;
  }
  // A one-shot list for each kind of effect machine in the rig (the live page shows them as buttons).
  machines(): Partial<Record<Machine, CueList>> {
    const out: Partial<Record<Machine, CueList>> = {};
    for (const m of SHOTS) {
      const ids = this.having(m.attr);
      if (ids.length) out[m.attr] = this.shot(m.list, ids, { [m.attr]: 1, ...m.also }, m.secs, m.cue, m.color);
    }
    return out;
  }
  // Haze for the whole night, on its own list (a toggle with the fog on the live page).
  haze(ids: string[], level = 0.35): CueList {
    const l = this.list('Haze', { color: '#8a94a3' });
    this.cue(l, 'Haze on', [[ids, { haze: level, fan: 0.5 }]], { fade: 0 });
    return l;
  }
}
export const on = (intensity: number, color?: Color, more: Values = {}): Values => ({ intensity, ...(color ? { color } : {}), ...more });
// a cue's action: fire a machine's shot (or any list) with the cue
const fire = (...lists: (CueList | undefined)[]) => lists.filter((l): l is CueList => !!l).map((l) => ({ do: 'start' as const, list: l.id }));
// odd and even lights in two colours
const split = (ids: string[], a: Color, b: Color, level = 1, more: Values = {}): [string[], Values][] =>
  [[ids.filter((_, i) => i % 2 === 0), on(level, a, more)], [ids.filter((_, i) => i % 2 === 1), on(level, b, more)]];

export interface Template { name: string; icon: string; blurb: string; build: () => Show }

export const TEMPLATES: Template[] = [
  {
    name: 'Band', icon: 'mover', blurb: 'A festival rig: beam heads, spots, washes, movers, pixel bars, blinders, strobes, uplights and haze, with twenty-five looks full of sweeps, beam fans and pixel shows.',
    build: () => {
      const b = new Builder('Band night');
      // the rig of a touring band on a festival stage: front light, LED PARs on the back truss, beam
      // heads, spots and washes on the trusses, pixel bars on the risers, blinders turned out to the
      // crowd, strobes, uplights on the deck, haze and the machines (one confetti cannon, kept for
      // the very end)
      const front = b.add('gen-drgb', 6, 'Front', 0.7);
      const back = b.add('gen-drgbwauvs', 8, 'Back', 0.22);
      const movers = b.add('gen-mover16', 4, 'Mover', 0.14, { x0: 0.12, x1: 0.88 });
      const fog = b.add('gen-fog', 1, 'Fog', 0.54, { x0: 0.5, x1: 0.5 });
      const spots = b.add('gen-spotgobo', 6, 'Spot', 0.06, { x0: 0.2, x1: 0.8 });
      const beams = b.add('gen-roll', 8, 'Beam', 0.3, { x0: 0.08, x1: 0.92 });
      // (the washes and the pixel bars on the box's second universe: the rig is bigger than one)
      const washes = b.add('gen-wash', 8, 'Wash', 0.54, { universe: 1, x0: 0.08, x1: 0.92 });
      const bars = b.add('gen-bar16', 8, 'Bar', 0.42, { universe: 1, x0: 0.1, x1: 0.9 });
      const blinders = b.at(b.add('gen-blinder2', 6, 'Blinder', 0.86), 0.86, [0.2, 0.3, 0.4, 0.6, 0.7, 0.8]);
      // (audience blinders: on the front truss, turned out over the crowd. Left to where a light hangs,
      // they faced the band, and the drop was a white line at the stage's edge)
      b.place(blinders, (f) => { const d = defaultPlace(f, 'dimmer'); f.p3 = d.p; f.rot = aimRot(d.p, { x: d.p.x * 1.3, y: 1.7, z: D / 2 + 9 }); });
      const strobes = b.add('gen-strobe', 4, 'Strobe', 0.06, { x0: 0.04, x1: 0.96 });
      // uplights on the deck's front edge, washing the band from below
      const floor = b.add('gen-drgbw', 6, 'Floor', 0.78, { x0: 0.14, x1: 0.86 });
      b.place(floor, (f) => { const w = planToWorld(f.x, 0.78); f.p3 = { x: w.x, y: DECK, z: D / 2 - 0.4 }; f.rot = aimRot(f.p3, { x: w.x * 0.8, y: DECK + 3.2, z: -1 }); });
      const hazer = b.add('gen-hazer', 1, 'Hazer', 0.22, { x0: 0.03, x1: 0.03 });
      b.add('gen-confetti', 1, 'Confetti', 0.62, { x0: 0.5, x1: 0.5 });
      b.add('gen-flame', 4, 'Flame', 0.9, { x0: 0.05, x1: 0.95 });
      b.add('gen-sparks', 4, 'Sparks', 0.36, { x0: 0.03, x1: 0.97 });
      b.add('gen-co2', 2, 'CO2', 0.7, { x0: 0.04, x1: 0.96 });
      b.add('gen-bubbles', 1, 'Bubbles', 0.22, { x0: 0.97, x1: 0.97 });
      b.group('Front', front);
      const gBack = b.group('Back', back), gMov = b.group('Movers', movers), gBeam = b.group('Beams', beams);
      const gSpot = b.group('Spots', spots), gWash = b.group('Washes', washes), gBar = b.group('Pixel bars', bars);
      const gBlind = b.group('Blinders', blinders), gStrobe = b.group('Strobes', strobes), gFloor = b.group('Floor', floor);
      // the effects: moves (the new shapes and sweeps), colours, chases, pixel shows
      const sweep = b.effect('Movers sweep', 'pan', gMov, { size: 0.3, speed: 8 });
      const circle = b.effect('Movers circle', 'circle', gMov, { size: 0.3, speed: 4 });
      const wipers = b.effect('Movers wipers', 'wipers', gMov, { size: 0.35, speed: 2 });
      const bang = b.effect('Movers head bang', 'headBang', gMov, { size: 0.3, speed: 1 });
      const wave = b.effect('Back wave', 'wave', gBack, { low: 0.35, speed: 4 });
      const backChase = b.effect('Back chase', 'chase', gBack, { speed: 1, low: 0.15 });
      const backRainbow = b.effect('Back rainbow', 'rainbow', gBack, { speed: 8 });
      const backFire = b.effect('Back fire', 'fire', gBack, {});
      const bally = b.effect('Spots ballyhoo', 'ballyhoo', gSpot, { speed: 8 });
      const fan = b.effect('Spots fan', 'fan', gSpot, { size: 0.5, speed: 8 });
      const star = b.effect('Spots star', 'star', gSpot, { size: 0.35, speed: 10 });
      const spiro = b.effect('Spots spirograph', 'spirograph', gSpot, { size: 0.4, speed: 24 });
      const search = b.effect('Spots searchlight', 'searchlight', gSpot, { size: 0.5, speed: 12, spread: 0.5 });
      const knot = b.effect('Spots knot', 'knot', gSpot, { size: 0.3, speed: 12 });
      const beamFan = b.effect('Beam fan', 'fan', gBeam, { size: 0.6, speed: 8 });
      const weave = b.effect('Beam weave', 'weave', gBeam, { size: 0.4, speed: 4 });
      const mirror = b.effect('Beam mirror circles', 'mirrorCircles', gBeam, { size: 0.35, speed: 4 });
      const stepper = b.effect('Beam step', 'step', gBeam, { size: 0.5, speed: 4 });
      const focus = b.effect('Beam focus point', 'focus', gBeam, { size: 0.5, speed: 8 });
      const beamBang = b.effect('Beam head bang', 'headBang', gBeam, { size: 0.35, speed: 1, spread: 0.25 });
      const swing = b.effect('Washes swing', 'swing', gWash, { size: 0.25, speed: 8 });
      const zigzag = b.effect('Washes zigzag', 'zigzag', gWash, { size: 0.3, speed: 8 });
      const bounce = b.effect('Washes bounce', 'bounce', gWash, { size: 0.3, speed: 8, spread: 0.5 });
      const chase = b.effect('Wash colours', 'colorChase', gWash, { speed: 4 });
      const washRainbow = b.effect('Wash rainbow', 'rainbow', gWash, { speed: 8 });
      const lightning = b.effect('Lightning', 'lightning', gBack, { size: 0.6 });
      const scanner = b.effect('Bar scanner', 'scanner', gBar, {});
      const meteors = b.effect('Bar meteor rain', 'meteorRain', gBar, {});
      const heart = b.effect('Bar heartbeat', 'heartbeat', gBar, {});
      const fire2012 = b.effect('Bar fire', 'fire2012', gBar, {});
      const twinkle = b.effect('Bar twinkles', 'twinkle', gBar, {});
      const pride = b.effect('Bar colour waves', 'pride', gBar, {});
      const juggle = b.effect('Bar juggle', 'juggle', gBar, {});
      const fireworks = b.effect('Bar fireworks', 'fireworks', gBar, {});
      const popcorn = b.effect('Bar popcorn', 'popcorn', gBar, {});
      const blindChase = b.effect('Blinder chase', 'chase', gBlind, { speed: 1 });
      const strobeBurst = b.effect('Strobe burst', 'strobe', gStrobe, { speed: 1 });
      const floorChase = b.effect('Floor colour chase', 'colorChase', gFloor, { speed: 2 });
      const floorPulse = b.effect('Floor pulse', 'pulse', gFloor, { speed: 1, low: 0.2 });
      const lights = [front, back, movers, spots, beams, washes, bars, blinders, strobes, floor].flat();
      const dark: [string[], Values][] = [[lights, { intensity: 0 }]];
      // (a head's look: where it points, its zoom; a beam head narrow, a fan of beams through its prism)
      const aim = (tilt: number, more: Values = {}): Values => ({ pan: 0.5, tilt, ...more });
      const beam = (more: Values = {}): Values => aim(0.62, { zoom: 0, ...more });
      // the lists: the songs and the fog timer as they were, then haze and the machines' shots
      const songs = b.list('Looks', { play: false });                  // looks to pick (not "Songs": that's the set list's word) (a note is a reminder, not a play)
      const fl = b.list('Fog timer', { end: 'loop', color: '#8a94a3' });
      b.haze(hazer);
      const m = b.machines();
      b.cue(songs, 'Walk-in', [...dark, [front, on(0.4, C.warm)], [back, on(0.3, C.deepBlue)], [movers, on(0, C.white, aim(0.3))],
        [washes, on(0.3, C.deepBlue, aim(0.55, { zoom: 0.8 }))], [bars, on(0.35, C.warm)], [spots, on(0, C.white, aim(0.5))], [floor, on(0.25, C.deepBlue)]], { fade: 3, effects: [twinkle] });
      b.cue(songs, 'Verse', [...dark, [front, on(0.7, C.warm)], [back, on(0.8, C.red)], [movers, on(0.6, C.amber, aim(0.55))],
        [washes, on(0.6, C.orange, aim(0.55, { zoom: 0.6 }))], [spots, on(0.5, C.amber, aim(0.52, { gobo: gobo('Dots'), zoom: 0.2 }))], [bars, on(0.6, C.red)], [floor, on(0.4, C.amber)]], { effects: [sweep, wave, meteors] });
      b.cue(songs, 'Chorus', [...dark, [front, on(1, C.white)], [back, on(1, C.magenta)], [movers, on(1, C.cyan, aim(0.75))], [beams, on(1, C.cyan, beam())],
        [washes, on(1, C.purple, aim(0.6, { zoom: 0.4 }))], [spots, on(1, C.white, aim(0.7, { zoom: 0.05 }))], [bars, on(1)], [floor, on(0.8, C.magenta)]], { fade: 0.5, effects: [circle, bally, pride, beamFan] });
      b.cue(songs, 'Ballad', [...dark, [front, on(0.5, C.warm)], [back, on(0.6, C.blue)], [movers, on(0.3, C.purple, aim(0.4))],
        [washes, on(0.4, C.deepBlue, aim(0.5, { zoom: 1 }))], [spots, on(0.5, C.lavender, aim(0.52, { gobo: gobo('Star'), goboRotation: turn('gen-spotgobo', 0.4), zoom: 0.3 }))], [bars, on(0.3, C.blue)]], { fade: 4, effects: [twinkle, knot] });
      b.cue(songs, 'Intro: thunder', [...dark, [back, on(0.25, C.deepBlue)], [washes, on(0.35, C.deepBlue, aim(0.5, { zoom: 0.9 }))],
        [spots, on(1, C.white, aim(0.5, { zoom: 0, gobo: gobo('Open') }))], [strobes, on(0)]], { fade: 3, effects: [lightning, fan] });
      b.cue(songs, 'Rock out', [...dark, ...split(back, C.red, C.white), [front, on(0.9, C.white)], [movers, on(1, C.red, aim(0.7))], [beams, on(1, C.red, beam({ prism: 1 }))],
        [washes, on(1, C.red, aim(0.6, { zoom: 0.3 }))], [spots, on(1, C.white, aim(0.7, { zoom: 0.05, prism: 1 }))], [bars, on(1, C.red)], [floor, on(1, C.red)]], { fade: 0.2, effects: [bally, swing, scanner, weave] });
      b.cue(songs, 'Guitar solo', [...dark, [front, on(0.2, C.red)], [back, on(0.4, C.red)], [movers, on(1, C.white, { pan: 0.42, tilt: 0.56 })],
        [spots, on(1, C.white, { pan: 0.42, tilt: 0.58, zoom: 0 })], [washes, on(0.5, C.red, aim(0.5, { zoom: 0.2 }))], [bars, on(0.8, C.orange)], [beams, on(0.6, C.red, beam())]], { fade: 1, effects: [meteors, focus] });
      b.cue(songs, 'Drum solo', [...dark, [back, on(1, C.amber)], [washes, on(0.8, C.amber, aim(0.52, { zoom: 0.1 }))], [bars, on(1, C.red)],
        [spots, on(1, C.amber, aim(0.5, { zoom: 0, gobo: gobo('Ring') }))], [strobes, on(1, undefined, { strobe: 0.4 })], [floor, on(1, C.amber)]], { fade: 0.2, effects: [heart, chase, floorPulse] });
      b.cue(songs, 'Love song', [...dark, [front, on(0.6, C.pink)], [back, on(0.5, C.magenta)], [washes, on(0.5, C.pink, aim(0.55, { zoom: 1 }))],
        [spots, on(0.4, C.pink, aim(0.55, { gobo: gobo('Flower'), goboRotation: turn('gen-spotgobo', 0.3) }))], [bars, on(0.4)], [floor, on(0.4, C.pink)]], { fade: 5, effects: [pride, sweep], actions: fire(m.bubbles), note: 'Bubbles with it' });
      b.cue(songs, 'Big finish', [...dark, [lights, on(1, C.white)], [movers, aim(0.75)], [washes, aim(0.7, { zoom: 0.5 })], [beams, beam({ prism: 1 })],
        [spots, aim(0.75, { zoom: 0.05 })], [strobes, { strobe: 0.7 }]], { fade: 0, effects: [bally, swing, beamFan, fireworks], actions: fire(m.confetti, m.co2, m.sparks), note: 'Confetti, CO2 and sparks: the one confetti shot of the night' });
      b.cue(songs, 'Encore', [...dark, [front, on(0.8, C.amber)], [back, on(1, C.orange)], [movers, on(1, C.orange, aim(0.7))], [beams, on(1, C.orange, beam())],
        [washes, on(0.9, C.red, aim(0.6, { zoom: 0.5 }))], [spots, on(1, C.amber, aim(0.7, { zoom: 0.1 }))], [bars, on(1)], [floor, on(1, C.orange)]], { fade: 0.5, effects: [fire2012, circle, bally, mirror], actions: fire(m.flame) });
      // the bigger set: beams, sweeps and pixel shows for every kind of song
      b.cue(songs, 'Beam show', [...dark, [back, on(0.3, C.deepBlue)], [beams, on(1, C.white, beam({ prism: 1 }))], [movers, on(1, C.cyan, aim(0.7))], [bars, on(0.5, C.blue)]], { fade: 0.5, effects: [stepper, juggle] });
      b.cue(songs, 'Head bang', [...dark, [front, on(0.8, C.white)], ...split(back, C.red, C.amber), [movers, on(1, C.red, aim(0.62))], [beams, on(1, C.amber, beam())],
        [washes, on(1, C.red, aim(0.6, { zoom: 0.3 }))], [bars, on(1, C.red)], [floor, on(1, C.red)]], { fade: 0, effects: [bang, beamBang, backChase, scanner] });
      b.cue(songs, 'Searchlights', [...dark, [back, on(0.4, C.deepBlue)], [spots, on(1, C.white, aim(0.62, { zoom: 0 }))], [beams, on(0.8, C.ice, beam())], [bars, on(0.2, C.blue)]], { fade: 2, effects: [search, weave] });
      b.cue(songs, 'Star field', [...dark, [back, on(0.4, C.purple)], [spots, on(1, C.lavender, aim(0.55, { gobo: gobo('Star'), goboRotation: turn('gen-spotgobo', 0.5), zoom: 0.3, prism: 1 }))],
        [washes, on(0.4, C.deepBlue, aim(0.5, { zoom: 1 }))], [bars, on(0.6, C.lavender)], [floor, on(0.3, C.purple)]], { fade: 3, effects: [star, twinkle] });
      b.cue(songs, 'Spirograph', [...dark, [back, on(0.5, C.teal)], [spots, on(1, C.cyan, aim(0.6, { gobo: gobo('Spiral'), zoom: 0.15 }))], [movers, on(1, C.teal, aim(0.65))], [bars, on(0.6, C.teal)]], { fade: 2, effects: [spiro, circle, pride] });
      b.cue(songs, 'Fire and ice', [...dark, ...split(back, C.orange, C.ice), ...split(washes, C.red, C.cyan, 1, aim(0.6, { zoom: 0.4 })), ...split(beams, C.orange, C.ice, 1, beam()),
        [bars, on(1)], [floor, on(0.8, C.orange)]], { fade: 1, effects: [fire2012, zigzag, weave] });
      b.cue(songs, 'Strobe storm', [...dark, [strobes, on(1, undefined, { strobe: 0.9 })], [back, on(0.6, C.white)], [bars, on(1, C.white)], [blinders, on(0.6)]], { fade: 0, effects: [strobeBurst, popcorn, blindChase] });
      b.cue(songs, 'Rainbow', [...dark, [front, on(0.7, C.white)], [back, on(1)], [washes, on(1, C.white, aim(0.6, { zoom: 0.5 }))], [beams, on(1, C.white, beam())], [bars, on(1)], [floor, on(1)]],
        { fade: 1, effects: [backRainbow, washRainbow, pride, bounce, floorChase] });
      b.cue(songs, 'Crowd blinders', [...dark, [blinders, on(1)], [front, on(0.6, C.warm)], [back, on(0.8, C.amber)], [bars, on(0.8, C.amber)]], { fade: 0, effects: [blindChase, backFire] });
      b.cue(songs, 'Acoustic', [...dark, [front, on(0.6, C.warm)], [floor, on(0.5, C.amber)], [washes, on(0.3, C.amber, aim(0.55, { zoom: 1 }))], [bars, on(0.2, C.warm)]], { fade: 6, effects: [twinkle] });
      b.cue(songs, 'Anthem', [...dark, [front, on(1, C.white)], [back, on(1, C.gold)], [movers, on(1, C.gold, aim(0.78))], [beams, on(1, C.gold, beam({ prism: 1 }))], [spots, on(1, C.white, aim(0.78, { zoom: 0.05 }))],
        [washes, on(1, C.amber, aim(0.62, { zoom: 0.4 }))], [bars, on(1, C.gold)], [floor, on(1, C.gold)], [blinders, on(0.5)]], { fade: 1, effects: [focus, wipers, swing, fireworks], actions: fire(m.co2) });
      b.cue(songs, 'Blackout', [[lights, on(0)]], { fade: 0 });
      b.cue(fl, 'Fog on', [[fog, { fog: 1 }]], { fade: 0, advance: { mode: 'wait', time: 3 } });
      b.cue(fl, 'Fog off', [[fog, { fog: 0 }]], { fade: 0, advance: { mode: 'wait', time: 117 } });
      return b.done();
    },
  },
  {
    name: 'DJ / Party', icon: 'bar', blurb: 'PARs, beams, washes, pixel battens, uplights, strobes, blinders, haze, CO2, confetti and more. Party moods.',
    build: () => {
      const b = new Builder('Party');
      const pars = b.add('gen-rgb', 8, 'PAR', 0.7);
      const bars = b.add('gen-bar8', 2, 'Bar', 0.22, { x0: 0.22, x1: 0.78 });
      const movers = b.add('gen-mover8', 2, 'Mover', 0.06, { x0: 0.17, x1: 0.83 });
      const strobe = b.add('gen-strobe', 1, 'Strobe', 0.06, { x0: 0.5, x1: 0.5 });
      b.add('gen-fog', 1, 'Fog', 0.22, { x0: 0.5, x1: 0.5 });
      // the bigger rig, all on the same universe: beams and two more strobes on the back truss
      // with the heads, washes on the mid truss, pixel battens on the deck, uplights at the front
      // edge, blinders at the sides, the machines on the deck behind the booth. (The plan keeps
      // room a third of the way in from each side, between the bars and the washes, for lights
      // you add.)
      const beams = b.at(b.add('gen-spotgobo', 4, 'Beam', 0.06), 0.06, [0.28, 0.39, 0.61, 0.72]);
      const washes = b.at(b.add('gen-wash', 4, 'Wash', 0.38), 0.38, [0.155, 0.42, 0.58, 0.845]);
      const battens = b.at(b.add('gen-bar16', 4, 'Batten', 0.54), 0.54, [0.2, 0.37, 0.63, 0.8]);
      const ups = b.add('gen-drgbw', 8, 'Uplight', 0.86, { x0: 0.06, x1: 0.94 });
      b.uplights(ups);
      const blinders = b.add('gen-blinder2', 2, 'Blinder', 0.38, { x0: 0.05, x1: 0.95 });
      const sideStrobes = b.add('gen-strobe', 2, 'Strobe', 0.06, { x0: 0.06, x1: 0.94, from: 2 });
      const hazer = b.add('gen-hazer', 1, 'Hazer', 0.38, { x0: 0.5, x1: 0.5 });
      b.add('gen-co2', 2, 'CO2', 0.22, { x0: 0.05, x1: 0.95 });
      b.at(b.add('gen-confetti', 2, 'Confetti', 0.38), 0.38, [0.25, 0.75]);
      b.add('gen-sparks', 2, 'Sparks', 0.54, { x0: 0.06, x1: 0.94 });
      b.at(b.add('gen-flame', 2, 'Flame', 0.22), 0.22, [0.42, 0.58]);
      b.add('gen-bubbles', 1, 'Bubbles', 0.54, { x0: 0.5, x1: 0.5 });
      const gPar = b.group('PARs', pars), gBar = b.group('Bars', bars), gMov = b.group('Movers', movers);
      b.group('Strobe', strobe);
      const gBeam = b.group('Beams', beams), gWash = b.group('Washes', washes), gBat = b.group('Battens', battens), gUp = b.group('Uplights', ups);
      b.group('Audience', blinders); b.group('Strobes', [...strobe, ...sideStrobes]);
      const fade = b.effect('PAR colour fade', 'colorFade', gPar, { speed: 16, spread: 0.5 });
      const alt = b.effect('PARs alternate', 'alternate', gPar, { speed: 1 });
      const meteor = b.effect('Bar meteor', 'meteor', gBar, { speed: 2 });
      const ocean = b.effect('Ocean', 'ocean', gPar, {});
      const fireFx = b.effect('Fire', 'fire', gPar, {});
      const rainbow = b.effect('Rainbow', 'rainbow', gBar, { speed: 8 });
      const bally = b.effect('Ballyhoo', 'ballyhoo', gMov, {});
      const fig8 = b.effect('Figure eight', 'figure8', gMov, {});
      // sound to light: they react to the microphone (♪), and sit at a plain level without it
      const pulse = b.effect('Sound pulse', 'sound', gPar, {});
      b.effect('Bars VU meter', 'vu', gBar, {});
      const beamFan = b.effect('Beam fan', 'fan', gBeam, { size: 0.6, speed: 8 });
      const beamCircle = b.effect('Beam circles', 'circle', gBeam, { size: 0.35, speed: 4, spread: 0.5 });
      const beamBally = b.effect('Beam ballyhoo', 'ballyhoo', gBeam, { speed: 8 });
      const washChase = b.effect('Wash colour chase', 'colorChase', gWash, { speed: 2 });
      const upRainbow = b.effect('Uplight rainbow', 'rainbow', gUp, { speed: 8 });
      const random = b.effect('PAR random colours', 'random', gPar, { speed: 1 });
      // the pixel shows, on the battens
      const px = (name: string, kind: string, params: Record<string, unknown> = {}) => b.effect(name, kind, gBat, params);
      const theater = px('Theatre chase', 'theater'), juggle = px('Juggle', 'juggle'), sinelon = px('Sinelon', 'sinelon'), bouncing = px('Bouncing balls', 'bouncing');
      const ripple = px('Ripples', 'ripple'), works = px('Fireworks', 'fireworks'), matrix = px('Matrix rain', 'matrix'), plasma = px('Plasma', 'plasma');
      const glitter = px('Rainbow glitter', 'glitter'), popcorn = px('Popcorn', 'popcorn'), gradient = px('Gradient chase', 'gradientChase'), rain = px('Rain', 'rain');
      const lights = [pars, bars, movers, strobe, beams, washes, battens, ups, blinders, sideStrobes].flat();
      const dark: [string[], Values][] = [[[...beams, ...washes, ...battens, ...ups, ...blinders, ...sideStrobes], { intensity: 0 }]];
      const ml = b.list('Moods', { play: false });
      b.haze(hazer);
      const m = b.machines();
      const evenOdd = (ids: string[], a: Color, c: Color): [string[], Values][] => [[ids.filter((_, i) => i % 2 === 0), on(1, a)], [ids.filter((_, i) => i % 2 === 1), on(1, c)]];
      const head = (pan: number, tilt: number, more: Values = {}): Values => ({ pan, tilt, ...more });
      // the six it started with, now lighting the whole rig
      b.cue(ml, 'Warm-up', [...dark, [pars, on(0.6, C.purple)], [bars, on(0.5, C.blue)], [movers, on(0.4, C.cyan, head(0.5, 0.6))],
        [washes, on(0.4, C.purple, head(0.5, 0.55, { zoom: 0.8 }))], [ups, on(0.5, C.blue)], [battens, on(0.4, C.purple)]], { fade: 3, effects: [fade, fig8, sinelon] });
      b.cue(ml, 'Red / blue', [...dark, ...evenOdd(pars, C.red, C.blue), [bars, on(1, C.magenta)], [movers, on(1, C.white, head(0.5, 0.7))],
        ...split(washes, C.red, C.blue, 1, head(0.5, 0.6, { zoom: 0.4 })), ...split(ups, C.blue, C.red), [beams, on(1, C.white, head(0.5, 0.7, { zoom: 0 }))], [battens, on(1, C.red)]], { effects: [alt, meteor, fig8, beamFan] });
      b.cue(ml, 'Ocean', [...dark, [pars, on(0.8, C.cyan)], [bars, on(0.8, C.blue)], [movers, on(0.7, C.blue, head(0.5, 0.5))],
        [washes, on(0.7, C.teal, head(0.5, 0.55, { zoom: 1 }))], [ups, on(0.8, C.blue)], [battens, on(0.7, C.cyan)]], { fade: 3, effects: [ocean, ripple] });
      b.cue(ml, 'Fire', [...dark, ...evenOdd(pars, C.red, C.orange), [bars, on(1, C.amber)], [movers, on(0.8, C.orange, head(0.5, 0.8))],
        [washes, on(1, C.orange, head(0.5, 0.6, { zoom: 0.6 }))], [ups, on(1, C.red)], [battens, on(1, C.orange)]], { effects: [fireFx, bally], actions: fire(m.flame) });
      b.cue(ml, 'Bass', [...dark, [pars, on(1, C.magenta)], [bars, on(1, C.blue)], [movers, on(0.8, C.magenta, head(0.5, 0.65))],
        [washes, on(0.8, C.blue, head(0.5, 0.6, { zoom: 0.5 }))], [ups, on(1, C.magenta)], [battens, on(1, C.blue)]], { fade: 1, effects: [pulse, bally, popcorn] });
      b.cue(ml, 'Full on', [[lights, on(1, C.white)], [movers, head(0.5, 0.7)], [beams, head(0.5, 0.75, { zoom: 0 })], [washes, head(0.5, 0.65, { zoom: 0.5 })], [strobe, { strobe: 0 }]],
        { fade: 0.3, effects: [rainbow, bally, beamBally, upRainbow, glitter] });
      b.cue(ml, 'Neon', [...dark, ...evenOdd(pars, C.pink, C.cyan), [bars, on(1, C.magenta)], [movers, on(1, C.cyan, head(0.5, 0.7))],
        [beams, on(1, C.magenta, head(0.5, 0.72, { zoom: 0 }))], [washes, on(1, C.pink, head(0.5, 0.6, { zoom: 0.4 }))], [ups, on(1, C.cyan)], [battens, on(1)]], { fade: 0.5, effects: [gradient, washChase, beamFan] });
      b.cue(ml, 'Matrix', [...dark, [pars, on(0.3, C.green)], [bars, on(1, C.green)], [movers, on(0.8, C.green, head(0.5, 0.75))],
        [beams, on(1, C.green, head(0.5, 0.78, { zoom: 0, prism: 1 }))], [washes, on(0.5, C.green, head(0.5, 0.55, { zoom: 0.2 }))], [ups, on(0.6, C.green)], [battens, on(1, C.green)]], { fade: 1, effects: [matrix, beamFan] });
      b.cue(ml, 'Fireworks', [...dark, [pars, on(0.2, C.deepBlue)], [movers, on(1, C.white, head(0.5, 0.8))], [beams, on(1, C.white, head(0.5, 0.8, { zoom: 0 }))],
        [washes, on(0.4, C.deepBlue, head(0.5, 0.5, { zoom: 1 }))], [ups, on(0.4, C.deepBlue)], [battens, on(1)]], { fade: 0.5, effects: [works, beamBally, bally], actions: fire(m.sparks) });
      b.cue(ml, 'Disco', [...dark, [pars, on(1, C.white)], [bars, on(1)], [movers, on(1, C.white, head(0.5, 0.65))],
        [beams, on(1, C.white, head(0.5, 0.65, { gobo: gobo('Dots'), prism: 1, zoom: 0.2 }))], [washes, on(0.6, C.purple, head(0.5, 0.55, { zoom: 0.7 }))], [ups, on(1, C.magenta)], [battens, on(1)]],
      { fade: 1, effects: [random, beamCircle, rainbow, glitter] });
      b.cue(ml, 'Plasma', [...dark, [pars, on(0.7, C.purple)], [bars, on(0.8, C.blue)], [movers, on(0.6, C.purple, head(0.5, 0.6))],
        [washes, on(0.8, C.lavender, head(0.5, 0.58, { zoom: 0.8 }))], [ups, on(0.8, C.purple)], [battens, on(1)]], { fade: 2, effects: [plasma, fig8] });
      b.cue(ml, 'Rain', [...dark, [pars, on(0.4, C.blue)], [bars, on(0.6, C.cyan)], [beams, on(1, C.ice, head(0.5, 0.52, { zoom: 0 }))],
        [washes, on(0.5, C.deepBlue, head(0.5, 0.5, { zoom: 1 }))], [ups, on(0.7, C.cyan)], [battens, on(1, C.ice)]], { fade: 2, effects: [rain, beamCircle] });
      b.cue(ml, 'Juggle', [...dark, ...evenOdd(pars, C.yellow, C.purple), [bars, on(1, C.yellow)], [movers, on(1, C.yellow, head(0.5, 0.7))],
        [washes, on(0.8, C.purple, head(0.5, 0.6, { zoom: 0.5 }))], [ups, on(0.8, C.yellow)], [battens, on(1)]], { fade: 0.5, effects: [juggle, fig8, washChase] });
      b.cue(ml, 'Bounce', [...dark, [pars, on(0.8, C.orange)], [bars, on(1, C.amber)], [beams, on(1, C.amber, head(0.5, 0.7, { zoom: 0.05 }))],
        [washes, on(0.7, C.orange, head(0.5, 0.6, { zoom: 0.4 }))], [ups, on(0.8, C.orange)], [battens, on(1)]], { fade: 0.5, effects: [bouncing, beamBally] });
      b.cue(ml, 'Theater lights', [...dark, [pars, on(0.7, C.gold)], [bars, on(1, C.gold)], [washes, on(0.6, C.warm, head(0.5, 0.55, { zoom: 0.8 }))],
        [ups, on(0.7, C.gold)], [battens, on(1, C.gold)]], { fade: 1, effects: [theater, alt] });
      b.cue(ml, 'Peak time', [[lights, on(1, C.white)], [movers, head(0.5, 0.75)], [beams, head(0.5, 0.8, { zoom: 0, prism: 1 })], [washes, head(0.5, 0.7, { zoom: 0.3 })],
        [[...strobe, ...sideStrobes], { strobe: 0.85 }], [battens, on(1)]], { fade: 0, effects: [beamBally, bally, glitter, popcorn], actions: fire(m.co2, m.confetti), note: 'CO2 and confetti' });
      b.cue(ml, 'Wind down', [...dark, [pars, on(0.4, C.amber)], [bars, on(0.4, C.orange)], [movers, on(0.2, C.amber, head(0.5, 0.5))],
        [washes, on(0.3, C.orange, head(0.5, 0.5, { zoom: 1 }))], [ups, on(0.4, C.amber)], [battens, on(0.6)]], { fade: 6, effects: [sinelon, fade], actions: fire(m.bubbles) });
      // (in the club, the DJ demo's room: a DJ at the decks, every light where a club has it)
      // (a strobe lit by one look went on flashing through the next: dark in every look without it)
      for (const c of ml.cues) for (const id of [...strobe, ...sideStrobes]) c.values[id] ??= { intensity: 0 };
      const done = b.done();
      placeIn(done, 'club');
      // (a new DJ show: no light flashes more than 3 times a second, photosensitivity guidance, R41-2;
      // Find anything changes it)
      done.settings.strobeMax = 0.15;
      // (and its Live page starts with the Autopilot, R35-4)
      done.settings.autopilot = true;
      return done;
    },
  },
  {
    name: 'Theatre', icon: 'dimmer', blurb: 'A big stage: front of house, gobo profiles, specials, moving spots and washes, cyc floods, booms, footlights, the house curtain and four drops on fly bars. A play in three acts, nineteen cues from the curtain going up to the bows.',
    // (written out as looks, every light in every cue, then made to track: each cue keeps only what
    // it changes, and the first cue of each scene is a block, R36-3. It plays exactly as it did.)
    build: () => { const s = theatreAsLooks(); onlyChanges(s.cueLists.find((l) => l.name === 'Show')!.cues); return s; },
  },
  {
    name: 'Church', icon: 'sun', blurb: 'Warm/cool white front light, a colour wash, altar and choir light, moving washes. Looks for services, weddings and Christmas.',
    build: () => {
      const b = new Builder('Sunday service');
      const front = b.add('gen-wwcw', 4, 'Front', 0.75);
      const wash = b.add('gen-drgbw', 4, 'Wash', 0.2);
      // the rest: the altar and the lectern, the choir, moving washes for the band, the walls lit
      // from below, blinders for a concert, haze, and the happy machines (bubbles, confetti, sparks)
      const altar = b.add('gen-cct', 2, 'Altar', 0.47, { x0: 0.42, x1: 0.58 });
      const lectern = b.add('gen-cct', 1, 'Lectern', 0.55, { x0: 0.18, x1: 0.18 });
      const choir = b.add('gen-wwcw', 4, 'Choir', 0.34, { x0: 0.2, x1: 0.8 });
      const heads = b.add('gen-wash', 4, 'Head', 0.09, { x0: 0.2, x1: 0.8 });
      const walls = [...b.add('gen-drgbw', 3, 'Wall', 0.32, { x0: 0.02, x1: 0.02 }), ...b.add('gen-drgbw', 3, 'Wall', 0.32, { x0: 0.98, x1: 0.98, from: 4 })];
      b.place(walls, (f) => { f.beamDeg = [36, 36]; });     // (wall washers: a wide wash up the wall)
      b.place(walls, (f, i) => { const side = i < 3 ? -1 : 1, k = i % 3; f.y = 0.3 + k * 0.2; f.p3 = { x: side * 6.6, y: DECK, z: -3 + k * 2.6 }; f.rot = { yaw: -side * 90, pitch: 12, roll: 0 }; });
      const blinders = b.add('gen-blinder2', 2, 'Blinder', 0.88, { x0: 0.3, x1: 0.7 });
      const battens = b.add('gen-bar16', 2, 'Batten', 0.47, { x0: 0.25, x1: 0.75 });
      const hazer = b.add('gen-hazer', 1, 'Hazer', 0.55, { x0: 0.82, x1: 0.82 });
      b.add('gen-bubbles', 1, 'Bubbles', 0.92, { x0: 0.5, x1: 0.5 });
      b.add('gen-confetti', 2, 'Confetti', 0.95, { x0: 0.1, x1: 0.9 });
      b.add('gen-sparks', 2, 'Sparks', 0.64, { x0: 0.3, x1: 0.7 });
      b.group('Front', front); const gWash = b.group('Wash', wash);
      b.group('Altar', [...altar, ...lectern]); const gChoir = b.group('Choir', choir); const gHead = b.group('Heads', heads); const gWall = b.group('Walls', walls);
      b.group('Blinders', blinders); const gBat = b.group('Battens', battens);
      const drift = b.effect('Walls slow colours', 'colorFade', gWall, { speed: 40, tempo: false, spread: 0.5, colors: [C.purple, C.deepBlue, C.magenta] });
      const candle = b.effect('Candlelight', 'candle', gChoir, {});
      const sway = b.effect('Heads sway', 'swing', gHead, { size: 0.15, speed: 8 });
      const sweep = b.effect('Heads sweep', 'pan', gHead, { size: 0.25, speed: 8 });
      const rainbow = b.effect('Walls rainbow', 'rainbow', gWall, { speed: 16 });
      const aurora = b.effect('Batten aurora', 'aurora', gBat, {});
      const stars = b.effect('Batten twinkles', 'twinkle', gBat, {});
      const gradient = b.effect('Wash gradient', 'gradient', gWash, { colors: [C.blue, C.purple, C.magenta] });
      const sparkle = b.effect('Walls sparkle', 'sparkle', gWall, { size: 0.4 });
      const extra = [altar, lectern, choir, heads, walls, blinders, battens].flat();
      const out: [string[], Values][] = [[extra, { intensity: 0 }]];
      const aim = (tilt: number, more: Values = {}): Values => ({ pan: 0.5, tilt, ...more });
      const l = b.list('Service', { play: false });
      b.haze(hazer, 0.2);
      const m = b.machines();
      b.cue(l, 'Welcome', [...out, [front, on(0.7, undefined, { cct: 0.35 })], [wash, on(0.6, C.warm)], [walls, on(0.5, C.warm)], [altar, on(0.6, undefined, { cct: 0.3 })]], { fade: 3 });
      b.cue(l, 'Worship', [...out, [front, on(0.5, undefined, { cct: 0.3 })], [wash, on(0.9, C.purple)], [walls, on(0.8, C.purple)], [heads, on(0.6, C.lavender, aim(0.6, { zoom: 0.7 }))], [battens, on(0.7)]], { fade: 4, effects: [sway, aurora] });
      b.cue(l, 'Sermon', [...out, [front, on(1, undefined, { cct: 0.55 })], [wash, on(0.3, C.warm)], [lectern, on(1, undefined, { cct: 0.5 })], [walls, on(0.3, C.warm)]], { fade: 3 });
      b.cue(l, 'Prayer', [...out, [front, on(0.25, undefined, { cct: 0.2 })], [wash, on(0.4, C.deepBlue)], [altar, on(0.5, undefined, { cct: 0.15 })], [walls, on(0.3, C.deepBlue)]], { fade: 6 });
      b.cue(l, 'Choir', [...out, [front, on(0.5, undefined, { cct: 0.4 })], [wash, on(0.5, C.warm)], [choir, on(1, undefined, { cct: 0.3 })], [walls, on(0.5, C.gold)]], { fade: 3 });
      b.cue(l, 'Readings', [...out, [front, on(0.6, undefined, { cct: 0.45 })], [wash, on(0.3, C.cool)], [lectern, on(1, undefined, { cct: 0.6 })], [walls, on(0.2, C.cool)]], { fade: 2 });
      b.cue(l, 'Communion', [...out, [front, on(0.4, undefined, { cct: 0.2 })], [wash, on(0.4, C.amber)], [altar, on(1, undefined, { cct: 0.2 })], [walls, on(0.4, C.amber)]], { fade: 5 });
      b.cue(l, 'Baptism', [...out, [front, on(0.6, undefined, { cct: 0.5 })], [wash, on(0.6, C.cyan)], [walls, on(0.6, C.ice)], [heads, on(0.5, C.cyan, aim(0.55, { zoom: 1 }))]], { fade: 3, effects: [drift], actions: fire(m.bubbles) });
      b.cue(l, 'Wedding', [...out, [front, on(0.8, undefined, { cct: 0.35 })], [wash, on(0.7, C.pink)], [walls, on(0.8, C.pink)], [altar, on(0.8, undefined, { cct: 0.3 })],
        [heads, on(0.6, C.pink, aim(0.58, { zoom: 0.9 }))]], { fade: 4, effects: [sweep], actions: fire(m.bubbles) });
      b.cue(l, 'Just married', [...out, [front, on(1, undefined, { cct: 0.4 })], [wash, on(1, C.gold)], [walls, on(1, C.gold)], [heads, on(1, C.white, aim(0.7, { zoom: 0.3 }))], [blinders, on(0.6)]],
        { fade: 0.5, effects: [sweep], actions: fire(m.confetti, m.sparks), note: 'Confetti and sparks as they walk out' });
      b.cue(l, 'Christmas Eve', [...out, [front, on(0.3, undefined, { cct: 0.1 })], [wash, on(0.5, C.red)], [walls, on(0.6, C.green)], [choir, on(0.8, undefined, { cct: 0 })], [altar, on(0.7, undefined, { cct: 0 })], [battens, on(0.8, C.gold)]],
        { fade: 6, effects: [candle, stars] });
      b.cue(l, 'Easter morning', [...out, [front, on(0.9, undefined, { cct: 0.5 })], [wash, on(1, C.gold)], [walls, on(1, C.yellow)], [heads, on(0.8, C.warm, aim(0.6, { zoom: 1 }))]], { fade: 10 });
      b.cue(l, 'Kids church', [...out, [front, on(0.8, undefined, { cct: 0.5 })], [wash, on(0.8, C.green)], [walls, on(1)], [heads, on(0.8, C.yellow, aim(0.65, { zoom: 0.6 }))], [battens, on(1)]], { fade: 2, effects: [rainbow, sway, sparkle], actions: fire(m.bubbles) });
      b.cue(l, 'Worship concert', [...out, [front, on(0.6, undefined, { cct: 0.4 })], ...split(wash, C.blue, C.purple), [walls, on(1, C.blue)], [heads, on(1, C.white, aim(0.7, { zoom: 0.2 }))], [blinders, on(0)], [battens, on(1, C.blue)]],
        { fade: 1, effects: [sweep, drift, gradient, stars] });
      b.cue(l, 'Goodbye', [...out, [front, on(0.7, undefined, { cct: 0.35 })], [wash, on(0.6, C.warm)], [walls, on(0.5, C.warm)]], { fade: 4 });
      b.s.settings.stage3d = { act: 'none' };   // (a service: no band on the 3D stage)
      // (in its own room, a real church: every light where a church has it, scenePlaces.ts)
      const done = b.done();
      placeIn(done, 'church');
      quietRoom(done);
      return done;
    },
  },
  {
    name: 'Cinema', icon: 'moon', blurb: 'A premiere house: house lights, wall washers all round, the marquee over the screen, a stage with spots and sky beams, a starry ceiling and the screen curtain. Twenty-three looks from the doors opening to the credits.',
    build: () => {
      const b = new Builder('Cinema');
      // a premiere house: house lights over the rows, wall washers all the way down, the marquee's
      // pixel bars over the screen, the stage in front of it with its wash, spots on the bar over the
      // front rows, sky beams on the stage's edge for the premieres, step lights, a starry ceiling,
      // the screen's curtain, haze, low fog and the premiere machines (one confetti shot)
      const house = b.add('gen-dimmer', 8, 'House', 0.54);
      const walls = b.add('gen-rgb', 12, 'Wall', 0.06);
      b.place(walls, (f) => { f.beamDeg = [36, 36]; });     // (wall washers: a wide wash up the wall)
      // (the marquee's pixel bars on the box's second universe: the house is bigger than one)
      const marquee = b.add('gen-bar16', 6, 'Marquee', 0.22, { universe: 1, x0: 0.15, x1: 0.85 });
      const stage = b.at(b.add('gen-drgbw', 8, 'Stage', 0.38), 0.38, [0.06, 0.18, 0.3, 0.42, 0.58, 0.7, 0.82, 0.94]);
      const spots = b.add('gen-spotgobo', 4, 'Spot', 0.42, { x0: 0.3, x1: 0.7 });
      const sky = b.add('gen-roll', 4, 'Sky', 0.3, { x0: 0.2, x1: 0.8 });
      const steps = b.add('gen-rgb', 8, 'Step', 0.7);
      const ceiling = b.add('gen-bar8', 6, 'Ceiling', 0.86, { x0: 0.15, x1: 0.85 });
      const hazer = b.add('gen-hazer', 1, 'Hazer', 0.54, { x0: 0.5, x1: 0.5 });
      const lowFog = b.add('gen-fog', 1, 'Fog', 0.3, { x0: 0.06, x1: 0.06 });
      b.add('gen-confetti', 1, 'Confetti', 0.86, { x0: 0.06, x1: 0.06 });
      b.add('gen-co2', 2, 'CO2', 0.22, { x0: 0.05, x1: 0.95 });
      b.add('gen-sparks', 4, 'Sparks', 0.38, { x0: 0.4, x1: 0.6 });
      b.add('gen-bubbles', 1, 'Bubbles', 0.86, { x0: 0.5, x1: 0.5 });
      // the screen's curtain
      const curtain = b.add('gen-curtain', 1, 'Screen curtain', 0.1, { x0: 0.5, x1: 0.5, universe: MACHINERY_UNIVERSE });
      b.place(curtain, (f) => { f.cloth = { w: CINEMA.curtain.w, h: CINEMA.screenY + CINEMA.screenH + 0.45 - DECK }; });
      const open = (v: number): [string[], Values] => [curtain, { hoist: v }];
      b.group('House', house); const gWall = b.group('Walls', walls);
      const gMarq = b.group('Marquee', marquee), gStage = b.group('Stage', stage), gSpot = b.group('Spots', spots), gStep = b.group('Steps', steps), gCeil = b.group('Ceiling', ceiling);
      const gSky = b.group('Sky beams', sky);
      const chase = b.effect('Marquee chase', 'theater', gMarq, {});
      const scan = b.effect('Marquee scanner', 'scanner', gMarq, {});
      const marqFire = b.effect('Marquee fireworks', 'fireworks', gMarq, {});
      const marqMeteor = b.effect('Marquee meteors', 'meteorRain', gMarq, {});
      const stars = b.effect('Starry ceiling', 'twinkle', gCeil, {});
      const glitter = b.effect('Ceiling glitter', 'glitter', gCeil, {});
      const ceilAurora = b.effect('Ceiling aurora', 'aurora', gCeil, {});
      const codeRain = b.effect('Ceiling code rain', 'matrix', gCeil, {});
      const searchlight = b.effect('Searchlights', 'pan', gSpot, { size: 0.4, speed: 8, spread: 0.5 });
      const spotStar = b.effect('Spots star', 'star', gSpot, { size: 0.3, speed: 10 });
      const spotSpiro = b.effect('Spots spirograph', 'spirograph', gSpot, { size: 0.35, speed: 24 });
      const spotKnot = b.effect('Spots knot', 'knot', gSpot, { size: 0.3, speed: 12 });
      const skySearch = b.effect('Sky searchlights', 'searchlight', gSky, { size: 0.5, speed: 12, spread: 0.5 });
      const skyWeave = b.effect('Sky weave', 'weave', gSky, { size: 0.4, speed: 6 });
      const skyCircles = b.effect('Sky mirror circles', 'mirrorCircles', gSky, { size: 0.3, speed: 6 });
      const skyWander = b.effect('Sky wander', 'wander', gSky, { size: 0.4, speed: 8 });
      const wallFade = b.effect('Walls colour fade', 'colorFade', gWall, { speed: 30, tempo: false, spread: 0.6 });
      const wallRainbow = b.effect('Walls rainbow', 'rainbow', gWall, { speed: 16 });
      const wallOcean = b.effect('Walls ocean', 'ocean', gWall, {});
      const wallFire = b.effect('Walls fire', 'fire', gWall, {});
      const police = b.effect('Walls police', 'police', gWall, {});
      const flicker = b.effect('Horror flicker', 'candle', gWall, { low: 0.1 });
      const sepia = b.effect('Silent film flicker', 'candle', gStage, { low: 0.55 });
      const stepChase = b.effect('Step chase', 'chase', gStep, { speed: 2, low: 0.3 });
      const stepTwinkle = b.effect('Step twinkle', 'sparkle', gStep, { size: 0.3 });
      const stageColours = b.effect('Stage colours', 'colorChase', gStage, { speed: 4 });
      const stageRainbow = b.effect('Stage rainbow', 'rainbow', gStage, { speed: 8 });
      const extra = [marquee, stage, spots, sky, steps, ceiling].flat();
      const out: [string[], Values][] = [[extra, { intensity: 0 }]];
      const up = (more: Values = {}): Values => ({ pan: 0.5, tilt: 0.5, zoom: 0, ...more });
      const l = b.list('Screening', { play: false });
      b.haze(hazer, 0.2);
      const m = b.machines(), fogShot = b.shot('Fog burst', lowFog, { fog: 1 }, 6, '6 s of low fog', '#8a94a3');
      b.cue(l, 'Walk-in', [...out, open(0), [house, on(1)], [walls, on(0.8, C.amber)], [marquee, on(0.8, C.gold)], [steps, on(0.6, C.amber)], [ceiling, on(0.4)]], { fade: 3, effects: [chase, stars] });
      b.cue(l, 'Doors open', [...out, open(0), [house, on(1)], [walls, on(1, C.gold)], [marquee, on(1, C.gold)], [stage, on(0.6, C.red)], [steps, on(0.8, C.gold)], [ceiling, on(0.6)]], { fade: 2, effects: [chase, glitter, wallFade] });
      b.cue(l, 'Preshow', [...out, open(0), [house, on(0.4)], [walls, on(0.6, C.purple)], [marquee, on(0.4, C.purple)], [steps, on(0.4, C.purple)], [ceiling, on(0.5)]], { fade: 5, effects: [stars] });
      b.cue(l, 'Trailers', [...out, open(1), [house, on(0.15)], [walls, on(0.3, C.blue)], [steps, on(0.3, C.blue)], [ceiling, on(0.3)]], { fade: 4, effects: [stars] });
      b.cue(l, 'Countdown', [...out, open(1), [house, on(0.1)], [walls, on(0.4, C.white)], [marquee, on(1, C.white)], [steps, on(0.5, C.white)]], { fade: 1, effects: [scan, stepChase] });
      b.cue(l, 'Feature', [...out, open(1), [house, on(0)], [walls, on(0)], [steps, on(0.15, C.blue)]], { fade: 8 });
      b.cue(l, 'Credits', [...out, open(1), [house, on(0.3)], [walls, on(0.3, C.deepBlue)], [steps, on(0.3, C.blue)], [ceiling, on(0.4)]], { fade: 5, effects: [stars] });
      b.cue(l, 'Intermission', [...out, open(0), [house, on(0.7)], [walls, on(0.7, C.magenta)], [marquee, on(1, C.magenta)], [steps, on(0.6, C.magenta)], [ceiling, on(0.6)]], { fade: 3, effects: [scan, glitter, wallFade] });
      b.cue(l, 'Exit', [...out, open(0), [house, on(1)], [walls, on(0.6, C.warm)], [marquee, on(0.6, C.gold)], [steps, on(0.8, C.warm)]], { fade: 3, effects: [chase, stepChase] });
      b.cue(l, 'Red carpet', [...out, open(0), [house, on(0.5)], [walls, on(0.8, C.red)], [marquee, on(1, C.gold)], [stage, on(0.8, C.red)], [steps, on(0.8, C.red)], [ceiling, on(0.8)],
        [spots, on(1, C.white, { pan: 0.5, tilt: 0.7, zoom: 0.05, gobo: gobo('Star') })], [sky, on(1, C.white, up())]], { fade: 2, effects: [chase, searchlight, glitter, skySearch] });
      b.cue(l, 'Hollywood searchlights', [...out, open(0), [house, on(0.2)], [walls, on(0.4, C.deepBlue)], [sky, on(1, C.white, up())], [marquee, on(0.8, C.gold)], [ceiling, on(0.6)]], { fade: 2, effects: [skySearch, chase, stars] });
      b.cue(l, 'Premiere applause', [...out, open(0), [house, on(0.8)], [walls, on(1, C.gold)], [marquee, on(1, C.gold)], [stage, on(1, C.white)], [steps, on(1, C.gold)], [ceiling, on(1)],
        [spots, on(1, C.white, { pan: 0.5, tilt: 0.6, zoom: 0.3 })], [sky, on(1, C.gold, up())]], { fade: 0.5, effects: [chase, glitter, stageColours, skyWeave], actions: fire(m.co2, m.sparks), note: 'CO2 and sparks' });
      b.cue(l, 'Awards night', [...out, open(0), [house, on(0.4)], [walls, on(1, C.gold)], [marquee, on(1, C.gold)], [stage, on(1, C.gold)], [spots, on(1, C.gold, { pan: 0.5, tilt: 0.62, zoom: 0.1, gobo: gobo('Star') })],
        [sky, on(1, C.gold, up())], [ceiling, on(0.8)]], { fade: 1, effects: [spotStar, skyCircles, marqFire, glitter], actions: fire(m.confetti), note: 'Confetti for the winner: the one shot of the night' });
      b.cue(l, 'Kids matinee', [...out, open(1), [house, on(0.8)], [walls, on(0.8, C.yellow)], [marquee, on(0.8)], [steps, on(0.8, C.green)], [ceiling, on(0.6)]], { fade: 2, effects: [scan, stageColours, wallRainbow], actions: fire(m.bubbles) });
      b.cue(l, 'Horror night', [...out, open(1), [house, on(0)], [walls, on(0.5, C.red)], [steps, on(0.2, C.red)], [marquee, on(0.3, C.red)]], { fade: 3, effects: [flicker], actions: fire(fogShot), note: 'Low fog creeping in' });
      b.cue(l, 'Sci-fi night', [...out, open(1), [house, on(0.1)], [walls, on(0.6, C.cyan)], [marquee, on(0.8, C.cyan)], [steps, on(0.4, C.cyan)], [ceiling, on(0.8)],
        [spots, on(0.8, C.cyan, { pan: 0.5, tilt: 0.65, zoom: 0.1, gobo: gobo('Spiral'), goboRotation: turn('gen-spotgobo', 0.8) })]], { fade: 3, effects: [stars, scan, searchlight, codeRain] });
      b.cue(l, 'Space opera', [...out, open(1), [house, on(0)], [walls, on(0.5, C.deepBlue)], [ceiling, on(1)], [spots, on(1, C.lavender, { pan: 0.5, tilt: 0.65, gobo: gobo('Star'), zoom: 0.3, prism: 1 })],
        [sky, on(0.8, C.ice, up())], [steps, on(0.3, C.purple)]], { fade: 4, effects: [ceilAurora, spotSpiro, skyWander, stars] });
      b.cue(l, 'Action movie', [...out, open(1), [house, on(0)], [walls, on(1)], [marquee, on(1, C.red)], [stage, on(1, C.red)], [steps, on(0.5, C.red)]], { fade: 0.5, effects: [police, marqMeteor] });
      b.cue(l, 'Western', [...out, open(1), [house, on(0.1)], [walls, on(0.7, C.amber)], [marquee, on(0.6, C.orange)], [steps, on(0.4, C.amber)], [stage, on(0.5, C.orange)]], { fade: 6, effects: [wallFire] });
      b.cue(l, 'Love story', [...out, open(1), [house, on(0.1)], [walls, on(0.6, C.pink)], [steps, on(0.4, C.pink)], [ceiling, on(0.5)], [spots, on(0.6, C.pink, { pan: 0.5, tilt: 0.65, gobo: gobo('Flower'), zoom: 0.3 })]], { fade: 6, effects: [spotKnot, stars, wallFade] });
      b.cue(l, 'Musical', [...out, open(1), [house, on(0.2)], [walls, on(1)], [marquee, on(1)], [stage, on(1)], [steps, on(0.6)], [ceiling, on(0.8)]], { fade: 2, effects: [wallRainbow, stageRainbow, chase, stepTwinkle] });
      b.cue(l, 'Silent film', [...out, open(1), [house, on(0.1)], [stage, on(0.6, C.warm)], [walls, on(0.3, C.amber)], [marquee, on(0.4, C.amber)]], { fade: 4, effects: [sepia] });
      b.cue(l, 'Deep sea', [...out, open(1), [house, on(0)], [walls, on(0.7, C.teal)], [ceiling, on(0.6)], [steps, on(0.3, C.blue)]], { fade: 6, effects: [wallOcean, ceilAurora] });
      b.s.settings.stage3d = { act: 'none' };   // (a premiere: no band on the 3D stage)
      // (in its own room, a real cinema: every light where a cinema has it, scenePlaces.ts)
      const done = b.done();
      placeIn(done, 'cinema');
      return done;
    },
  },
  {
    name: 'Bar', icon: 'palette', blurb: 'A cocktail bar with a dance floor: colour PARs, glowing shelves, an LED strip on the counter, a neon sign, heads, beams and the mirror ball. Twenty-two moods from daytime to the lock-in.',
    build: () => {
      const b = new Builder('Bar');
      // a cocktail bar with a dance floor: colour PARs on the ceiling rails, warm white over the
      // counter, the back bar's shelves lit from below, an LED strip along the counter's front, a
      // neon sign over the bottles, the dance floor's wash, heads and beams over it, pinspots on the
      // mirror ball, strobes, fog and a few machines for the big nights (one confetti shot)
      const pars = b.add('gen-drgbw', 10, 'PAR', 0.3);
      const warm = b.add('gen-wwcw', 4, 'Counter', 0.7, { x0: 0.25, x1: 0.75 });
      // long LED strips, 144 pixels each, the whole width of the back bar: one behind the bottles on
      // every shelf, one under the counter (on the box's pixel ports, a universe each, after the sign's two)
      const shelves = [12, 13, 14, 15].flatMap((u, i) => b.add('gen-strip144', 1, `Shelf strip ${i + 1}`, 0.12, { universe: u, x0: 0.5, x1: 0.5 }));
      const strip = b.add('gen-strip144', 1, 'Counter strip', 0.2, { universe: 16, x0: 0.5, x1: 0.5 });
      b.place(shelves, (f) => { f.dims = { w: 2 * BAR.counterX - 0.7 }; });
      b.place(strip, (f) => { f.dims = { w: 2 * BAR.counterX - 0.2 }; });
      const dance = b.add('gen-drgbwauvs', 6, 'Dance', 0.5, { x0: 0.2, x1: 0.8 });
      const heads = b.add('gen-mover8', 4, 'Head', 0.5, { x0: 0.04, x1: 0.96 });
      const beams = b.add('gen-roll', 2, 'Beam', 0.56, { x0: 0.4, x1: 0.6 });
      const pins = b.add('gen-dimmer', 2, 'Pinspot', 0.62, { x0: 0.42, x1: 0.58 });
      // (a pinspot's beam is a pencil, about 6°: a dimmer's 30° lit half the room past the mirror ball)
      b.place(pins, (f) => { f.beamDeg = [6, 6]; });
      // the mirror ball on a DMX motor: turning slowly all evening, faster on the party nights
      const ball = b.add('gen-mirrorball', 1, 'Mirror ball', 0.62, { x0: 0.5, x1: 0.5 });
      const spin = (s: number): [string[], Values] => [ball, { rollRotation: s ? (10 + s * 117) / 255 : 0 }];
      const strobes = b.add('gen-strobe', 2, 'Strobe', 0.5, { x0: 0.45, x1: 0.55 });
      // the neon sign over the back bar (an LED matrix on the box's pixel port)
      const sign = b.add('gen-matrix32x8', 1, 'Neon sign', 0.02, { universe: 10, x0: 0.5, x1: 0.5 });
      b.add('gen-fog', 1, 'Fog', 0.88, { x0: 0.08, x1: 0.08 });
      b.add('gen-bubbles', 1, 'Bubbles', 0.88, { x0: 0.92, x1: 0.92 });
      b.add('gen-confetti', 1, 'Confetti', 0.9, { x0: 0.3, x1: 0.3 });
      b.add('gen-co2', 1, 'CO2', 0.9, { x0: 0.7, x1: 0.7 });
      b.add('gen-sparks', 2, 'Sparks', 0.8, { x0: 0.15, x1: 0.85 });
      const gPar = b.group('PARs', pars);
      b.group('Counter', warm);
      const gShelf = b.group('Shelves', shelves), gStrip = b.group('Counter strip', strip), gDance = b.group('Dance floor', dance), gHead = b.group('Heads', heads);
      const gBeam = b.group('Beams', beams), gSign = b.group('Neon sign', sign);
      b.group('Pinspots', pins); const gStrobe = b.group('Strobes', strobes);
      const drift = b.effect('Slow colour drift', 'colorFade', gPar, { speed: 60, tempo: false, spread: 0.5, colors: [C.purple, C.magenta, C.deepBlue] });
      const parRainbow = b.effect('PAR rainbow', 'rainbow', gPar, { speed: 16 });
      const parChase = b.effect('PAR chase', 'colorChase', gPar, { speed: 2 });
      const parSunset = b.effect('PAR sunset', 'colorFade', gPar, { speed: 30, tempo: false, spread: 0.6, colors: [C.orange, C.pink, C.purple] });
      const aurora = b.effect('Shelf aurora', 'aurora', gShelf, {});
      const twinkle = b.effect('Shelf twinkles', 'twinkle', gShelf, {});
      const heart = b.effect('Shelf heartbeat', 'heartbeat', gShelf, {});
      const gradient = b.effect('Shelf gradient', 'gradientChase', gShelf, {});
      const plasma = b.effect('Shelf plasma', 'plasma', gShelf, {});
      const shelfFire = b.effect('Shelf fire', 'fire2012', gShelf, {});
      const meteors = b.effect('Strip meteors', 'meteorRain', gStrip, {});
      const stripWaves = b.effect('Strip colour waves', 'pride', gStrip, {});
      const stripScan = b.effect('Strip scanner', 'scanner', gStrip, {});
      const danceChase = b.effect('Dance colour chase', 'colorChase', gDance, { speed: 2 });
      const danceRainbow = b.effect('Dance rainbow', 'rainbow', gDance, { speed: 4 });
      const bally = b.effect('Heads ballyhoo', 'ballyhoo', gHead, {});
      const wander = b.effect('Heads wander', 'wander', gHead, { size: 0.3, speed: 8 });
      const weave = b.effect('Heads weave', 'weave', gHead, { size: 0.35, speed: 4 });
      const flower = b.effect('Heads flower', 'flower', gHead, { size: 0.3, speed: 8 });
      const beamFan = b.effect('Beam fan', 'fan', gBeam, { size: 0.6, speed: 8 });
      const beamCircles = b.effect('Beam mirror circles', 'mirrorCircles', gBeam, { size: 0.35, speed: 4 });
      const mirror = b.effect('Mirror ball sparkle', 'sparkle', gDance, { size: 0.4 });
      const strobeHit = b.effect('Strobe hits', 'strobe', gStrobe, { speed: 1 });
      const neon = b.effect('Neon: BAR', 'neonText', gSign, { text: 'BAR', speed: 8 });
      const cocktails = b.effect('Neon: cocktails', 'glitchText', gSign, { text: 'COCKTAILS', speed: 3 });
      const happy = b.effect('Neon: happy hour', 'typewriter', gSign, { text: 'HAPPY HOUR 5 TO 7', speed: 0.18 });
      const shots = b.effect('Neon: shots!', 'wordFlash', gSign, { text: 'SHOTS SHOTS SHOTS', speed: 1 });
      const cheers = b.effect('Neon: cheers', 'letterZoom', gSign, { text: 'CHEERS', speed: 2 });
      const open = b.effect('Neon: open', 'spinText', gSign, { text: 'OPEN', speed: 4 });
      const party = b.effect('Neon: party', 'wavyText', gSign, { text: 'PARTY TIME', speed: 1 });
      const signHearts = b.effect('Neon: hearts', 'risingHearts', gSign, {});
      const goal = b.effect('Neon: goal!', 'fallingLetters', gSign, { text: 'GOAL', speed: 2 });
      const extra = [shelves, strip, dance, heads, beams, pins, strobes, sign].flat();
      const out: [string[], Values][] = [[extra, { intensity: 0 }], spin(0.12)];
      const signOn = (lvl = 1): [string[], Values] => [sign, on(lvl)];
      const l = b.list('Moods', { play: false });
      const m = b.machines();
      b.cue(l, 'Daytime', [...out, [pars, on(0.5, C.warm)], [warm, on(0.9, undefined, { cct: 0.6 })], [shelves, on(0.4, C.warm)], signOn(0.6)], { fade: 10, effects: [open] });
      b.cue(l, 'After work', [...out, [pars, on(0.6, C.amber)], [warm, on(0.7, undefined, { cct: 0.35 })], [shelves, on(0.6, C.amber)], [strip, on(0.5, C.amber)], signOn(0.8)], { fade: 15, effects: [twinkle, neon] });
      b.cue(l, 'Evening', [...out, [pars, on(0.5, C.purple)], [warm, on(0.5, undefined, { cct: 0.2 })], [shelves, on(0.6)], [strip, on(0.5)], signOn()], { fade: 20, effects: [drift, aurora, stripWaves, neon] });
      b.cue(l, 'Late night', [...out, [pars, on(0.35, C.deepBlue)], [warm, on(0.3, undefined, { cct: 0.1 })], [shelves, on(0.4, C.deepBlue)], [strip, on(0.3, C.blue)], signOn(0.7)], { fade: 20, effects: [twinkle, neon] });
      b.cue(l, 'Happy hour', [...out, [pars, on(0.7, C.orange)], [warm, on(0.8, undefined, { cct: 0.4 })], [shelves, on(0.8)], [dance, on(0.4, C.orange)], [strip, on(0.8)], signOn()], { fade: 5, effects: [gradient, meteors, happy] });
      b.cue(l, 'Cocktail hour', [...out, [pars, on(0.6, C.teal)], [warm, on(0.6, undefined, { cct: 0.3 })], [shelves, on(0.7, C.teal)], [pins, on(0.6)], [strip, on(0.6, C.teal)], signOn()], { fade: 8, effects: [plasma, cocktails] });
      b.cue(l, 'Jazz night', [...out, [pars, on(0.4, C.amber)], [warm, on(0.4, undefined, { cct: 0.15 })], [shelves, on(0.3, C.amber)], [dance, on(0.5, C.blue)], [pins, on(0.4)], signOn(0.6)], { fade: 10, effects: [heart, neon] });
      b.cue(l, 'Blues', [...out, [pars, on(0.4, C.deepBlue)], [warm, on(0.25, undefined, { cct: 0.1 })], [shelves, on(0.4, C.blue)], [dance, on(0.4, C.deepBlue)], [heads, on(0.4, C.blue, { pan: 0.5, tilt: 0.6 })]], { fade: 8, effects: [wander, aurora] });
      b.cue(l, 'Rooftop sunset', [...out, [pars, on(0.8)], [warm, on(0.5, undefined, { cct: 0.15 })], [shelves, on(0.8, C.orange)], [strip, on(0.7, C.pink)], signOn()], { fade: 12, effects: [parSunset, shelfFire, cheers] });
      b.cue(l, 'Quiz night', [...out, [pars, on(0.7, C.cool)], [warm, on(0.9, undefined, { cct: 0.7 })], [shelves, on(0.6, C.cyan)], signOn()], { fade: 4, effects: [stripScan, open] });
      b.cue(l, 'Football', [...out, ...split(pars, C.red, C.white), [warm, on(0.8, undefined, { cct: 0.6 })], [shelves, on(1, C.red)], [strip, on(1)], signOn()], { fade: 1, effects: [parChase, stripScan, goal] });
      b.cue(l, 'Karaoke', [...out, spin(0.25), [pars, on(0.7, C.magenta)], [warm, on(0.5, undefined, { cct: 0.3 })], [shelves, on(0.8)], [dance, on(1, C.white)], [heads, on(1, C.white, { pan: 0.5, tilt: 0.6 })], signOn()],
        { fade: 2, effects: [gradient, mirror, party] });
      b.cue(l, 'Latin night', [...out, spin(0.35), [pars, on(0.8, C.orange)], [shelves, on(1, C.red)], [dance, on(1, C.yellow)], [heads, on(1, C.orange, { pan: 0.5, tilt: 0.62 })], [strip, on(1)], signOn()], { fade: 1, effects: [parChase, flower, danceChase, shelfFire, party] });
      b.cue(l, 'Disco', [...out, spin(0.55), [pars, on(0.8)], [shelves, on(1)], [dance, on(1)], [heads, on(1, C.white, { pan: 0.5, tilt: 0.65 })], [beams, on(1, C.white, { pan: 0.5, tilt: 0.62, zoom: 0, prism: 1 })], [pins, on(1)], [strip, on(1)]],
        { fade: 1, effects: [parRainbow, danceRainbow, beamCircles, stripWaves, mirror] });
      b.cue(l, 'Party', [...out, spin(0.4), [pars, on(0.8, C.purple)], [warm, on(0.3, undefined, { cct: 0.2 })], [shelves, on(1)], [dance, on(1, C.magenta)], [heads, on(1, C.cyan, { pan: 0.5, tilt: 0.65 })], [pins, on(1)],
        [beams, on(1, C.magenta, { pan: 0.5, tilt: 0.62, zoom: 0 })], [strip, on(1)], signOn()], { fade: 1, effects: [danceChase, bally, plasma, mirror, beamFan, party] });
      b.cue(l, 'Shots!', [...out, spin(0.7), [pars, on(1, C.red)], [shelves, on(1, C.red)], [dance, on(1, C.white)], [strobes, on(1, undefined, { strobe: 0.6 })], [heads, on(1, C.red, { pan: 0.5, tilt: 0.62 })], [strip, on(1, C.red)], signOn()],
        { fade: 0, effects: [strobeHit, weave, shots, meteors] });
      b.cue(l, 'Ladies\' night', [...out, spin(0.35), [pars, on(0.8, C.pink)], [shelves, on(0.9, C.magenta)], [dance, on(1, C.pink)], [heads, on(1, C.pink, { pan: 0.5, tilt: 0.62 })], [strip, on(0.9, C.pink)], signOn()], { fade: 2, effects: [weave, danceChase, signHearts, stripWaves] });
      b.cue(l, 'Birthday!', [...out, spin(0.45), [pars, on(1, C.pink)], [warm, on(0.6, undefined, { cct: 0.4 })], [shelves, on(1)], [dance, on(1, C.gold)], [heads, on(1, C.gold, { pan: 0.5, tilt: 0.6 })], [pins, on(1)], signOn()],
        { fade: 0.5, effects: [danceChase, bally, mirror, cheers], actions: fire(m.confetti, m.sparks), note: 'Confetti and sparks with the cake: the one confetti shot' });
      b.cue(l, 'Lock-in', [...out, [pars, on(0.2, C.red)], [warm, on(0.2, undefined, { cct: 0.05 })], [shelves, on(0.5, C.red)], [strip, on(0.3, C.red)]], { fade: 10, effects: [shelfFire] });
      b.cue(l, 'Last call', [...out, [pars, on(0.6, C.amber)], [warm, on(0.8, undefined, { cct: 0.5 })], [shelves, on(0.5, C.amber)], signOn()], { fade: 5, effects: [cheers] });
      b.cue(l, 'Lights up', [...out, spin(0), [pars, on(1, C.white)], [warm, on(1, undefined, { cct: 0.8 })], [shelves, on(0.6, C.white)], [dance, on(1, C.white)]], { fade: 3 });
      // (in its own room, a bar: the counter, the back bar, the dance floor; scenePlaces.ts)
      const done = b.done();
      placeIn(done, 'bar');
      return done;
    },
  },
  {
    name: 'Wedding', icon: 'heart', blurb: 'A ballroom: uplights all round, a pinspot on every table, heads, spots and beams over the dance floor, an LED sign and a heart panel, low fog and cold sparks. Twenty-four looks from the guests arriving to the send-off.',
    build: () => {
      const b = new Builder('Wedding');
      // a ballroom done properly: uplights all round the walls, a pinspot on every table, heads, spots
      // and beam heads on the pipes over the dance floor, its own lights, the head table and the
      // cake, the chandeliers, an LED sign over the head table and a heart panel on the DJ's table,
      // haze, low fog, cold sparks (one confetti shot, for the bouquet)
      const ups = b.add('gen-drgbw', 16, 'Uplight', 0.1);
      b.place(ups, (f) => { f.beamDeg = [36, 36]; });       // (uplights: a wide wash up the wall)
      const pins = b.add('gen-dimmer', 13, 'Pinspot', 0.5);
      // (pinspots on the centrepieces: a pencil of light each, as a real pinspot's)
      b.place(pins, (f) => { f.beamDeg = [8, 8]; });
      const spots = b.add('gen-spotgobo', 4, 'Spot', 0.3, { x0: 0.35, x1: 0.65 });
      const heads = b.add('gen-wash', 8, 'Head', 0.3, { x0: 0.15, x1: 0.85 });
      const beams = b.add('gen-roll', 4, 'Beam', 0.3, { x0: 0.4, x1: 0.6 });
      const dance = b.add('gen-drgbwauvs', 6, 'Dance', 0.6, { x0: 0.25, x1: 0.75 });
      const top = b.add('gen-wwcw', 2, 'Head table', 0.05, { x0: 0.4, x1: 0.6 });
      const cake = b.add('gen-dimmer', 1, 'Cake', 0.05, { x0: 0.85, x1: 0.85 });
      b.place(cake, (f) => { f.beamDeg = [12, 12]; });
      const chand = b.add('gen-dimmer', 3, 'Chandelier', 0.5, { x0: 0.2, x1: 0.8 });
      // the LED sign and the heart panel, on the box's pixel ports (universes 10 and up)
      const sign = b.add('gen-matrix32x8', 1, 'Sign', 0.02, { universe: 10, x0: 0.5, x1: 0.5 });
      const hearts = b.add('gen-matrix16x16', 1, 'Heart panel', 0.05, { universe: 12, x0: 0.15, x1: 0.15 });
      const hazer = b.add('gen-hazer', 1, 'Hazer', 0.95, { x0: 0.95, x1: 0.95 });
      const lowFog = b.add('gen-fog', 1, 'Low fog', 0.2, { x0: 0.3, x1: 0.3 });
      b.add('gen-sparks', 4, 'Sparks', 0.2, { x0: 0.3, x1: 0.7 });
      b.add('gen-bubbles', 1, 'Bubbles', 0.6, { x0: 0.7, x1: 0.7 });
      b.add('gen-confetti', 1, 'Confetti', 0.6, { x0: 0.5, x1: 0.5 });
      const gUp = b.group('Uplights', ups), gPin = b.group('Pinspots', pins), gHead = b.group('Heads', heads), gDance = b.group('Dance floor', dance);
      const gSpot = b.group('Spots', spots), gBeam = b.group('Beams', beams), gSign = b.group('Sign', sign), gHearts = b.group('Heart panel', hearts);
      b.group('Head table', top); b.group('Cake', cake); b.group('Chandeliers', chand);
      const blush = { r: 1, g: 0.55, b: 0.6 }, champagne = { r: 1, g: 0.86, b: 0.6 };
      // the effects: the walls, the tables, the heads (a heart drawn with the beams), the beams, the
      // dance floor, and words and hearts on the sign and the panel
      const fade = b.effect('Uplights slow colours', 'colorFade', gUp, { speed: 40, tempo: false, spread: 0.6, colors: [blush, C.lavender, C.amber] });
      const chase = b.effect('Uplight colour chase', 'colorChase', gUp, { speed: 2 });
      const rainbow = b.effect('Uplight rainbow', 'rainbow', gUp, { speed: 8 });
      const ocean = b.effect('Uplights ocean', 'ocean', gUp, {});
      const gradient = b.effect('Uplights gradient', 'gradient', gUp, { speed: 16, colors: [C.gold, blush, C.lavender] });
      const breathe = b.effect('Uplights breathing', 'pulse', gUp, { speed: 8, tempo: false, low: 0.4, spread: 0.5 });
      const twinkle = b.effect('Pinspots twinkle', 'sparkle', gPin, { size: 0.3 });
      const candles = b.effect('Candlelight', 'candle', gPin, { low: 0.5 });
      const bally = b.effect('Heads ballyhoo', 'ballyhoo', gHead, {});
      const circle = b.effect('Heads slow circles', 'circle', gHead, { size: 0.25, speed: 16 });
      const fig8 = b.effect('Heads figure eight', 'figure8', gHead, {});
      const heart = b.effect('Heads draw a heart', 'heart', gHead, { size: 0.3, speed: 8 });
      const flower = b.effect('Heads flower', 'flower', gHead, { size: 0.3, speed: 8 });
      const wander = b.effect('Heads wander', 'wander', gHead, { size: 0.3, speed: 8 });
      const star = b.effect('Spots star', 'star', gSpot, { size: 0.3, speed: 10 });
      const spiro = b.effect('Spots spirograph', 'spirograph', gSpot, { size: 0.35, speed: 24 });
      const beamFan = b.effect('Beam fan', 'fan', gBeam, { size: 0.6, speed: 8 });
      const mirror = b.effect('Beam mirror circles', 'mirrorCircles', gBeam, { size: 0.35, speed: 4 });
      const stepper = b.effect('Beam step', 'step', gBeam, { size: 0.5, speed: 4 });
      const danceChase = b.effect('Dance colour chase', 'colorChase', gDance, { speed: 2 });
      const danceRainbow = b.effect('Dance rainbow', 'rainbow', gDance, { speed: 4 });
      const married = b.effect('Just married', 'sparkleText', gSign, { text: 'JUST MARRIED', speed: 4 });
      const love = b.effect('Love in neon', 'neonText', gSign, { text: 'LOVE', speed: 8 });
      const mrmrs = b.effect('Mr and Mrs', 'letterZoom', gSign, { text: 'MR & MRS', speed: 2 });
      const welcome = b.effect('Welcome', 'typewriter', gSign, { text: 'WELCOME TO OUR WEDDING', speed: 0.18 });
      const danceWord = b.effect('Dance!', 'wordFlash', gSign, { text: 'DANCE DANCE DANCE', speed: 1 });
      const signConfetti = b.effect('Sign confetti', 'confettiFall', gSign, { speed: 6 });
      const rising = b.effect('Rising hearts', 'risingHearts', gHearts, { speed: 6 });
      const bigHeart = b.effect('Beating heart', 'bigHeart', gHearts, { speed: 2 });
      const vortex = b.effect('Heart vortex', 'vortex', gHearts, { speed: 4 });
      const head = (pan: number, tilt: number, more: Values = {}): Values => ({ pan, tilt, ...more });
      const room: [string[], Values][] = [[[...spots, ...heads, ...beams, ...dance, ...sign, ...hearts], { intensity: 0 }]];
      const l = b.list('Wedding', { play: false });
      b.haze(hazer);
      const m = b.machines(), fogShot = b.shot('Fog burst', lowFog, { fog: 1 }, 8, '8 s of low fog', '#8a94a3');
      const signOn = (lvl = 1): [string[], Values] => [sign, on(lvl)], heartsOn = (lvl = 1): [string[], Values] => [hearts, on(lvl)];
      b.cue(l, 'Guests arrive', [...room, [ups, on(0.7, C.amber)], [pins, on(0.8)], [chand, on(0.8)], [top, on(0.5, undefined, { cct: 0.2 })], [cake, on(0.6)], signOn(0.8)], { fade: 10, effects: [welcome, breathe] });
      b.cue(l, 'Welcome drinks', [...room, [ups, on(0.8, champagne)], [pins, on(0.7)], [chand, on(0.7)], [top, on(0.5, undefined, { cct: 0.25 })], signOn(0.8), heartsOn(0.6)], { fade: 8, effects: [gradient, twinkle, love, rising] });
      b.cue(l, 'Grand entrance', [...room, [ups, on(1, blush)], [pins, on(0.5)], [chand, on(0.2)], [spots, on(1, C.white, head(0.5, 0.75, { zoom: 0.1, gobo: gobo('Star') }))],
        [heads, on(1, C.white, head(0.5, 0.7, { zoom: 0.3 }))], [top, on(0.6, undefined, { cct: 0.27 })], signOn(), heartsOn()], { fade: 2, effects: [bally, married, bigHeart], actions: fire(m.bubbles), note: 'Bubbles as they come in' });
      b.cue(l, 'Dinner', [...room, [ups, on(0.6, C.lavender)], [pins, on(1)], [chand, on(0.5)], [top, on(0.7, undefined, { cct: 0.18 })], [cake, on(0.6)], signOn(0.5)], { fade: 15, effects: [fade, love] });
      b.cue(l, 'Candlelight', [...room, [ups, on(0.35, C.amber)], [pins, on(0.8)], [chand, on(0.15)], [top, on(0.5, undefined, { cct: 0.1 })], [cake, on(0.4)]], { fade: 12, effects: [candles] });
      b.cue(l, 'Speeches', [...room, [ups, on(0.4, C.amber)], [pins, on(0.6)], [chand, on(0.3)], [top, on(1, undefined, { cct: 0.4 })], signOn(0.6)], { fade: 5, effects: [mrmrs] });
      b.cue(l, 'Champagne toast', [...room, [ups, on(0.9, champagne)], [pins, on(0.9)], [chand, on(0.6)], [top, on(0.9, undefined, { cct: 0.3 })], [spots, on(0.8, champagne, head(0.5, 0.7, { gobo: gobo('Dots'), zoom: 0.3 }))], signOn()], { fade: 2, effects: [twinkle, star, married] });
      b.cue(l, 'Cake cutting', [...room, [ups, on(0.5, blush)], [pins, on(0.3)], [chand, on(0.2)], [cake, on(1)], [top, on(0.4, undefined, { cct: 0.14 })], heartsOn()], { fade: 4, effects: [bigHeart] });
      b.cue(l, 'First dance', [...room, [ups, on(0.5, C.lavender)], [pins, on(0.2)], [chand, on(0)], [spots, on(1, C.white, head(0.5, 0.82, { zoom: 0.2, gobo: gobo('Flower'), goboRotation: turn('gen-spotgobo', 0.3) }))],
        [heads, on(0.7, blush, head(0.5, 0.8, { zoom: 0.6 }))], heartsOn()], { fade: 6, effects: [circle, rising], actions: fire(fogShot, m.sparks), note: 'Low fog, cold sparks as it starts' });
      b.cue(l, 'Love story', [...room, [ups, on(0.7, C.pink)], [pins, on(0.3)], [heads, on(1, C.pink, head(0.5, 0.78, { zoom: 0.2 }))], [spots, on(0.8, blush, head(0.5, 0.8, { gobo: gobo('Flower'), zoom: 0.3 }))], signOn(), heartsOn()],
        { fade: 4, effects: [heart, flower, love, rising, gradient] });
      b.cue(l, 'Parents\' dance', [...room, [ups, on(0.6, C.amber)], [pins, on(0.4)], [chand, on(0.3)], [heads, on(0.7, C.warm, head(0.5, 0.8, { zoom: 0.7 }))], heartsOn(0.7)], { fade: 5, effects: [circle, bigHeart, breathe] });
      b.cue(l, 'Party', [...room, [ups, on(1)], [pins, on(0.2)], [chand, on(0)], [heads, on(1, C.magenta, head(0.5, 0.75, { zoom: 0.4 }))], [dance, on(1, C.cyan)], [beams, on(1, C.cyan, head(0.5, 0.65, { zoom: 0 }))], signOn(), heartsOn()],
        { fade: 1, effects: [chase, bally, danceChase, beamFan, danceWord, vortex] });
      b.cue(l, 'Disco fever', [...room, [ups, on(1, C.purple)], [heads, on(1, C.white, head(0.5, 0.7, { zoom: 0.2 }))], [beams, on(1, C.white, head(0.5, 0.62, { zoom: 0, prism: 1 }))], [dance, on(1)], [spots, on(1, C.white, head(0.5, 0.7, { gobo: gobo('Dots'), zoom: 0.1, prism: 1 }))], heartsOn()],
        { fade: 0.5, effects: [mirror, spiro, danceRainbow, rainbow, vortex] });
      b.cue(l, 'Golden hour', [...room, [ups, on(0.9, C.gold)], [pins, on(0.5)], [chand, on(0.4)], [heads, on(0.8, C.amber, head(0.5, 0.75, { zoom: 0.8 }))], [dance, on(0.6, C.amber)], signOn(0.7)], { fade: 6, effects: [gradient, wander, love] });
      b.cue(l, 'Starry night', [...room, [ups, on(0.4, C.deepBlue)], [pins, on(0.2)], [spots, on(1, C.ice, head(0.5, 0.8, { gobo: gobo('Star'), goboRotation: turn('gen-spotgobo', 0.2), zoom: 0.4, prism: 1 }))],
        [heads, on(0.5, C.deepBlue, head(0.5, 0.8, { zoom: 1 }))]], { fade: 6, effects: [star, twinkle, ocean] });
      b.cue(l, 'Slow dance', [...room, [ups, on(0.6, C.purple)], [pins, on(0.3)], [heads, on(0.6, C.pink, head(0.5, 0.8, { zoom: 0.7 }))], [dance, on(0.3, C.deepBlue)], heartsOn(0.7)], { fade: 4, effects: [circle, twinkle, ocean, rising] });
      b.cue(l, 'Throwback hits', [...room, [ups, on(1)], [dance, on(1)], [heads, on(1, C.white, head(0.5, 0.72, { zoom: 0.3 }))], [beams, on(1, C.magenta, head(0.5, 0.62, { zoom: 0 }))], signOn()], { fade: 1, effects: [rainbow, danceRainbow, fig8, stepper, danceWord] });
      b.cue(l, 'Conga line', [...room, [ups, on(1, C.orange)], [dance, on(1, C.yellow)], [heads, on(1, C.orange, head(0.5, 0.72, { zoom: 0.4 }))], [pins, on(0.3)]], { fade: 1, effects: [chase, danceChase, bally] });
      b.cue(l, 'Bouquet toss', [...room, [ups, on(1, C.white)], [pins, on(1)], [chand, on(0.6)], [heads, on(1, C.white, head(0.5, 0.75, { zoom: 0.2 }))], [dance, on(1, C.white)], signOn()], { fade: 0.5, effects: [signConfetti], actions: fire(m.confetti), note: 'Confetti as she throws: the one shot of the night' });
      b.cue(l, 'Photo time', [...room, [ups, on(0.7, C.warm)], [pins, on(0.8)], [chand, on(1)], [top, on(1, undefined, { cct: 0.4 })], [dance, on(0.8, C.white)], signOn()], { fade: 3, effects: [married] });
      b.cue(l, 'Last dance', [...room, [ups, on(1, C.gold)], [heads, on(1, C.gold, head(0.5, 0.75, { zoom: 0.3 }))], [dance, on(1, C.gold)], [pins, on(0.6)], [beams, on(0.8, C.gold, head(0.5, 0.65, { zoom: 0 }))], heartsOn()],
        { fade: 2, effects: [rainbow, fig8, beamFan, bigHeart], actions: fire(m.sparks), note: 'Cold sparks' });
      b.cue(l, 'Sparkler send-off', [...room, [ups, on(0.8, champagne)], [pins, on(0.5)], [chand, on(0.4)], [heads, on(0.8, C.white, head(0.5, 0.7, { zoom: 0.5 }))], signOn()], { fade: 2, effects: [married, twinkle], actions: fire(m.sparks), note: 'Cold sparks as they leave' });
      b.cue(l, 'Lights up', [...room, [ups, on(0.5, C.warm)], [pins, on(0.6)], [chand, on(1)], [top, on(0.8, undefined, { cct: 0.36 })]], { fade: 6 });
      // (in its own room, a ballroom: every light where a wedding has it, scenePlaces.ts)
      const done = b.done();
      placeIn(done, 'ballroom');
      return done;
    },
  },
];

// The Theatre template's play as it was first written: every cue sets every light (a look each).
// The template makes it track (model/tracking.ts onlyChanges); the tests play both and compare.
export function theatreAsLooks(): Show {
  const b = new Builder('Opening night');   // (not "Play": the show's name read like a button)
  // a big stage's rig: the front-of-house bar, profiles with gobos on the box booms at the sides
  // of the house, specials, moving spots and washes on the electrics, cyc floods, booms in the
  // wings, footlights, ground rows, lightning strobes, the house lights; the house curtain and
  // four drops on fly bars; fog, haze and a few machines (confetti only in the finale)
  const front = b.add('gen-dimmer', 10, 'Front', 0.7, { x0: 0.1, x1: 0.9 });
  const gobos = b.add('gen-profile', 4, 'Gobo', 0.62, { x0: 0.02, x1: 0.98 });
  const cyc = b.add('gen-rgbw', 8, 'Cyc', 0.06, { x0: 0.12, x1: 0.88 });
  // (cyc floods: a wide wash each, side by side they light the cyc from top to bottom)
  b.place(cyc, (f) => { f.beamDeg = [80, 80]; });
  // over the audience, between the footlights (so the names don't meet)
  const house = b.add('gen-dimmer', 4, 'House', 0.86, { x0: 0.2, x1: 0.8 });
  const side = b.add('gen-drgbw', 8, 'Boom', 0.38, { x0: 0.03, x1: 0.97 });
  const specials = b.add('gen-dimmer', 8, 'Special', 0.54, { x0: 0.15, x1: 0.85 });
  const spots = b.add('gen-spotgobo', 8, 'Spot', 0.38, { x0: 0.15, x1: 0.85 });
  // (the washes, the footlights and the ground rows on the box's second universe)
  const washes = b.add('gen-wash', 8, 'Wash', 0.54, { universe: 1, x0: 0.1, x1: 0.9 });
  const foot = b.add('gen-bar8', 6, 'Footlight', 0.86, { universe: 1, x0: 0.15, x1: 0.85 });
  const ground = b.add('gen-bar12', 6, 'Ground row', 0.22, { universe: 1, x0: 0.15, x1: 0.85 });
  const lightningStrobe = b.add('gen-strobe', 2, 'Lightning', 0.06, { x0: 0.4, x1: 0.6 });
  const blinders = b.add('gen-blinder2', 2, 'Blinder', 0.86, { x0: 0.06, x1: 0.94 });
  const fog = b.add('gen-fog', 1, 'Fog', 0.22, { x0: 0.06, x1: 0.06 });
  const hazer = b.add('gen-hazer', 1, 'Hazer', 0.06, { x0: 0.94, x1: 0.94 });
  b.add('gen-confetti', 1, 'Confetti', 0.86, { x0: 0.5, x1: 0.5 });
  b.add('gen-co2', 2, 'CO2', 0.22, { x0: 0.9, x1: 0.94 });
  b.add('gen-sparks', 2, 'Sparks', 0.7, { x0: 0.05, x1: 0.95 });
  b.at(b.add('gen-flame', 2, 'Flame', 0.22), 0.22, [0.375, 0.625]);
  b.add('gen-bubbles', 1, 'Bubbles', 0.06, { x0: 0.06, x1: 0.06 });
  // the stage machinery: the house curtain (flown out on its winch) and four fly bars upstage, each
  // with a painted drop (on MACHINERY_UNIVERSE: moving on the 3D stage, nothing to a real motor
  // until a box plays it)
  const curtain = b.add('gen-flycurtain', 1, 'House curtain', 0.7, { x0: 0.5, x1: 0.5, universe: MACHINERY_UNIVERSE });
  const flys = b.add('gen-flybar', 4, 'Fly', 0.3, { universe: MACHINERY_UNIVERSE });
  b.place(curtain, (f) => { f.cloth = { w: THEATRE.arch.w + 0.6, h: THEATRE.arch.h + 0.25 }; });
  b.place(flys, (f, i) => { f.cloth = { w: THEATRE.drop.w, h: THEATRE.drop.h, picture: ['forest', 'castle', 'stars', 'city'][i] }; });
  // (which drop is in: the others flown out; none: all out)
  const drop = (k: number | null): [string[], Values][] => flys.map((id, i) => [[id], { hoist: i === k ? 1 : 0 }]);
  const open = (v: number): [string[], Values] => [curtain, { hoist: v }];
  b.group('Front', front); const gCyc = b.group('Cyc', cyc); b.group('House', house);
  const gBoom = b.group('Booms', side); const gSpecial = b.group('Specials', specials); b.group('Gobos', gobos);
  const gSpot = b.group('Spots', spots), gWash = b.group('Washes', washes), gFoot = b.group('Footlights', foot), gGround = b.group('Ground row', ground);
  const storm = b.effect('Storm', 'lightning', gCyc, { size: 0.7 });
  const flash = b.effect('Lightning strobe', 'lightning', b.group('Lightning', lightningStrobe), { size: 0.7 });
  const aurora = b.effect('Aurora on the cyc', 'aurora', gGround, {});
  const stars = b.effect('Stars', 'twinkle', gGround, {});
  const hearth = b.effect('Fireplace', 'fire2012', gGround, {});
  const rain = b.effect('Rain on the cyc', 'rain', gGround, {});
  const groundFireworks = b.effect('Fireworks on the cyc', 'fireworks', gGround, {});
  const marquee = b.effect('Footlight chase', 'theater', gFoot, {});
  const footPulse = b.effect('Footlights breathing', 'pulse', gFoot, { speed: 4, low: 0.3 });
  const waltz = b.effect('Spots waltz', 'circle', gSpot, { size: 0.3, speed: 6 });
  const search = b.effect('Spots searchlight', 'searchlight', gSpot, { size: 0.45, speed: 12, spread: 0.5 });
  const spotStar = b.effect('Spots star', 'star', gSpot, { size: 0.25, speed: 10 });
  const spotKnot = b.effect('Spots knot', 'knot', gSpot, { size: 0.25, speed: 12 });
  const drift = b.effect('Cyc drift', 'colorFade', gCyc, { speed: 30, tempo: false, spread: 0.5, colors: [C.deepBlue, C.purple, C.blue] });
  const cycWaves = b.effect('Cyc colour waves', 'gradient', gCyc, { speed: 16, colors: [C.orange, C.magenta, C.purple] });
  const cycSea = b.effect('Cyc sea', 'ocean', gCyc, {});
  const sway = b.effect('Washes sway', 'swing', gWash, { size: 0.15, speed: 8 });
  const wander = b.effect('Washes wander', 'wander', gWash, { size: 0.2, speed: 10 });
  const boomChase = b.effect('Booms chase', 'colorChase', gBoom, { speed: 1, colors: [C.red, C.orange, C.white] });
  const twinkleSpecials = b.effect('Specials twinkle', 'sparkle', gSpecial, { size: 0.4 });
  const extra = [side, specials, spots, washes, foot, ground, lightningStrobe, blinders, gobos].flat();
  const out: [string[], Values][] = [[extra, { intensity: 0 }]];
  const down = (more: Values = {}): Values => ({ pan: 0.5, tilt: 0.5, ...more });
  // (the gobo profiles: a breakup pattern on the stage)
  const gb = (dress: Parameters<typeof profile>[0], more: Values = {}): Values => ({ pan: 0.5, tilt: 0.5, zoom: 0.4, focus: 0.5, ...profile(dress), ...more });
  // the house list goes round (full, half, out, full again); show cues call its cues by name
  const hl = b.list('House lights', { priority: 'high', color: '#ffaa1c', releaseTime: 8, end: 'loop' });
  const hFull = b.cue(hl, 'House full', [[house, on(1)]], { fade: 3 });
  b.cue(hl, 'House half', [[house, on(0.5)]], { fade: 5 });
  const hOut = b.cue(hl, 'House out', [[house, on(0)]], { fade: 8 });
  const show = b.list('Show', { record: 'changes' });   // (a new play records only changes: the cues track, R22-4)
  b.haze(hazer, 0.25);
  const fogShot = b.shot('Fog burst', fog, { fog: 1 }, 5, '5 s of fog', '#8a94a3');
  const m = b.machines();
  // (the first scene's drop already in behind the closed curtain, as a crew sets it before the doors open)
  b.cue(show, 'Preset', [...out, open(0), ...drop(0), [front, on(0.18)], [cyc, on(0.4, C.deepBlue)], [ground, on(0.3, C.deepBlue)]], { fade: 3, note: 'Audience coming in', actions: [{ do: 'goto', list: hl.id, cue: hFull.id }] });
  b.cue(show, 'Curtain up', [...out, open(1), ...drop(0), [front, on(0.3)], [cyc, on(0.6, C.warm)], [side, on(0.4, C.warm)], [foot, on(0.5, C.warm)]], { fade: 8, effects: [footPulse], actions: [{ do: 'goto', list: hl.id, cue: hOut.id }], note: 'House lights out, the curtain goes' });
  b.cue(show, 'Scene 1', [...out, open(1), ...drop(0), [front, on(0.51)], [cyc, on(0.7, C.warm)], [side, on(0.6, C.warm)], [ground, on(0.5, C.amber)]], { fade: 4, actions: [{ do: 'goto', list: hl.id, cue: hOut.id }], note: 'House lights fade out with it' });
  b.cue(show, 'Forest', [...out, open(1), ...drop(0), [front, on(0.3)], [cyc, on(0.7, C.green)], [side, on(0.5, C.green)], [ground, on(0.6, C.teal)],
    [gobos, on(1, C.white, gb({ gobo: 'Leaves', spin: 0.15 }))], [washes, on(0.4, C.green, down({ zoom: 1 }))]], { fade: 6, effects: [wander] });
  b.cue(show, 'Night', [...out, open(1), ...drop(2), [front, on(0.18)], [cyc, on(0.6, C.blue)], [side, on(0.3, C.deepBlue)], [ground, on(0.6)], [washes, on(0.3, C.deepBlue, down({ zoom: 1 }))], [specials, on(0.3)]], { fade: 6, effects: [stars, twinkleSpecials] });
  b.cue(show, 'Moonlight', [...out, open(1), ...drop(2), [front, on(0.12)], [cyc, on(0.5, C.ice)], [side, on(0.4, C.ice)], [gobos, on(0.8, C.ice, gb({ gobo: 'Water', spin: 0.1 }))], [ground, on(0.4, C.blue)]], { fade: 8, effects: [cycSea] });
  b.cue(show, 'Sunrise', [...out, open(1), ...drop(1), [front, on(0.48)], [cyc, on(1, C.orange)], [side, on(0.7, C.gold)], [ground, on(1, C.orange)], [washes, on(0.5, C.amber, down({ zoom: 1 }))]], { fade: 10, effects: [cycWaves] });
  b.cue(show, 'Castle', [...out, open(1), ...drop(1), [front, on(0.42)], [cyc, on(0.8, C.gold)], [side, on(0.8, C.gold)], [ground, on(0.7, C.amber)], [foot, on(0.6, C.gold)],
    [spots, on(1, C.gold, down({ tilt: 0.42, gobo: gobo('Flower'), zoom: 0.4 }))]], { fade: 5, effects: [marquee] });
  b.cue(show, 'Storm', [...out, open(1), ...drop(null), [front, on(0.15)], [cyc, on(0.35, C.deepBlue)], [side, on(0.4, C.ice)], [ground, on(0.5)], [lightningStrobe, on(0)], [washes, on(0.4, C.deepBlue, down({ zoom: 0.8 }))]],
    { fade: 2, effects: [storm, flash, rain, sway], actions: [{ do: 'start', list: fogShot.id }], note: 'Thunder on the sound cue, fog with it' });
  b.cue(show, 'Escape', [...out, open(1), ...drop(3), [front, on(0.09)], [cyc, on(0.3, C.deepBlue)], [spots, on(1, C.white, down({ tilt: 0.6, zoom: 0 }))], [side, on(0.3, C.blue)]], { fade: 2, effects: [search] });
  b.cue(show, 'Dream', [...out, open(1), ...drop(2), [front, on(0.12, undefined)], [cyc, on(0.6, C.lavender)], [ground, on(0.8)], [specials, on(0.5)],
    [spots, on(0.8, C.lavender, down({ tilt: 0.55, gobo: gobo('Star'), goboRotation: turn('gen-spotgobo', 0.4), zoom: 0.4, focus: 0.5 }))], [washes, on(0.5, C.purple, down({ zoom: 1 }))]],
  { fade: 8, effects: [aurora, drift, waltz, spotKnot], actions: fire(m.bubbles), note: 'Bubbles with the music' });
  b.cue(show, 'Snow', [...out, open(1), ...drop(2), [front, on(0.24, undefined)], [cyc, on(0.7, C.ice)], [side, on(0.5, C.cool)], [gobos, on(1, C.white, gb({ gobo2: 'Snowflake', gobo: 'Stars', spin: 0.2 }))], [ground, on(0.5, C.ice)]], { fade: 6, effects: [stars, wander] });
  b.cue(show, 'Ballroom', [...out, open(1), ...drop(3), [front, on(0.42)], [cyc, on(0.8, C.gold)], [side, on(0.8, C.warm)], [ground, on(0.6, C.amber)],
    [spots, on(1, C.white, down({ tilt: 0.6, gobo: gobo('Dots'), prism: 1, zoom: 0.5 }))], [washes, on(0.6, C.gold, down({ zoom: 0.7 }))]], { fade: 4, effects: [waltz, spotStar] });
  b.cue(show, 'Underwater', [...out, open(1), ...drop(null), [front, on(0.12)], [cyc, on(0.8, C.teal)], [side, on(0.4, C.cyan)], [gobos, on(1, C.cyan, gb({ gobo: 'Water', spin: 0.3 }))], [washes, on(0.5, C.blue, down({ zoom: 1 }))]], { fade: 6, effects: [cycSea, wander] });
  b.cue(show, 'Fireside', [...out, open(1), ...drop(0), [front, on(0.21, undefined)], [cyc, on(0.3, C.red)], [specials, on(0.6)], [ground, on(1)], [side, on(0.4, C.orange)]],
    { fade: 5, effects: [hearth], actions: fire(m.flame), note: 'Flames on the bang' });
  b.cue(show, 'Battle', [...out, open(1), ...drop(1), [front, on(0.3)], [cyc, on(1, C.red)], [side, on(1, C.red)], [ground, on(1, C.red)], [lightningStrobe, on(0)],
    [washes, on(1, C.red, down({ tilt: 0.6, zoom: 0.3 }))], [spots, on(1, C.white, down({ tilt: 0.65, zoom: 0.05 }))]], { fade: 0.5, effects: [boomChase, flash, search, groundFireworks], actions: fire(m.co2, m.sparks), note: 'CO2 and sparks on the charge' });
  b.cue(show, 'Finale', [...out, open(1), ...drop(null), [front, on(0.6)], [cyc, on(1, C.magenta)], [side, on(1, C.white)], [ground, on(1)], [foot, on(1, C.gold)], [blinders, on(1)],
    [spots, on(1, C.white, down({ tilt: 0.7, zoom: 0.1 }))], [washes, on(1, C.pink, down({ tilt: 0.6, zoom: 0.4 }))]],
  { fade: 1, effects: [marquee, waltz, groundFireworks], actions: fire(m.confetti, m.sparks), note: 'Confetti and sparks on the last note: the one confetti shot' });
  b.cue(show, 'Bows', [...out, open(1), [front, on(0.6)], [cyc, on(0.8, C.warm)], [side, on(0.8, C.warm)], [foot, on(1, C.gold)], [ground, on(0.6, C.amber)]], { fade: 2, effects: [marquee] });
  b.cue(show, 'End', [[[...front, ...cyc, ...extra], on(0)], open(0), ...drop(null)], { fade: 3, actions: [{ do: 'goto', list: hl.id, cue: hFull.id }], note: 'House lights up with it' });
  // the play's acts and scenes: a heading over each scene's first cue, a block there (R36-3)
  const SCENES: Record<string, string> = { 'Scene 1': 'Act 1, scene 1: The forest', Night: 'Act 1, scene 2: Night', Sunrise: 'Act 1, scene 3: The castle', Storm: 'Act 2, scene 1: The storm',
    Dream: 'Act 2, scene 2: The dream', Ballroom: 'Act 2, scene 3: The ball', Fireside: 'Act 3: Home', Finale: 'Curtain call' };
  for (const c of show.cues) if (SCENES[c.name]) { c.scene = SCENES[c.name]; c.block = true; }
  // the show first, house lights second (then the haze, the fog and the machines)
  [b.s.cueLists[0], b.s.cueLists[1]] = [show, hl];
  b.s.settings.stage3d = { act: 'none' };   // (a play: nobody playing on the 3D stage, the banners say its name)
  // (in its own room, a real theatre: every light where a theatre has it, scenePlaces.ts)
  const done = b.done();
  placeIn(done, 'theatre');
  quietRoom(done);
  return done;
}
