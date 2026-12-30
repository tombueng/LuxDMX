// One running cue list.
//
// A list holds a look per fixture that it fades between as cues come and go. Fixtures a cue
// doesn't mention keep what the list had for them (so a colour cue doesn't switch anything off).
// Two kinds of list: in a play a cue is what the list adds up to at that point (back to 9 shows
// cue 9, whatever came before); in a list of looks (moods, a bar's buttons) a look sets what it
// names and leaves the rest as it is ("Hall" lights the hall, the church stays as it was).
// On top sits a weight (0..1): it's how releasing fades the whole list back to what's underneath,
// and how a flash snaps it in and out. The mixer (engine.ts) combines all lists.
import { CELL_ATTRS, FOGGY, type CellAttr, type Cue, type CueList, type CueTimes, type FixtureMode, type Preset, type Resolved } from '../model/types';
import { rawSnaps } from '../model/safety';
import { isLooks } from '../model/library';
import { lerpResolved, overlay, resolveValues, topLevel } from './resolve';
import { isDark, markDelayOf, marksAt, marksMoves } from './markMoves';
import { lastStart } from '../model/cueSpread';

export interface Ramp { from: number; to: number; start: number; dur: number }
// One light's fade: each light has its own, so a GO only re-times the lights whose target changed
// (the others carry on with their own fade, even when the new cue is faster or delayed).
// `blend`: a light going out of a list that was fading out when a look was tapped: its colour and
// position stay blended with what's underneath as they were, and hand over the rest of the way.
// `times`: the cue's own fades for colour, position, beam (none: the fade for all of them)
// `done`: the look once the fade is over, worked out once (what only `from` had stays: a light
// that kept its pan or colour through the fade keeps it after); set again when `to` changes
// `mark`: move in black (engine/markMoves.ts), what the dark light takes on for the cue it comes up
// in, from `at` over the cue's fade (or its own colour / position / beam times); `done` its end
interface Mark { to: Resolved; at: number; fade: number; times?: CueTimes; done?: Resolved; base?: Resolved }
// `own`: the cue's own look for a light that's moved in black but still lit now: `to` keeps what's
// to be moved where it is until the light is out (Back onto a cue swung a lit head home while it
// faded); settledLook (what Record keeps) is `own`
interface Track { from: Resolved; to: Resolved; at: number; fade: number; fadeOut: number; out?: boolean; taken?: boolean; blend?: number; times?: CueTimes; done?: Resolved; mark?: Mark; own?: Resolved }
// what of `r` a move in black is going to change (its attributes, cells' pan, tilt and colour)
function heldFor(mark: Resolved, r: Resolved | undefined): Resolved | undefined {
  if (!r) return undefined;
  const out: Resolved = {};
  let any = false;
  for (const k of Object.keys(mark) as (keyof Resolved)[]) {
    if (k === 'cellVals') continue;
    const v = r[k];
    if (v !== undefined) { (out as Record<string, unknown>)[k] = typeof v === 'object' ? { ...(v as object) } : v; any = true; }
  }
  if (mark.cellVals && r.cellVals) {
    const cv: Record<string, Resolved> = {};
    for (const [ci, c] of Object.entries(mark.cellVals)) {
      const was = r.cellVals[ci];
      if (!was) continue;
      const o: Resolved = {};
      for (const a of ['pan', 'tilt'] as const) if (c[a] !== undefined && was[a] !== undefined) o[a] = was[a];
      if (c.color && was.color) o.color = { ...was.color };
      if (Object.keys(o).length) cv[ci] = o;
    }
    if (Object.keys(cv).length) { out.cellVals = cv; any = true; }
  }
  return any ? out : undefined;
}
// when a light's own fade in its cue is over (its level, colour, position, beam)
const trackEnd = (tr: Track) => tr.at + Math.max(tr.fade, tr.fadeOut, tr.times?.color ?? 0, tr.times?.position ?? 0, tr.times?.beam ?? 0);
// a look with a light's move in black on it, as far as it's got
function withMark(m: Mark, r: Resolved, now: number, settled: boolean): Resolved {
  if (now < m.at) return r;
  const t = t01(now, m.at, m.fade), tm = m.times;
  const tBy = tm ? { color: t01(now, m.at, tm.color ?? m.fade), position: t01(now, m.at, tm.position ?? m.fade), beam: t01(now, m.at, tm.beam ?? m.fade) } : undefined;
  const over = t >= 1 && (!tBy || (tBy.color >= 1 && tBy.position >= 1 && tBy.beam >= 1));
  // (all the way, over the light's settled look: worked out once)
  if (over && settled) { if (m.base !== r) { m.base = r; m.done = lerpResolved(r, m.to, 1, 1, 1); } return m.done!; }
  return lerpResolved(r, m.to, t, t, t, tBy);
}
// level-like attributes: what makes light or fog. One the light has now and the cue it goes to
// doesn't set goes to 0 (back to cue 9 switches off what cue 10 switched on).
const LEVELS = ['intensity', 'white', 'amber', 'uv', 'fog', 'haze', 'confetti', 'bubbles', 'flame', 'sparks', 'co2'] as const;
// what belongs to its cue (a look's fog, a confetti shot, a flame): the next look stops it
// A cue's longest fade: its fade, its fade out, its own colour / position / beam times. What a
// follow waits for and what its progress counts (a follow after fade 1 with an 8 s pan cut the pan
// off at 1 s).
// A cue's fade in seconds: its beats at `bpm` when it has a fade in beats
export const cueFade = (c: Pick<Cue, 'fade' | 'fadeBeats'>, bpm?: number) =>
  c.fadeBeats !== undefined && c.fadeBeats >= 0 && bpm && bpm > 0 ? c.fadeBeats * 60 / bpm : c.fade;
export const longestFade = (c: Pick<Cue, 'fade' | 'fadeOut' | 'times' | 'fadeBeats'>, bpm?: number) =>
  Math.max(cueFade(c, bpm), c.fadeOut ?? cueFade(c, bpm), ...Object.values(c.times ?? {}).filter((x): x is number => typeof x === 'number'));
// a level at its highest: the light's own, or one of its cells' (a ring with only its rim lit is lit)
const CELLY = new Set<string>(CELL_ATTRS);
const lv = (r: Resolved | undefined, k: (typeof LEVELS)[number]) => (!r ? 0 : CELLY.has(k) ? topLevel(r, k as CellAttr) : (r[k] ?? 0));
// the same look with every cell's levels at 0 (colours stay, like the light's own)
function zeroCells(r: Resolved) {
  if (r.cellVals) r.cellVals = Object.fromEntries(Object.entries(r.cellVals).map(([k, c]) => {
    const x = { ...c };
    for (const a of CELL_ATTRS) if (x[a] !== undefined) x[a] = 0;
    return [k, x];
  }));
}
const t01 = (now: number, at: number, dur: number) => (dur <= 0 ? (now >= at ? 1 : 0) : Math.max(0, Math.min(1, (now - at) / dur)));
// (compared as they are: as text it cost a fifth of a jump in a big show)
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  for (const k in x) if (x[k] !== y[k] && !same(x[k], y[k])) return false;
  for (const k in y) if (y[k] !== undefined && x[k] === undefined) return false;
  return true;
}
export const rampAt = (r: Ramp, now: number) => (r.dur <= 0 || now >= r.start + r.dur ? r.to : now <= r.start ? r.from : r.from + (r.to - r.from) * (now - r.start) / r.dur);

export interface PlayerStatus {
  running: boolean;
  index: number;          // where the list is: the cue on stage (or fading in), -1 none
  at: number;             // the cue on stage, -1 also when it was deleted (its look stays, GO goes on from `index`)
  progress: number;       // 0..1 of the current cue's fade
  releasing: boolean;
  weight: number;
  master: number;
  flashing: boolean;      // only on while a button is held
  cue: string;            // id of the cue on stage ('' none): stays right while the list is edited
  stamp: number;          // order of its last cue, for latest-takes-precedence
  holding: boolean;       // jumped onto by hand (or Back) in a play: its follow or wait waits for GO
  loaded?: string;        // the cue GO (or a follow) plays next instead of the one after it (R36-6), by id
  paused?: boolean;       // its fades and waits held where they are (Hold, R36-11)
}

export class ListPlayer {
  // Where the show is a fresh copy after every edit (the output thread): the tracked look is kept
  // from one GO to the next, so a GO costs one cue, not every cue before it (a pixel play of rainbows).
  cacheTracks = false;
  private trackCache: { list: CueList; presets: unknown; ids: string[]; at: number; base: Record<string, Resolved> } | null = null;
  forgetTracks() { this.cacheTracks = false; this.trackCache = null; }
  // the look of cue i played from the top (trackedLook), from the cache when it can be
  private tracked(list: CueList, i: number, presets: Map<string, Preset>, key: unknown): Record<string, Resolved> {
    if (!this.cacheTracks || key === undefined) return trackedLook(list, i, presets);
    let c = this.trackCache;
    // (the same show copy, the same cues up to where it was, and not going back)
    if (!c || c.list !== list || c.presets !== key || i < c.at || c.ids.some((id, k) => list.cues[k]?.id !== id)) c = { list, presets: key, ids: [], at: 0, base: {} };
    // base: cues 0 .. at-1 laid over each other, fog and haze gone (they run only in their own cue)
    for (let k = c.at; k < i && k < list.cues.length; k++) {
      for (const [id, v] of Object.entries(list.cues[k].values)) { const r = overlay(c.base[id], resolveValues(v, id, presets)); for (const f of FOGGY) delete r[f]; c.base[id] = r; }
      c.ids.push(list.cues[k].id);
    }
    c.at = Math.max(c.at, Math.min(i, list.cues.length));
    this.trackCache = c;
    const out: Record<string, Resolved> = { ...c.base };
    const cue = list.cues[i];
    if (cue) for (const [id, v] of Object.entries(cue.values)) out[id] = overlay(out[id], resolveValues(v, id, presets));
    return out;
  }
  running = false;
  index = -1;             // where the live cue is in the list (looked up by id: the list can change)
  cueId = '';
  private gone = false;       // the cue on stage was deleted: `index` is the one before its place
  lastIndex = -1;         // where it was when it stopped (restart: resume)
  stamp = 0;              // order of the last action, for "latest takes precedence"
  master = 1;
  flashing = false;
  private tracks: Record<string, Track> = {};
  private cueAt = 0;      // when the current cue was triggered
  dueAt = 0;              // when the auto-advance update() just returned was due (a frame before it ran)
  private fade = 0;
  private fadeOut = 0;
  private times: CueTimes | undefined;
  private delay = 0;
  // the fade the cue on stage was given instead of its own times (a jump at 0, a GO with a time),
  // undefined: its own (fade, delay, colour and position times). A reload carries the fade on as it was.
  fadeOver: number | undefined;
  bpm = 120;              // the tempo a fade in beats is timed at (the engine's, each frame)
  // each light's share of a cue's fanned delay (R55-5, model/cueSpread.ts; the engine knows the show)
  spreadOf?: (cue: Cue) => Map<string, number> | undefined;
  private weight: Ramp = { from: 0, to: 0, start: 0, dur: 0 };
  private releasing = false;
  private held = false;   // reached the end of a 'stop' list: stays on the last cue
  // Landed on by hand in a play (a jump, Back): the cue stays, its follow or wait doesn't run until
  // GO (rehearsal: "back to 3" sat on 4 a moment later, R22-9). Any other way onto a cue clears it.
  holding = false;
  private fxFrom: string[] = [];   // effects of the cue we're fading away from
  private fxTo: string[] = [];     // effects of the cue on stage
  private keptFx: string[] = [];   // ...and, in a list of looks, ones carried on from looks before (their lights weren't named)
  private exact = false;           // the cue on stage was jumped to with only its own values
  private own = false;             // ...or as a look of a list of looks (see the top)
  // Kept as they are: a look saved off stage changed what the cue on stage plays (the blind rule, app
  // saveUnseen). These lights keep the look they had (null: they weren't in this list's look) until the
  // list's next GO, Back or jump, and the cue's effects stay as they were (`fx`).
  private blind: { fids: Record<string, { to: Resolved; out?: boolean } | null>; fx: string[] } | null = null;
  keep(fids: string[]) {
    if (!this.running || !fids.length) return;
    const b = this.blind ??= { fids: {}, fx: [...this.fxTo] };
    for (const id of fids) if (!(id in b.fids)) { const tr = this.tracks[id]; b.fids[id] = tr ? { to: tr.to, ...(tr.out ? { out: true } : {}) } : null; }
  }
  kept(): string[] { return this.blind ? Object.keys(this.blind.fids) : []; }
  // ...and let them go (`fids`: only those; none: all, and the cue's effects): at once (`fade` 0, for
  // when they keep what the cue has now anyway) or fading from where they are to the cue as it is now
  letGo(list: CueList, presets: Map<string, Preset>, now: number, fids?: string[], fade = 0, fxLights?: (effect: string) => string[], litElsewhere?: () => Map<string, string>) {
    const b = this.blind;
    if (!b) return;
    const ids = (fids ?? Object.keys(b.fids)).filter((id) => id in b.fids), cur = fade > 0 ? this.look(now) : {};
    if (fids) { for (const id of ids) delete b.fids[id]; if (!Object.keys(b.fids).length && same(b.fx, this.fxTo)) this.blind = null; }
    else this.blind = null;
    this.refresh(list, presets, fxLights, litElsewhere);
    if (fade <= 0) return;
    for (const id of ids) {
      const tr = this.tracks[id];
      if (!tr) continue;
      let from = cur[id];
      if (!from) { from = { ...tr.to }; for (const k of LEVELS) if (from[k] !== undefined) from[k] = 0; zeroCells(from); }
      tr.from = from; tr.at = now; tr.fade = fade; tr.fadeOut = fade;
      delete tr.times; delete tr.done; delete tr.taken;
    }
  }
  // the looks played since the list started, by cue id, each once (its last time), oldest first: a
  // reload plays them again in that order and gets the same stage (each look set what it names)
  played: string[] = [];
  get exactNow() { return this.exact; }
  // The cue GO plays next instead of the one after the cue on stage (R36-6: "tonight 15 to 17 are
  // cut"), by id: set by hand, gone once any cue comes on (that GO, a follow, Back, a jump) or the
  // list stops. Nothing on stage changes when it's set.
  loaded = '';
  // Hold (R36-11): since when its fades, its release and its wait or follow stand still (null: they
  // run). Everything it shows is worked out at that moment until it goes on; going on moves every
  // clock it has on by how long it stood (shift), so a fade carries on from where it stopped.
  private paused: number | null = null;
  private clk(now: number) { return this.paused ?? now; }
  pause(now: number) { if (this.running && this.paused === null) this.paused = now; }
  resume(now: number) {
    if (this.paused === null) return;
    const by = Math.max(0, now - this.paused);
    this.paused = null;
    this.shift(by);
    this.weight = { ...this.weight, start: this.weight.start + by };
  }
  get isPaused() { return this.paused !== null; }

  // each light's mode, as the engine had it last frame: raw numbers on its program channels jump (R35-1)
  modes?: Map<string, FixtureMode | undefined>;
  constructor(readonly id: string) {}

  // ---- what the list shows
  look(now: number): Record<string, Resolved> {
    now = this.clk(now);
    const out: Record<string, Resolved> = {};
    for (const [id, tr] of Object.entries(this.tracks)) {
      const t = t01(now, tr.at, tr.fade), td = t01(now, tr.at, tr.fadeOut);
      // (colour, position and beam on fades of their own, when the cue has them)
      const tm = tr.times, tBy = tm ? { color: t01(now, tr.at, tm.color ?? tr.fade), position: t01(now, tr.at, tm.position ?? tr.fade), beam: t01(now, tr.at, tm.beam ?? tr.fade) } : undefined;
      // a light that went out is let go once it's out: it mustn't hold its colour over other lists
      if (tr.out && td >= 1) { delete this.tracks[id]; continue; }
      // Intensity going down uses the fade-out time (advanced; same as fade unless set).
      // (done: its target as it is, nothing to work out; nothing downstream changes a look in place)
      if (t >= 1 && td >= 1 && (!tBy || (tBy.color >= 1 && tBy.position >= 1 && tBy.beam >= 1))) {
        const r = tr.done ??= lerpResolved(tr.from, tr.to, 1, 1, 1);
        out[id] = tr.mark ? withMark(tr.mark, r, now, true) : r;
        continue;
      }
      const down = (tr.to.intensity ?? tr.from.intensity ?? 0) < (tr.from.intensity ?? 0);
      const r = lerpResolved(tr.from, tr.to, t, down ? td : t, td, tBy, tr.to.raw ? rawSnaps(this.modes?.get(id)) : undefined);   // (each cell by its own direction)
      out[id] = tr.mark ? withMark(tr.mark, r, now, false) : r;
    }
    return out;
  }
  // A light still on its way in this list (its fade, a delay, a colour or position time of its own
  // not over yet)
  fading(fid: string, now: number): boolean {
    const tr = this.tracks[fid];
    // (held, R36-11: the level it stands at is the one wanted, "hold it there, record that")
    if (!this.running || !tr || this.paused !== null) return false;
    const tm = tr.times, end = Math.max(tr.fade, tr.fadeOut, tm?.color ?? 0, tm?.position ?? 0, tm?.beam ?? 0);
    return now < tr.at + end;
  }
  // The look this list has once every fade is over (what the cue is meant to show, not the frame in
  // between): Update or Record during a fade store this, not a half-faded level (R22-1). Nothing in
  // the list changes (look(Infinity) would let the lights that went out go).
  settledLook(): Record<string, Resolved> {
    const out: Record<string, Resolved> = {};
    for (const [id, tr] of Object.entries(this.tracks)) if (!tr.out) out[id] = tr.own ? lerpResolved(tr.from, tr.own, 1, 1, 1) : tr.done ??= lerpResolved(tr.from, tr.to, 1, 1, 1);
    return out;
  }
  // Move in black: the lights this list has moved (or is moving) in black for a later cue
  marked(fid: string) { return this.running && !!this.tracks[fid]?.mark; }
  markedIds() { return this.running ? Object.keys(this.tracks).filter((id) => this.tracks[id].mark) : []; }
  // ...and the ones it would have, but another list lit them at the GO (light id: that list's name)
  markHeld: Record<string, string> = {};
  weightAt(now: number) { return this.running ? rampAt(this.weight, this.clk(now)) : 0; }
  // The cue's effects, crossfading with the cue: new ones fade in, gone ones fade out.
  effects(now: number): Map<string, number> {
    const out = new Map<string, number>();
    if (!this.running) return out;
    const t = this.fadeT(this.clk(now), this.fade);
    for (const id of this.fxTo) out.set(id, this.fxFrom.includes(id) ? 1 : t);
    for (const id of this.fxFrom) if (!this.fxTo.includes(id) && t < 1) out.set(id, 1 - t);
    return out;
  }
  progress(now: number) { return this.fadeT(this.clk(now), longestFade({ fade: this.fade, fadeOut: this.fadeOut, times: this.times })); }
  // How firmly this list sets a light's level now, 0..1 (before the list's weight and master): a
  // light it only just took over is still fading in, so whatever lit it before (an effect) has to
  // fade out at the same pace, or it goes dark first.
  hold(fid: string, now: number) { const tr = this.tracks[fid]; return tr?.taken ? t01(this.clk(now), tr.at, tr.fade) : 1; }
  // How much of this list's colour, position and so on shows over what's underneath (times its weight).
  blend(fid: string, now: number) { const tr = this.tracks[fid]; return tr?.blend === undefined ? 1 : tr.blend * (1 - t01(this.clk(now), tr.at, tr.fadeOut)); }
  status(now: number): PlayerStatus {
    return { running: this.running, index: this.index, at: this.gone ? -1 : this.index, progress: this.progress(now), releasing: this.releasing, weight: this.weightAt(now), master: this.master, flashing: this.flashing, stamp: this.stamp, cue: this.running && !this.gone ? this.cueId : '', holding: this.running && this.holding,
      ...(this.loaded ? { loaded: this.loaded } : {}), ...(this.paused !== null && this.running ? { paused: true } : {}) };
  }

  private fadeT(now: number, dur: number) {
    const t0 = this.cueAt + this.delay;
    return dur <= 0 ? (now >= t0 ? 1 : 0) : Math.max(0, Math.min(1, (now - t0) / dur));
  }

  // ---- moving through the list
  // Find the live cue again after the list changed (cues moved, added, deleted). A deleted live
  // cue leaves the list where it was: the next GO plays what's now in its place. Its id is kept, so it's
  // found again when the delete is undone; until then no other cue counts as the one on stage (the
  // next edit anywhere painted the one before it over the stage, hard).
  sync(list: CueList) {
    if (!this.running) return;
    const i = list.cues.findIndex((c) => c.id === this.cueId);
    if (i >= 0) { this.index = i; this.gone = false; }
    else if (this.gone) this.index = Math.min(this.index, list.cues.length - 1);
    else if (this.index >= 0) {
      this.index = Math.min(this.index, list.cues.length) - 1; this.gone = true;
      // the look stays (no jump), but effects that only the deleted cue ran stop with it (ones kept
      // from the looks before carry on, as they did)
      const keep = [...(list.cues[this.index]?.effects ?? []), ...this.keptFx];
      this.fxTo = this.fxTo.filter((id) => keep.includes(id)); this.fxFrom = this.fxFrom.filter((id) => keep.includes(id));
    }
  }

  // Start cue i. Returns the cue so the engine can run its actions. `stage` is what's on stage
  // now: a fixture this list hasn't touched yet fades from there instead of jumping (its
  // intensity from zero: that's the list's own contribution).
  //
  // The cue fades to the look it has when the list is played from the top (what the cards show):
  // "back to 9" shows cue 9, not cue 9's changes on top of whatever is on now. Light and fog that
  // only a later cue switched on go to 0; a light the list doesn't set at all any more fades out
  // and is let go. Each light has its own fade: one whose target doesn't change carries on with
  // its own (a fast or delayed GO in the middle of a long fade leaves it alone). A light coming up
  // from dark takes its colour, position and so on at once: only its level fades (no detour
  // through white). `exact`: only this cue's own values (a cue just recorded into a list that
  // wasn't playing: the stage stays as the programmer had it).
  // `fxLights`: an effect's lights (in a list of looks an effect on lights the new look doesn't name
  // keeps running, like those lights do).
  // (`presetsKey`: what the presets came from, for the tracked-look cache; none: no cache)
  // `asPlay`: the cue's look as the list builds it from the top, also in a list of looks (Back: one
  // step back is the look the card shows, not that look's lights on top of what's on now)
  // `after`: in a list of looks, the looks that were played up to this one (it last): exactly what they
  // made together, and what came since goes out (the stage put back as it was)
  jump(list: CueList, i: number, now: number, presets: Map<string, Preset>, stamp: number, fadeOverride?: number, stage?: Record<string, Resolved>, exact = false,
    fxLights?: (effect: string) => string[], presetsKey?: unknown, asPlay = false, after?: Cue[], litElsewhere?: () => Map<string, string>): Cue | undefined {
    const cue = list.cues[i];
    if (!cue) return undefined;
    this.loaded = '';
    // (held: it goes on from the look it stood at, the new cue fades from there)
    this.resume(now);
    // (played for real now: no longer a flash; the flash's let-go killed a list GO'd while it was held)
    this.flashing = false;
    // a list fading out (released): what's visible is its look times its fading weight; a look
    // tapped now starts from there (nothing pops back up), and what it doesn't name goes on out
    const fading = this.running && this.releasing, w = fading ? this.weightAt(now) : 1;
    const cur = this.running ? this.look(now) : {};
    if (fading) for (const [id, v] of Object.entries(cur)) {
      const x = { ...v };
      for (const k of LEVELS) if (x[k] !== undefined) x[k] = (x[k] as number) * w;
      // (its cells too: a tapped look mustn't pop them back up)
      if (x.cellVals) x.cellVals = Object.fromEntries(Object.entries(x.cellVals).map(([ci, c]) => { const y = { ...c }; for (const a of CELL_ATTRS) if (y[a] !== undefined) y[a] = (y[a] as number) * w; return [ci, y]; }));
      cur[id] = x;
    }
    const own = !exact && !asPlay && !after && isLooks(list);
    const target = after ? after.reduce((t, c) => { for (const [id, v] of Object.entries(ownLook(c, presets))) t[id] = t[id] ? overlay(t[id], v) : v; return t; }, {} as Record<string, Resolved>) : exact || own ? ownLook(cue, presets) : this.tracked(list, i, presets, presetsKey);
    const ownFade = cueFade(cue, this.bpm), fade = fadeOverride ?? ownFade, fadeOut = fadeOverride ?? cue.fadeOut ?? ownFade;
    const times = fadeOverride === undefined && cue.times && Object.keys(cue.times).length ? cue.times : undefined;
    const at = now + (fadeOverride !== undefined ? 0 : (cue.delay ?? 0));
    // (a fanned delay: each light the cue sets starts a bit later than the one before; a jump at a
    // time of its own, Back and the timeline, starts them all together, as it does the delay)
    const fan = fadeOverride === undefined && cue.spread?.delay ? this.spreadOf?.(cue) : undefined;
    // Move in black: the lights dark in this cue that come up later, moved to how they come up (a
    // light another list lights right now is left alone: the stage isn't this list's alone)
    const marks = !exact && !own && !after && marksMoves(list) ? marksAt(list, i, presets, target, fxLights) : undefined;
    const held: Record<string, string> = {};
    if (marks) {
      const others = litElsewhere?.();
      for (const id of Object.keys(marks)) {
        const byOther = others ? others.get(id) : stage?.[id] && topLevel(stage[id]) > topLevel(cur[id]) + 0.002 ? 'another list' : undefined;
        if (byOther !== undefined) { held[id] = byOther; delete marks[id]; continue; }
        if (!target[id]) target[id] = {};     // (a light this list hasn't set yet: only what's moved)
      }
    }
    const tracks: Record<string, Track> = {};
    for (const id of new Set([...Object.keys(cur), ...Object.keys(target)])) {
      const c = cur[id], old = this.tracks[id];
      let to = target[id], out = false;
      if (!to && own && !fading) {
        // a look leaves what it doesn't name as it is; only fog and haze stop (they're their look's)
        if (!c) continue;
        if (old && !FOGGY.some((k) => (c[k] ?? 0) > 0.002)) { tracks[id] = old; continue; }
        to = { ...(old?.to ?? c) };
        for (const k of FOGGY) if (to[k] !== undefined) to[k] = 0;
      } else if (own && c && to) {
        const set = to;
        to = overlay(old && !old.out && !fading ? old.to : c, set);
        for (const k of FOGGY) if (set[k] === undefined && (c[k] ?? 0) > 0.002) to[k] = 0;
      } else if (!to) {
        if (!c || !LEVELS.some((k) => lv(c, k) > 0.002)) continue;     // nothing to take out
        to = { ...(old?.to ?? c) };
        for (const k of LEVELS) if (to[k] !== undefined || c[k] !== undefined || lv(c, k) > 0.002) to[k] = 0;
        zeroCells(to);
        out = true;
      } else if (c) {
        let mine = false;                          // (copied only when something's added: untouched lights stay the same object)
        for (const k of LEVELS) if (to[k] === undefined && lv(c, k) > 0.002) { if (!mine) { to = { ...to } as Resolved; mine = true; } to[k] = 0; }
      }
      if (c && old && !old.out && !fading && (old.to === to || same(old.to, to))) { tracks[id] = old; continue; }   // its own fade carries on
      let from: Resolved;
      // fading out, the colour and position on stage are a blend with what's underneath: a light
      // the tapped look names fades on from that blend (no pop to the list's own colour first)
      if (c && fading && !out && stage?.[id]) {
        from = { ...c };
        for (const k of new Set([...Object.keys(c), ...Object.keys(to)]) as Set<keyof Resolved>) {
          const v = stage[id][k];
          if (k !== 'intensity' && k !== 'cells' && k !== 'cellVals' && k !== 'cellLvl' && !FOGGY.includes(k as never) && v !== undefined) (from as Record<string, unknown>)[k] = typeof v === 'object' ? structuredClone(v) : v;
        }
      } else if (c) from = c;
      else if (stage?.[id]) {
        // (from what's on stage, its cells' colours too; levels from 0: that's this list's own part)
        const { cells: _c, cellLvl: _l, cellVals: scv, ...st } = stage[id];
        from = { ...st, color: st.color && { ...st.color }, intensity: 0 };
        if (scv) from.cellVals = Object.fromEntries(Object.entries(scv).map(([ci, x]) => { const y: Resolved = { ...x, intensity: 0 }; if (x.color) y.color = { ...x.color }; return [ci, y]; }));
      }
      else from = { intensity: 0 };
      // dark: on stage, not just in this list (a colour or position list over a light another list
      // lights isn't dark: its colour and moves fade). Without a stage to go by, this list's level.
      const dark = (stage?.[id] ? topLevel(stage[id]) : lv(c, 'intensity')) <= 0.002;
      if (dark && !out) {
        const was = from;
        from = { ...to, intensity: was.intensity ?? 0, ...Object.fromEntries(FOGGY.filter((k) => was[k] !== undefined).map((k) => [k, was[k]])) };
        // (its cells take their colours at once too, and come up from where they were)
        if (to.cellVals) from.cellVals = Object.fromEntries(Object.entries(to.cellVals).map(([k, cv]) => [k, { ...cv, intensity: was.cellVals?.[k]?.intensity ?? was.intensity ?? 0 }]));
      }
      tracks[id] = { from, to, at: at + (fan?.get(id) ?? 0), fade, fadeOut, out, taken: !c, ...(out && fading ? { blend: w } : {}), ...(times ? { times } : {}) };
    }
    for (const id of Object.keys(tracks)) {
      const tr = tracks[id], m = marks?.[id];
      if (!m) { if (tr.mark) { const { mark: _m, own: o, ...rest } = tr; tracks[id] = o ? { ...rest, to: o } : rest; } continue; }
      if (tr.mark && same(tr.mark.to, m.to)) continue;            // (already on its way there: carries on)
      // dark now (in this list and on stage): it moves at once; else once its fade out is over and
      // the list's mark delay after that, and until then what's to move stays where it is
      const darkNow = isDark(cur[id]) && (!stage?.[id] || topLevel(stage[id]) <= 0.002);
      const mark: Mark = { to: m.to, at: darkNow ? now : trackEnd(tr) + markDelayOf(list), fade, ...(times ? { times } : {}) };
      const own = tr.own ?? tr.to, keep = darkNow ? undefined : heldFor(m.to, cur[id]);
      tracks[id] = keep ? { ...tr, own, to: overlay(own, keep), done: undefined, mark } : { ...tr, mark };
    }
    this.markHeld = held;
    this.tracks = tracks;
    this.blind = null;                          // (a GO, Back or jump: the cue as it is now)
    this.exact = exact;
    this.own = own || !!after;
    if (!this.running || this.releasing) this.played = [];
    this.played = [...this.played.filter((x) => x !== cue.id), cue.id].slice(-200);
    const own_ = cue.effects ?? [];
    this.keptFx = own && this.running && !this.releasing && fxLights
      ? this.fxTo.filter((e) => !own_.includes(e) && fxLights(e).every((f) => !(f in cue.values))) : [];
    if (after) { this.played = after.map((c) => c.id); this.keptFx = after.slice(0, -1).reduce((on, c, k) => [...(c.effects ?? []), ...on].filter((e, n, a) => a.indexOf(e) === n && !own_.includes(e) && !!fxLights?.(e).every((f) => !after.slice(k + 1).some((x) => f in x.values))), [] as string[]); }
    this.fxFrom = this.running && !this.releasing ? this.fxTo : [];
    this.fxTo = [...own_, ...this.keptFx];
    this.cueAt = now;
    this.fadeOver = fadeOverride;
    this.fade = fade;
    this.fadeOut = fadeOut;
    this.times = times;
    this.delay = at - now;
    this.index = i;
    this.cueId = cue.id; this.gone = false;
    this.lastIndex = i;
    this.stamp = stamp;
    this.held = false;
    this.holding = false;
    if (!this.running || this.releasing) {
      this.running = true;
      this.releasing = false;
      this.weight = { from: 1, to: 1, start: now, dur: 0 };
    }
    return cue;
  }
  // A cue that started `ago` seconds before now (a reload picking the show up: its wait or follow
  // carries on where it was instead of starting over).
  since(ago: number) { if (ago > 0) this.shift(-ago); }
  // everything it has under way, that much later
  shift(by: number) {
    if (!this.running) return;
    this.cueAt += by;
    for (const tr of Object.values(this.tracks)) { tr.at += by; if (tr.mark) tr.mark.at += by; }
  }
  startedAt() { return this.cueAt; }

  // A cue changed (Update, an earlier cue edited, a preset): show the live cue's look as it now is,
  // keep each light's timing.
  refresh(list: CueList, presets: Map<string, Preset>, fxLights?: (effect: string) => string[], litElsewhere?: () => Map<string, string>) {
    const i = this.running ? list.cues.findIndex((c) => c.id === this.cueId) : -1;
    if (i < 0) return;
    this.trackCache = null;                    // (a cue changed: from the top again)
    const target = this.exact || this.own ? ownLook(list.cues[i], presets) : trackedLook(list, i, presets);
    const b = this.blind;
    if (this.own) {
      // a look: what it names now (the rest stays as it is)
      for (const [id, v] of Object.entries(target)) {
        if (b && id in b.fids) continue;       // (kept as it is until the next GO)
        const tr = this.tracks[id];
        if (tr) { tr.to = overlay(tr.to, v); tr.out = false; delete tr.done; } else this.tracks[id] = { from: v, to: v, at: this.cueAt, fade: 0, fadeOut: 0 };
      }
      // an effect kept from before gives way once the look names its lights (as a jump would)
      const fx = list.cues[i].effects ?? [], named = list.cues[i].values;
      if (fxLights) this.keptFx = this.keptFx.filter((e) => fxLights(e).every((f) => !(f in named)));
      this.fxTo = b ? b.fx : [...fx, ...this.keptFx.filter((e) => !fx.includes(e))];
      return;
    }
    const marks = !this.exact && marksMoves(list) ? marksAt(list, i, presets, target, fxLights) : {};
    for (const id of Object.keys(this.markHeld)) delete marks[id];
    // (one that's new: not when something else lights it right now, as at a GO)
    const fresh = Object.keys(marks).filter((id) => !this.tracks[id]?.mark), others = fresh.length ? litElsewhere?.() : undefined;
    for (const id of fresh) { const by = others?.get(id); if (by !== undefined) { this.markHeld = { ...this.markHeld, [id]: by }; delete marks[id]; } }
    if (!marksMoves(list)) this.markHeld = {};
    for (const id of Object.keys(marks)) target[id] ??= {};
    // (lights kept as they are until the next GO: what they had, not what the cue says now)
    if (b) for (const [id, k] of Object.entries(b.fids)) { if (k && !k.out) target[id] = k.to; else delete target[id]; }
    for (const [id, tr] of Object.entries(this.tracks)) {
      const v = target[id];
      if (!v) {
        if (tr.out) continue;
        const to = { ...tr.to };
        for (const k of LEVELS) if (to[k] !== undefined) to[k] = 0;
        zeroCells(to);
        tr.to = to; tr.out = true; delete tr.done;
        continue;
      }
      const to = { ...v };
      for (const k of LEVELS) if (to[k] === undefined && (tr.to[k] !== undefined || lv(tr.to, k) > 0.002)) to[k] = 0;
      tr.to = to; tr.out = false; delete tr.done;
    }
    for (const [id, v] of Object.entries(target)) if (!this.tracks[id]) this.tracks[id] = { from: v, to: v, at: this.cueAt, fade: 0, fadeOut: 0 };
    // move in black as the list now says (timing kept; one that's new goes after the light's fade, a
    // light held for another list stays held)
    for (const [id, tr] of Object.entries(this.tracks)) {
      const m = marks[id];
      if (!m) { delete tr.mark; delete tr.own; continue; }
      if (tr.mark) {
        if (!same(tr.mark.to, m.to)) { tr.mark.to = m.to; delete tr.mark.done; delete tr.mark.base; }
        // (a light still held where it was keeps being held: the cue's own look is the new one)
        if (tr.own) { const keep = heldFor(m.to, tr.to); tr.own = tr.to; if (keep) tr.to = overlay(tr.to, keep); }
        continue;
      }
      // (dark all along in this cue: it can go now, from the cue's start)
      tr.mark = { to: m.to, at: isDark(tr.from) && isDark(tr.to) ? this.cueAt : trackEnd(tr) + markDelayOf(list), fade: this.fade, ...(this.times ? { times: this.times } : {}) };
    }
    this.fxTo = b ? b.fx : list.cues[i].effects ?? [];
  }

  // The next cue index for GO, or -1 at the end of a list that doesn't loop.
  nextIndex(list: CueList): number {
    if (this.loaded) { const k = list.cues.findIndex((c) => c.id === this.loaded); if (k >= 0) return k; }
    if (!this.running) return list.cues.length ? 0 : -1;
    if (this.index + 1 < list.cues.length) return this.index + 1;
    return list.end === 'loop' && list.cues.length ? 0 : -1;
  }

  release(list: CueList, now: number, dur = list.releaseTime ?? 2) {
    if (!this.running) return;
    this.weight = { from: this.weightAt(now), to: 0, start: now, dur };
    this.releasing = true;
  }

  stop() {
    this.running = false; this.releasing = false; this.flashing = false; this.holding = false;
    this.index = -1; this.cueId = ''; this.gone = false; this.loaded = ''; this.paused = null; this.tracks = {}; this.fxFrom = []; this.fxTo = []; this.keptFx = []; this.played = []; this.markHeld = {}; this.blind = null;
  }

  // When the cue on stage moves on by itself (Infinity: it waits for a GO)
  private dueOf(cue: Cue, bpm: number): number {
    const a = cue.advance;
    let due = Infinity;
    // Never faster than 20 steps a second, whatever the numbers say (a 0 typed by accident must not
    // turn a loop into a 40 Hz strobe).
    if (a.mode === 'wait') due = this.cueAt + Math.max(0.05, a.time);
    else if (a.mode === 'follow') due = this.cueAt + lastStart(cue) + longestFade(cue, bpm) + Math.max(0, a.time);
    else if (a.mode === 'beats') due = this.cueAt + Math.max(0.25, a.beats) * 60 / Math.max(1, bpm);
    return Math.max(due, this.cueAt + 0.05);
  }
  // When update() next has something to do: an auto-advance, a release that's over (Infinity: nothing)
  nextDue(list: CueList, bpm: number): number {
    if (!this.running || this.paused !== null) return Infinity;
    if (this.releasing) return this.weight.start + this.weight.dur;
    const cue = list.cues[this.index];
    return this.flashing || this.held || this.holding || !cue ? Infinity : this.dueOf(cue, bpm);
  }
  // One time round a list that loops by itself, in seconds (0: it doesn't, or its cues do more than
  // light: their actions have to happen each time)
  loopTime(list: CueList, bpm: number): number {
    if (!this.running || this.paused !== null || this.releasing || this.held || this.holding || list.end !== 'loop' || !list.cues.length) return 0;
    const was = this.cueAt;
    let sum = 0;
    this.cueAt = 0;
    for (const c of list.cues) sum += c.actions?.length ? Infinity : this.dueOf(c, bpm);
    this.cueAt = was;
    return Number.isFinite(sum) ? sum : 0;
  }
  // The effects the cue on stage runs, or is still fading out of, and since when the cue's own run
  fxOn(now: number) { return { ids: [...this.effects(now)].filter(([, v]) => v > 0).map(([id]) => id).concat(this.running ? this.fxTo : []), since: this.cueAt + this.delay }; }

  // Keeps auto-advance and releases moving. Returns the cue index to jump to, or -1.
  update(list: CueList, now: number, bpm: number): number {
    if (!this.running || this.paused !== null) return -1;
    if (this.releasing && now >= this.weight.start + this.weight.dur) { this.stop(); return -1; }
    if (this.releasing || this.flashing || this.held || this.holding) return -1;
    const cue = list.cues[this.index];
    if (!cue) return -1;
    const due = this.dueOf(cue, bpm);
    if (now < due) return -1;
    const next = this.nextIndex(list);
    if (next >= 0) { this.dueAt = due; return next; }
    if (list.end === 'release') this.release(list, now);
    else this.held = true;               // 'stop': hold the last cue, no more advancing
    return -1;
  }
}

// The look of cue i when the list is played from the top: every cue up to it, each one's values
// over what came before (like the cue cards show it).
// Fog and haze are the exception: they run only in the cue that sets them (haze that one cue
// started mustn't drift on into every cue after it).
export function trackedLook(list: CueList, i: number, presets: Map<string, Preset>): Record<string, Resolved> {
  const out: Record<string, Resolved> = {};
  for (let k = 0; k <= i && k < list.cues.length; k++)
    for (const [id, v] of Object.entries(list.cues[k].values)) {
      const r = overlay(out[id], resolveValues(v, id, presets));
      if (k < i) for (const f of FOGGY) delete r[f];
      out[id] = r;
    }
  return out;
}
// Only what the cue itself sets.
export function ownLook(cue: Cue, presets: Map<string, Preset>): Record<string, Resolved> {
  return Object.fromEntries(Object.entries(cue.values).map(([id, v]) => [id, resolveValues(v, id, presets)]));
}
// The look cue i settles on: its tracked look, and in a list that moves in black, its dark lights
// already where they come up later (engine/markMoves.ts). What GO, Back, a jump and a reload land on.
export function markedLook(list: CueList, i: number, presets: Map<string, Preset>, fxLights?: (effect: string) => string[]): Record<string, Resolved> {
  const base = trackedLook(list, i, presets);
  if (!marksMoves(list)) return base;
  for (const [id, m] of Object.entries(marksAt(list, i, presets, base, fxLights))) base[id] = overlay(base[id], m.to);
  return base;
}
