// The engine: runs the cue lists, mixes them, renders DMX. Pure TypeScript, no DOM: the output
// thread runs one for the wire (output/thread.ts), the page one for the screen, and the tests theirs.
//
// Mixing, per fixture:
//   - intensity: highest wins across lists (HTP), each scaled by its list master and weight
//   - fog and haze: highest wins too, by the list master like a level (a haze list runs all night whatever the moods say)
//   - everything else: the most recent action wins (LTP), lists ordered by priority then by when
//     they were last moved; a releasing list blends back toward what's underneath it
//   - the programmer (what you're editing) on top
//   - then the effects (from cues, or started by hand), then the live layer (fog buttons), then
//     the grand master and blackout
import { hazeRoomAt } from '../model/haze';
import { isHeld, enableValue, isGated, isLaser, isMachine, isProgramChannel, darkChannels, laserGated, programChannels, programSafe, rawSnaps, MACHINE_PROGRAMS, MAX_ON, KINETIC_CTL, kineticOff } from '../model/safety';
import { FOGGY, type Cue, type CueAction, type CueList, type Effect, type FixtureMode, type Preset, type Resolved, type Show, type Values, type Fixture } from '../model/types';
import { byShutter, headCellsOf, shutAt, capsOf, isLooks, isPlay, modeOf, typeMap } from '../model/library';
import { isSplit, placesOfLight, slotsOf, spansOf } from '../model/pixelLayout';
import { surfaceOf } from '../model/pixelSurface';
// The level blink of a strobe on a light with no strobe channel: `half` frames on, `half` off, so
// every flash is the same length on the wire. The rate (0..1) picks how many: 1 frame each (20 Hz)
// is too much for anybody, so 2 (10 Hz) at full, up to 10 (2 Hz) slow. `t`: seconds since the strobe's
// clock started, rounded to its frame (a frame a few ms late is still that frame).
export const OUT_FPS = 40;
export const blinkHalf = (rate: number) => Math.max(2, Math.min(10, Math.round(10 / (1 + 4 * Math.max(0, Math.min(1, rate))))));
// (`floor`: the fewest frames each half takes under the strobe limit, blinkFloor)
export function blinkOff(t: number, rate: number, floor = 0) { const f = Math.round(t * OUT_FPS), h = Math.max(floor, blinkHalf(rate)); return Math.floor(f / h) % 2 === 1; }
// effects that flash a light's level (what the strobe limit holds back)
const FLASHERS = new Set(['strobe', 'lightning', 'blockStrobe']);
const SHOT_KEYS = new Set(['confetti', 'bubbles', 'flame', 'sparks', 'co2', 'fog', 'haze', 'fan']);
import { ListPlayer, rampAt, type PlayerStatus, type Ramp } from './player';
import { PyroRun } from './pyro';
import type { PyroShot } from '../model/pyro';
import { isDark } from './markMoves';
import { lerpResolved, resolveValues, spreadCells, stripCells } from './resolve';
import { spreadDelays } from '../model/cueSpread';
import { due as dueItems, isCueAction, type TimelineItem } from '../model/timeline';
import { beatAnchor, beatInParts, type TempoPart } from '../model/tempomap';
import { DARK, fitLook, renderFixture, level } from './render';
import { stageMoveOf, type StageMove } from './stageMoves';
import { EFFECT_MAP, applyFx, hash, paramsOf, runEffect, type EffectDef, type EffectParams, type Target } from './effects';
import { layoutKey, overlapPlan, type OverlapPlan } from './overlap';
import { fogDutyIn, strobeMaxIn } from '../model/handout';
import { FlashGate, blinkFloor, limitHz, strobeChannelShare } from './flashLimit';
import { FogDuty, type Duty } from '../model/fogDuty';

// fog, haze and the effect machines (FOGGY): highest wins across lists, like a level (a haze list
// runs all night whatever the moods say; two lists firing confetti fire it)
const SMOKE = FOGGY;

const PRIO = { low: 0, normal: 1, high: 2 } as const;
const FX_FADE = 0.4;            // seconds an effect started or stopped by hand takes to fade
// the channels that make light (masters and Blackout scale them)
export const LIGHT = new Set(['intensity', 'red', 'green', 'blue', 'white', 'warmWhite', 'coolWhite', 'amber', 'uv', 'lime']);
const wide = new WeakMap<FixtureMode, Uint8Array>();   // a light too big for one universe, drawn whole
const FX_ORDER = { move: 0, color: 1, pixel: 1, intensity: 2 } as const;   // intensity effects get the last word


export interface Frame {
  frames: Map<number, Uint8Array>;
  stage: Record<string, Resolved>;     // what each fixture shows, after all masters
  look: Record<string, Resolved>;      // the same before grand master and blackout (what Record stores)
}

// a copy of raw channel values without these channels
function withoutChannels(raw: Record<string, number>, chs: { i: number }[]): Record<string, number> {
  if (!chs.length) return raw;
  const out = { ...raw };
  for (const { i } of chs) delete out[String(i)];
  return out;
}
// the channels of a mode that do one of the fog or machine attributes this look sets
function smokeChannels(m: FixtureMode | undefined, r: Resolved): { i: number }[] {
  return m ? m.channels.flatMap((c, i) => ((SMOKE as readonly string[]).includes(c.attr) && r[c.attr as (typeof SMOKE)[number]] !== undefined ? [{ i }] : [])) : [];
}
// which channels of a mode wait for the machines to be armed, and the longest each may stay on
// (worked out once per mode)
// (`safe`: what it's sent while safe: 0, or a program's off when that isn't at 0, model/safety.ts programSafe)
interface Gated { i: number; max: number; off: number; safe: number }
const gatedOf = new WeakMap<FixtureMode, Gated[]>();
// a machine's own safety / enable channels and the value that enables it (model/safety.ts)
const enableOf = new WeakMap<FixtureMode, { i: number; on: number; off: number }[]>();
function enableChannels(m: FixtureMode | undefined): { i: number; on: number; off: number }[] {
  if (!m) return [];
  let g = enableOf.get(m);
  if (!g) {
    g = m.channels.flatMap((c, i) => {
      if (c.attr !== 'enable') return [];
      const v = enableValue(c.ranges);
      return [{ i, on: v.on ?? v.off, off: v.off }];
    });
    enableOf.set(m, g);
  }
  return g;
}
const PROGRAM_OFF = /\b(off|no\s*function|none|nothing|closed?|stop(ped)?|standby|idle|disabled?|blackout|no\s*effect|manual)\b/i;
// A winch's height channels (model/safety.ts HELD), worked out once per mode: one group per winch
// (a cell of its own, or the n-th height channel of the light), its coarse and fine channel
interface HeldGroup { cell?: number; slot: number; co?: { i: number; def: number; span?: [number, number] }; fi?: { i: number; def: number } }
const heldOf = new WeakMap<FixtureMode, HeldGroup[]>();
function heldGroups(m: FixtureMode): HeldGroup[] {
  let g = heldOf.get(m);
  if (!g) {
    const gs: HeldGroup[] = [], nCo = new Map<string, number>(), nFi = new Map<string, number>();
    m.channels.forEach((c, i) => {
      if (!isHeld(c.attr)) return;
      const ck = String(c.cell ?? ''), cnt = c.fine ? nFi : nCo, slot = cnt.get(ck) ?? 0;
      cnt.set(ck, slot + 1);
      let x = gs.find((y) => y.cell === c.cell && y.slot === slot);
      if (!x) gs.push((x = { ...(c.cell !== undefined ? { cell: c.cell } : {}), slot }));
      if (c.fine) x.fi = { i, def: c.default ?? 0 }; else x.co = { i, def: c.default ?? 0, ...(c.span ? { span: c.span } : {}) };
    });
    heldOf.set(m, (g = gs));
  }
  return g;
}
// (kept by fixture, cell and which height channel: `id:hoist`, `id:hoist@2`, `id:hoist#1`, `...:fine`)
const heldKey = (id: string, g: HeldGroup) => `${id}:hoist${g.cell !== undefined ? `@${g.cell}` : ''}${g.slot ? `#${g.slot}` : ''}`;
// `off`: the highest value that's still off (0; for a machine's program, its first range when it
// says so, "Off" or "No function": a first range "Auto 1" is a program, not off)
// A laser (R35-1): its programs and modes (the one that says "Laser off" when it has one), a dimmer,
// colour and shutter channels, with no time limit: it runs as long as a look keeps it, armed.
// a mode's fog channels (what the fog limit counts and holds: not a hazer's haze)
const fogOf = new WeakMap<FixtureMode, number[]>(), NO_FOG: number[] = [];
function fogChannels(m: FixtureMode): number[] {
  let g = fogOf.get(m);
  if (!g) { g = m.channels.flatMap((c, i) => (c.attr === 'fog' ? [i] : [])); fogOf.set(m, g); }
  return g;
}
function gatedChannels(m: FixtureMode | undefined): Gated[] {
  if (!m) return [];
  let g = gatedOf.get(m);
  // (a machine's own programs too: a flame projector's "Auto 1" fires it as surely as its fire channel)
  if (!g) {
    const machine = isMachine(m);
    const offOf = (c: FixtureMode['channels'][number]) => (c.ranges?.[0]?.from === 0 && PROGRAM_OFF.test(c.ranges[0].label ?? '') ? c.ranges[0].to : 0);
    if (isLaser(m)) {
      g = laserGated(m).map(({ i, safe }) => { const c = m.channels[i]; return { i, max: Infinity, off: (MACHINE_PROGRAMS as readonly string[]).includes(c.attr) || isProgramChannel(c) ? Math.max(offOf(c), safe) : safe, safe }; });
    } else {
      // (a program may run as long as the machine's longest: a spark machine's show program like its sparks)
      const longest = Math.max(5, ...m.channels.filter((c) => isGated(c.attr)).map((c) => MAX_ON[c.attr] ?? 5));
      g = m.channels.flatMap((c, i) => (isGated(c.attr) ? [{ i, max: MAX_ON[c.attr] ?? 5, off: 0, safe: 0 }]
        : machine && (MACHINE_PROGRAMS as readonly string[]).includes(c.attr) ? [{ i, max: longest, off: offOf(c), safe: programSafe(c) }] : []));
    }
    gatedOf.set(m, g);
  }
  return g;
}
export const GENTLE_LEVEL = 0.5, GENTLE_STROBE = 0.25;
// The FX speeds that keep tempo effects on the beat (R41-3): a quarter to four times, in doublings
export const FX_MUSICAL = [0.25, 0.5, 1, 2, 4] as const;
export const musicalFx = (r: number) => FX_MUSICAL.some((m) => Math.abs(r - m) < 1e-6);
export class Engine {
  readonly players = new Map<string, ListPlayer>();
  programmer: Record<string, Values> = {};
  // The programmer fade (show settings, seconds): a light the programmer changes glides there from
  // where it was (a Clear, a palette, an edit put back on stage) instead of landing in one frame.
  // progOut: each light as the programmer left it last frame; progFrom: where a glide starts
  private progWas: Record<string, Values> | null = null;
  private progOut: Record<string, Resolved> = {};
  private progFrom = new Map<string, { from: Resolved; at: number }>();
  // effects' knobs as the timeline's curves have them right now (an effect's id: its knobs), over the
  // effects' own values; nothing in the show changes
  fxOver: Record<string, Record<string, number>> = {};
  // ...and how far an effect bar whose Speed changes along it has got (model/timeline.ts phasesAt):
  // `s` in seconds at speed 1, `b` in beats at speed 1, summed over the curve from the bar's start.
  // `held`: the song stands there (the effect runs on from that point at the speed there)
  fxPhase: Record<string, { s: number; b: number; held?: boolean }> = {};
  // lists' levels as the timeline has them right now (a list's id: 0..1), times their masters
  levelOver: Record<string, number> = {};
  grandMaster = 1;
  // Living room (trying lights out at home): every light at most this (0: off) and strobes slow
  gentle = 0;
  // keep each list's tracked look from one GO to the next: only where the show is a new copy after
  // every edit (the output thread), so an edit can never leave an old look in it
  cacheTracks = false;
  // what Record would store (tick()'s `look`): made unless this engine never records (the thread's)
  wantLook = true;
  private modesShow: Show | null = null;
  private modesMap: Map<string, FixtureMode | undefined> | null = null;
  // each light's mode: kept while it's the same show copy (the thread's, a fresh copy after each
  // edit); the page's show changes in place, worked out each frame
  private modesOf(show: Show) {
    if (this.cacheTracks && this.modesShow === show && this.modesMap) return this.modesMap;
    const types = typeMap(show), m = new Map(show.fixtures.map((f) => [f.id, modeOf(types.get(f.typeId), f.mode)]));
    if (this.cacheTracks) { this.modesShow = show; this.modesMap = m; }
    return m;
  }
  // a group's master (the console's group faders): its lights' levels times this, like the grand
  // master for just them (a light in two groups: both)
  groupMasters: Record<string, number> = {};
  blackout = false;
  // One box's (one stage's) own master, by universe (R43-4): "0:0,1:0" blacks out the lights on
  // universes 0 and 1 as Blackout does (programs off too), "2:0.5" is half way back up after taking
  // that box back. A universe not named: 1. Text, so the output thread gets it like a number.
  uniLevels = '';
  private uniLvlOf = '';
  private uniLvl = new Map<number, number>();
  private uniLevel(u: number): number {
    if (this.uniLvlOf !== this.uniLevels) {
      this.uniLvlOf = this.uniLevels; this.uniLvl.clear();
      for (const p of this.uniLevels.split(',')) { const [a, b] = p.split(':').map(Number); if (Number.isInteger(a) && Number.isFinite(b)) this.uniLvl.set(a, Math.max(0, Math.min(1, b))); }
    }
    return this.uniLvl.size ? (this.uniLvl.get(u) ?? 1) : 1;
  }
  // The tempo. Set it with its moment where there is one (setBpm): the beats up to then count at the
  // old tempo, from then at the new one, whichever frame gets there first (R39-9: a change counted
  // from the frame before, so the same moment sat 0.026 beat apart on two frame phases).
  get bpm() { return this.tempo; }
  set bpm(v: number) { this.setBpm(v); }
  setBpm(v: number, at = this.now()) {
    if (!Number.isFinite(v) || v === this.tempo) return;
    if (this.clockOn) this.rebase(Math.max(at, this.bAt));
    this.tempo = v; this.tempoAt = at;
  }
  /** when the tempo last changed (for the output thread: the same moment there) */
  get bpmAt() { return this.tempoAt; }
  private tempo = 120;
  private tempoAt = 0;
  live: Record<string, Values> = {};          // fog buttons and the like: on top, never recorded
  // Held from one moment to another (engine seconds, `until` not included): what a song's item holds
  // for its seconds, a take's flash or a burst (R58-F1). On top of `live`, on in every frame whose
  // moment is inside, whenever that frame falls: a replay holds it over the same song time on the
  // wire whatever the page's frames did (it put them in `live` and took them out at its next frame,
  // up to 0.7 s late on a loaded machine). `timedLive`: the page's; `ownTimed`: the output thread's
  // own, for a song item it played before the page did (the page's copy wins, by `key`).
  timedLive: readonly TimedHold[] = [];
  ownTimed: readonly TimedHold[] = [];
  // The grand master fading (Fade out, a take's fader with a fade, the lift after a blackout): on the
  // engine's clock (ms), worked out at every frame's own moment, so the wire's fade is the same
  // whenever its frames fall. Over `grandMaster` while it's set (R58-F1).
  gmFade: { from: number; to: number; start: number; dur: number } | null = null;
  // the grand master at `now` (the fade, else the fader)
  gmAt(now = this.now()) {
    const f = this.gmFade;
    if (!f) return this.grandMaster;
    const t = Math.max(0, Math.min(1, (now * 1000 - f.start) / Math.max(1, f.dur)));
    return f.from + (f.to - f.from) * t;
  }
  // The haze for the night (R35-5, app/haze.svelte.ts): the hazers at its level under everything held,
  // paused by Blackout. An input of its own (it was put into `live` by the page's frame), so a song's
  // haze fader played by the output thread changes it at its moment there (round 60). null: off.
  // room (R61-7): `on` seconds in every `per` from engine second `from`, off between (hazer and fan)
  haze: { ids: string[]; level: number; fan: number; room?: { on: number; per: number; from: number } } | null = null;
  // the live layer at `now`: `live` (over the haze) with the timed holds whose while it's in on top
  private liveAt(now: number): Record<string, Values> {
    const a = this.timedLive, b = this.ownTimed, hz = this.haze;
    let base = this.live;
    if (hz && hz.ids.length && !this.blackout && (!hz.room || hazeRoomAt(hz.room, now - hz.room.from).hazing)) {
      base = { ...this.live };
      for (const id of hz.ids) base[id] = { haze: hz.level, fan: hz.fan, ...base[id] };
    }
    if (!a.length && !b.length) return base;
    let out: Record<string, Values> | null = null;
    const keys = new Set(a.map((h) => h.key));
    for (const h of [...b.filter((x) => !keys.has(x.key)), ...a]) {
      if (!(now >= h.from && now < h.until)) continue;
      out ??= { ...base };
      for (const [id, v] of Object.entries(h.values)) out[id] = { ...out[id], ...v };
    }
    return out ?? base;
  }
  // How lit each light is by what the lists set at this moment (their cues' own levels, not the
  // masters or the fades; the programmer's where it sets one): what a take's "Strobe on what's lit"
  // goes by, worked out at its moment, the same on the page and the output thread (R58-F1; it went by
  // the page's last drawn frame, a frame or more before)
  litAt(now = this.now()): Map<string, number> {
    const out = new Map<string, number>();
    for (const p of this.players.values()) {
      if (!p.running || p.weightAt(now) <= 0) continue;
      for (const [fid, v] of Object.entries(p.look(now))) {
        let x = v.intensity ?? 0;
        if (v.cellVals) for (const c of Object.values(v.cellVals)) x = Math.max(x, c.intensity ?? 0);
        out.set(fid, Math.max(out.get(fid) ?? 0, x));
      }
    }
    for (const [fid, v] of Object.entries(this.programmer)) if (typeof v.intensity === 'number') out.set(fid, v.intensity);
    return out;
  }
  // What only the pictures show: a moment of the machines the playhead was put on (a flame in the 3D
  // view, never on the wire: frames don't have it)
  ghost: Record<string, Values> = {};
  // The machines that fire once or are dangerous (confetti, flames, sparks, CO2: model/safety.ts)
  // send 0 until a person arms them; the stage (the look) still has them, for the 2D and 3D view.
  armed = false;
  // Lists a timeline jump put on a cue: their confetti, flames, sparks and CO2 stay at 0 until the
  // list really moves on (GO, a follow-on, the timeline playing into its next cue). Scrubbing
  // never lights a machine, armed or not.
  readonly jumped = new Set<string>();
  // Each armed machine channel ('fixture:channel'): -1 = off and ready to fire, a time = on since
  // then. Missing = it was already on when the machines were armed (or it was cut off for staying
  // on too long): it stays at 0 until its source lets go of it once. Arming never fires anything
  // that was set while the machines were safe.
  private readonly shots = new Map<string, number>();
  // the live page's FX speed and FX size faders: every running effect this much faster, this much
  // bigger (1: as it was made; the speed with no jump, see runEffects)
  fxSpeed = 1;
  // when FX speed took the value it has (engine seconds; NaN: not said, the frame that sees it). The
  // effects go on from where they were at that moment, not at the frame that sees it: the page, the
  // output thread and two replays of a take then agree whenever their frames fall (R54-4).
  fxSpeedAt = Number.NaN;
  // every move of FX speed lately, in order, each with its moment and its number (`n`, counting up):
  // a fader dragged on a take played on a loaded machine puts several between two frames, and each
  // counts from its own moment (R54-1). `ph`: the song's effect bars' places at that moment (from
  // their Speed curves, model/tempomap phasesAt), when a song with curves plays. Not said (the engine
  // on its own, the tests): FX speed from `fxSpeedAt`, as before.
  fxMoves: readonly FxMove[] = [];
  fxSize = 1;
  // where the tempo effects are against the beat after FX speed moved (R41-3): on it, gliding back
  // onto it by the next bar line, or off it (a free FX speed)
  fxBeat: 'on' | 'gliding' | 'off' = 'on';
  // the strobe limit's backstop on the wire (engine/flashLimit.ts): when each light's last flash began
  readonly flashGate = new FlashGate();
  sound = 0;                                  // the music's loudness (0..1), when following it
  fxWeights = new Map<string, number>();      // how strongly each effect ran last frame
  readonly broken = new Map<string, string>(); // effects that threw (id -> why), for the app to say
  overlay: { universe: number; address: number; values: number[] } | null = null;   // the channel wizard's test values
  private seq = 0;
  private depth = 0;                          // cue actions starting lists that start lists...
  private lastStage: Record<string, Resolved> = {};
  // how firmly a list or the programmer held each light's level, last frame (Record asks: a light
  // only an effect lit isn't stored dark)
  lastHeld = new Map<string, number>();
  private liveFx = new Map<string, Ramp>();   // effects started by hand
  private fxFlash = new Set<string>();
  // Effects a cue runs, stopped by hand (its button tapped): faded out until a tap brings them back,
  // or a cue comes on (a GO, a list started: what's on stage is new then). A list stopping or
  // finishing its release isn't one: "Stop effects" came undone when an unrelated list ended.
  private fxMuted = new Map<string, Ramp>();
  private mutedFor = new Map<string, string>();       // each running list's cue, when the mutes were set
  private cueFx = new Set<string>();          // effects running from a cue, last frame
  // Each running effect's clock: the moment it came on (`at`, seconds on the engine's clock) and the
  // beat it counts from. Set from when its cue or button came on, not from the first frame that saw
  // it, so the page's engine, the output thread, a jump and a render agree on every frame (R39-1).
  private fxSince = new Map<string, FxClock>();
  // The beat clock is a line through time, not a count frames add to: beats at `t` are
  // bBase + (t - bAt) * bpm / 60, plus the glide of a nudge (a tap, the thread steered onto the
  // page's beat) at half a beat per beat. A tempo change, a sync or a nudge starts a new line where
  // the old one is at that moment. So the beat at a moment is the same whatever frames came before.
  private beats = 0;           // (as of the last frame)
  private clockOn = false;
  private bBase = 0;
  private bAt = 0;
  private nudgeAt = 0;

  // (its clock: the page's, or a moment of the song while locate() goes through it)
  private playAt: number | null = null;
  readonly now: () => number;
  constructor(private getShow: () => Show, clock: () => number = () => performance.now() / 1000) { this.now = () => this.playAt ?? clock(); this.pyro.realNow = clock; }

  // The pyro protocol (engine/pyro.ts): switched on only in the page's engine and the output thread's
  readonly pyro = new PyroRun();

  // ---- playback control (all by cue list id)
  // `by`: 'go' a GO press (the GO button, Space, the phone's GO, a MIDI/OSC GO); 'auto' Auto GO and
  // the autopilot stepping it (busking by the beat), 'action' another cue's or the song's or the
  // timetable's action: those never fire pyro, and the list's follows after them neither
  go(id: string, by: 'go' | 'auto' | 'action' = 'go') {
    const l = this.list(id), p = this.player(id);
    if (!l) return;
    p.sync(l);
    const i = p.nextIndex(l);
    if (i >= 0) { this.jumpTo(id, i); if (by === 'go') { this.pyroLists.add(id); this.playedCue(id, i); } }
    else if (l.end === 'release') p.release(l, this.now());
  }
  // A GO that plays the list's first cue whatever cue it stands on, as a GO would from the start (a
  // list Record left on its last cue, R47-8: "That was the last cue" for a fresh list)
  goFromTop(id: string, by: 'go' | 'auto' | 'action' = 'go') {
    const l = this.list(id), p = this.player(id);
    if (!l?.cues.length) return;
    p.sync(l);
    this.jumpTo(id, 0);
    if (by === 'go') { this.pyroLists.add(id); this.playedCue(id, 0); }
  }
  // ---- pyro from cue playback: the one way a cue's jacks get fired (engine/pyro.ts fire). Only a GO
  // given as itself or a follow / wait of the list (tick), never inside a jump (`safe`), a cue's own
  // actions (`depth`) or going through the song (`replaying`: a Timeline jump, a resume, a render).
  private pyroPlay() { return this.pyro.enabled && this.depth === 0 && this.safe === 0 && !this.replaying; }
  // the lists a GO press put in motion: only their follows and waits play their pyro (a list a fader,
  // a page button or Auto GO started plays its cues, never its jacks)
  private readonly pyroLists = new Set<string>();
  private hasPyroFrom(l: CueList, i: number) { for (let k = i; k < l.cues.length; k++) if (l.cues[k].pyro?.length) return true; return false; }
  private playedCue(id: string, i: number) {
    if (!this.pyroPlay() || !this.pyroLists.has(id)) return;
    const l = this.list(id), cue = l?.cues[i];
    if (!l || !cue) return;
    // (the list's safety from this GO on, while it has pyro still to come: this cue's own shots are
    // too soon after it, LEAD_S, and say so)
    if (this.hasPyroFrom(l, i) || (l.end === 'loop' && this.hasPyroFrom(l, 0))) this.pyro.open(`list:${id}`, this.now());
    // (a cue's delay: its shots fire with it, at the GO plus the delay; the safety's lead counts to then)
    const delay = Number.isFinite(cue.delay) && cue.delay! > 0 ? cue.delay! : 0;
    if (cue.pyro?.length) this.firePyro(`cue:${id}:${cue.id}`, cue.pyro, delay);
  }
  private firePyro(key: string, shots: readonly PyroShot[], delay = 0) {
    const show = this.getShow(), modes = this.modesOf(show);
    this.pyro.fire(key, shots, this.now() + delay, this.armed, this.blackout, (fid) => { const f = show.fixtures.find((x) => x.id === fid); return f ? { f, m: modes.get(fid) } : undefined; });
  }
  // Commands (output/commands.ts: the output thread does the same at the same moment): a Timeline
  // moment's shots, as the song plays past it (app.doTimeline, thread.ts stepSong); a song's window
  // (from: engine time the safety may go up from; null: closed, the safety down at once)
  pyroFire(key: string, shots: PyroShot[]) { if (this.pyro.enabled && !this.replaying) this.firePyro(key, shots); }
  // every window shut (the page going or frozen, Stop all): the safety at 0 from the next frame
  pyroCloseAll() { this.pyro.closeAll(); }
  pyroWindow(key: string, from: number | null) { if (from === null) this.pyro.close(key); else if (Number.isFinite(from)) this.pyro.open(key, from); }
  // a run ended (app/pyro.svelte.ts): its jacks may fire again in the next run ('song', 'list:<id>')
  pyroForget(source?: string) { this.pyro.forget(source); }
  // each frame: a list's window closes when the list stops, fades out, was jumped onto, or has no
  // pyro still to come (once its last shot is through); then the safety for this moment
  private pyroFrame(now: number) {
    if (!this.pyro.enabled) return;
    for (const key of this.pyro.keys()) {
      if (!key.startsWith('list:')) continue;
      const id = key.slice(5), p = this.players.get(id), l = this.list(id);
      const on = !!p && !!l && p.running && !this.isReleasing(id) && !this.jumped.has(id) && this.pyroLists.has(id);
      const ahead = on && (this.hasPyroFrom(l!, p!.index + 1) || (l!.end === 'loop' && this.hasPyroFrom(l!, 0)));
      if (!on || (!ahead && !this.pyro.busy(key, now))) this.pyro.close(key);
    }
    // (a list that stopped or was jumped onto needs a GO again before its pyro plays)
    for (const id of this.pyroLists) { const p = this.players.get(id); if (!p?.running || this.isReleasing(id) || this.jumped.has(id)) this.pyroLists.delete(id); }
    this.pyro.frame(now, this.armed, this.blackout);
  }
  // Hold (R36-11): every list's fades, releases and waits stand still where they are (on), or go on
  // from there (off). Effects keep running, a GO or a jump on a list ends its hold. One moment for the
  // page's engine and the output thread's: the command carries it.
  holdFades(on: boolean) {
    const now = this.now();
    for (const p of this.players.values()) { if (on) p.pause(now); else p.resume(now); }
  }
  fadesHeld() { for (const p of this.players.values()) if (p.running && p.isPaused) return true; return false; }
  // The cue GO plays next (R36-6), by its id ('' or one that isn't in the list: the one after it
  // again). The stage doesn't change; that GO plays it as programmed (its fade, actions, follow).
  loadNext(id: string, cue: string) {
    const l = this.list(id);
    if (!l) return;
    this.player(id).loaded = cue && l.cues.some((c) => c.id === cue) ? cue : '';
  }
  // `fade`: the back time (R36-2: a wrong GO undone in the show's back time, 1 s unless set, not in
  // the earlier cue's own 10 s); not given: that cue's own fade
  back(id: string, fade?: number) {
    const l = this.list(id), p = this.player(id);
    if (l) p.sync(l);
    // (the cue as the list builds it from the top, as its card shows it: what only the cue after it
    // switched on goes out, in a list of looks too)
    // (the cue's states again, the house lights where it has them; no machine fires going back)
    if (p.running && p.index > 0) { this.jumpTo(id, p.index - 1, fade, 'safe', false, true); this.holdHere(id); }
  }
  // A jump by hand or Back in a play lands and stays: the cue's follow or wait waits for GO, which
  // plays on to the next cue as it would have (a rehearsal sits on the follow cue to look at it, it
  // was on the next one a moment later, R22-9). Chases and lists of looks keep running by themselves.
  holdHere(id: string) {
    const l = this.list(id), p = this.players.get(id), c = p?.running ? l?.cues[p.index] : undefined;
    if (l && p && c && c.advance.mode !== 'manual' && isPlay(l)) p.holding = true;
  }
  // `exact`: only that cue's own values (see ListPlayer.jump)
  // `actions`: true runs the cue's actions; 'safe' (a jump by hand, Back) runs them but leaves the
  // lists that only fire machines alone (a rehearsal jump to Finale fired its confetti and sparks)
  jumpTo(id: string, i: number, fade?: number, actions: boolean | 'safe' = true, exact = false, asPlay = false) {
    const l = this.list(id);
    if (!l) return;
    if (fade !== undefined && !Number.isFinite(fade)) fade = undefined;     // (a word as a fade: the cue's own)
    this.jumped.delete(id);
    // (any way onto a cue but a GO press, a follow of a GO'd list: no pyro from this list until a GO)
    this.pyroLists.delete(id);
    // (a list that lets the others go as it starts, R63-4: those started before this moment fade out
    // in their release time; lists started at the same moment, a song's first cues, stay)
    const now = this.now(), starting = !this.players.get(id)?.running || this.isReleasing(id);
    if (starting) this.startedAt.set(id, now);
    if (starting && l.solo) for (const [o, p] of this.players) if (o !== id && p.running && !this.isReleasing(o) && (this.startedAt.get(o) ?? -Infinity) < now) this.release(o);
    this.wake(id);
    const cue = this.player(id).jump(l, i, this.now(), this.presetMap(), ++this.seq, fade, this.lastStage, exact, this.fxLights(), this.getShow().presets, asPlay, undefined, () => this.litElsewhere(id));
    // Actions can start lists whose cues start lists: a few levels deep is a show, more is a loop.
    if (actions && cue?.actions && this.depth < 8) {
      this.depth++;
      if (actions === 'safe') this.safe++;
      try { for (const a of cue.actions) this.act(a, id); } finally { this.depth--; if (actions === 'safe') this.safe--; }
    }
    // a jump by hand (and Back) lands quietly: the cue's look, its machine values stay at rest until a
    // GO (sparks recorded straight into the finale fired on a rehearsal jump; Back fired its cue's)
    if (actions === 'safe') this.jumped.add(id);
  }
  private safe = 0;
  private readonly startedAt = new Map<string, number>();   // (when each list last started: solo lists, R63-4)
  // who starts a song a cue asks for (the page's engine only: the output thread's has none)
  onSong?: (a: Extract<CueAction, { do: 'song' }>) => void;
  // a list that only fires machines or puffs fog (a confetti shot, sparks, a fog burst): not on a jump
  private shotOnly(id: string): boolean {
    const l = this.list(id);
    if (!l?.cues.length) return false;
    let shot = false;
    for (const c of l.cues) for (const v of Object.values(c.values)) for (const k in v) { if (!SHOT_KEYS.has(k)) return false; if (k !== 'fan') shot = true; }
    return shot;
  }
  // The list as it was: on this cue, with the looks played before it (`history`, cue ids, it last).
  // Nothing it does as it starts happens again, and no machine fires from it.
  restore(id: string, i: number, fade: number, history: string[], exact = false) {
    const l = this.list(id), cue = l?.cues[i];
    if (!l || !cue) return;
    const before = history.filter((c) => c !== cue.id).map((c) => l.cues.find((x) => x.id === c)).filter((c) => !!c);
    this.wake(id);
    this.player(id).jump(l, i, this.now(), this.presetMap(), ++this.seq, fade, this.lastStage, exact, this.fxLights(), this.getShow().presets, false, !exact && isLooks(l) ? [...before, cue] : undefined, () => this.litElsewhere(id));
    this.jumped.add(id);
  }
  // Start a list: from its first cue, or (restart: resume) where it was when it stopped.
  // `go`: a GO press started it (GO on a list that had faded out): its pyro still to come gets the
  // safety from now on; the cue it starts on fires nothing (too soon after the safety, LEAD_S).
  // Started any other way (a fader, a page button, a cue's action): no pyro from it at all.
  start(id: string, go = false) {
    const p = this.player(id), l = this.list(id);
    if (p.running && !this.isReleasing(id)) return;
    const at = l?.restart === 'resume' && p.lastIndex >= 0 && p.lastIndex < (l?.cues.length ?? 0) ? p.lastIndex : 0;
    this.jumpTo(id, at);
    if (go) this.pyroLists.add(id);
    if (go && l && this.pyroPlay() && (this.hasPyroFrom(l, at + 1) || (l.end === 'loop' && this.hasPyroFrom(l, 0)))) this.pyro.open(`list:${id}`, this.now());
    // (the cue it starts on: too soon after the safety, said as skipped, not left out of the record)
    const c = l?.cues[at];
    if (go && c?.pyro?.length && this.pyroPlay()) this.pyro.note(`cue:${id}:${c.id}`, c.pyro, this.now(), 'early');
  }
  // Move in black: the lights the cue on stage would move in black but leaves alone, because another
  // list or an effect lit them at the GO (light id: who lit it)
  markHeld(id: string): Record<string, string> { const p = this.players.get(id); return p?.running ? { ...p.markHeld } : {}; }
  // Move in black: the lights something other than list `id` lights right now (another list, an
  // effect running by hand), by who lights them. Such a light isn't moved in black (R22-6).
  litElsewhere(id: string): Map<string, string> {
    const now = this.now(), out = new Map<string, string>();
    for (const [lid, p] of this.players) {
      if (lid === id || !p.running || p.weightAt(now) * this.masterOf(p) <= 0.002) continue;
      const name = this.list(lid)?.name ?? 'another list';
      for (const [fid, v] of Object.entries(p.look(now))) if (!out.has(fid) && !isDark(v)) out.set(fid, name);
      for (const e of p.fxOn(now).ids) for (const fid of this.fxLights()(e)) if (!out.has(fid)) out.set(fid, name);
    }
    const lights = this.fxLights(), fx = this.getShow().effects;
    for (const e of this.liveEffects()) for (const fid of lights(e)) if (!out.has(fid)) out.set(fid, `the effect ${fx.find((x) => x.id === e)?.name ?? ''}`.trim());
    return out;
  }
  // an effect's lights (by its own pick or its group)
  private fxLights() {
    const show = this.getShow();
    return (eid: string) => { const e = show.effects.find((x) => x.id === eid); return !e ? [] : e.group ? show.groups.find((g) => g.id === e.group)?.fixtures ?? [] : e.fixtures ?? []; };
  }
  // The live cue of a list was edited (or a preset it uses): show the change.
  refresh(id?: string) {
    const presets = this.presetMap(), fxLights = this.fxLights();
    for (const [lid, p] of this.players) { const l = this.list(lid); if (l && (!id || id === lid)) p.refresh(l, presets, fxLights, () => this.litElsewhere(lid)); }
  }
  // A look saved off stage changed what the cue on stage of list `id` plays: these lights keep what they
  // show until the list's next GO, Back or jump (the blind rule; the app's saveUnseen)
  keepLook(id: string, fids: string[]) { this.players.get(id)?.keep(fids); }
  // the lights list `id` keeps as they are that way
  keptLook(id: string): string[] { return this.players.get(id)?.kept() ?? []; }
  // ...let go of (`fids`, or all): at once, or fading over `fade` seconds to the cue as it is now
  letKeptGo(id: string, fids?: string[], fade = 0) {
    const p = this.players.get(id), l = this.list(id);
    if (p && l) p.letGo(l, this.presetMap(), this.now(), fids, fade, this.fxLights(), () => this.litElsewhere(id));
  }
  toggle(id: string) { if (this.isOn(id)) this.release(id); else this.start(id); }
  release(id: string, fade?: number) { const l = this.list(id); if (l) this.player(id).release(l, this.now(), fade); }
  stop(id: string) { this.player(id).stop(); }
  releaseAll() { for (const id of this.players.keys()) this.release(id); }
  // Flash: on at full while held, no fades, gone on release. Only for a list that isn't running.
  flash(id: string, down: boolean) {
    const p = this.player(id);
    if (down && !p.running) { this.jumpTo(id, 0, 0, false); p.flashing = true; }
    else if (!down && p.flashing) p.stop();
  }
  // The beat clock onto a beat (a tap, the music's kick, a MIDI clock's beat) that fell `ago`
  // seconds before now (the tap's press, the kick's audio time: not when a busy page got to it).
  // Glided there over about the next beat, not snapped (each tap moved the running tempo effects by
  // up to half a beat in one frame, review 17). The glide moves `beats` itself, so Auto GO and the
  // song's beat go along with the effects. Only the tempo's owner calls this (app.svelte.ts).
  alignBeat(ago = 0) {
    if (!Number.isFinite(ago)) ago = 0;
    this.rebase(this.now());
    const was = this.beatsNow(), x = ago * this.bpm / 60, cur = was + this.nudge;
    this.nudge = Math.round(cur - x) + x - was;
  }
  private nudge = 0;             // (the glide still to go as of nudgeAt)
  private glide(t: number) {
    if (!this.nudge) return 0;
    const most = Math.max(0, t - this.nudgeAt) * this.bpm / 60 * 0.5;
    return Math.sign(this.nudge) * Math.min(Math.abs(this.nudge), most);
  }
  /** the beat count at moment `t` (seconds on the engine's clock) */
  beatAt(t: number) { return this.clockOn ? this.bBase + (t - this.bAt) * this.bpm / 60 + this.glide(t) : this.bBase; }
  // a new line from where the old one is at `at` (the glide done by then counted in)
  private rebase(at: number) {
    if (!this.clockOn) { this.clockOn = true; this.bAt = at; this.nudgeAt = at; return; }
    const g = this.glide(at);
    this.bBase += (at - this.bAt) * this.bpm / 60 + g;
    this.bAt = at;
    this.nudge -= g; this.nudgeAt = at;
    if (Math.abs(this.nudge) < 1e-6) this.nudge = 0;
  }
  // the beat count at this moment
  private beatsNow() { return this.beatAt(this.now()); }
  /** where the beat clock is heading: the count now with the glide still to go */
  get beatTarget() { const now = this.now(); return this.beatAt(now) + this.nudge - this.glide(now); }
  // The beat clock onto `b` (as it is now), glided like alignBeat when it's a small step either way;
  // more than half a beat is a jump (another place in the song). The output thread is kept on the
  // page's beat with this: it took no step back under a tenth of a beat, and sat that far ahead.
  steerBeats(b: number) {
    if (!Number.isFinite(b)) return;
    const d = b - this.beatsNow();
    if (Math.abs(d) > 0.5) { this.syncBeats(b); return; }
    this.rebase(this.now());
    this.nudge = d;
  }
  // A song playing on the timeline: the beat clock is the song's (beat 0 on its first downbeat), so
  // tempo effects and Auto GO land on the band's beats. A jump in the song restarts the tempo
  // effects' count from there.
  syncBeats(b: number) {
    if (!Number.isFinite(b)) return;
    const now = this.now();
    if (Math.abs(b - this.beatAt(now)) > 0.5) this.fxSince.clear();
    this.rebase(now);
    // (set, so no glide left over either: the beat is b from now on at the tempo, R60-2a)
    this.bBase = b; this.beats = b; this.nudge = 0;
  }
  get beatCount() { return this.beats; }
  // Where bar one is: the beat count of a 1 (a bar starts every 4 beats from it, a phrase every 8,
  // 16, 32 bars). Auto GO counts its bars from it; the screen shows the beat in the bar. Set by the
  // DJ ("this is the 1"), a MIDI clock's Start or Song Position, or the music's guess (app.svelte.ts).
  downbeat = 0;
  /** the beat that fell `ago` seconds before now is beat `n` of the song (0: the 1 of a phrase). Returns whether it moved. */
  setBeatIs(n: number, ago = 0): boolean {
    if (!Number.isFinite(ago) || !Number.isFinite(n)) return false;
    const b = Math.round(this.beatTarget - ago * this.bpm / 60), d = b - Math.round(n);
    if (d === this.downbeat) return false;
    this.downbeat = d;
    return true;
  }
  /** the beat that fell `ago` seconds before now is a 1, the phrase left where it was (the bar moves by the least it can) */
  setBar(ago = 0): boolean {
    if (!Number.isFinite(ago)) return false;
    const b = Math.round(this.beatTarget - ago * this.bpm / 60), off = (((b - this.downbeat) % 4) + 4) % 4;
    if (!off) return false;
    this.downbeat += off <= 2 ? off : off - 4;
    return true;
  }
  /** where in the bar the beat clock is (0 the 1 .. 3 the 4) */
  get barBeat() { return (((Math.floor(this.beats + 1e-6) - this.downbeat) % 4) + 4) % 4; }
  releaseFlashes() { for (const p of this.players.values()) if (p.flashing) p.stop(); for (const id of this.fxFlash) this.liveFx.delete(id); this.fxFlash.clear(); }
  setMaster(id: string, v: number) { this.player(id).master = Math.max(0, Math.min(1, v)); if (v > 0.004) this.faderOut.delete(id); }
  // A list let go by its fader (the console's or a live page's, pulled to 0, its level left there)
  // plays at full when anything starts it again: GO, a goto, a tile, the timeline, a cue's action
  // (not dark while it says it's running). A level set to 0 any other way (a cue's action, the
  // level slider in Program) stays.
  private faderOut = new Set<string>();
  faderReleased(id: string) { this.faderOut.add(id); }
  isFaderOut(id: string) { return this.faderOut.has(id); }
  wake(id: string) {
    const p = this.player(id);
    if (!this.faderOut.has(id) || (p.running && !this.isReleasing(id))) return;
    this.faderOut.delete(id);
    if (p.master < 0.004) p.master = 1;
  }

  isOn(id: string) { const p = this.players.get(id); return !!p?.running && !this.isReleasing(id); }
  isReleasing(id: string) { return !!this.players.get(id)?.status(this.now()).releasing; }
  // How long ago the list's cue started (seconds), and backdating it (a reload picking the show up:
  // a wait or follow carries on where it was instead of starting over).
  startedAgo(id: string) { const p = this.players.get(id); return p?.running ? this.now() - p.startedAt() : 0; }
  backdate(id: string, ago: number) { this.players.get(id)?.since(ago); }
  // How the cue on stage was timed: -1 its own times, else the fade it was given (a jump: 0)
  timedBy(id: string) { const p = this.players.get(id); return p?.running && p.fadeOver !== undefined ? p.fadeOver : -1; }
  // The looks played since the list started (a list of looks: a reload replays them to get the same stage).
  history(id: string): string[] { return [...(this.players.get(id)?.played ?? [])]; }
  // the cue on stage was jumped to with only its own values (a cue recorded into a list that wasn't playing)
  exactNow(id: string) { return !!this.players.get(id)?.exactNow; }
  status(id: string): PlayerStatus {
    return this.players.get(id)?.status(this.now()) ?? { running: false, index: -1, at: -1, progress: 0, releasing: false, weight: 0, master: 1, flashing: false, stamp: 0, cue: '', holding: false };
  }

  // Forget a list's state (deleted, or a new show).
  forget(id?: string) { if (id) this.players.delete(id); else this.players.clear(); }

  // ---- effects started by hand (the Effects panel, live buttons)
  startEffect(id: string, fade = FX_FADE) { this.liveFx.set(id, { from: this.liveWeight(id), to: 1, start: this.now(), dur: fade }); }
  stopEffect(id: string, fade = FX_FADE) {
    if (this.liveFx.has(id)) this.liveFx.set(id, { from: this.liveWeight(id), to: 0, start: this.now(), dur: fade });
  }
  // A tap: by hand it stops; one a cue runs stops too (it did nothing: lit, and on it went); a tap on
  // one stopped that way brings it back
  toggleEffect(id: string) {
    if (this.isEffectLive(id)) { this.stopEffect(id); return; }
    const m = this.fxMuted.get(id);
    if (m && m.to > 0) { this.fxMuted.set(id, { from: rampAt(m, this.now()), to: 0, start: this.now(), dur: FX_FADE }); return; }
    if (this.cueFx.has(id)) { this.fxMuted.set(id, { from: m ? rampAt(m, this.now()) : 0, to: 1, start: this.now(), dur: FX_FADE }); return; }
    this.startEffect(id);
  }
  // An effect switched as its key switches it (a take's press played back, R49-2): on, or off
  // whether it runs by hand or a look runs it; nothing when it's that way already
  handEffect(id: string, on: boolean, fade = FX_FADE) {
    const live = this.isEffectLive(id), m = this.fxMuted.get(id), muted = !!m && m.to > 0, byCue = this.cueFx.has(id);
    if (on) {
      if (muted) this.fxMuted.set(id, { from: rampAt(m, this.now()), to: 0, start: this.now(), dur: fade });
      else if (!live && !byCue) this.startEffect(id, fade);
      return;
    }
    if (live) this.stopEffect(id, fade);
    else if (byCue && !muted) this.fxMuted.set(id, { from: m ? rampAt(m, this.now()) : 0, to: 1, start: this.now(), dur: fade });
  }
  flashEffect(id: string, down: boolean) {
    if (down && !this.isEffectLive(id)) { this.liveFx.set(id, { from: 1, to: 1, start: this.now(), dur: 0 }); this.fxFlash.add(id); }
    else if (!down && this.fxFlash.delete(id)) this.liveFx.delete(id);
  }
  isEffectLive(id: string) { const r = this.liveFx.get(id); return !!r && r.to > 0; }
  liveEffects(): string[] { return [...this.liveFx.keys()].filter((id) => this.isEffectLive(id)); }
  // Effects that are only on while a button is held.
  heldEffects(): string[] { return [...this.fxFlash]; }
  // Hand the running effects over (to a cue that was just recorded): gone from here without a fade.
  takeLiveEffects(ids = this.liveEffects()): string[] { for (const id of ids) this.liveFx.delete(id); return ids; }
  // (Undo of a Record: the effects the cue took over run by hand again, at full, no fade in)
  giveBackEffects(ids: string[]) { for (const id of ids) this.liveFx.set(id, { from: 1, to: 1, start: this.now(), dur: 0 }); }
  stopAllEffects() { for (const id of this.liveFx.keys()) this.stopEffect(id); }
  // and the ones the cues on stage run, until a cue changes (the next GO brings that cue's own);
  // the ids it stopped
  muteCueEffects(): string[] {
    const ids = [...this.cueFx];
    for (const id of ids) { const m = this.fxMuted.get(id); this.fxMuted.set(id, { from: m ? rampAt(m, this.now()) : 0, to: 1, start: this.now(), dur: FX_FADE }); }
    return ids;
  }
  // the cue effects stopped by Stop effects now (not back yet)
  mutedCueEffects(): string[] { return [...this.fxMuted].filter(([, m]) => m.to >= 1).map(([id]) => id); }
  private liveWeight(id: string) { const r = this.liveFx.get(id); return r ? rampAt(r, this.now()) : 0; }

  // Something that was due at `at` (a timeline item the song passed between two frames): done as of
  // that moment, as a jump to there does it (locate), not as of the frame that noticed it (R39-1: a
  // cue's scrolling text sat a column further played than jumped to). The commands in it go to the
  // output thread with that moment. At most AT_MOST_BACK back (a page that hung for longer): a quarter
  // second was too little, a loaded machine's frames come 0.3 to 0.5 s apart and a take's replay was
  // then off by the rest, a chase for good (R54-4).
  atMoment<T>(at: number, f: () => T): T {
    const was = this.playAt, now = this.now();
    this.playAt = Number.isFinite(at) ? Math.min(now, Math.max(now - AT_MOST_BACK, at)) : now;
    try { return f(); } finally { this.playAt = was; }
  }

  // ---- a place in the song
  // The stage exactly as it would be at `t` had the song been played to there: the timeline's lists,
  // effects and blackout worked out from the top each time, every cue, follow-on and effect at its
  // own moment, so fades are as far along and effects at the same step whichever way the playhead
  // came from. From there the clock runs on (the song plays on, or it's stopped there and a chase
  // keeps chasing). Lists and effects the timeline doesn't touch stay as they are. What it puts on
  // is quiet (`jumped`): nothing here fires a machine.
  // `soft` (played from the top): a list without a cue yet keeps what it has, a blackout is only
  // ended. `beat`: the song's beat at `t` (none: the beat clock is somebody else's). `tempo`: the
  // song's tempo parts (plain data: this goes to the output thread too), for the beat an effect came on at.
  locate(t: number, o: { soft?: boolean; beat?: number; tempo?: readonly TempoPart[]; items?: TimelineItem[] } = {}) {
    const show = this.getShow(), items = o.items ?? show.timeline?.items ?? [];
    if (!items.length || !Number.isFinite(t)) return;
    const real = this.now(), base = real - t;
    const { lists, masters, blackout } = this.drivenBy(items);
    const fx = new Set(items.flatMap((i) => (i.do.do === 'effect' ? [i.do.effect] : [])));
    // (pyro never: a jump, a resume or a render goes through the song without firing anything)
    const ev = this.lately(dueItems(items.filter((i) => i.do.do === 'effect' || isCueAction(i.do)), -Infinity, t));
    // the beat clock on the song's; effects that run anyway (by hand) stay at the step they're at
    const beatWas = this.beatAt(real), beat = o.beat ?? beatWas;
    if (o.beat !== undefined) {
      for (const s of this.fxSince.values()) s.beats = Math.round(s.beats + beat - beatWas);
      this.rebase(real); this.bBase = beat; this.beats = beat;
    }
    for (const id of lists) {
      const p = this.players.get(id);
      if (!p || (o.soft && !ev.some((i) => isCueAction(i.do) && 'list' in i.do && i.do.list === id))) continue;
      p.stop(); p.lastIndex = -1;
    }
    for (const id of masters) if (this.players.has(id)) this.players.get(id)!.master = 1;
    for (const id of fx) { this.liveFx.delete(id); this.fxFlash.delete(id); }
    const boWas = this.blackout;
    if (blackout) this.blackout = false;
    const since = new Map<string, number>(), stageWas = this.lastStage;
    const driven = () => [...lists].flatMap((id) => { const p = this.players.get(id), l = this.list(id); return p?.running && l ? [{ p, l }] : []; });
    // which effects run at this moment, and since when (one that stopped in between starts afresh)
    const note = () => {
      const now = this.now(), on = new Map<string, number>();
      for (const id of fx) { const r = this.liveFx.get(id); if (r && (r.to > 0 || rampAt(r, now) > 0)) on.set(id, r.start); }
      for (const { p } of driven()) { const f = p.fxOn(now); for (const id of f.ids) if (!on.has(id)) on.set(id, f.since); }
      for (const id of [...since.keys()]) if (!on.has(id)) since.delete(id);
      for (const [id, at] of on) if (!since.has(id)) since.set(id, at);
    };
    const step = (at: number, f: () => void, cue = true) => { this.playAt = at; note(); if (cue) this.lastStage = this.roughStage(driven().map((x) => x.p), at); f(); note(); };
    // the lists' own follow-ons (and the ends of releases) up to a moment
    const runTo = (until: number) => {
      for (let n = 0; n < 5000; n++) {
        let first: { p: ListPlayer; l: CueList; at: number } | undefined;
        for (const { p, l } of driven()) { const at = p.nextDue(l, this.bpm); if (at <= until && (!first || at < first.at)) first = { p, l, at }; }
        if (!first) return;
        const { p, l, at } = first;
        // (a chase that went round a hundred times by then: the last rounds say it all)
        const round = p.loopTime(l, this.bpm), skip = round > 0 ? Math.floor((until - at) / round) - 2 : 0;
        if (skip > 0) { p.shift(skip * round); continue; }
        step(at, () => { const next = p.update(l, at, this.bpm); if (next >= 0) this.jumpTo(p.id, next); });
      }
    };
    this.replaying = { lists, fx };
    // (nothing is edited meanwhile: each list's look is built up cue by cue, not from the top at each)
    for (const id of lists) this.player(id).cacheTracks = true;
    try {
      for (const i of ev) {
        const at = Math.min(real, base + i.at);
        runTo(at);
        step(at, () => {
          const a = i.do;
          if (a.do === 'effect') { if (a.hand) this.handEffect(a.effect, a.on); else if (a.on) this.startEffect(a.effect, 0); else this.stopEffect(a.effect, 0.1); } else if (isCueAction(a)) this.act(a);
        }, i.do.do !== 'effect');
      }
      runTo(real);
      this.playAt = real; note();
    } finally {
      this.playAt = null; this.replaying = null; this.lastStage = stageWas;
      if (!this.cacheTracks) for (const id of lists) { const p = this.players.get(id); if (p) p.forgetTracks(); }
    }
    if (blackout && o.soft && this.blackout) this.blackout = boWas;
    for (const id of lists) if (this.players.get(id)?.running) this.jumped.add(id);
    for (const id of [...this.fxSince.keys()]) if (fx.has(id)) this.fxSince.delete(id);
    // (their clocks, as tick() starts them: from the moment they came on, the beat of the song then)
    for (const [id, at] of since) this.fxSince.set(id, { at, beats: beatAnchor((o.tempo ? beatInParts(o.tempo, at - base) : undefined) ?? beat - (real - at) * this.bpm / 60) });
    this.strobeFrom = base;
  }
  // What still matters of what was placed, so a long song is there at once: of a list that only goes
  // from cue to cue, the last few (what a cue fades from, and what that came from). In a play a cue
  // is what the list adds up to there; in a list of looks an older look still counts where nothing
  // later set what it set. A list that does more (a cue that starts others, a GO or a release in
  // between) is gone through from the top.
  private lately(ev: TimelineItem[]): TimelineItem[] {
    const lightsOf = this.fxLights(), KEEP = 4, skip = new Set<TimelineItem>(), by = new Map<string, TimelineItem[]>(), odd = new Set<string>();
    for (const i of ev) {
      const a = i.do;
      if (a.do === 'off') return ev;
      if (isCueAction(a) && 'list' in a) { if (a.do !== 'goto') odd.add(a.list); else { const x = by.get(a.list); if (x) x.push(i); else by.set(a.list, [i]); } }
    }
    for (const [id, its] of by) {
      const l = this.list(id);
      if (!l || odd.has(id) || its.length <= KEEP || l.cues.some((c) => c.actions?.length)) continue;
      const cues = new Map(l.cues.map((c) => [c.id, c])), looks = isLooks(l), seen = new Set<string>();
      // what later cues set: by light, its attributes, and by cell. (As nested sets, looked up and
      // given up at the first thing missing: as text keys this was half of every jump in a big show.)
      const set = new Map<string, { own: Set<string>; cells: Map<string, Set<string>> }>();
      const at = (f: string) => { let r = set.get(f); if (!r) set.set(f, (r = { own: new Set(), cells: new Map() })); return r; };
      const add = (c: Cue) => {
        for (const f in c.values) {
          const r = at(f), v = c.values[f];
          for (const k in v) {
            if (k !== 'cells' || !v.cells) { r.own.add(k); continue; }
            for (const n in v.cells) { let x = r.cells.get(n); if (!x) r.cells.set(n, (x = new Set())); for (const z in v.cells[n as never] as object) x.add(z); }
          }
        }
        // (its effects' lights by name too: an effect runs on while nothing names its lights)
        for (const e of c.effects ?? []) for (const f of lightsOf(e)) at(f);
      };
      const covered = (c: Cue) => {
        for (const e of c.effects ?? []) for (const f of lightsOf(e)) if (!set.has(f)) return false;
        for (const f in c.values) {
          const r = set.get(f), v = c.values[f];
          if (!r) return false;
          for (const k in v) {
            if (k !== 'cells' || !v.cells) { if (!r.own.has(k)) return false; continue; }
            for (const n in v.cells) { const x = r.cells.get(n); for (const z in v.cells[n as never] as object) if (!x?.has(z)) return false; }
          }
        }
        return true;
      };
      const cueAt = (k: number) => { const a = its[k].do; return a.do === 'goto' ? cues.get(a.cue) : undefined; };
      const gone = its.map(() => false);
      for (let k = its.length - 1; k >= 0; k--) {
        const c = cueAt(k);
        gone[k] = !c || (its.length - k > KEEP && (!looks || seen.has(c.id) || (covered(c) && !!seen.add(c.id))));
        if (c && !gone[k] && looks && !seen.has(c.id)) { seen.add(c.id); add(c); }
      }
      // (effects run on from cue to cue, their step counts from where they came on: the cues one of
      // them carried on through stay, and a cue that ended one before it came on again)
      const shares = (j: number, k: number) => !!cueAt(k)?.effects?.some((e) => cueAt(j)?.effects?.includes(e));
      for (let k = its.length - 2; k >= 0; k--) {
        if (!gone[k] || gone[k + 1]) continue;
        let j = k - 1;
        while (j >= 0 && gone[j]) j--;
        if (shares(k, k + 1) || (j >= 0 && shares(j, k + 1))) gone[k] = false;
      }
      its.forEach((i, k) => { if (gone[k]) skip.add(i); });
    }
    return skip.size ? ev.filter((i) => !skip.has(i)) : ev;
  }
  private replaying: { lists: Set<string>; fx: Set<string> } | null = null;
  private strobeFrom = 0;         // what a strobing flash blinks from (the song's start, once it was placed)
  // What the timeline plays: its lists and the ones their cues' actions start in turn, the ones whose
  // level an action sets, and whether it has a blackout
  private drivenBy(items: TimelineItem[]) {
    const lists = new Set<string>(), masters = new Set<string>(), seen = new Set<string>(), all = new Map(this.getShow().cueLists.map((l) => [l.id, l]));
    let blackout = false;
    const add = (a: CueAction) => {
      if (a.do === 'blackout') blackout = true;
      if (!('list' in a) || !all.has(a.list)) return;
      if (a.do === 'master') { masters.add(a.list); return; }
      lists.add(a.list);
      if (seen.has(a.list)) return;
      seen.add(a.list);
      for (const c of all.get(a.list)!.cues) for (const x of c.actions ?? []) add(x);
    };
    for (const i of items) if (isCueAction(i.do)) add(i.do);
    return { lists, masters, blackout };
  }
  // What these lists have on stage, for a light the next cue takes over (locate: whole frames would
  // take too long)
  private roughStage(ps: ListPlayer[], now: number): Record<string, Resolved> {
    const looks = ps.sort((a, b) => a.stamp - b.stamp).map((p) => ({ look: p.look(now), w: p.weightAt(now) })).filter((x) => x.w > 0);
    const out: Record<string, Resolved> = {};
    for (const f of this.getShow().fixtures) {
      let r: Resolved | undefined, own = false;
      for (const { look, w } of looks) {
        const v = look[f.id];
        if (!v) continue;
        if (!r && w >= 1) { r = v; continue; }
        const i = Math.max(r?.intensity ?? 0, (v.intensity ?? 0) * w);
        if (own) Object.assign(r!, v); else { r = { ...r, ...v }; own = true; }
        r!.intensity = i;
      }
      out[f.id] = r ?? DARK;
    }
    return out;
  }

  // What Record stores for these lights once the fades under way are over: the lists mixed as
  // tick() mixes its `look` (levels the highest a list sets, the rest by priority and order), from
  // each list's settled look. Only the lights some list is still fading appear: the others are as
  // tick() made them last frame. Update or Record pressed 3 s into a 10 s sunrise stored 30 %, R22-1.
  settled(fids: string[]): Record<string, Resolved> {
    const now = this.now(), show = this.getShow(), out: Record<string, Resolved> = {};
    const ps = [...this.players.values()].filter((p) => p.running && p.weightAt(now) > 0);
    // (and the lights a list moves in black: Record keeps where a light is in its cue, never where it
    // waits in the dark for a later one)
    const want = fids.filter((fid) => ps.some((p) => p.fading(fid, now) || p.marked(fid)));
    if (!want.length) return out;
    const modes = this.modesOf(show);
    const order = ps.map((p) => ({ p, prio: (PRIO[this.list(p.id)?.priority as keyof typeof PRIO] ?? PRIO.normal), look: p.settledLook() }))
      .sort((a, b) => a.prio - b.prio || a.p.stamp - b.p.stamp);
    for (const fid of want) {
      let s: Resolved = { ...DARK, color: { ...DARK.color! } }, lvl = 0, plainLvl = 0;
      const n = capsOf(modes.get(fid)).cells, rec = n > 1 ? new Float64Array(n) : undefined;
      for (const { p, look } of order) {
        const v = look[fid];
        if (!v) continue;
        lvl = Math.max(lvl, v.intensity ?? 0);
        if (rec && v.cellVals) for (let k = 0; k < n; k++) rec[k] = Math.max(rec[k], v.cellVals[k]?.intensity ?? v.intensity ?? 0);
        else plainLvl = Math.max(plainLvl, v.intensity ?? 0);
        const { intensity: _i, fog: _f, haze: _h, confetti: _c, bubbles: _b, flame: _fl, sparks: _s, co2: _co, ...ltp } = v;
        if (this.jumped.has(p.id) && ltp.hoist !== undefined) delete ltp.hoist;
        s = lerpResolved(s, ltp, p.weightAt(now) * p.blend(fid, now), undefined, undefined, undefined, ltp.raw ? rawSnaps(modes.get(fid)) : undefined);
      }
      s.intensity = lvl;
      if (rec) { for (let k = 0; k < n; k++) if (rec[k] < plainLvl) rec[k] = plainLvl; s.cellLvl = rec; }
      else delete s.cellLvl;
      out[fid] = s;
    }
    return out;
  }
  // What an Update preset takes a light from (R55-1): where its fade is going (settled), with the
  // programmer on top as it sets it, never its glide. Only the lights still fading appear, as above.
  settledProgrammed(fids: string[]): Record<string, Resolved> {
    const out = this.settled(fids);
    if (!Object.keys(out).length) return out;
    const modes = this.modesOf(this.getShow()), presets = this.presetMap();
    for (const [fid, s] of Object.entries(out)) {
      const prog = this.programmer[fid];
      if (prog) mergeProgrammer(s, resolveValues(prog, fid, presets), capsOf(modes.get(fid)).cells);
    }
    return out;
  }
  // a cue action (also run by the timetable: `from` '' is nobody's list)
  // A jump that's quiet from the start (the timeline, the timetable, a catch-up): one command, so no
  // frame can go out between the jump and its quiet (an armed flame mustn't fire from scrubbing)
  jumpQuiet(id: string, i: number, fade?: number, actions = false) { this.jumpTo(id, i, fade, actions); this.jumped.add(id); }
  actQuiet(a: CueAction) { this.act(a); if (a.do === 'goto' || a.do === 'start' || a.do === 'go') this.jumped.add(a.list); }
  // (in a jump by hand or Back, a list the cue starts is put on quietly too: its lights, no machine
  // values; a list of lights and confetti fired its confetti, review 13)
  act(a: CueAction, from = '') {
    const starts = a.do === 'start' || a.do === 'go' || a.do === 'goto';
    if (this.safe > 0 && starts && this.shotOnly(a.list)) return;
    this.actNow(a, from);
    if (this.safe > 0 && starts && a.list !== from) this.jumped.add(a.list);
  }
  private actNow(a: CueAction, from: string) {
    switch (a.do) {
      case 'start': if (a.list !== from) this.start(a.list); break;
      case 'go': if (a.list !== from) this.go(a.list, 'action'); break;
      case 'stop': this.stop(a.list); break;
      case 'release': this.release(a.list); break;
      case 'master': this.setMaster(a.list, a.level); break;
      case 'goto': {
        const i = a.list === from ? -1 : this.list(a.list)?.cues.findIndex((c) => c.id === a.cue) ?? -1;
        // (in counts: at the tempo now; the timeline hands its own over in seconds, model/tempomap.ts)
        if (i >= 0) this.jumpTo(a.list, i, a.fadeBeats !== undefined && a.fadeBeats >= 0 && this.bpm > 0 ? a.fadeBeats * 60 / this.bpm : a.fade);
        break;
      }
      case 'blackout': this.blackout = a.on; break;
      // a song of the set, played by whoever plays songs (the page's app: onSong). Not from a jump by
      // hand, Back or a song being gone through (a rehearsal jump onto the cue mustn't start the music)
      case 'song': if (this.safe === 0 && !this.replaying) this.onSong?.(a); break;
      // (going through the song: only what the timeline plays)
      case 'off': {
        const r = this.replaying;
        for (const l of this.getShow().cueLists) if (l.id !== from && (!r || r.lists.has(l.id))) this.release(l.id);
        if (r) { for (const id of r.fx) this.stopEffect(id); } else this.stopAllEffects();
        break;
      }
    }
  }

  private list(id: string): CueList | undefined { return this.getShow().cueLists.find((l) => l.id === id); }
  private player(id: string) {
    let p = this.players.get(id);
    if (!p) { p = new ListPlayer(id); p.cacheTracks = this.cacheTracks; p.spreadOf = (c) => spreadDelays(this.getShow(), c); this.players.set(id, p); }
    p.bpm = this.bpm;
    return p;
  }
  private presetMap() {
    // (where the show is a new copy after every edit: one map per copy, not one per frame)
    const ps = this.getShow().presets;
    if (this.cacheTracks && this.pmFor === ps && this.pm) return this.pm;
    this.pm = new Map<string, Preset>(ps.map((p) => [p.id, p])); this.pmFor = ps;
    return this.pm;
  }
  private pm: Map<string, Preset> | undefined;
  private pmFor: unknown;
  // A light's programmer values worked out once while they and the presets stay the same objects
  // (the output thread: a thousand picked cells aren't resolved again every frame).
  private progMemo = new WeakMap<Values, { key: unknown; r: Resolved }>();
  private progResolved(v: Values, id: string, presets: Map<string, Preset>, key: unknown): Resolved {
    if (!this.cacheTracks) return resolveValues(v, id, presets);
    const m = this.progMemo.get(v);
    if (m && m.key === key) return m.r;
    const r = resolveValues(v, id, presets);
    this.progMemo.set(v, { key, r });
    return r;
  }

  // ---- one frame
  // The clocks only (seconds, beats), as a frame moves them on: what a frame that isn't worked out
  // still does (this page's engine, on a frame the screen doesn't show: Auto GO and the beat shown
  // keep their time). The next tick() goes on from here.
  advance(now = this.now()) {
    // (the beat clock is a line through time: the beat at this moment, whatever frames came before;
    // the first frame starts it)
    if (!this.clockOn) this.rebase(now);
    // (a clock that went back, a test's stand-in for it: the clocks go on from where they were
    // instead of back. A real one never does.)
    else if (now < this.prevNow) {
      const back = this.prevNow - now;
      this.bAt -= back; this.nudgeAt -= back;
      for (const c of this.fxSince.values()) c.at -= back;
    }
    this.prevNow = now;
    this.beats = this.beatAt(now);
  }
  private prevNow = -Infinity;
  tick(): Frame {
    const now = this.now();
    this.advance(now);
    const show = this.getShow();
    const presets = this.presetMap();

    // Auto-advance (wait / follow / beats) and finished releases.
    for (const [id, p] of this.players) {
      const l = this.list(id);
      if (!l) { this.players.delete(id); continue; }
      p.sync(l);
      const next = p.update(l, now, this.bpm);
      // (a list the timeline jumped onto stays quiet through its own waits and follow-ons: only a
      // GO, or the timeline playing into it, wakes its machines)
      if (next >= 0) {
        // (and what its next cue starts is quiet too: the confetti list a follow-on started fired)
        const q = this.jumped.has(id), g = this.pyroLists.has(id); this.jumpTo(id, next, undefined, q ? 'safe' : true); if (q) this.jumped.add(id);
        // (a follow or a wait of a list a GO put in motion is the list playing: its pyro fires; one the
        // Timeline or a hand jumped onto doesn't, nor one a fader or a button started: playedCue)
        if (g && !q) { this.pyroLists.add(id); this.playedCue(id, next); }
        // (the next cue counts from when it was due, not from the frame that noticed: a loop of
        // 1-beat cues ran 4 % slow and drifted off the beat, a frame late at every step; as far back as
        // a thing due between frames is, R54-4: a frame 0.3 s late on a loaded machine counted from there)
        const late = now - p.dueAt;
        if (late > 0 && late < AT_MOST_BACK) p.since(late);
      }
    }

    const order = [...this.players.values()].filter((p) => p.running)
      .map((p) => ({ p, prio: (PRIO[this.list(p.id)?.priority as keyof typeof PRIO] ?? PRIO.normal) }))
      .sort((a, b) => a.prio - b.prio || a.p.stamp - b.p.stamp);

    const stage: Record<string, Resolved> = {};
    const htp: Record<string, number> = {};
    const recorded: Record<string, number> = {};
    // How firmly something sets each light's level (the strongest list, by its weight and how far
    // a light it just took over has faded in; 1 for the programmer): an effect lights up only what
    // nothing else holds, and hands over smoothly both ways. Not by the list's master: a list pulled
    // down still owns its lights, dimmer (Release hands them over). And who was asked for a colour
    // at all (white fixtures map only those).
    const held = new Map<string, number>(), colored = new Set<string>(), hue = new Set<string>();
    const smoke: Record<string, Partial<Record<(typeof SMOKE)[number], number>>> = {}, unsent: typeof smoke = {};
    // Lights some list sets single cells of: each cell's level is its brightest list's (a list that
    // doesn't name cells lights them all at its level), by weight and master like the light's own.
    // `rec`: the same without them (what Record stores). `plain`: the lists that don't name cells.
    const cellLevels = new Map<string, { lvl: Float64Array; rec: Float64Array }>();
    const plain: Record<string, number> = {}, plainRec: Record<string, number> = {};
    for (const f of show.fixtures) { stage[f.id] = { ...DARK, color: { ...DARK.color! } }; htp[f.id] = 0; }
    const modes = this.modesOf(show);

    for (const { p } of order) {
      const w = p.weightAt(now);
      if (w <= 0) continue;
      p.modes = modes;
      const look = p.look(now), quiet = this.jumped.has(p.id), master = this.masterOf(p);
      for (const [fid, v] of Object.entries(look)) {
        if (!stage[fid]) continue;
        htp[fid] = Math.max(htp[fid], (v.intensity ?? 0) * w * master);
        let setsLevel = v.intensity !== undefined;
        const n = v.cellVals ? capsOf(modes.get(fid)).cells : 0;
        if (n > 0) {
          let c = cellLevels.get(fid);
          if (!c) { c = { lvl: new Float64Array(n), rec: new Float64Array(n) }; cellLevels.set(fid, c); }
          for (let k = 0; k < n; k++) {
            const own = v.cellVals![k]?.intensity, x = own ?? v.intensity ?? 0;
            if (own !== undefined) setsLevel = true;
            c.lvl[k] = Math.max(c.lvl[k], x * w * master); c.rec[k] = Math.max(c.rec[k], x);
          }
          if (Object.values(v.cellVals!).some((x) => x.color)) colored.add(fid);
        } else {
          plain[fid] = Math.max(plain[fid] ?? 0, (v.intensity ?? 0) * w * master);
          plainRec[fid] = Math.max(plainRec[fid] ?? 0, v.intensity ?? 0);
        }
        if (setsLevel) held.set(fid, Math.max(held.get(fid) ?? 0, w * p.hold(fid, now)));
        if (v.color) colored.add(fid);
        recorded[fid] = Math.max(recorded[fid] ?? 0, v.intensity ?? 0);   // what Record stores: not the level or a fade-out
        const { intensity: _i, fog, haze, confetti, bubbles, flame, sparks, co2, ...ltp } = v;
        // (most lights have none of these: one check, not seven)
        if (fog !== undefined || haze !== undefined || confetti !== undefined || bubbles !== undefined || flame !== undefined || sparks !== undefined || co2 !== undefined)
          for (const k of SMOKE) if (v[k] !== undefined) { const m = ((quiet && isGated(k) ? unsent : smoke)[fid] ??= {}); m[k] = Math.max(m[k] ?? 0, v[k]! * w * master); }
        // (quiet: a machine's channel set by number in "All channels" stays quiet too)
        if (quiet && ltp.raw) ltp.raw = withoutChannels(ltp.raw, gatedChannels(modes.get(fid)));
        // (and a winch: a jump never moves one, it stays where it is until the list is played on)
        if (quiet && ltp.hoist !== undefined) delete ltp.hoist;
        if (quiet && ltp.cellVals && Object.values(ltp.cellVals).some((c) => c.hoist !== undefined))
          ltp.cellVals = Object.fromEntries(Object.entries(ltp.cellVals).map(([k, c]) => { const { hoist: _h, ...r } = c; return [k, r]; }));
        // (and a machine's own programs: a jump on the timeline never starts a flame program)
        if (quiet && (ltp.effectMacro !== undefined || ltp.colorMacro !== undefined) && isMachine(modes.get(fid))) { delete ltp.effectMacro; delete ltp.colorMacro; }
        stage[fid] = lerpResolved(stage[fid], ltp, w * p.blend(fid, now), undefined, undefined, undefined, ltp.raw ? rawSnaps(modes.get(fid)) : undefined);
      }
    }
    for (const [fid, m] of Object.entries(smoke)) Object.assign(stage[fid], m);

    const pFade = Math.max(0, Math.min(10, show.settings.progFade ?? 0)), progChanged = this.programmer !== this.progWas && this.progWas !== null;
    if (pFade <= 0 && this.progFrom.size) { this.progFrom.clear(); this.progOut = {}; }
    const look: Record<string, Resolved> = {};
    for (const f of show.fixtures) {
      const s = stage[f.id];
      s.intensity = htp[f.id];
      // each cell's level: its brightest list's, or that of a list lighting the whole light
      const cl = cellLevels.get(f.id), p0 = plain[f.id] ?? 0;
      if (cl) { for (let k = 0; k < cl.lvl.length; k++) if (cl.lvl[k] < p0) cl.lvl[k] = p0; s.cellLvl = cl.lvl; }
      const prog = this.programmer[f.id];
      const pr = prog ? this.progResolved(prog, f.id, presets, show.presets) : undefined;
      if (pr) mergeProgrammer(s, pr, capsOf(modes.get(f.id)).cells);
      if (pFade > 0) {
        // (a light whose programmer entry changed starts a glide from where it was last frame)
        if (progChanged && this.progOut[f.id] && prog !== this.progWas?.[f.id] && JSON.stringify(prog ?? null) !== JSON.stringify(this.progWas?.[f.id] ?? null))
          this.progFrom.set(f.id, { from: this.progOut[f.id], at: now });
        const g = this.progFrom.get(f.id);
        if (g) {
          const t = (now - g.at) / pFade;
          if (t >= 1 || t < 0) this.progFrom.delete(f.id);
          else { const m = lerpResolved(g.from, s, t, t, undefined, undefined, s.raw ? rawSnaps(modes.get(f.id)) : undefined); Object.assign(s, m); s.intensity = m.intensity ?? s.intensity; }
        }
        this.progOut[f.id] = { ...s, color: s.color && { ...s.color } };
      }
      if (pr?.intensity !== undefined) held.set(f.id, 1);
      // Cells the light doesn't have (a cue recorded before its type changed, a file from another
      // rig): gone, so they can't drive its dimmer or slip past the masters. (copied when trimmed:
      // the look shares its cell objects)
      if (s.cellVals) {
        const nC = capsOf(modes.get(f.id)).cells;
        if (nC < 2) delete s.cellVals;
        else { let over = false; for (const k in s.cellVals) if (+k >= nC) { over = true; break; } if (over) s.cellVals = Object.fromEntries(Object.entries(s.cellVals).filter(([k]) => +k < nC)); }
      }
      // (a cell the programmer sets is held, not the rest of its light)
      if (pr?.cellVals) for (const [k, c] of Object.entries(pr.cellVals)) { if (c.intensity !== undefined) held.set(`${f.id}#${k}`, 1); if (c.color) { colored.add(f.id); hue.add(`${f.id}#${k}`); } }
      if (pr?.color) colored.add(f.id);
      // what Record stores: what the cues set, not where the masters and fades have it (the output
      // thread has no use for it: it isn't made there)
      if (!this.wantLook) continue;
      const lk: Resolved = { ...s, color: s.color && { ...s.color } };
      // (the cells as they are: nothing changes them in place after this)
      if (s.cellVals) lk.cellVals = s.cellVals;
      if (prog?.intensity === undefined) {
        lk.intensity = recorded[f.id] ?? 0;
        if (cl && s.cellLvl) {
          const r0 = plainRec[f.id] ?? 0, rec = Float64Array.from(cl.rec, (x) => Math.max(x, r0));
          if (pr?.cellVals) for (const [k, c] of Object.entries(pr.cellVals)) if (c.intensity !== undefined && +k < rec.length) rec[+k] = c.intensity;
          lk.cellLvl = rec;
        }
      } else if (s.cellLvl) lk.cellLvl = Float64Array.from(s.cellLvl);
      look[f.id] = lk;
    }
    this.progWas = this.programmer;

    this.runEffects(show, order.map((o) => o.p), stage, modes, now, held, colored, hue);
    this.lastHeld = held;
    // what the lists and effects made, before the live layer (Highlight, flashes, the patch
    // check), the masters and the fitting to each fixture: new cues fade from this (without the
    // cells an effect drew; with the cells' own colours, and their levels to tell a lit light)
    // (a plain loop: entries, a rest pattern and fromEntries for every light were a third more)
    const last: Record<string, Resolved> = {};
    for (const fid in stage) {
      const v = stage[fid], c: Resolved = { ...v };
      c.color = v.color && { ...v.color };
      if ('cells' in c) delete c.cells;
      if (v.cellLvl) c.cellLvl = Float64Array.from(v.cellLvl); else if ('cellLvl' in c) delete c.cellLvl;
      if (!v.cellVals && 'cellVals' in c) delete c.cellVals;
      last[fid] = c;
    }
    this.lastStage = last;
    // the strobe limit in flashes a second (and the living room's slow flicker; Infinity: none)
    const flashHz = limitHz(strobeMaxIn(show.settings), this.gentle > 0 ? GENTLE_STROBE : undefined);

    // The live layer (held flash and fog buttons) wins, on pixel cells too.
    const liveNow = this.liveAt(now);
    for (const [fid, v] of Object.entries(liveNow)) {
      const s = stage[fid];
      if (!s) continue;
      const { cellVals: lc, ...r } = resolveValues(v, fid, presets);
      mergeInto(s, r);
      // (fog or a machine put to a value here wins over a raw number on its channel too: "stop the
      // fog" and the page closing mean it)
      if (s.raw && SMOKE.some((k) => r[k] !== undefined)) s.raw = withoutChannels(s.raw, smokeChannels(modes.get(fid), r));
      // (a head being set up: where it's steered wins over a number typed on its pan or tilt channel)
      if (s.raw && (r.pan !== undefined || r.tilt !== undefined)) s.raw = withoutChannels(s.raw, (modes.get(fid)?.channels ?? []).flatMap((c, i) => ((c.attr === 'pan' && r.pan !== undefined) || (c.attr === 'tilt' && r.tilt !== undefined) ? [{ i }] : [])));
      // (a light with cells of its own: the live values reach every cell, then single cells on top)
      if ((lc || r.intensity !== undefined || r.color) && !s.cells && (s.cellVals || s.cellLvl || lc)) {
        const n = capsOf(modes.get(fid)).cells;
        if (n > 0) s.cells = spreadCells(s, n);
      }
      if (s.cells) for (const c of s.cells) {
        if (r.intensity !== undefined) c.intensity = r.intensity;
        if (r.color) c.color = { ...r.color };
      }
      // single cells (Highlight on picked cells): on the cells as they are now, over what the whole light got
      if (lc && s.cells) for (const [k, c] of Object.entries(lc)) { const d = s.cells[+k]; if (d) Object.assign(d, c, c.color ? { color: { ...c.color } } : {}); }
      // a strobing flash on a light with no strobe channel (a pixel strip, a plain PAR): its level
      // blinks instead, 2 to 10 times a second, counted in whole frames (40 a second): as many frames
      // on as off, always. By the clock it was 2-1-2-2-1 frames at 12 Hz, an uneven flicker (review 26).
      // (under the strobe limit each half lasts long enough for it, R41-2)
      const rate = typeof r.strobe === 'number' && flashHz > 0 ? r.strobe : 0;
      if (rate > 0.02 && !capsOf(modes.get(fid)).strobe && blinkOff(now - this.strobeFrom, rate, blinkFloor(flashHz, OUT_FPS))) { s.intensity = 0; if (s.cells) for (const c of s.cells) c.intensity = 0; if (s.cellLvl) s.cellLvl = new Float64Array(s.cellLvl.length); }
    }
    // Masters last, on everything that makes light: intensity, pixel cells, and raw channel
    // values on dimmer and emitter channels (set in "All channels").
    const gmNow = this.gmAt(now);
    const gm0 = this.blackout ? 0 : this.gentle > 0 ? Math.min(gmNow, this.gentle) : gmNow;
    // (a group of cells, "Rim": its master scales just those cells of its lights)
    let byGroup: Map<string, number> | undefined, byCell: Map<string, Map<number, number>> | undefined;
    for (const [gid, v] of Object.entries(this.groupMasters)) {
      if (!(v < 1)) continue;
      const g = show.groups.find((x) => x.id === gid), k0 = Math.max(0, v);
      if (!g) continue;
      if (g.cells?.length) for (const id of g.fixtures) { const m = ((byCell ??= new Map()).get(id) ?? new Map<number, number>()); for (const k of g.cells) m.set(k, (m.get(k) ?? 1) * k0); byCell.set(id, m); }
      else for (const id of g.fixtures) (byGroup ??= new Map()).set(id, (byGroup.get(id) ?? 1) * k0);
    }
    // (the show's strobe limit, for a photosensitive audience, and the living room's slow flicker:
    // a light's own strobe channel at most the part of its range that flashes that fast, R41-2)
    const sLim = strobeChannelShare(flashHz);
    if (sLim < 1) for (const f of show.fixtures) { const s = stage[f.id]; if (s?.strobe) s.strobe = Math.min(s.strobe, sLim); }
    // (also a strobe channel set by number in "All channels": it sent 255 under a limit of 20 %; a
    // shutter's number goes, the shutter then shows what the look says, within the limit)
    if (sLim < 1) for (const f of show.fixtures) {
      const s = stage[f.id];
      if (!s?.raw) continue;
      const m = modes.get(f.id);
      let raw: Record<string, number> | undefined;
      for (const [ch, v] of Object.entries(s.raw)) {
        const attr = m?.channels[+ch]?.attr;
        if (attr === 'strobe' && v > Math.round(sLim * 255)) (raw ??= { ...s.raw })[ch] = Math.round(sLim * 255);
        else if (attr === 'shutter') { raw ??= { ...s.raw }; delete raw[ch]; }
      }
      if (raw) s.raw = raw;
    }
    // (the lights the masters put dark: their own programs go off below, R35-1)
    let dark: Set<string> | undefined;
    for (const f of show.fixtures) {
      const s = stage[f.id], gm = gm0 * (byGroup?.get(f.id) ?? 1) * this.uniLevel(f.universe);
      if (gm <= 0.002) (dark ??= new Set()).add(f.id);
      const cm = byCell?.get(f.id);
      if (cm) {
        // (cell levels to scale: the light's own for every cell when it has none of its own yet)
        const n = capsOf(modes.get(f.id)).cells;
        if (n > 1 && !s.cells) {
          if (!s.cellLvl) s.cellLvl = new Float64Array(n).fill(s.intensity ?? 0);
          for (const [k, x] of cm) if (k < n) s.cellLvl[k] *= x;
        } else if (s.cells) for (const [k, x] of cm) if (s.cells[k]) s.cells[k].intensity = (s.cells[k].intensity ?? 0) * x;
      }
      s.intensity = (s.intensity ?? 0) * gm;
      if (s.cells) for (const c of s.cells) c.intensity = (c.intensity ?? 0) * gm;
      else if (s.cellLvl && gm < 1) for (let k = 0; k < s.cellLvl.length; k++) s.cellLvl[k] *= gm;
      if (s.raw && gm < 1) {
        const m = modes.get(f.id), raw: Record<string, number> = {};
        for (const [ch, v] of Object.entries(s.raw)) raw[ch] = LIGHT.has(m?.channels[+ch]?.attr ?? '') ? Math.round(v * gm) : v;
        // (no dimmer, its shutter set by hand or by an imported scene: Blackout closes it all the same)
        if (gm <= 0.002 && m && byShutter(m)) m.channels.forEach((c, i) => { if (shutAt(c) !== undefined) delete raw[i]; });
        s.raw = raw;
      }
    }

    // A group's limit: its lights (or its cells) never brighter than it says, after every master
    // and flash (one tap on Crowd blinders put 8 lights at full in a small pub)
    for (const g of show.groups) {
      if (!(g.max !== undefined && g.max < 1)) continue;
      const mx = Math.max(0, g.max);
      for (const id of g.fixtures) {
        const s = stage[id];
        if (!s) continue;
        if (g.cells?.length) {
          if (s.cells) for (const k of g.cells) { const c = s.cells[k]; if (c && (c.intensity ?? 0) > mx) c.intensity = mx; }
          else if (s.cellLvl) for (const k of g.cells) if (k < s.cellLvl.length && s.cellLvl[k] > mx) s.cellLvl[k] = mx;
          else if ((s.intensity ?? 0) > mx) { const n = capsOf(modes.get(id)).cells; if (n > 1) { s.cellLvl = new Float64Array(n).fill(s.intensity ?? 0); for (const k of g.cells) if (k < n) s.cellLvl[k] = mx; } }
          continue;
        }
        if ((s.intensity ?? 0) > mx) s.intensity = mx;
        if (s.cells) for (const c of s.cells) if ((c.intensity ?? 0) > mx) c.intensity = mx;
        if (s.cellLvl) for (let k = 0; k < s.cellLvl.length; k++) if (s.cellLvl[k] > mx) s.cellLvl[k] = mx;
        if (s.raw) { const m = modes.get(id); for (const [ch, v] of Object.entries(s.raw)) if (LIGHT.has(m?.channels[+ch]?.attr ?? '') && v > mx * 255) s.raw[ch] = Math.round(mx * 255); }
      }
    }

    // The strobe limit on the wire (R41-2): no light starts a flash sooner than 1 / limit after its
    // last, whatever made it (effects are shaped to it already; this holds back what still gets
    // through: a chase, a tapped flash, a beat that jumped). Same code in the output thread.
    this.flashGate.apply(stage, flashHz, now);

    // (a light not here tonight, the DJ's own PARs at a venue with house PARs: kept in every look, sent nothing)
    const here = show.fixtures.filter((f) => !f.absent);
    const frames = new Map<number, Uint8Array>();
    for (const f of here) {
      const m = modes.get(f.id);
      if (!m) continue;
      fitLook(stage[f.id], capsOf(m), colored.has(f.id) || !!liveNow[f.id]?.color);
      // too big for one universe (or split by its own pixels a universe): drawn on its own, then whole pixels per universe
      if (isSplit(f, m)) {
        let all = wide.get(m);
        if (!all) { all = new Uint8Array(m.channels.length); wide.set(m, all); }
        renderFixture(f, m, stage[f.id], all, 0);
        for (const s of spansOf(f, m)) {
          let b = frames.get(s.universe);
          if (!b) { b = new Uint8Array(512); frames.set(s.universe, b); }
          b.set(all.subarray(s.from, s.from + s.count), s.at);
        }
        continue;
      }
      let buf = frames.get(f.universe);
      if (!buf) { buf = new Uint8Array(512); frames.set(f.universe, buf); }
      renderFixture(f, m, stage[f.id], buf);
    }
    // Two lights on one channel (R63-1, engine/overlap.ts): where one of them has a safety channel
    // there (a strobe, a mode, a dimmer, a machine), that light's own value goes out, never the
    // other light's bytes. Each light that wins a channel is worked out again on its own, only those.
    const op = this.overlaps(here, modes);
    if (op.wins.length) {
      const own = new Map<number, Uint8Array>();
      for (const fi of op.lights) {
        const f = here[fi], m = modes.get(f.id)!;
        const b = new Uint8Array(m.channels.length);
        renderFixture(f, m, stage[f.id], b, 0);
        own.set(fi, b);
      }
      for (const w of op.wins) { const buf = frames.get(w.uni); if (buf) buf[w.at] = own.get(w.fi)![w.ch]; }
    }
    // the channel wizard's test values on top (a fixture that isn't patched yet)
    const ov = this.overlay;
    if (ov) {
      let buf = frames.get(ov.universe);
      if (!buf) { buf = new Uint8Array(512); frames.set(ov.universe, buf); }
      // (under Blackout or a master at 0 the light being tried goes dark too: all its channels at 0, R44-3)
      const off = gm0 * this.uniLevel(ov.universe) <= 0.002;
      ov.values.forEach((v, i) => { if (ov.address - 1 + i < 512) buf![ov.address - 1 + i] = off ? 0 : v; });
    }
    // Dark means dark (R35-1): Blackout, the grand master or a light's group master at 0 put its own
    // programs and modes (a laser's or a derby's Sound active, a PAR's colour program) at their off at
    // once, and a laser's dimmer, colour and shutter with them; the masters alone only scale what
    // makes light. Over the channel wizard and anything patched on top, like the machines below.
    if (dark) for (const f of here) if (dark.has(f.id)) { const m = modes.get(f.id); if (m) this.darken(f, m, frames); }
    // the machines last: a light (or the wizard) on a machine's address mustn't fire it. Their own
    // safety / enable channels follow the arming (the person's Arm opens both locks), written
    // before any gate: an enable patched over another machine's fire channel can't fire it either
    for (const f of here) {
      const m = modes.get(f.id), buf = frames.get(f.universe);
      if (m && buf) for (const { i, on, off } of enableChannels(m)) { const at = f.address - 1 + i; if (at >= 0 && at < 512) buf[at] = this.armed ? on : off; }
    }
    for (const f of here) {
      const m = modes.get(f.id), buf = frames.get(f.universe);
      if (m && buf) this.gate(f.id, f.address - 1, gatedChannels(m), buf, now);
    }
    // (the winches after every gate: a machine patched over one can't put its height to 0)
    const kin = new Map<string, number>();
    for (const f of here) {
      const m = modes.get(f.id);
      if (m) this.hold(f, m, frames, stage[f.id], kin);
    }
    this.keepOrphans(show, modes, frames, kin);
    // the fog machines' share of the time on the wire, whatever asked for the fog (R41-5)
    this.fogCap(here, modes, frames, fogDutyIn(show.settings), now);
    // pyro last of all: its nodes' channels are the protocol's, whatever a look, an effect, a flash,
    // the channel wizard or a light patched on top put there (engine/pyro.ts, model/pyro.ts writeNode)
    this.pyroFrame(now);
    this.pyro.write(frames, here, (f) => modes.get(f.id), now);
    // the frames are made: what the pictures show on top (a list's machines kept quiet by a jump, a
    // moment the playhead stands on)
    for (const [fid, m] of Object.entries(unsent)) for (const k of SMOKE) if (m[k] !== undefined) stage[fid][k] = Math.max(stage[fid][k] ?? 0, m[k]!);
    for (const [fid, v] of Object.entries(this.ghost)) if (stage[fid]) mergeInto(stage[fid], resolveValues(v, fid, presets));
    // (a light not here tonight shows dark: nothing went out to it)
    for (const f of show.fixtures) if (f.absent && stage[f.id]) stage[f.id] = { ...stage[f.id], intensity: 0 };
    return { frames, stage, look };
  }

  // the patch's shared channels (engine/overlap.ts), worked out again only when the layout changes
  private overlapKey = '';
  private overlapWas: OverlapPlan = { wins: [], lights: [] };
  overlaps(here: Fixture[], modes: Map<string, FixtureMode | undefined>): OverlapPlan {
    const mo = (i: number) => modes.get(here[i].id);
    const k = layoutKey(here, mo);
    if (k !== this.overlapKey) { this.overlapKey = k; this.overlapWas = overlapPlan(here, mo); }
    return this.overlapWas;
  }

  // The fog limit on the wire (R41-5): each fog machine's time with its fog channel above 0 is
  // counted from the frames (a look, a cue, a fog timer, an effect, a button, the timeline: all the
  // same here), and when its share is used up the channel sends 0 until a few seconds of it are free
  // again. A hazer (haze, no fog channel) isn't counted. Like the strobe gate it has memory (DESIGN.md).
  readonly fogLedger = new FogDuty();
  /** the machines the fog limit holds at 0 now while something asks for fog (for the app to say) */
  readonly fogHeld = new Set<string>();
  private fogRests = new Set<string>();             // used up, resting until some is free
  private fogPrev = new Map<string, number>();     // fogging last frame: since when (ms)
  private fogAt = -Infinity;
  private fogCap(here: Fixture[], modes: Map<string, FixtureMode | undefined>, frames: Map<number, Uint8Array>, d: Duty | null, now: number) {
    const ms = now * 1000;
    if (ms < this.fogAt) { this.fogLedger.clear(); this.fogPrev.clear(); this.fogHeld.clear(); this.fogRests.clear(); }
    const was = this.fogAt;
    this.fogAt = ms;
    for (const f of here) {
      const m = modes.get(f.id), chs = m ? fogChannels(m) : NO_FOG;
      if (!chs.length) continue;
      const spans = spansOf(f, m!);
      const at = (i: number) => { for (const sp of spans) if (i >= sp.from && i < sp.from + sp.count) { const b = frames.get(sp.universe), k = sp.at + i - sp.from; if (b && k >= 0 && k < 512) return { b, k }; } return undefined; };
      let on = false;
      for (const i of chs) { const p = at(i); if (p && p.b[p.k] > 0) on = true; }
      // (it fogged up to this frame since the last one: a skipped clock counts in full)
      const prev = this.fogPrev.has(f.id);
      if (prev) this.fogLedger.mark(f.id, was, ms);
      if (d) {
        const used = this.fogLedger.used(f.id, ms, d.per);
        // (used up: it rests until a few seconds of its share are free again)
        if (this.fogRests.has(f.id)) { if (d.on - used >= Math.min(3, d.on / 4)) this.fogRests.delete(f.id); }
        else if (on && used >= d.on) this.fogRests.add(f.id);
      } else this.fogRests.delete(f.id);
      if (on && this.fogRests.has(f.id)) { for (const i of chs) { const p = at(i); if (p) p.b[p.k] = 0; } on = false; this.fogHeld.add(f.id); }
      else this.fogHeld.delete(f.id);
      if (on && !prev) this.fogLedger.mark(f.id, ms, ms);
      if (on) this.fogPrev.set(f.id, ms); else this.fogPrev.delete(f.id);
    }
  }

  // a light put dark by the masters: every light channel dark whatever mode it's in (R44-3), its
  // programs at their off, a laser's light channels too (those last: their own rules win)
  private darken(f: Fixture, m: FixtureMode, frames: Map<number, Uint8Array>) {
    const put = [...darkChannels(m), ...programChannels(m), ...(isLaser(m) ? laserGated(m) : [])];
    if (!put.length) return;
    for (const s of spansOf(f, m)) {
      const b = frames.get(s.universe);
      if (!b) continue;
      for (const { i, safe } of put) if (i >= s.from && i < s.from + s.count) { const at = s.at + i - s.from; if (at >= 0 && at < 512) b[at] = safe; }
    }
  }

  // A winch on the wire, last of all (over raw numbers and the channel wizard too):
  // - armed and the show says where (its height, or a number on its channel): there, within its
  //   soft limits, and that's where it's held from now on;
  // - safe, or armed with nothing saying where: where it was last sent armed, never 0 (its top);
  // - where it is not known at all (never sent armed here, nothing kept from before a reload): its
  //   channel's default, and its motion enable stays shut, armed or not, so it can't run anywhere.
  // `heldSeed`: where they were before a reload (the page keeps it). Kept by fixture and channel
  // kind (`id:hoist`, `id:hoist:fine`), not by number: a changed type doesn't move it.
  heldSeed: Record<string, number> = {};
  private readonly held = new Map<string, number>();
  heldOwn(): Record<string, number> { return Object.fromEntries(this.held); }
  // `kin`: every winch byte written ('universe:channel' -> value; an enable at its safe value), for
  // the ones that go (keepOrphans)
  private hold(f: Fixture, m: FixtureMode, frames: Map<number, Uint8Array>, look: Resolved | undefined, kin: Map<string, number>) {
    const gs = heldGroups(m);
    if (!gs.length) return;
    const spans = spansOf(f, m);
    // (where channel i of the light is: its universe and place, across universes for a wide one)
    const loc = (i: number): [Uint8Array, number, number] | undefined => {
      for (const s of spans) if (i >= s.from && i < s.from + s.count) {
        const at = s.at + i - s.from;
        if (at < 0 || at >= 512) return undefined;
        let b = frames.get(s.universe);
        if (!b) { b = new Uint8Array(512); frames.set(s.universe, b); }
        return [b, at, s.universe];
      }
      return undefined;
    };
    const put = (i: number, v: number, kept = v) => { const p = loc(i); if (p) { p[0][p[1]] = v; kin.set(`${p[2]}:${p[1]}`, kept); } };
    const lim = f.hoistLimits;
    let unknown = false;
    for (const g of gs) {
      const key = heldKey(f.id, g);
      const cl = g.cell !== undefined ? (look?.cells?.[g.cell] ?? look?.cellVals?.[g.cell]) : undefined;
      const want = cl?.hoist ?? look?.hoist;
      if (this.armed && typeof want === 'number') {
        // worked out from the look, not read back from the frame: nothing patched over it, no number
        // from the wizard, gets past its soft limits (they're parts of its travel, also on a span)
        const x = lim ? Math.max(lim[0], Math.min(lim[1], want)) : Math.max(0, Math.min(1, want));
        if (g.co) { const v = level(m.channels[g.co.i], !!g.fi, x); put(g.co.i, v); this.held.set(key, v); }
        if (g.fi) { const v = level(m.channels[g.fi.i], false, x); put(g.fi.i, v); this.held.set(`${key}:fine`, v); }
        continue;
      }
      for (const [c, k] of [[g.co, key], [g.fi, `${key}:fine`]] as const) {
        if (!c) continue;
        const h = this.held.get(k) ?? this.heldSeed[k];
        if (h !== undefined) put(c.i, h); else { put(c.i, c.def); unknown = true; }
      }
    }
    // its motion enable: open only while armed and its place is known; its own programs and control
    // channels at their off while safe
    for (const { i, on, off } of enableChannels(m)) put(i, this.armed && !unknown ? on : off, off);
    if (!this.armed) m.channels.forEach((c, i) => { if (KINETIC_CTL.includes(c.attr)) put(i, kineticOff(c)); });
  }
  // A winch that went from the patch (deleted, moved to another address, another show opened): its
  // channels keep what they had, its enable at safe, until something else is patched there. Never
  // 0 by itself: that's its top. (This page and its output thread only; a reload forgets them.)
  private orphans = new Map<string, number>();
  private kinWas = new Map<string, number>();
  private keepOrphans(show: Show, modes: Map<string, FixtureMode | undefined>, frames: Map<number, Uint8Array>, kin: Map<string, number>) {
    for (const [k, v] of this.kinWas) if (!kin.has(k)) this.orphans.set(k, v);
    for (const k of kin.keys()) this.orphans.delete(k);
    this.kinWas = kin;
    if (!this.orphans.size) return;
    // (an orphan under a light patched there now gives way; orphans are a handful, so each is
    // checked against the patch's spans, no set of every channel made every frame)
    const spans = show.fixtures.flatMap((f) => spansOf(f, modes.get(f.id)));
    for (const [k, v] of this.orphans) {
      const [u, at] = k.split(':').map(Number);
      if (spans.some((sp) => sp.universe === u && at >= sp.at && at < sp.at + sp.count)) { this.orphans.delete(k); continue; }
      let b = frames.get(u);
      if (!b) { b = new Uint8Array(512); frames.set(u, b); }
      b[at] = v;
    }
  }
  // The winches' heights put into frames that are about to be frozen (Blind): where the wire held
  // them (`held`, the output thread's), not where this page's own copy of the engine had them.
  putHeld(frames: Map<number, Uint8Array>, held: Record<string, number>) {
    const show = this.getShow(), types = typeMap(show);
    for (const f of show.fixtures) {
      const m = modeOf(types.get(f.typeId), f.mode);
      if (!m) continue;
      const spans = spansOf(f, m);
      for (const g of heldGroups(m)) {
        const key = heldKey(f.id, g);
        for (const [c, k] of [[g.co, key], [g.fi, `${key}:fine`]] as const) {
          const v = held[k], s = c && spans.find((x) => c.i >= x.from && c.i < x.from + x.count);
          if (!c || !s || v === undefined) continue;
          const at = s.at + c.i - s.from, b = frames.get(s.universe);
          if (b && at >= 0 && at < 512) b[at] = v;
        }
      }
    }
  }
  // The machines on the wire (the stage keeps showing them): 0 while safe; armed, a shot needs its
  // channel to have been off first, and ends after its longest time on.
  private gate(id: string, base: number, gated: Gated[], buf: Uint8Array, now: number) {
    for (const { i, max, off, safe } of gated) {
      const at = base + i;
      if (at < 0 || at >= 512) continue;
      const key = `${id}:${i}`;
      if (!this.armed) { buf[at] = safe; this.shots.delete(key); continue; }
      const since = this.shots.get(key);
      if (buf[at] <= off || buf[at] === safe) this.shots.set(key, -1);
      else if (since === undefined) buf[at] = safe;                     // on since before arming, or cut: waits for an off
      else if (since < 0) this.shots.set(key, now);                     // a shot starts
      else if (now - since > max) { buf[at] = safe; this.shots.delete(key); }   // on too long: cut
    }
  }

  // a list's master as it is now: its fader's, times its level on the timeline while the song plays
  private masterOf(p: ListPlayer) { return p.master * (this.levelOver[p.id] ?? 1); }

  // What an effect runs with and on: its knobs (the timeline's curves over its own), its elements,
  // each one's light and place on it. Kept per effect where the show is a fresh copy after every
  // edit (the output thread: an effect object is that edit's), worked out again when the curves'
  // knobs change; on the page, where the show changes in place, every frame. (All of it every frame
  // was 0.3 ms of the thread's 4.)
  private fxSetups = new WeakMap<Effect, FxSetup>();
  // The page's show changes in place: there a setup is kept while the show's revision (`revOf`, the
  // app's, up with every saved change) and the effect's own knobs stay the same (512 heads: the
  // setup of every effect every frame was a sixth of the page's engine, R39-6). Unset: every frame.
  revOf?: () => number;
  private pageSetups = new Map<string, { pk: string; setup: FxSetup }>();
  private setupOf(show: Show, e: Effect, def: EffectDef, modes: Map<string, FixtureMode | undefined>, lights: () => Map<string, Fixture>): FxSetup {
    const over = this.fxOver[e.id], key = over ? JSON.stringify(over) : '';
    const had = this.cacheTracks ? this.fxSetups.get(e) : undefined;
    if (had && had.key === key && had.modes === modes) return had;
    const rev = this.cacheTracks ? undefined : this.revOf?.();
    const pk = rev === undefined ? undefined : `${rev}|${key}|${paramsSig(e.params)}|${e.kind}|${e.group ?? ''}|${(e.fixtures ?? []).join(',')}|${(e.cells ?? []).join(',')}|${show.settings.stageMoves ? 1 : 0}|${show.fixtures.length}|${groupSig(show, e.group)}`;
    if (pk !== undefined) { const h = this.pageSetups.get(e.id); if (h && h.pk === pk && h.setup.modes === modes) return h.setup; }
    const p = paramsOf(e.kind, over ? { ...e.params, ...over } : e.params);
    const targets = effectTargets(show, e, def, p, modes);
    // each element's light and its place on it (pixel shows and pictures use them)
    const rowOf = new Map<string, number>(), lightOf = lights();
    for (const t of targets) if (!rowOf.has(t.fixture)) rowOf.set(t.fixture, rowOf.size);
    const where: FxSetup['where'] = targets.map((t) => {
      const m = modes.get(t.fixture)!, n = t.cell === undefined ? 1 : capsOf(m).cells, l = lightOf.get(t.fixture);
      const at = t.cell === undefined ? undefined : placesOfLight(l ?? {}, m);
      // (a bar or a library strip hung the other way: its cells counted from its right end, R39-3)
      const back = !at && n > 1 && l?.reversed === true, c = back ? n - 1 - t.cell! : t.cell!;
      return { u: n > 1 ? c / (n - 1) : 0.5, row: rowOf.get(t.fixture)!, rows: rowOf.size, at, cell: t.cell, ...(back ? { back } : {}) };
    });
    // A group that is one surface (R39-5): every LED of its lights a place on one picture, as on a
    // matrix, so text and pictures run across the wall and the pixel shows go along its columns.
    // (only an effect on the LEDs themselves: one that lights each strip as a whole stays per light)
    const grp = e.group ? show.groups.find((g) => g.id === e.group) : undefined;
    const surf = grp?.surface && targets.length && targets.every((t) => t.cell !== undefined || capsOf(modes.get(t.fixture)).cells <= 1) && def.category !== 'move'
      ? surfaceOf(grp, lightOf, modes) : undefined;
    if (surf) {
      const at = surf.places, nv = at.gw;
      targets.forEach((t, i) => {
        const c = (surf.first.get(t.fixture) ?? 0) + Math.min((surf.cells.get(t.fixture) ?? 1) - 1, t.cell ?? 0), k = at.gx[c];
        where[i] = { u: nv > 1 ? k / (nv - 1) : 0.5, row: at.gh - 1 - at.gy[c], rows: at.gh, at, cell: c, v: k, nv, pv: k * at.gh + at.gy[c] };
      });
    }
    // Along the row of lights: each LED of a ring or a matrix by where it sits, not its data order
    // (a rainbow goes across a zigzag panel, a mirrored strip runs the other way), a reversed bar from
    // its right end (R39-3). Only where there is one of those: otherwise the order is the targets'.
    else if (where.some((w) => w.at || w.back)) {
      const span = new Map<string, number>(), off = new Map<string, number>();
      targets.forEach((t, i) => { const w = where[i]; span.set(t.fixture, w.at ? slotsOf(w.at).n : t.cell === undefined ? 1 : Math.max(span.get(t.fixture) ?? 0, capsOf(modes.get(t.fixture)).cells)); });
      let nv = 0, np = 0;
      const offP = new Map<string, number>();
      for (const id of rowOf.keys()) { off.set(id, nv); nv += span.get(id) ?? 1; offP.set(id, np); np += Math.max(1, capsOf(modes.get(id)).cells); }
      targets.forEach((t, i) => {
        const w = where[i], o = off.get(t.fixture)!, op = offP.get(t.fixture)!;
        if (w.at) {
          const s = slotsOf(w.at), c = t.cell!, k = s.slot[c] ?? 0;
          w.u = s.n > 1 ? k / (s.n - 1) : 0.5; w.v = o + k;
          // (each LED its own: along it, then up a column; round a ring its place is its own already)
          w.pv = op + (w.at.round ? k : k * w.at.gh + w.at.gy[c]);
        } else {
          const c = t.cell === undefined ? 0 : Math.round(w.u * (span.get(t.fixture)! - 1));
          w.v = o + c; w.pv = op + c;
        }
        w.nv = nv;
      });
    }
    let turn: Map<string, StageMove> | undefined;
    if (def.category === 'move' && show.settings.stageMoves) {
      turn = new Map();
      const types = typeMap(show);
      for (const id of rowOf.keys()) { const l = lightOf.get(id); if (l) turn.set(id, stageMoveOf(l, types.get(l.typeId))); }
    }
    const setup = { key, modes, p, targets, where, turn };
    if (this.cacheTracks) this.fxSetups.set(e, setup);
    if (pk !== undefined) { this.pageSetups.set(e.id, { pk, setup }); if (this.pageSetups.size > show.effects.length + 32) this.pageSetups.clear(); }
    return setup;
  }

  // Every effect that runs (from a cue, or by hand), mixed onto the stage.
  private runEffects(show: Show, players: ListPlayer[], stage: Record<string, Resolved>, modes: Map<string, FixtureMode | undefined>, now: number,
    held = new Map<string, number>(), colored = new Set<string>(), hue?: Set<string>) {
    const w = new Map<string, number>();
    const add = (id: string, v: number) => { if (v > 0) w.set(id, Math.min(1, Math.max(w.get(id) ?? 0, v))); };
    for (const [id, r] of this.liveFx) {
      const v = rampAt(r, now);
      if (v <= 0 && r.to === 0 && now >= r.start + r.dur) this.liveFx.delete(id); else add(id, v);
    }
    // (a cue that came on, in a list running now: on another cue than it was, or started since)
    let cameOn = false;
    for (const p of players) {
      if (!p.running) { this.mutedFor.delete(p.id); continue; }
      if (this.mutedFor.get(p.id) !== p.cueId) { cameOn ||= this.mutedFor.has(p.id) || this.fxMuted.size > 0; this.mutedFor.set(p.id, p.cueId); }
    }
    if (cameOn) this.fxMuted.clear();
    const cueFx = new Set<string>();
    for (const p of players) {
      const pw = p.weightAt(now) * this.masterOf(p);
      for (const [id, v] of p.effects(now)) {
        if (v * pw > 0) cueFx.add(id);
        const m = this.fxMuted.get(id), mute = m ? rampAt(m, now) : 0;
        add(id, v * pw * (1 - mute));
      }
    }
    this.cueFx = cueFx;
    const run: { e: Effect; def: EffectDef; p: EffectParams; f: number; setup: FxSetup }[] = [];
    let lightOf: Map<string, Fixture> | undefined;
    for (const e of show.effects) {
      const def = EFFECT_MAP.get(e.kind), f = w.get(e.id) ?? 0;
      if (!def || f <= 0) continue;
      const setup = this.setupOf(show, e, def, modes, () => (lightOf ??= new Map(show.fixtures.map((x) => [x.id, x]))));
      run.push({ e, def, p: { ...setup.p, sound: this.sound, ...(this.fxSpeed !== 1 && this.fxSpeed > 0 ? { speed: setup.p.speed / this.fxSpeed } : {}), ...(this.fxSize !== 1 ? { size: Math.max(0, Math.min(1, setup.p.size * this.fxSize)) } : {}) }, f, setup });
    }
    run.sort((a, b) => FX_ORDER[a.def.category] - FX_ORDER[b.def.category]);
    const base = run.some((r) => r.p.lightUp) ? new Map(Object.entries(stage).map(([id, s]) => [id, s.intensity ?? 0])) : undefined;
    // (the strobe limit and the living room cap hold for effects that flash the level too: the Strobe
    // effect flashed 8 times a second with the limit at 0, review 14. At 0 they don't run at all;
    // else they flash at most the limit's share of FLASH_HZ)
    const fxHz = limitHz(strobeMaxIn(show.settings), this.gentle > 0 ? GENTLE_STROBE : undefined);
    let beat: 'on' | 'gliding' | 'off' = 'on';
    const lastMove = this.fxMoves.length ? this.fxMoves[this.fxMoves.length - 1].n : 0;
    for (const { e, def, p, f, setup: { targets, where, turn, p: { speed: own } } } of run) {
      if (fxHz <= 0 && FLASHERS.has(def.id)) continue;
      let since = this.fxSince.get(e.id);
      // The effect's clock starts when its cue or its button came on (R39-1), not at the first frame
      // that sees it: the page's frames and the output thread's fall at other moments. Tempo effects
      // count from the whole beat it came on in, so their steps land on the beat (and on the music's
      // kicks when the beat clock follows a microphone); see beatAnchor.
      if (!since) { const at = this.fxStart(e.id, players, now); since = { at, beats: beatAnchor(this.beatAt(at)), fxn: lastMove }; this.fxSince.set(e.id, since); }
      // FX speed's moves this effect hasn't gone through yet, in order (see fxWalk)
      const moved = this.fxMoves.length && (since.fxn ?? 0) < lastMove ? this.fxMoves.filter((m) => m.n > (since!.fxn ?? 0)) : NO_MOVES;
      since.fxn = lastMove;
      const speedAt = (v: number) => (v !== 1 && v > 0 ? own / v : own);
      // An effect bar whose Speed changes along it (a timeline curve): how far it has got is the
      // curve's own sum from the bar's start (fxPhase, R39-2), the same played, jumped to or rendered.
      // The FX speed fader on top of it goes on from where it is when it moves.
      const ph = this.fxPhase[e.id];
      let total = 0;
      // (puts its clock where it has got to `v` rounds now, at the speed it runs at)
      const from = (v: number) => { if (p.tempo) since.beats = this.beats - v * p.speed; else since.at = now - v * p.speed; since.speed = p.speed; since.tempo = !!p.tempo; since.o = since.g0 = undefined; };
      if (ph && !ph.held) {
        const run = p.tempo ? ph.b : ph.s;
        if (since.fx !== undefined) {
          // (the bar's place at each move: from its curve as the move says, else on the line through
          // the last frame's and this one's)
          const c = since;
          this.fxWalk(c.fx!, moved, now, -Infinity, (t0, was, v, mph) => {
            const q = mph?.[e.id];
            const r0 = q ? (p.tempo ? q.b : q.s) : t0 < now && c.runAt !== undefined && now > c.runAt ? c.run! + (run - c.run!) * (t0 - c.runAt) / (now - c.runAt) : run;
            c.off = (c.off ?? 0) + r0 * (was - v);
          });
        }
        since.fx = this.fxSpeed; since.pk = undefined; since.run = run; since.runAt = now;
        total = run * this.fxSpeed + (since.off ?? 0);
      } else {
        // (the song stopped on a bar, `held`: from where the bar has it there, then on at its speed
        // there, as effects run on while the song stands; the bar's phase gone, its end or the song
        // stopped: on from where it got to)
        if (ph) { const key = `${ph.s}|${ph.b}`; if (since.pk !== key) { from((p.tempo ? ph.b : ph.s) * this.fxSpeed); since.pk = key; } }
        else if (since.fx !== undefined && since.last !== undefined && p.speed > 0) from(since.last);
        since.fx = undefined; since.off = undefined; since.runAt = undefined;
      }
      if (ph && !ph.held) { /* the bar's curve: above */ }
      else if (p.tempo && !ph && p.speed > 0) {
        // A tempo effect off a bar (R41-3): its rounds are the beats since it came on over its speed
        // (FX speed in it) plus an offset. A change of FX speed or of its own speed goes on from where
        // it is (the offset takes the step), and at a musical FX speed (1/4, 1/2, 1, 2, 4) the offset
        // glides to whole rounds by the next bar line: back on the beat. 2x for a build and back left
        // every chase 88 ms ahead for good; at a free speed it stays where it is (off the beat, said).
        const b = this.beats, grid = (b - since.beats) / p.speed;
        if (since.speed === undefined) { since.o = 0; since.g0 = undefined; }
        else {
          // (from where it is at the moment it changed, worked out at that moment, not the last frame's
          // place: FX speed as of when it moved, the beat then, R54-4, each move of a drag at its own,
          // R54-1; its own speed: now)
          const c = since;
          const step = (t0: number, to: number, fxv: number) => {
            const b0 = t0 < now ? this.beatAt(t0) : b;
            const was = c.tempo ? Math.max(0, (b0 - c.beats) / c.speed! + (c.o ?? 0) + glideAt(c, b0)) : (c.last ?? 0);
            const o = was - (b0 - c.beats) / to;
            if (musicalFx(fxv)) {
              const n = Math.round(o), bar = this.downbeat + 4 * Math.ceil((b0 - this.downbeat + 1e-9) / 4);
              c.o = n; c.g0 = o - n; c.gb = b0; c.ge = bar - b0 < 1 - 1e-9 ? bar + 4 : bar;   // (float noise of the moment's beat never decides)
              if (Math.abs(c.g0) < 1e-9) c.g0 = undefined;
            } else { c.o = o; c.g0 = undefined; }
            c.speed = to; c.tempo = true;
          };
          if (c.tempo && c.fxs !== undefined) this.fxWalk(c.fxs, moved, now, c.at, (t0, _was, v) => step(t0, speedAt(v), v));
          if (c.speed !== p.speed || !c.tempo) step(now, p.speed, this.fxSpeed);
        }
        since.speed = p.speed; since.tempo = true; since.fxs = this.fxSpeed;
        const g = glideAt(since, b);
        if (since.g0 !== undefined && b >= since.ge!) since.g0 = undefined;
        total = grid + (since.o ?? 0) + g;
        if (since.g0 !== undefined) { if (beat === 'on') beat = 'gliding'; }
        else if (Math.abs((since.o ?? 0) - Math.round(since.o ?? 0)) > 1e-6) beat = 'off';
      } else {
        // (its speed changed while it runs: on from where it is, not from where it would be had it
        // always run at the new speed: the heads snapped across the room, review 17)
        // (FX speed moved: from where it was at that moment, R54-4, each move of a drag at its own,
        // R54-1, not the frame that sees it)
        if (since.speed !== undefined && !p.tempo && !since.tempo && since.fxs !== undefined && p.speed > 0) {
          const c = since;
          this.fxWalk(c.fxs!, moved, now, c.at, (t0, _was, v) => { const to = speedAt(v), was = (t0 - c.at) / c.speed!; c.at = t0 - was * to; c.speed = to; });
        }
        if (since.speed !== undefined && (since.speed !== p.speed || since.tempo !== !!p.tempo) && p.speed > 0) {
          const was = since.tempo && since.last !== undefined ? since.last : (since.tempo ? this.beats - since.beats : now - since.at) / since.speed;
          if (p.tempo) since.beats = this.beats - was * p.speed; else since.at = now - was * p.speed;
        }
        since.speed = p.speed; since.tempo = !!p.tempo; since.fxs = this.fxSpeed;
        total = (p.tempo ? this.beats - since.beats : now - since.at) / p.speed;
      }
      // (came on a moment before the beat it counts from: it waits at its start for that beat)
      total = Math.max(0, total);
      since.last = total;
      // A flasher faster than the limit flashes on a grid of time from when it came on, a frame
      // over 1 / limit apart: stateless, the same for any moment, whatever the tempo or FX speed did
      // (its whole count scaled down by the ratio moved by rounds when the tempo moved an hour in:
      // 50 ms double flashes under a 4 Hz limit, R41-2)
      if (Number.isFinite(fxHz) && FLASHERS.has(def.id)) {
        const hz = (p.tempo ? this.bpm / 60 : 1) / p.speed;
        if (hz > fxHz) total = Math.max(0, now - since.at) / (1 / fxHz + 1 / OUT_FPS);
      }
      const clock = { beats: Math.max(0, this.beats - since.beats), secs: Math.max(0, now - since.at) };
      // one effect that can't run (a formula, a picture, a value from a file) stops itself, never
      // the frame: everything else goes on going out (the app says which one, from `broken`)
      try {
        applyFx(stage, targets, runEffect(def, p, targets.length, total, seedOf(e.id), where, clock), def, p, f * p.level, (id) => capsOf(modes.get(id)!).cells, held, base, def.category === 'move' ? turn : undefined, hue);
      } catch (err) {
        if (!this.broken.has(e.id)) this.broken.set(e.id, (err as Error)?.message ?? String(err));
        continue;
      }
      if (this.broken.size) this.broken.delete(e.id);          // (runs again: mended)
      if (def.category === 'color' || def.category === 'pixel') for (const t of targets) colored.add(t.fixture);
    }
    for (const id of this.fxSince.keys()) if (!w.has(id)) this.fxSince.delete(id);
    this.fxWeights = w;
    this.fxBeat = beat;
  }
  // The moment FX speed took its value, for a frame at `now` that sees it new: said (fxSpeedAt), at
  // most now and a few seconds back; not said, now
  private fxMovedAt(now: number) { return Number.isFinite(this.fxSpeedAt) ? Math.min(now, Math.max(now - 5, this.fxSpeedAt)) : now; }
  // FX speed from `was` (what an effect ran at last frame) through the moves it hasn't seen, in
  // order: `step(moment, from, to, the bars' places then)` for each one that changes it, each moment
  // no earlier than the one before (nor `floor`, nor a few seconds back), none later than now. Where
  // it ends up isn't FX speed now (a move not said: the engine on its own, the tests), one more step
  // to it at fxSpeedAt's moment.
  private fxWalk(was: number, moved: readonly FxMove[], now: number, floor: number, step: (t: number, from: number, to: number, ph?: FxMove['ph']) => void) {
    let cur = was, t = Math.max(floor, now - 5);
    for (const m of moved) {
      if (m.v === cur) continue;
      t = Math.min(now, Math.max(t, m.at));
      step(t, cur, m.v, m.ph);
      cur = m.v;
    }
    if (cur !== this.fxSpeed) step(Math.min(now, Math.max(t, this.fxMovedAt(now))), cur, this.fxSpeed);
  }
  // When effect `id` came on: its button's press (by hand, the timeline's bar), its cue's start (the
  // earliest of them when both); none known (a cue it was carried over from): now.
  private fxStart(id: string, players: ListPlayer[], now: number) {
    let at = Infinity;
    const r = this.liveFx.get(id);
    if (r && r.to > 0) at = r.start;
    for (const p of players) { if (!p.running) continue; const f = p.fxOn(now); if (f.ids.includes(id)) at = Math.min(at, f.since); }
    return Number.isFinite(at) && at <= now ? at : now;
  }
}

// An effect's knobs as a short key: a long text (a picture, a program) by its length and ends, not
// copied every frame
function groupSig(show: Show, id: string | undefined): string {
  const g = id ? show.groups.find((x) => x.id === id) : undefined;
  return g ? `${g.fixtures.join(',')}/${(g.cells ?? []).join(',')}/${g.surface ? JSON.stringify(g.surface) : ''}` : '';
}
function paramsSig(p: Record<string, unknown>): string {
  let out = '';
  for (const k in p) { const v = p[k]; out += typeof v === 'string' && v.length > 96 ? `${k}=${v.length}:${v.slice(0, 32)}${v.slice(-32)};` : `${k}=${JSON.stringify(v)};`; }
  return out;
}

// An effect's clock: when it came on (seconds on the engine's clock), the beat it counts from; the
// speed it ran at last frame (a change goes on from where it is); with a curve's phase, the FX speed
// fader's last value and what its moves added (`off`)
// (`pk`: the held phase it was put on last; `last`: the rounds it had got to last frame)
// (a tempo effect off a bar, R41-3: `o` its offset in rounds from the beat grid, `g0` what of it still
// glides away from `gb` to the bar line `ge`, in beats)
// how far back a thing due between two frames is done as of its own moment (atMoment), seconds
export const AT_MOST_BACK = 2;
// how far a tempo effect's glide back onto the beat still has to go at beat `b` (R41-3)
const glideAt = (c: FxClock, b: number) => c.g0 !== undefined && c.ge! > c.gb! ? c.g0 * Math.max(0, Math.min(1, (c.ge! - b) / (c.ge! - c.gb!))) : 0;
// something a song's item holds over a while (Engine.timedLive): `key` the hold's own (the page's
// widget id for it), `from` and `until` engine seconds
export interface TimedHold { key: string; from: number; until: number; values: Record<string, Values> }
// one move of the FX speed fader (Engine.fxMoves)
export interface FxMove { n: number; at: number; v: number; ph?: Record<string, { s: number; b: number }> }
const NO_MOVES: readonly FxMove[] = [];
interface FxClock { fxn?: number; at: number; beats: number; speed?: number; tempo?: boolean; fx?: number; off?: number; pk?: string; last?: number; o?: number; g0?: number; gb?: number; ge?: number; fxs?: number; run?: number; runAt?: number }
interface FxSetup {
  key: string; modes: Map<string, FixtureMode | undefined>; p: EffectParams; targets: Target[]; turn?: Map<string, StageMove>;
  where: { u: number; row: number; rows: number; at: ReturnType<typeof placesOfLight> | undefined; cell: number | undefined; back?: boolean; v?: number; nv?: number; pv?: number }[];
}

// Values on top of a look: like Object.assign, but channel-by-channel for raw values (setting one
// channel by hand mustn't drop the cue's other raw channels).
function mergeInto(s: Resolved, r: Resolved) {
  const raw = r.raw ? { ...(s.raw ?? {}), ...r.raw } : s.raw;
  Object.assign(s, r);
  if (raw) s.raw = raw;
}
// The programmer on top of a look: what it sets for the whole light wins over cells the cues set
// (all blue means every cell blue, a level for the light is every cell's level), what it sets for
// single cells wins over everything.
// (cell levels always end up in cellLvl, so the masters, Blackout and the strobe blink reach them)
function mergeProgrammer(s: Resolved, r: Resolved, n: number) {
  const { cellVals: pc, ...rest } = r;
  let cv = s.cellVals ? stripCells(s.cellVals, rest) : undefined;
  mergeInto(s, rest);
  if (rest.intensity !== undefined) s.cellLvl = undefined;
  if (pc) {
    cv = { ...(cv ?? {}) };
    let lv: Float64Array | undefined;
    for (const [k, c] of Object.entries(pc)) {
      cv[k] = { ...(cv[k] ?? {}), ...c };
      if (c.intensity === undefined || n < 1 || +k >= n) continue;
      lv ??= s.cellLvl ? Float64Array.from(s.cellLvl) : new Float64Array(n).fill(s.intensity ?? 0);
      lv[+k] = c.intensity;
    }
    if (lv) s.cellLvl = lv;
  }
  s.cellVals = cv && Object.keys(cv).length ? cv : undefined;
}

export const seedOf = (id: string) => { let h = 7; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return Math.floor(hash(h) * 1e6); };

// The fixtures (or pixels) an effect runs over, in order. Moves only go to fixtures that can move,
// colour to ones that do colour; pixel bars split into their cells unless `pixels` is off.
export function effectTargets(show: Show, e: Effect, def: EffectDef, p: EffectParams, modes: Map<string, FixtureMode | undefined>): Target[] {
  const grp = e.group ? show.groups.find((g) => g.id === e.group) : undefined, groupCells = grp?.cells;
  let ids = grp ? grp.fixtures : e.fixtures ?? [];
  // (lights not here tonight are left out: a chase over 8 with 2 missing runs over the 6 that are
  // there, a spread spaces over them, instead of keeping a dark gap where they'd be, R27-8)
  const away = new Set(show.fixtures.filter((f) => f.absent).map((f) => f.id));
  if (away.size) ids = ids.filter((id) => !away.has(id));
  // On the stage instead of in list order: left to right, back to front, or from the centre out.
  if (p.order !== 'list') {
    const at = new Map(show.fixtures.map((f) => [f.id, f]));
    const cx = ids.reduce((a, id) => a + (at.get(id)?.x ?? 0.5), 0) / Math.max(1, ids.length);
    const cy = ids.reduce((a, id) => a + (at.get(id)?.y ?? 0.5), 0) / Math.max(1, ids.length);
    const key = (id: string) => { const f = at.get(id); return !f ? 0 : p.order === 'x' ? f.x : p.order === 'y' ? f.y : Math.hypot(f.x - cx, f.y - cy); };
    ids = [...ids].sort((a, b) => key(a) - key(b));
  }
  const out: Target[] = [];
  for (const id of ids) {
    const m = modes.get(id);
    if (!m) continue;
    const c = capsOf(m);
    if (def.category === 'move' ? !c.position : def.category === 'color' ? !c.color : !(c.intensity || c.color || c.white || c.cct)) continue;
    // (an effect on some cells only, its own or its group's: those, in their order)
    const only = e.cells?.length ? e.cells : e.group ? groupCells : undefined;
    // (a move on a moving bar: each of its heads, so a wave or a fan runs along them)
    if (def.category === 'move' && c.heads > 1) {
      // (heads that only tilt: the bar pans as one, with its first head's part of the move)
      const own = c.cellMoves.includes('pan');
      let first = true;
      for (const i of only?.length ? only : headCellsOf(m)) if (i >= 0 && i < c.cells) { out.push(own ? { fixture: id, cell: i } : { fixture: id, cell: i, barPan: first }); first = false; }
    }
    else if (only?.length && c.cells > 1 && def.category !== 'move') { for (const i of only) if (i >= 0 && i < c.cells) out.push({ fixture: id, cell: i }); }
    else if (p.pixels && c.cells > 1 && def.category !== 'move') for (let i = 0; i < c.cells; i++) out.push({ fixture: id, cell: i });
    else out.push({ fixture: id });
  }
  return out;
}
