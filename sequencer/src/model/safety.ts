// What a light or a machine does when it gets a value, for safety: plain light (try it as often as
// you like), atmosphere (fog, haze, bubbles: repeatable, but fog can set off smoke detectors and
// uses fluid), once (confetti: used up when it fires) and hazard (flames, sparks, CO2: dangerous).
// Once and hazard only reach the wire while a person has armed the machines (app.sfxArmed); the
// 2D and 3D stages show them either way. Scrubbing a timeline never fires a moment at all.
import type { Channel, ChannelAttr, Cue, CueAction, FixtureMode, Show } from './types';

export type Risk = 'light' | 'atmosphere' | 'once' | 'hazard';
export const ATTR_RISK: Partial<Record<ChannelAttr, Risk>> = {
  fog: 'atmosphere', haze: 'atmosphere', bubbles: 'atmosphere',
  confetti: 'once',
  flame: 'hazard', sparks: 'hazard', co2: 'hazard',
  // a winch moves a load over people: dangerous; it waits for Arm too, but held, never sent to 0
  // (0 is its top: a winch sent there on a safe frame would run all the way up)
  hoist: 'hazard',
};
// the attributes that hold where they are while safe (instead of 0): a winch's position
export const HELD: ChannelAttr[] = ['hoist'];
export const isHeld = (a: string) => (HELD as string[]).includes(a);
// A machine that waits for Arm (it has a gated channel): its own programs (built-in effects and
// colour programs) can fire it too, so they wait for Arm as well, and mark a cue as it does.
// A laser (R35-1) is one too: it waits for Arm like a flame, its own programs and modes (Auto,
// Sound active) with it, but runs as long as a look keeps it (no time limit) and is never in a look
// by itself. Its type's modes say so (`laser`: an OFL or QLC+ "Laser", the library's, or ticked in
// the type's editor).
export const isLaser = (m: FixtureMode | undefined) => !!m?.laser;
export const isMachine = (m: FixtureMode | undefined) => !!m && (!!m.laser || m.channels.some((c) => isGated(c.attr)));
// a winch (its LED ball is still a light: it isn't a machine in the lists, only on the wire)
export const isKinetic = (m: FixtureMode | undefined) => !!m && m.channels.some((c) => isHeld(c.attr));
// A winch's own programs and control channels (a wave program, homing, a reset) move it too: while
// safe they're held at their "off" (the range that says no function / off / stop, at its middle; 0
// without one). Its colour programs are its ball's light, not motion.
export const KINETIC_CTL = ['effectMacro', 'control'];
const CTL_OFF = /\b(off|no\s*function|none|nothing|stop(ped)?|standby|idle|disabled?|no\s*effect|manual|normal)\b/i;
export function kineticOff(c: { ranges?: { from: number; to: number; label: string }[] }): number {
  const r = c.ranges?.find((x) => CTL_OFF.test(x.label));
  return r ? Math.round((r.from + r.to) / 2) : 0;
}
export const MACHINE_PROGRAMS = ['effectMacro', 'colorMacro'] as const;
// the attributes that wait for the machines to be armed
export const GATED = (Object.keys(ATTR_RISK) as ChannelAttr[]).filter((a) => (ATTR_RISK[a] === 'once' || ATTR_RISK[a] === 'hazard') && !(HELD as string[]).includes(a));
export const isGated = (a: string) => (GATED as string[]).includes(a);
// The longest an armed machine stays on in one go (seconds). A shot is short (confetti, a flame,
// a CO2 jet: a second or two; sparks a few seconds); anything holding one open longer (a recorded
// look, a cue nobody moves on from) is cut off, and that machine waits until it has been off.
export const MAX_ON: Partial<Record<ChannelAttr, number>> = { confetti: 5, flame: 5, co2: 5, sparks: 30 };

// A machine's own safety / enable channel (attribute 'enable') follows the arming. On while armed:
// the value its range list calls enabled, live, armed, active or ready, or "safety off" (never
// "pre-enable", a test mode, "safe", "disarmed"); full when it has no list. Off while safe: a value
// outside every enabling range (0 unless 0 enables it: then the range that says safe, disabled or
// off). A list that says nothing enables it: never on (the machine won't fire: safe).
const ENABLED = /\b(enabled?|armed|active|ready|unlock(ed)?|live)\b/i;
const NOT_ENABLED = /\b(disabled?|disarmed|unarmed|inactive|not|no|off|pre-?enabled?|test|safe)\b/i;
export const enables = (label: string) => /\bsafety\s*off\b/i.test(label) || (ENABLED.test(label) && !NOT_ENABLED.test(label));
const mid = (r: { from: number; to: number }) => Math.round((r.from + r.to) / 2);
export function enableValue(ranges?: { from: number; to: number; label: string }[]): { on?: number; off: number } {
  if (!ranges?.length) return { on: 255, off: 0 };
  const yes = ranges.filter((x) => enables(x.label)), no = ranges.filter((x) => !enables(x.label));
  const inYes = (v: number) => yes.some((x) => v >= x.from && v <= x.to);
  const safe = no.find((x) => /\b(safe|disabled?|disarmed|off)\b/i.test(x.label)) ?? no[0];
  const off = !inYes(0) ? 0 : safe ? mid(safe) : 0;
  return yes.length && !inYes(off) ? { on: mid(yes[0]), off } : { off };
}

// What a channel sits at when nothing asks for anything (R34-1). Its own default, except where that
// would put something dangerous out with no look, button or effect asking: fog, haze and bubbles, a
// machine's fire, confetti and its enable sit at 0; a strobe only at a default its ranges call off
// or open (else where such a range starts, else 0); a shutter never at a default inside its strobe
// range; a machine's own programs only at their off. A type's default (somebody else's show file, an
// OFL defaultValue, a GDTF Default) can never fog the room or strobe past the strobe limit. The
// engine sends this (engine/render.ts) and mend puts it into the type, saying so (model/mend.ts).
export const ATMOSPHERE: ChannelAttr[] = ['fog', 'haze', 'bubbles'];
const QUIET = /\b(off|open|no\s*(strobe|function|effect)|none|nothing|closed?|stop(ped)?|standby|idle|disabled?|blackout|manual|normal)\b/i;
const FLASHY = /strob|puls|flash|random|lightning|blink/i;
const quiet = (r: { label: string; kind?: string }) => r.kind === 'open' || r.kind === 'closed' || (r.kind !== 'strobe' && QUIET.test(r.label));
// a machine program's off: its first range when that says so ("Off", "No function"), else 0
export const PROGRAM_QUIET = /\b(off|no\s*function|none|nothing|closed?|stop(ped)?|standby|idle|disabled?|blackout|no\s*effect|manual)\b/i;
export const programOff = (c: Pick<Channel, 'ranges'>) => (c.ranges?.[0]?.from === 0 && PROGRAM_QUIET.test(c.ranges[0].label ?? '') ? c.ranges[0].to : 0);
// A light's own programs and modes (R35-1): its built-in effects and colour programs, and a channel
// by number whose ranges say Auto or Sound active next to an off (a laser's or a party light's mode
// channel). Blackout, a master at 0 and the safe frames put them at their off at once (masters only
// scale what makes light: a laser on Sound active kept scanning through Blackout), and they jump
// from one value to the next instead of fading through the programs in between.
const OFF_STRONG = /\b(off|no\s*function|none|nothing|closed?|stop(ped)?|standby|idle|disabled?|blackout|no\s*effect|dark)\b/i;
const OFF_WEAK = /\b(manual|dmx)\b/i;
// (never "Lamp off", a reset or the power: a discharge lamp switched off takes minutes to strike again)
const NOT_PROGRAM = /\b(lamp|reset|power|fan|motor)\b/i;
const AUTOISH = /\b(auto|sound|music|programs?|programmes?|macros?|show|chase|random|jump|fade)\b/i;
const offIn = (r: { label: string; kind?: string }, re: RegExp) => r.kind !== 'strobe' && !NOT_PROGRAM.test(r.label) && (r.kind === 'closed' || re.test(r.label));
export function isProgramChannel(c: Pick<Channel, 'attr' | 'ranges' | 'fine'>): boolean {
  if (c.fine) return false;
  if ((MACHINE_PROGRAMS as readonly string[]).includes(c.attr)) return true;
  return (c.attr === 'raw' || c.attr === 'control') && !!c.ranges?.some((r) => AUTOISH.test(r.label) && !NOT_PROGRAM.test(r.label)) && c.ranges.some((r) => offIn(r, OFF_STRONG));
}
// Its off: 0 when 0 is in a range that says off (or nothing says anything), else the middle of the
// first range that says off ("Laser off", "Blackout", "No function", closed), then one that says
// manual or DMX (no program running)
export function programSafe(c: Pick<Channel, 'ranges'>): number {
  const rs = c.ranges ?? [];
  for (const re of [OFF_STRONG, OFF_WEAK]) {
    const offs = rs.filter((r) => offIn(r, re));
    if (!offs.length) continue;
    if (offs.some((r) => r.from <= 0)) return 0;
    return Math.round((offs[0].from + offs[0].to) / 2);
  }
  return 0;
}
// A light's program and mode channels (R35-1, model/safety.ts isProgramChannel) and their off, per mode
const programsOf = new WeakMap<FixtureMode, { i: number; safe: number }[]>();
export function programChannels(m: FixtureMode): { i: number; safe: number }[] {
  let g = programsOf.get(m);
  if (!g) { g = m.channels.flatMap((c, i) => (isProgramChannel(c) ? [{ i, safe: programSafe(c) }] : [])); programsOf.set(m, g); }
  return g;
}
// (as a set of channel keys: raw numbers on them jump, never fade, resolve.ts lerpResolved)
const snapOf = new WeakMap<FixtureMode, ReadonlySet<string> | null>();
export function rawSnaps(m: FixtureMode | undefined): ReadonlySet<string> | undefined {
  if (!m) return undefined;
  let s = snapOf.get(m);
  if (s === undefined) { const p = programChannels(m); s = p.length ? new Set(p.map((x) => String(x.i))) : null; snapOf.set(m, s); }
  return s ?? undefined;
}

// A laser's channels that make it shine, for the gate and the safe frames: its programs and modes,
// a dimmer, a shutter (and the light's colour channels, mixed beams). Its pattern, size or speed
// don't light it by themselves; but a laser that names no off anywhere gets all its programs gated.
export const LASER_LIGHT = ['intensity', 'red', 'green', 'blue', 'white', 'amber', 'uv', 'shutter', 'strobe'];
export function laserGated(m: FixtureMode): { i: number; safe: number }[] {
  const programs = m.channels.flatMap((c, i) => (isProgramChannel(c) ? [{ i, c }] : []));
  const withOff = programs.filter(({ c }) => c.ranges?.some((r) => offIn(r, OFF_STRONG)));
  return [
    ...(withOff.length ? withOff : programs).map(({ i, c }) => ({ i, safe: programSafe(c) })),
    ...m.channels.flatMap((c, i) => (!c.fine && LASER_LIGHT.includes(c.attr) ? [{ i, safe: c.attr === 'shutter' ? closedOf(c) : 0 }] : [])),
  ];
}
// Dark whatever mode the light is really in (R44-3): what a light put dark by Blackout or a master
// at 0 sends on its light channels. Every emitter at 0 (red, green, blue, white, amber, UV, lime, warm
// and cool white), a dimmer at its Closed range (0 without one, never the bottom of its span: a
// "0-7 off, 8-134 dimmer" channel sat at 8), a strobe channel at its no-strobe value, a shutter
// closed (else open without a strobe). A cheap PAR in 6CH while the show has its 10CH mode then
// gets 0 on what it calls amber too, not only on what the show calls the dimmer. Not CMY (0 there is
// no filter, the dimmer carries it), never a machine's fire, fog or program channels (their own
// rules stay as they are, model/safety.ts above, and run after this on the wire).
const EMITTERS: ChannelAttr[] = ['red', 'green', 'blue', 'white', 'amber', 'uv', 'lime', 'warmWhite', 'coolWhite'];
const darkOf = new WeakMap<FixtureMode, { i: number; safe: number }[]>();
export function darkChannels(m: FixtureMode): { i: number; safe: number }[] {
  let g = darkOf.get(m);
  if (g) return g;
  const machine = isMachine(m);
  g = m.channels.flatMap((c, i): { i: number; safe: number }[] => {
    if (EMITTERS.includes(c.attr)) return [{ i, safe: 0 }];
    if (c.attr === 'intensity') return [{ i, safe: c.fine ? 0 : closedRange(c) ?? 0 }];
    if (c.fine) return [];
    if (c.attr === 'strobe') return [{ i, safe: safeDefault(c, machine) }];
    if (c.attr === 'shutter') {
      const shut = c.ranges?.find((x) => x.kind === 'closed'), open = c.ranges?.find((x) => x.kind === 'open');
      return [{ i, safe: shut ? mid(shut) : open ? mid(open) : safeDefault(c, machine) }];
    }
    return [];
  });
  darkOf.set(m, g);
  return g;
}
// a channel's Closed range (a combined dimmer's "0-7 closed"), at its middle
export const closedRange = (c: Pick<Channel, 'ranges'>) => { const r = c.ranges?.find((x) => x.kind === 'closed'); return r ? mid(r) : undefined; };
// (a shutter's closed value: its closed range's middle, else 0)
const closedOf =(c: Pick<Channel, 'ranges'>) => { const r = c.ranges?.find((x) => x.kind === 'closed' || /\bclosed?\b/i.test(x.label)); return r ? Math.round((r.from + r.to) / 2) : 0; };
// what a machine fixture risks, for its rows and marks (a laser: dangerous, it can hurt eyes)
export const machineRisk = (m: FixtureMode): Risk => (m.laser ? 'hazard' : riskOf(m.channels.map((c) => c.attr)));
export function safeDefault(c: Channel, machine: boolean): number {
  const d = c.default ?? 0;
  if (d === 0) return 0;
  if ((ATMOSPHERE as string[]).includes(c.attr) || isGated(c.attr) || c.attr === 'enable') return 0;
  const inside = c.ranges?.find((r) => d >= r.from && d <= r.to);
  if (c.attr === 'strobe') {
    if (inside && quiet(inside)) return d;
    return c.ranges?.find(quiet)?.from ?? 0;
  }
  if (c.attr === 'shutter') {
    if (!inside || !(inside.kind === 'strobe' || (FLASHY.test(inside.label) && !quiet(inside)))) return d;
    const q = c.ranges?.find((r) => r.kind === 'open') ?? c.ranges?.find(quiet);
    return q ? Math.round((q.from + q.to) / 2) : 0;
  }
  if (machine && (MACHINE_PROGRAMS as readonly string[]).includes(c.attr)) return d <= programOff(c) ? d : programSafe(c);
  return d;
}
// the words for a channel whose default was taken back, for mend's note
export const SAFE_WHAT: Partial<Record<string, string>> = { fog: 'fog', haze: 'haze', bubbles: 'bubbles', confetti: 'confetti', flame: 'flame', sparks: 'sparks', co2: 'CO2', enable: 'safety', strobe: 'strobe', shutter: 'shutter', effectMacro: 'program', colorMacro: 'colour program' };

const ORDER: Risk[] = ['light', 'atmosphere', 'once', 'hazard'];
// the most serious of a fixture's attributes (`still`: leaving out what moves a winch, to tell a
// cue that only moves scenery from one that fires a machine: the marks say which)
export function riskOf(attrs: Iterable<string>, still = false): Risk {
  let r: Risk = 'light';
  for (const a of attrs) { if (still && isHeld(a)) continue; const x = ATTR_RISK[a as ChannelAttr]; if (x && ORDER.indexOf(x) > ORDER.indexOf(r)) r = x; }
  return r;
}
const worse = (a: Risk, b: Risk): Risk => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a);
// What a cue sets off: the most serious thing in its values, and in the lists its actions play
// (a "Big finish" that starts the confetti and the CO2 lists fires them). For marks on tiles, cards
// and the timeline, so nobody presses one without knowing.
// `machineOf`: a fixture's risk when it's a machine (its programs fire it), for the cue's values
// that are a machine's programs.
// `channel`: what one of a fixture's channels fires, by number (a cue's raw values: "channel 1 at
// 255" on a flame projector is its fire)
export interface MachineOf { (fixtureId: string): Risk | undefined; channel?: (fixtureId: string, ch: number) => Risk | undefined }
export function cueRisk(show: Pick<Show, 'cueLists'>, cue: Pick<Cue, 'values' | 'actions'>, seen = new Set<string>(), machineOf?: MachineOf, still = false): Risk {
  let r: Risk = 'light';
  for (const [fid, v] of Object.entries(cue.values ?? {})) {
    r = worse(r, riskOf(Object.keys(v ?? {}), still));
    // (one of several winches moved by a cell of its own)
    for (const c of Object.values(v?.cells ?? {})) if (c) r = worse(r, riskOf(Object.keys(c), still));
    if (machineOf && v && MACHINE_PROGRAMS.some((k) => (v as Record<string, unknown>)[k] !== undefined)) { const m = machineOf(fid); if (m) r = worse(r, m); }
    if (machineOf?.channel && v?.raw) for (const [ch, x] of Object.entries(v.raw)) { if (!(Number(x) > 0)) continue; const c = machineOf.channel(fid, +ch); if (c) r = worse(r, c); }
  }
  for (const a of cue.actions ?? []) r = worse(r, actionRisk(show, a, seen, machineOf, still));
  return r;
}
export function actionRisk(show: Pick<Show, 'cueLists'>, a: CueAction, seen = new Set<string>(), machineOf?: MachineOf, still = false): Risk {
  if (a.do !== 'start' && a.do !== 'go' && a.do !== 'goto') return 'light';
  const l = show.cueLists.find((x) => x.id === a.list);
  if (!l || seen.has(l.id)) return 'light';
  seen.add(l.id);
  const cues = a.do === 'goto' ? l.cues.filter((c) => c.id === a.cue) : l.cues;
  return cues.reduce<Risk>((r, c) => worse(r, cueRisk(show, c, seen, machineOf, still)), 'light');
}
export function listRisk(show: Pick<Show, 'cueLists'>, id: string, machineOf?: MachineOf, still = false): Risk { return actionRisk(show, { do: 'start', list: id }, undefined, machineOf, still); }
// What a card, a tile or a moment is marked with: confetti (1×), a machine that fires (flames,
// sparks, CO2), or a winch that moves scenery (a curtain, a drop, a hoist: dangerous too, it waits
// for Arm as well, but nothing goes bang, and a play's every scene change moves one)
// 'pyro' (R47-9): a cue or a moment that fires jacks of a pyro node, above all the others
export type Mark = '' | 'once' | 'hazard' | 'winch' | 'pyro';
export const MARK_TITLE: Record<Exclude<Mark, ''>, string> = {
  hazard: 'Fires a machine (flames, sparks or CO2) or runs a laser: only while armed',
  once: 'Fires confetti (once): only while armed',
  winch: 'Moves scenery on a winch (a curtain, a drop, a hoist): only while armed',
  pyro: 'Fires pyro (jacks of an OpenFireworks node): only from a GO, on stage, with Arm on',
};
export const MARK_SHORT: Record<Exclude<Mark, ''>, string> = { hazard: 'fires a machine', once: 'fires once', winch: 'moves a winch', pyro: 'fires pyro' };
// A pyro node in the patch (R47-9): not a harmless light, said on its row in words
export const PYRO_CHIP = { short: 'pyro', label: 'Pyro node', hint: 'Its jacks fire real pyro: only from a GO on a cue or a moment that has them, on stage, with Arm on, and the node armed in its own page. Never from the programmer, a fader or a button.' };

export const RISK_LABEL: Record<Risk, string> = {
  light: 'Light',
  atmosphere: 'Fog, haze or bubbles',
  once: 'Fires once',
  hazard: 'Dangerous',
};
// (on a fixture's row, next to its name: short, the name keeps its room)
export const RISK_SHORT: Record<Risk, string> = { light: '', atmosphere: 'fog', once: '1×', hazard: '⚠' };
export const RISK_HINT: Record<Risk, string> = {
  light: 'Safe to try as often as you like.',
  atmosphere: 'Repeatable. Fog can set off smoke detectors and uses fluid.',
  once: 'Used up when it fires (confetti). Only fires while the machines are armed.',
  hazard: 'Flames, sparks, CO2 or a laser. Only fires while the machines are armed, and never from scrubbing the timeline.',
};
