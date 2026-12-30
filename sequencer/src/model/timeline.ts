// The timeline: a song (or the demo beat) with things placed on it: a cue of a list, an effect on
// or off, a special (blackout, a fog burst, confetti). Playing it does each thing when the song
// gets there; jumping to a point puts the stage where it would be by then (each list on the latest
// cue placed before it, the effects that would be running). The show can start before the song
// (`lead`: an intro, the walk-on; things placed there have times below 0) and go on after it
// (`tail`: the cheer, the house lights): the song keeps its own clock, 0 is where it starts.
import type { CueAction } from './types';
import { cleanShots, type PyroShot } from './pyro';

// a moment of the effect machines (or every light): fog, confetti, flames, sparks, CO2, bubbles,
// a strobe or a blinder hit, for so many seconds
export type BurstAttr = 'fog' | 'confetti' | 'flame' | 'sparks' | 'co2' | 'bubbles' | 'strobe' | 'blinder';
// pyro (1.17.0): jacks of OpenFireworks nodes fired when the song plays past the moment (model/pyro.ts);
// never from a jump, a resume, scrubbing or a render
// What a take records of a busker's hands (1.23.0, Rec presses, R49-2): a fader set to `v` at that
// moment (`grand`, `group:<id>`, `fxSpeed`, `fxSize`, `haze`; a list's fader is the cue action
// `master`); the grand master's Fade out with its seconds (`fade`); a held flash of a group (`group`,
// `level`, `strobe`, `white`), of a list (`list`) or of the lights that are on (`lit`, the Strobe) for
// `seconds`; the show's own tempo at that moment with where its beat count and its 1 were (Tap, The 1,
// the Tempo fader). An effect `hand: true` is switched the way its key does (one a look runs, too).
export type FaderKey = 'grand' | 'fxSpeed' | 'fxSize' | 'haze' | `group:${string}`;
export type HandAction =
  | { do: 'fader'; fader: FaderKey; v: number; fade?: number }
  | { do: 'flash'; seconds: number; group?: string; list?: string; lit?: true; level?: number; strobe?: number; white?: true }
  | { do: 'tempo'; bpm: number; beat: number; one?: number };
export type TimelineAction = CueAction | { do: 'effect'; effect: string; on: boolean; hand?: true } | { do: 'burst'; attr: BurstAttr; seconds: number } | { do: 'pyro'; shots: PyroShot[] } | HandAction;
// the ones the cue engine plays itself (the rest are the page's: effects, moments, pyro, the hands)
export const isCueAction = (a: TimelineAction): a is CueAction => a.do !== 'effect' && a.do !== 'burst' && a.do !== 'pyro' && a.do !== 'fader' && a.do !== 'flash' && a.do !== 'tempo';
export interface TimelineItem {
  id: string;
  at: number;              // seconds from the start of the song
  lane: string;            // 'list:<id>', 'fx', 'special', a take's 'faders' and 'tempo'
  do: TimelineAction;
  len?: number;            // seconds an effect bar runs (on at `at`, off at at + len)
  curves?: Curve[];        // an effect bar's knobs changing over its length (its own values else)
}
// A knob of an effect over an effect bar: points along the bar (0 its start, 1 its end) with the
// knob's value there, straight lines between them; before the first and after the last, theirs.
export const CURVE_KNOBS = ['speed', 'size', 'spread', 'width', 'low', 'high', 'contrast'] as const;
export type CurveKnob = (typeof CURVE_KNOBS)[number];
export interface Curve { knob: CurveKnob; pts: [number, number][] }
// the knob's value at a point along the bar (0..1)
export const curveAt = (c: Curve, f: number) => along(c.pts, f);
// points in order ([where, value]): straight lines between them, before the first and after the last theirs
function along(p: readonly (readonly [number, number])[], f: number): number {
  if (f <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) if (f <= p[i][0]) { const [a, va] = p[i - 1], [b, vb] = p[i]; return b > a ? va + ((f - a) / (b - a)) * (vb - va) : vb; }
  return p[p.length - 1][1];
}
// The sum of 1 / value of a Speed curve from `f0` to `f1` along its bar (0..1), in closed form: how
// many rounds an effect has gone through there, per second (or beat) of the bar at speed 1. The
// speed is seconds (beats) a round, never below MIN_SPEED (as the effect itself takes it). R39-2.
export const MIN_SPEED = 0.05;
export function curvePhase(c: Curve, f0: number, f1: number): number {
  if (!(f1 > f0)) return 0;
  const p = c.pts, v = (x: number) => Math.max(MIN_SPEED, x);
  // straight pieces [a, b] with the speed going from va to vb (before the first point and after the
  // last one: flat)
  const pieces: [number, number, number, number][] = [[-Infinity, p[0][0], v(p[0][1]), v(p[0][1])]];
  for (let i = 1; i < p.length; i++) if (p[i][0] > p[i - 1][0]) pieces.push([p[i - 1][0], p[i][0], v(p[i - 1][1]), v(p[i][1])]);
  pieces.push([p[p.length - 1][0], Infinity, v(p[p.length - 1][1]), v(p[p.length - 1][1])]);
  let sum = 0;
  for (const [a, b, va, vb] of pieces) {
    const x0 = Math.max(f0, a), x1 = Math.min(f1, b);
    if (!(x1 > x0)) continue;
    if (va === vb || !Number.isFinite(a) || !Number.isFinite(b)) { sum += (x1 - x0) / (Number.isFinite(a) ? va : vb); continue; }
    // (on this piece the speed is va + k (x - a): the sum of its 1 / speed is ln(end / start) / k)
    const k = (vb - va) / (b - a), s0 = va + k * (x0 - a), s1 = va + k * (x1 - a);
    sum += Math.log(s1 / s0) / k;
  }
  return sum;
}
// What the effect bars playing at `t` set their effects' knobs to: { effect id: { knob: value } }
export function curvesAt(items: readonly TimelineItem[], t: number): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const i of items) {
    if (!i.curves?.length || i.do.do !== 'effect' || !i.do.on || !i.len || t < i.at || t >= i.at + i.len) continue;
    const f = (t - i.at) / i.len, o = (out[i.do.effect] ??= {});
    for (const c of i.curves) o[c.knob] = curveAt(c, f);
  }
  return out;
}
// A list's level over the song (its track opened): points [seconds on the song's clock, 0..1] in
// time order, straight lines between them, before the first and after the last theirs. While the
// song plays it scales the list's master (the list's fader still pulls it down), as the effect bars'
// curves change their knobs. One point: that level all song long.
export type Levels = Record<string, [number, number][]>;
export const levelAt = (pts: readonly [number, number][], t: number) => along(pts, t);
// every list's level at `t` (the lists with points only)
export function levelsAt(levels: Levels, t: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [list, pts] of Object.entries(levels)) if (pts.length) out[list] = levelAt(pts, t);
  return out;
}
// The levels as a file has them: per list (`lists`: the show's, others go), the points that are
// [a time, a level], the level brought inside 0..1, in time order, one per time. Nothing left: undefined.
export function cleanLevels(v: unknown, lists?: ReadonlySet<string>): Levels | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: Levels = {};
  for (const [list, pts] of Object.entries(v)) {
    if (lists && !lists.has(list) || !Array.isArray(pts)) continue;
    const ok = pts.filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))
      .map(([t, l]) => [t, Math.max(0, Math.min(1, l))] as [number, number]).sort((a, b) => a[0] - b[0])
      .filter((p, i, a) => !i || p[0] > a[i - 1][0]);
    if (ok.length) out[list] = ok;
  }
  return Object.keys(out).length ? out : undefined;
}
// A curve as a file has it: a knob there is, two points or more along the bar in order, each a number
// (else undefined: the bar goes on with its effect's own value)
export function cleanCurve(c: unknown): Curve | undefined {
  if (!c || typeof c !== 'object') return undefined;
  const { knob, pts } = c as Curve;
  if (!(CURVE_KNOBS as readonly string[]).includes(knob) || !Array.isArray(pts)) return undefined;
  const ok = pts.filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && p[0] >= 0 && p[0] <= 1).sort((a, b) => a[0] - b[0]);
  return ok.length >= 2 ? { knob, pts: ok } : undefined;
}
// The crowd's sound (audio/crowd.ts makes it), on its own track: from a mood moment on the crowd
// waits and chats or cheers, this loud (0..1), got to over `len` seconds; a cheer swells up and
// dies away over its `len`. (Clapping along is gone: it sounded ugly. A file's old `clap` moment
// is read as cheering at a third of its level, the crowd's voices without the claps.)
export type CrowdMood = 'chatter' | 'cheer';
export type CrowdAction = { do: 'crowd'; mood: CrowdMood; level: number } | { do: 'cheer'; level: number };
export interface CrowdItem { id: string; at: number; do: CrowdAction; len?: number }
export const CROWD_MOODS: CrowdMood[] = ['chatter', 'cheer'];
export const CHEER_MAX = 30;     // seconds a cheer lasts at most (a crowd mood's change: 60)
// a part of the song: where it starts (seconds) and, for a demo song, how hard it hits (0..1);
// `bpm`: the song's tempo from this part on (a tempo change, R33-7: model/tempomap.ts)
export interface TimelineSection { name: string; at: number; energy?: number; bpm?: number }
export interface Timeline {
  name?: string;           // the song's name in the set (unset: its file's name)
  // a file kept in this browser (store: its key); a demo song also says which (catalog: its id, to
  // download it again elsewhere) and its credit, as its licence asks
  audio?: { name: string; duration: number; store?: string; catalog?: string; credit?: string };
  demo?: boolean;          // the built-in demo beat instead of a file
  sections?: TimelineSection[];   // the song's parts (intro, verse, chorus, drop...): on the ruler, cues snap to them
  duration: number;        // seconds (the song's, or as long as the things on it)
  bpm?: number;            // for the grid and snapping
  offset?: number;         // seconds before the first beat
  items: TimelineItem[];
  lead?: number;           // seconds of show before the song starts (things there at -lead..0)
  tail?: number;           // seconds of show after it ends (up to duration + tail)
  crowd?: CrowdItem[];     // the crowd's sound, in time order
  levels?: Levels;         // a list's level over the song (its id: the points)
  skip?: true;             // not tonight: kept in the set with its cues, Next song passes over it (R27-9)
  id?: string;             // its own id, given when a set order is saved (the order names songs by it)
  tc?: string;             // the MIDI timecode it starts at, "HH:MM:SS:FF" (R40-4, timeline/tc.ts); unset: after the song before it
}
// before and after the song: at most ten minutes each
export const AROUND_MAX = 600;
// Where the show on this timeline starts and ends, on the song's clock: the song is 0..duration.
export function spanOf(t: Pick<Timeline, 'duration' | 'lead' | 'tail'> | undefined) {
  const lead = Number.isFinite(t?.lead) ? Math.max(0, Math.min(AROUND_MAX, t!.lead!)) : 0;
  const tail = Number.isFinite(t?.tail) ? Math.max(0, Math.min(AROUND_MAX, t!.tail!)) : 0;
  return { from: lead ? -lead : 0, to: (t?.duration ?? 0) + tail };
}

// The things whose time comes in (from, to]: in time order (a jump back plays nothing). An effect
// bar's end comes as its own "off".
export function due(items: TimelineItem[], from: number, to: number): TimelineItem[] {
  if (to <= from) return [];
  const out: TimelineItem[] = [];
  for (const i of items) {
    if (i.at > from && i.at <= to) out.push(i);
    const a = i.do;
    if (a.do === 'effect' && a.on && i.len !== undefined && i.at + i.len > from && i.at + i.len <= to) {
      const end = i.at + i.len;
      // (not while the effect still runs then by the rest of the timeline, folded in order as a jump
      // there would: playing and jumping agree)
      // (one switched as by hand ends as by hand, R49-2)
      if (!stateAt(items, end).fx.includes(a.effect)) out.push({ ...i, id: `${i.id}:end`, at: end, do: { do: 'effect', effect: a.effect, on: false, ...(a.hand ? { hand: true as const } : {}) } });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

// The same as due(), from an index made once per change of the items (R52-3: due() walked all of
// them through Svelte's proxies every frame, 529 on the demo, and sorted a copy of them all each time
// an effect bar ended). The index is over a plain copy: what's due is found by halving, in the same
// order due() gives (by time, then as in the list, an effect bar's end right after its bar).
export interface DueIndex {
  starts: { at: number; seq: number; i: TimelineItem }[];   // every item, by (at, seq)
  ends: { at: number; seq: number; i: TimelineItem }[];     // the effect bars' "off" that due() would give, by (at, seq)
}
export function dueIndex(items: TimelineItem[]): DueIndex {
  const starts = items.map((i, k) => ({ at: i.at, seq: 2 * k, i }));
  const bySeq = (a: { at: number; seq: number }, b: { at: number; seq: number }) => a.at - b.at || a.seq - b.seq;
  starts.sort(bySeq);
  const sorted = [...items].sort((a, b) => a.at - b.at);
  const ends: DueIndex['ends'] = [];
  items.forEach((i, k) => {
    const a = i.do;
    if (a.do !== 'effect' || !a.on || i.len === undefined) return;
    const end = i.at + i.len;
    // (as due(): not while the effect still runs then by the rest of the timeline)
    if (fxOnAt(sorted, end, a.effect)) return;
    ends.push({ at: end, seq: 2 * k + 1, i: { ...i, id: `${i.id}:end`, at: end, do: { do: 'effect', effect: a.effect, on: false, ...(a.hand ? { hand: true as const } : {}) } } });
  });
  ends.sort(bySeq);
  return { starts, ends };
}
// whether one effect is on at t, folded in order as stateAt() does (for that effect only)
function fxOnAt(sorted: TimelineItem[], t: number, effect: string) {
  let on: boolean | undefined;
  for (const i of sorted) {
    if (i.at > t) break;
    const a = i.do;
    if (a.do === 'off') on = undefined;
    else if (a.do === 'effect' && a.effect === effect) { if (!a.on) on = false; else if (i.len === undefined || t < i.at + i.len) on = true; }
  }
  return on === true;
}
// the first entry with at > t
function after(list: { at: number }[], t: number) {
  let lo = 0, hi = list.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].at > t) hi = m; else lo = m + 1; }
  return lo;
}
export function dueFrom(ix: DueIndex, from: number, to: number): TimelineItem[] {
  if (to <= from) return [];
  const a = ix.starts, b = ix.ends;
  let i = after(a, from), j = after(b, from);
  // (nothing due: the common frame, no array made)
  if ((i >= a.length || a[i].at > to) && (j >= b.length || b[j].at > to)) return [];
  const out: TimelineItem[] = [];
  while (true) {
    const x = i < a.length && a[i].at <= to ? a[i] : undefined, y = j < b.length && b[j].at <= to ? b[j] : undefined;
    if (!x && !y) break;
    if (x && (!y || x.at < y.at || (x.at === y.at && x.seq < y.seq))) { out.push(x.i); i++; } else { out.push(y!.i); j++; }
  }
  return out;
}

// What's on at time t: for each list the latest cue placed before (or at) it, the effects that
// are running then, and whether a blackout is on.
export function stateAt(items: TimelineItem[], t: number) {
  const cues = new Map<string, TimelineItem>();
  const fx = new Map<string, boolean>();
  let blackout = false;
  for (const i of [...items].sort((a, b) => a.at - b.at)) {
    if (i.at > t) break;
    const a = i.do;
    if (a.do === 'goto') cues.set(a.list, i);
    else if (a.do === 'release') cues.delete(a.list);
    else if (a.do === 'off') { cues.clear(); fx.clear(); }
    else if (a.do === 'blackout') blackout = a.on;
    // an effect: on while a bar of it covers t (an ended bar leaves it to the others), off when told
    else if (a.do === 'effect') { if (!a.on) fx.set(a.effect, false); else if (i.len === undefined || t < i.at + i.len) fx.set(a.effect, true); }
  }
  return { cues, fx: [...fx].filter(([, on]) => on).map(([id]) => id), blackout };
}

// how long a moment lasts (a show file may leave the seconds out or say nonsense: never over 30 s)
export const burstSecs = (s: number) => (Number.isFinite(s) ? Math.max(0.2, Math.min(30, s)) : 1);
// The moments going on at time t, and how long each still has: of each kind the latest one placed
// (a new one takes over from the one before, as it does when it's played)
export function burstsAt(items: TimelineItem[], t: number): { attr: BurstAttr; left: number }[] {
  const on = new Map<BurstAttr, { at: number; left: number }>();
  for (const i of items) {
    if (i.do.do !== 'burst' || i.at > t) continue;
    const had = on.get(i.do.attr);
    if (!had || i.at >= had.at) on.set(i.do.attr, { at: i.at, left: i.at + burstSecs(i.do.seconds) - t });
  }
  return [...on].filter(([, b]) => b.left > 1e-9).map(([attr, b]) => ({ attr, left: b.left }));
}
// the moments that are only light: they may come on from a jump; the others (fog, flames, confetti)
// never do on the real stage, a jump shows them in the pictures only
export const isLightBurst = (a: BurstAttr) => a === 'strobe' || a === 'blinder';

// Snap a time to the beat grid (div beats per step: 1 a beat, 4 a bar, 0.5 an eighth); never below
// `min` (the start of the time before the song).
export function snap(t: number, bpm: number | undefined, div = 1, offset = 0, min = 0) {
  if (!bpm || bpm <= 0) return Math.max(min, Math.round(t * 10) / 10);
  const step = (60 / bpm) * div;
  return Math.max(min, offset + Math.round((t - offset) / step) * step);
}

// "1:23.4" for the transport, "1:23" on the ruler; before the song "-0:12.0"
export function clockOf(t: number, tenths = true): string {
  if (t < 0) { const c = clockOf(-t, tenths); return /[1-9]/.test(c) ? `-${c}` : c; }
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${(tenths ? s.toFixed(1) : String(Math.floor(s))).padStart(tenths ? 4 : 2, '0')}`;
}

// A song's parts as a file has them: the ones that make sense, in time order, one per moment
export function cleanSections(v: unknown): TimelineSection[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: TimelineSection[] = [];
  for (const x of v) {
    if (!x || typeof x !== 'object') continue;
    const { name, at, energy, bpm } = x as TimelineSection;
    if (typeof name !== 'string' || !name.trim() || name.length > 40 || !Number.isFinite(at) || at < 0) continue;
    const p: TimelineSection = Number.isFinite(energy) && energy! >= 0 && energy! <= 1 ? { name, at, energy } : { name, at };
    if (typeof bpm === 'number' && Number.isFinite(bpm) && bpm >= 20 && bpm <= 300) p.bpm = bpm;
    out.push(p);
  }
  out.sort((a, b) => a.at - b.at);
  return out.filter((x, i) => !i || x.at > out[i - 1].at);
}
export const validTimeline = (t: unknown): t is Timeline => !!t && typeof t === 'object' && Number.isFinite((t as Timeline).duration)
  && Array.isArray((t as Timeline).items);
// (a time below 0 is in the time before the song: the reader checks it against the timeline's `lead`)
export const validItem = (i: unknown): i is TimelineItem => {
  if (!i || typeof i !== 'object') return false;
  const it = i as TimelineItem, a = it.do as { do?: string; seconds?: unknown };
  if (typeof it.id !== 'string' || !Number.isFinite(it.at) || typeof it.lane !== 'string' || !a || typeof a !== 'object') return false;
  if (it.len !== undefined && !(Number.isFinite(it.len) && it.len >= 0)) return false;
  // (curves that can't be one go, the bar stays)
  if (it.curves !== undefined) { const cs = Array.isArray(it.curves) ? it.curves.map(cleanCurve).filter((c): c is Curve => !!c) : []; if (cs.length) it.curves = cs; else delete it.curves; }
  // a pyro moment (1.17.0): its shots made clean (real jacks, each once); none left, no moment
  if (a.do === 'pyro') { const s = cleanShots((a as { shots?: unknown }).shots); (a as { shots?: PyroShot[] }).shots = s; return s.length > 0; }
  // the hands (1.23.0): a fader's value a number in 0..4 (FX speed goes to 4), a tempo a real one
  const h = a as Record<string, unknown>;
  if (a.do === 'fader') return typeof h.fader === 'string' && FADER_RE.test(h.fader) && typeof h.v === 'number' && Number.isFinite(h.v) && h.v >= 0 && h.v <= 4 && (h.fade === undefined || (typeof h.fade === 'number' && Number.isFinite(h.fade) && h.fade >= 0 && h.fade <= 60));
  if (a.do === 'tempo') return typeof h.bpm === 'number' && h.bpm >= 20 && h.bpm <= 300 && typeof h.beat === 'number' && Number.isFinite(h.beat) && (h.one === undefined || (typeof h.one === 'number' && Number.isFinite(h.one)));
  // a moment (and a held flash) says how long (its machines must stop by themselves)
  return (a.do !== 'burst' && a.do !== 'flash') || (typeof a.seconds === 'number' && Number.isFinite(a.seconds) && a.seconds > 0 && a.seconds <= 30);
};
const FADER_RE = /^(grand|fxSpeed|fxSize|haze|group:.+)$/;

// A fader's value at time t from the take's moments on it (the latest at or before t); undefined
// when none comes by then. Every fader the timeline moves, with its value at t (`at`: the default
// for one moved only later on, its value as a jump from the start finds it).
export function faderAt(items: readonly TimelineItem[], key: string, t: number): number | undefined {
  let best: TimelineItem | undefined;
  for (const i of items) if (i.do.do === 'fader' && i.do.fader === key && i.at <= t && (!best || i.at >= best.at)) best = i;
  return best && best.do.do === 'fader' ? best.do.v : undefined;
}
export function fadersOf(items: readonly TimelineItem[]): Set<FaderKey> {
  const out = new Set<FaderKey>();
  for (const i of items) if (i.do.do === 'fader') out.add(i.do.fader);
  return out;
}
// The show's tempo at t from the take's tempo moments: its BPM and the beat count there (the latest
// moment's count, on at its tempo since); undefined before the first one.
export function tempoAt(items: readonly TimelineItem[], t: number): { bpm: number; beat: number; one?: number } | undefined {
  let best: TimelineItem | undefined;
  for (const i of items) if (i.do.do === 'tempo' && i.at <= t && (!best || i.at >= best.at)) best = i;
  if (!best || best.do.do !== 'tempo') return undefined;
  const a = best.do;
  return { bpm: a.bpm, beat: a.beat + (t - best.at) * a.bpm / 60, ...(a.one !== undefined ? { one: a.one } : {}) };
}

// The crowd's track as a file has it: the moments that make sense (from `from` on: not before the
// show starts), one per id, in time order; a level outside 0..1 brought inside, a length that can't
// be one left out (a cheer: 4 s). Nothing usable: undefined. The same objects, so a good file comes
// back as it was.
export function cleanCrowd(v: unknown, from = 0): CrowdItem[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: CrowdItem[] = [], seen = new Set<string>();
  for (const x of v) {
    if (!x || typeof x !== 'object') continue;
    const it = x as CrowdItem, a = it.do as { do?: unknown; mood?: unknown; level?: unknown } | undefined;
    if (typeof it.id !== 'string' || seen.has(it.id) || !Number.isFinite(it.at) || it.at < from || !a || typeof a !== 'object') continue;
    const clap = a.do === 'crowd' && a.mood === 'clap';
    if (a.do !== 'cheer' && !(a.do === 'crowd' && (clap || CROWD_MOODS.includes(a.mood as CrowdMood)))) continue;
    if (typeof a.level !== 'number' || !Number.isFinite(a.level)) continue;
    if (a.level < 0 || a.level > 1) a.level = Math.max(0, Math.min(1, a.level));
    if (clap) { a.mood = 'cheer'; a.level = Math.round((a.level as number) * 350) / 1000; }
    const max = a.do === 'cheer' ? CHEER_MAX : 60;
    if (it.len !== undefined && !(Number.isFinite(it.len) && it.len >= 0 && it.len <= max)) { if (a.do === 'cheer') it.len = 4; else delete it.len; }
    seen.add(it.id);
    out.push(it);
  }
  if (out.some((x, i) => i && x.at < out[i - 1].at)) out.sort((a, b) => a.at - b.at);
  return out.length ? out : undefined;
}

// ---- the set list: the songs of a gig in one show, in the order they're played. The song that's
// up is `show.timeline` (the Timeline screen shows it, Play plays it); the others sit around it, so
// the set is [...before, timeline, ...after]. Next song moves it along; nothing else in the show
// changes (the patch, the cues, the effects and the pages are the whole set's).
export interface SetList {
  before: Timeline[];      // the songs before the one that's up, in order
  after: Timeline[];       // and after it
  between?: { list: string; cue: string };   // the look a song that ends by itself goes to
  countIn?: number;        // bars of clicks before a song played from its start (0: none)
  tc?: string;             // the MIDI timecode the set starts at, "HH:MM:SS:FF" (R40-4); unset: 00:00:00:00
  // set orders saved by name ("Tuesday set", "Festival 45 min"): the songs played, by id, in order;
  // the others aren't played with that order (R27-9)
  orders?: { name: string; songs: string[] }[];
}
type WithSet = { timeline?: Timeline; setlist?: SetList };

export function songsOf(s: WithSet): Timeline[] {
  if (!s.timeline) return [];
  return [...(s.setlist?.before ?? []), s.timeline, ...(s.setlist?.after ?? [])];
}
// where the song that's up is in the set (-1: no song at all)
export const songIndex = (s: WithSet) => (s.timeline ? s.setlist?.before.length ?? 0 : -1);
// what a song is called: its own name, its file's, the demo beat, or its place in the set
export function songName(t: Timeline | undefined, i = 0): string {
  const n = t?.name?.trim() || t?.audio?.name?.replace(/\.[a-z0-9]{2,4}$/i, '').trim();
  return n || (t?.demo ? 'Demo beat' : `Song ${i + 1}`);
}
// The set in this order with song `cur` up. A set of one with nothing set for it needs no set list.
export function arrange(s: WithSet, songs: Timeline[], cur: number) {
  if (!songs.length) { delete s.timeline; if (s.setlist) { s.setlist.before = []; s.setlist.after = []; } return; }
  const i = Math.max(0, Math.min(songs.length - 1, Math.round(cur)));
  const keep = !!s.setlist && (s.setlist.between !== undefined || s.setlist.countIn !== undefined || !!s.setlist.orders);
  if (songs.length === 1 && !keep) delete s.setlist;
  else if (s.setlist) { s.setlist.before = songs.slice(0, i); s.setlist.after = songs.slice(i + 1); }
  else s.setlist = { before: songs.slice(0, i), after: songs.slice(i + 1) };
  s.timeline = songs[i];
}
export const pickSong = (s: WithSet, i: number) => arrange(s, songsOf(s), i);
// The song that's up in `now` stays up in `to`, another version of the show: the same song there,
// else the one in its place when the set is as long. True: it had to be changed.
export function keepSongUp(now: WithSet, to: WithSet): boolean {
  const a = songsOf(now), b = songsOf(to), cur = songIndex(now), mine = JSON.stringify(a[cur]);
  if (cur < 0 || !b.length) return false;
  let k = a.length === b.length && JSON.stringify(b[cur]) === mine ? cur : b.findIndex((t) => JSON.stringify(t) === mine);
  if (k < 0 && a.length === b.length) k = cur;
  if (k < 0 || k === songIndex(to)) return false;
  arrange(to, b, k);
  return true;
}
// Cues that play a song name it by its place in the set: when the set changes, they follow their
// song (`map`: old place to new, undefined: the song went, so the action does too)
type WithCues = { cueLists?: { cues: { actions?: { do: string; song?: number }[] }[] }[] };
function followSongs(s: WithSet, map: (i: number) => number | undefined) {
  for (const l of (s as WithCues).cueLists ?? []) for (const c of l.cues) {
    if (!c.actions?.some((a) => a.do === 'song' && a.song !== undefined)) continue;
    c.actions = c.actions.flatMap((a) => {
      if (a.do !== 'song' || a.song === undefined) return [a];
      const k = map(a.song);
      return k === undefined ? [] : [{ ...a, song: k }];
    });
    if (!c.actions.length) delete c.actions;
  }
}
// a song into the set at `at` (the end when left out); the one that's up stays up
export function addSong(s: WithSet, t: Timeline, at?: number) {
  const songs = songsOf(s), cur = songIndex(s), k = Math.max(0, Math.min(songs.length, at ?? songs.length));
  songs.splice(k, 0, t);
  followSongs(s, (i) => (i >= k ? i + 1 : i));
  arrange(s, songs, cur < 0 ? k : cur + (k <= cur ? 1 : 0));
}
// A song again later in the set (a piece danced twice: the finale, an encore, R33-9): a copy right
// after it with all its cues, moments, parts, tempo, levels and time around it, and the same music
// (kept once, by what it is). Its own id when it has one (a saved order names songs by it), its
// cues and crowd moments their own ids; "not tonight" isn't copied. Where the copy is.
export function duplicateSong(s: WithSet, i: number, newId: (p: string) => string, name?: string): number {
  const t = songsOf(s)[i];
  if (!t) return -1;
  const c = JSON.parse(JSON.stringify(t)) as Timeline;
  delete c.skip;
  if (c.id !== undefined) c.id = newId('song');
  c.items = c.items.map((it) => ({ ...it, id: newId('t') }));
  if (c.crowd) c.crowd = c.crowd.map((x) => ({ ...x, id: newId('c') }));
  if (name) c.name = name.slice(0, 80);
  addSong(s, c, i + 1);
  return i + 1;
}
// song `from` to place `to`; the one that's up stays up, wherever it goes
export function moveSong(s: WithSet, from: number, to: number) {
  const songs = songsOf(s), cur = songs[songIndex(s)];
  if (from < 0 || from >= songs.length || to < 0 || to >= songs.length || from === to) return;
  const order = songs.map((_, i) => i), [t] = songs.splice(from, 1);
  songs.splice(to, 0, t);
  order.splice(to, 0, order.splice(from, 1)[0]);
  followSongs(s, (i) => order.indexOf(i));
  arrange(s, songs, songs.indexOf(cur));
}
// a song out of the set; when it was the one up, the next one is (or the one before, at the end)
export function removeSong(s: WithSet, i: number) {
  const songs = songsOf(s), cur = songIndex(s);
  if (i < 0 || i >= songs.length) return;
  songs.splice(i, 1);
  followSongs(s, (k) => (k === i ? undefined : k > i ? k - 1 : k));
  arrange(s, songs, i < cur ? cur - 1 : i === cur ? Math.min(i, songs.length - 1) : cur);
}
// ---- the set on the day (R27-9)
// the next song played tonight after song `i` (not one that's not tonight), -1: none
export function nextPlayed(s: WithSet, i = songIndex(s)): number {
  const songs = songsOf(s);
  for (let k = i + 1; k < songs.length; k++) if (!songs[k].skip) return k;
  return -1;
}
// not tonight (or tonight again): the song keeps its place and everything on it
export function skipSong(s: WithSet, i: number, skip: boolean) {
  const t = songsOf(s)[i];
  if (!t) return;
  if (skip) t.skip = true; else delete t.skip;
}
// the set in another order at once (dragged): `order` is the songs' old places in their new order
export function reorder(s: WithSet, order: number[]) {
  const songs = songsOf(s), cur = songs[songIndex(s)];
  if (order.length !== songs.length || new Set(order).size !== songs.length || order.some((i) => !(i >= 0 && i < songs.length))) return;
  const next = order.map((i) => songs[i]);
  followSongs(s, (i) => order.indexOf(i));
  arrange(s, next, next.indexOf(cur));
}
// The order of tonight's songs (the ones not skipped) kept by name; songs get their ids here. The
// same name again: that order replaced.
export function saveOrder(s: WithSet, name: string, newId: (p: string) => string) {
  const songs = songsOf(s);
  if (!songs.length || !name.trim()) return;
  for (const t of songs) t.id ??= newId('song');
  if (!s.setlist) s.setlist = { before: songs.slice(0, songIndex(s)), after: songs.slice(songIndex(s) + 1) };
  const sl = s.setlist, o = { name: name.trim().slice(0, 60), songs: songs.filter((t) => !t.skip).map((t) => t.id!) };
  const k = (sl.orders ?? []).findIndex((x) => x.name.toLowerCase() === o.name.toLowerCase());
  sl.orders = k >= 0 ? sl.orders!.map((x, i) => (i === k ? o : x)) : [...(sl.orders ?? []), o];
}
// A saved order: its songs first, in its order and tonight; every other song after them, not tonight.
// The song that's up stays up. How many of its songs aren't in the set any more.
export function useOrder(s: WithSet, name: string): number {
  const o = s.setlist?.orders?.find((x) => x.name === name), songs = songsOf(s);
  if (!o) return 0;
  const byId = new Map(songs.map((t, i) => [t.id, i]));
  const first = o.songs.map((id) => byId.get(id)).filter((i): i is number => i !== undefined);
  const rest = songs.map((_, i) => i).filter((i) => !first.includes(i));
  reorder(s, [...first, ...rest]);
  const now = songsOf(s);
  now.forEach((t, k) => { if (k < first.length) delete t.skip; else t.skip = true; });
  return o.songs.length - first.length;
}
export function forgetOrder(s: WithSet, name: string) {
  const sl = s.setlist;
  if (!sl?.orders) return;
  sl.orders = sl.orders.filter((x) => x.name !== name);
  if (!sl.orders.length) delete sl.orders;
}

// The song's first look: for each list it plays, the first cue placed for it (whenever that comes)
export function firstLook(items: TimelineItem[]): Map<string, TimelineItem> {
  const out = new Map<string, TimelineItem>();
  for (const i of [...items].sort((a, b) => a.at - b.at)) if (i.do.do === 'goto' && !out.has(i.do.list)) out.set(i.do.list, i);
  return out;
}
// The set's own settings: the look between songs, the count-in (null: none). A set list with
// nothing in it any more goes.
export function setOptions(s: WithSet, o: { between?: SetList['between'] | null; countIn?: number | null }) {
  if (!s.setlist) s.setlist = { before: [], after: [] };
  const sl = s.setlist;                    // (read back: the object as the show holds it)
  if (o.between !== undefined) { if (o.between) sl.between = { list: o.between.list, cue: o.between.cue }; else delete sl.between; }
  if (o.countIn !== undefined) { if (o.countIn) sl.countIn = o.countIn; else delete sl.countIn; }
  if (!sl.before.length && !sl.after.length && sl.between === undefined && sl.countIn === undefined && !sl.orders) delete s.setlist;
}
