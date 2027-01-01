// Two lights on one channel (R63-1): a patch slip (PAR 2 moved to 5 while PAR 1 uses 1 to 7) put
// PAR 2's dimmer on PAR 1's strobe channel and its red on PAR 1's mode channel: full strobe and a
// sound program on the wire, past the strobe limit, because the light patched last simply wrote its
// bytes over the other's. Every safety rule works per light, so a channel that is one light's strobe
// must carry that light's strobe value, whichever light's data lands there.
//
// The rule, on a channel two or more lights share: each light's channel there has a safety class.
//   3  a machine or a program: fog, haze, bubbles, a machine's fire, its enable, a winch's height,
//      a mode / control channel, a light's own programs (auto, sound active), a laser's gated channels
//   2  a strobe: a strobe channel, a shutter, a dimmer with a strobe range of its own
//   1  a level: a dimmer, or the colour channels of a light without a dimmer (they carry its level)
//   0  anything else (a colour under a dimmer, pan, a gobo, program speed)
// The light with the highest class wins the channel and its own value goes out there (the value
// the engine worked out for that light, with every limit already in it); lights of the same class:
// the one patched last, as before. A channel where every owner is class 0 is left as it was (the
// light patched last). Nothing here has memory: the frame is still what the moment says.
//
// Run in the one render the page and the output thread both use (engine.ts tick), before the gates
// that work per light on what's on the wire (the machines' gate, the fog limit, the winches, pyro
// last of all): those then see the owner's value, not the other light's.
import type { FixtureMode } from '../model/types';
import { ATMOSPHERE, isGated, isProgramChannel, isLaser, laserGated, MACHINE_PROGRAMS } from '../model/safety';
import { dimStrobeOf } from '../model/library';
import { spansOf } from '../model/pixelLayout';

const EMITTERS = new Set(['red', 'green', 'blue', 'white', 'amber', 'uv', 'lime', 'warmWhite', 'coolWhite']);
const MACHINEISH = new Set<string>([...ATMOSPHERE, 'enable', 'hoist', 'control', ...MACHINE_PROGRAMS]);

const classesOf = new WeakMap<FixtureMode, Uint8Array>();
/** each channel's safety class in this mode (see above) */
export function safetyClasses(m: FixtureMode): Uint8Array {
  let k = classesOf.get(m);
  if (k) return k;
  const chs = m.channels;
  k = new Uint8Array(chs.length);
  const master = chs.some((c) => c.attr === 'intensity' && c.cell === undefined);
  const cellDim = new Set(chs.filter((c) => c.attr === 'intensity' && c.cell !== undefined).map((c) => c.cell));
  const laser = isLaser(m) ? new Set(laserGated(m).map((x) => x.i)) : undefined;
  for (let i = 0; i < chs.length; i++) {
    const c = chs[i];
    if (laser?.has(i) || MACHINEISH.has(c.attr) || isGated(c.attr) || isProgramChannel(c)) k[i] = 3;
    else if (c.attr === 'strobe' || c.attr === 'shutter' || dimStrobeOf(m, c)) k[i] = 2;
    else if (c.attr === 'intensity') k[i] = 1;
    // (a colour carries the level where nothing dims it: no master, and no dimmer of its own cell)
    else if (EMITTERS.has(c.attr) && !master && !(c.cell !== undefined && cellDim.has(c.cell))) k[i] = 1;
  }
  classesOf.set(m, k);
  return k;
}

/** a channel whose value is one owner's own instead of the last patched light's */
export interface OverlapWin { uni: number; at: number; fi: number; ch: number }
/** the lights (by their place in the list given) and channels of a patch that share: `wins` to put right each frame */
export interface OverlapPlan { wins: OverlapWin[]; lights: number[] }
const NONE: OverlapPlan = { wins: [], lights: [] };

type Light = { id: string; universe: number; address: number; pxPerUni?: number };
/**
 * Worked out from the lights in the order they're rendered (later ones write over earlier ones) and
 * their modes (a light without one isn't rendered and owns nothing).
 */
export function overlapPlan(lights: readonly Light[], modeOf: (i: number) => FixtureMode | undefined): OverlapPlan {
  // first owner of each channel (fixture index + 1, its channel), per universe; later owners listed
  const first = new Map<number, { fi: Int32Array; ch: Int32Array }>();
  let shared: Map<number, { fi: number; ch: number }[]> | undefined;
  for (let fi = 0; fi < lights.length; fi++) {
    const m = modeOf(fi);
    if (!m) continue;
    for (const s of spansOf(lights[fi], m)) {
      let u = first.get(s.universe);
      if (!u) { u = { fi: new Int32Array(512), ch: new Int32Array(512) }; first.set(s.universe, u); }
      for (let c = 0; c < s.count; c++) {
        const at = s.at + c;
        if (at < 0 || at >= 512) continue;
        if (!u.fi[at]) { u.fi[at] = fi + 1; u.ch[at] = s.from + c; continue; }
        const key = s.universe * 512 + at;
        shared ??= new Map();
        let o = shared.get(key);
        if (!o) { o = [{ fi: u.fi[at] - 1, ch: u.ch[at] }]; shared.set(key, o); }
        o.push({ fi, ch: s.from + c });
      }
    }
  }
  if (!shared) return NONE;
  const wins: OverlapWin[] = [], lit = new Set<number>();
  for (const [key, owners] of shared) {
    let best = owners[0], bestK = -1, last = owners[0];
    for (const o of owners) {
      const k = safetyClasses(modeOf(o.fi)!)[o.ch] ?? 0;
      if (k >= bestK) { best = o; bestK = k; }   // (a tie: the one patched last)
      if (o.fi >= last.fi) last = o;
    }
    if (bestK <= 0 || best.fi === last.fi) continue;
    wins.push({ uni: Math.floor(key / 512), at: key % 512, fi: best.fi, ch: best.ch });
    lit.add(best.fi);
  }
  return wins.length ? { wins, lights: [...lit] } : NONE;
}

// A short name for the plan's key: what the layout depends on, each mode by an id of its own (a type
// is never edited in place, a saved one is a new object)
const modeIds = new WeakMap<FixtureMode, number>();
let nextModeId = 1;
export function layoutKey(lights: readonly Light[], modeOf: (i: number) => FixtureMode | undefined): string {
  let s = '';
  for (let i = 0; i < lights.length; i++) {
    const f = lights[i], m = modeOf(i);
    let id = 0;
    if (m) { id = modeIds.get(m) ?? 0; if (!id) { id = nextModeId++; modeIds.set(m, id); } }
    s += `${f.universe}.${f.address}.${f.pxPerUni ?? ''}.${id}|`;
  }
  return s;
}

/** one light patched over another's channels, for the app to say (R63-1) */
export interface OverlapPair { a: number; b: number; uni: number; from: number; to: number; held: string[] }
/**
 * The pairs of lights that share channels (a before b in the list), the shared addresses (1-based,
 * the first universe they share) and the channels whose safety keeps one light's own value there
 * ("PAR 1's strobe"). Two identical lights at one address (on purpose, one look for both) aren't a pair.
 */
export function overlapPairs(lights: readonly (Light & { typeId?: string; mode?: string; name?: string })[], modeOf: (i: number) => FixtureMode | undefined): OverlapPair[] {
  const out: OverlapPair[] = [];
  const spans = lights.map((f, i) => spansOf(f, modeOf(i)));
  for (let b = 0; b < lights.length; b++) for (let a = 0; a < b; a++) {
    const A = lights[a], B = lights[b];
    if (A.typeId !== undefined && A.typeId === B.typeId && A.mode === B.mode && A.universe === B.universe && A.address === B.address && A.pxPerUni === B.pxPerUni) continue;
    let hit: { uni: number; from: number; to: number } | undefined;
    const held: string[] = [];
    for (const x of spans[a]) for (const y of spans[b]) {
      if (x.universe !== y.universe) continue;
      const lo = Math.max(x.at, y.at), hi = Math.min(x.at + x.count, y.at + y.count);
      if (lo >= hi) continue;
      hit ??= { uni: x.universe, from: lo + 1, to: hi };
      const ma = modeOf(a), mb = modeOf(b);
      for (let at = lo; at < hi && held.length < 8; at++) {
        for (const [m, s, who] of [[ma, x, A], [mb, y, B]] as const) {
          if (!m) continue;
          const i = s.from + at - s.at, c = m.channels[i];
          if (c && safetyClasses(m)[i] > 0) { const w = `${who.name ?? who.id}'s ${c.name.toLowerCase()}`; if (!held.includes(w)) held.push(w); }
        }
      }
    }
    if (hit) out.push({ a, b, ...hit, held });
  }
  return out;
}
