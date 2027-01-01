// The output thread: works out every DMX frame and sends it, 40 a second on its own clock, whatever
// the page is doing (drawing the stage, a dialog, a slow moment). The page keeps an engine of its own
// for the screen and tells this one everything that changes it (output/host.svelte.ts): the show, what's
// set by hand, every command (GO, a jump, an effect, Arm) with the moment it was given. Both engines
// work out the same frames; this one's go out.
//
// Where they go: to a LuxDMX box through a channel to its bridge page (a port), and to LuxDMX Link on
// this computer through a socket of its own. (A box whose page takes no channel, older firmware, gets
// its frames from the page as before.)
import { Engine } from '../engine/engine';
import { modeOf as modeIn, typeMap } from '../model/library';
import { atmosAndMachines, zeroedFrames } from './safe';
import { COMMANDS, type Command } from './commands';
import { CLAIM_RETRY_MAX_MS, CLAIM_RETRY_MS, dmxMessage, due, linkClaim, linkFrame, linkPyro, linkRoutes as routesOf, protoKey, setOutputs, ZERO_FRAMES, type LinkProto, type LinkProtos, type Sent } from './wire';
import { Pace, pixelOnly } from './pace';
import { isPixelType } from '../model/ledCurve';
import { spansOf } from '../model/pixelLayout';
import type { Fixture, FixtureMode, Show, Values } from '../model/types';
import { burstSecs, curvesAt, due as dueItems, levelsAt, tempoAt, type Levels, type TimelineItem, type TimelineSection } from '../model/timeline';
import { beatAt, bpmAt, phasesAt } from '../model/tempomap';
import { hazeMaxOf } from '../model/haze';
import { burstValues, flashHold, toMicro } from '../engine/hands';
import { clockBeatAt, type ClockBeat } from '../input/midiClock';
import { isPyro, PYRO_PAGE_SILENT_S, writeNode } from '../model/pyro';
import { linkNewEnough, LINK_PYRO } from './wire';
import type { PyroResult } from '../engine/pyro';
import { ShowFromParts, type ShowLayout } from './showParts';

export type ToThread =
  | { t: 'init'; origin: number; page?: string; shift?: number }
  | { t: 'clock'; shift: number }        // (an e2e moved the engine clock on: app/clock.ts)
  | { t: 'show'; json: string }          // (as text: parsed here, not on the page)
  // the show as pieces (app/showText.ts, R46-5): the ones this thread doesn't have yet, and how they fit
  | { t: 'parts'; layout: ShowLayout; parts: [number, string][] }
  | { t: 'inputs'; v: Partial<Inputs> }
  | { t: 'call'; m: Command; a: unknown[]; at: number; item?: string; armed?: number }   // (item: a song item's command, R40-8; armed: done here that many seconds from now, R61-1)
  | { t: 'disarm'; item: string }
  // (own: this thread plays the items it gets to first, up to `stop`, R58-F1; else only in a stall)
  // (round 60: `tl` the song's tempo, parts and level lanes, with the items; `tempo`: a take's tempo
  // moments count (the show's own tempo is the beat), `beats`: the song's tempo is the beat; `ext`: a
  // clock from outside says where the song is, see SongExt)
  | { t: 'song'; run: number; seg?: number; playing: boolean; pos: number; at: number; rate: number; done: number; own?: boolean; stop?: number; items?: TimelineItem[]; tl?: SongMeta; tempo?: boolean; beats?: boolean; ext?: SongExt | null }
  // (a MIDI clock's beat as its last tick said it, R60-2a; null: not the beat any more)
  | { t: 'beat'; w: ClockBeat | null }
  | { t: 'jumped'; op: 'add' | 'delete' | 'clear'; id?: string }
  | { t: 'policy'; quiet: boolean; blind: [number, Uint8Array][] | null }
  | { t: 'port'; key: string; port: MessagePort; outputs: { en: boolean; uni: number }[]; pixels?: number[] }
  | { t: 'outputs'; key: string; outputs: { en: boolean; uni: number }[]; pixels?: number[] }
  | { t: 'box'; key: string; fps: number; drops: number }
  | { t: 'drop'; key: string }
  | { t: 'link'; on: boolean; url: string; proto: LinkProto; protos?: LinkProtos }
  | { t: 'alive' }                       // (every frame of the page: it's there, R40 pyro gate)
  | { t: 'pyroMine'; on: boolean; other: boolean }   // (this window may send to the pyro nodes: it holds the lock; other: another tab does)
  | { t: 'pyroSpent'; spent: [string, string][] }    // (the jacks the page fired in the runs going on, as it hands over to this thread, PZ-2)
  // (tests only, R58-F1: every frame this thread works out, with its moment and the song's place, kept
  // until asked for; off again with on false. `n`: channels kept of each universe, `unis`: which ones)
  // (`probes`: song times to work out a frame at exactly, as well as the frames on the 25 ms grid, see probeFrames)
  | { t: 'tap'; on: boolean; n?: number; unis?: number[]; probes?: number[] }
  | { t: 'tapTake' }
  | { t: 'bye'; frames: [number, Uint8Array][] };   // the page is going: its safe look, then nothing more
export type FromThread =
  | { t: 'held'; held: Record<string, number> }
  | { t: 'stats'; rate: number; worst: number; late: number; quiet: boolean; link: boolean; paced?: Record<string, Paced>; songSteps?: number }
  | { t: 'broken'; why: string }
  // the pyro as it goes out (engine/pyro.ts): the safety now, and the shots asked for since the last one
  | { t: 'pyro'; safety: boolean; log: PyroResult[] }
  // Link's answer about the pyro universes: all ours (ok), or another window holds one (other), or
  // Link is too old to be given any (old)
  | { t: 'claim'; ok: boolean; other: boolean; old: boolean }
  // (tests only: the frames the tap kept since it was asked last, see TapFrame)
  | { t: 'tap'; frames: TapFrame[] };
// One frame of the output thread as the tap keeps it (tests only, R58-F1): the engine moment it was
// worked out for, the song's place then (null: no song playing as far as this thread knows), a hash
// of every universe that went out (FNV-1a over universe number and bytes, in universe order) and the
// first `n` channels of the universes asked for. `sent`: it went to the boxes (not quiet). `gate`: how
// many lights the strobe limit's backstop held back in it (engine/flashLimit.ts: it remembers what
// went out, so there a frame depends on the frames before it, by design).
// `probe`: a frame worked out at a song time asked for (tapStart's probes), between two of the grid's.
export interface TapFrame { at: number; song: number | null; hash: number; ch: Record<number, number[]>; sent: boolean; gate: number; probe?: true }
// What the thread needs of the song beyond its items to work out what depends on its place (round 60):
// its tempo and parts (the beat, an effect bar's Speed curve counted in beats), the lists' level
// lanes, the stretch it plays over (its place as the page shows it, kept inside), the show's tempo.
export interface SongMeta { bpm?: number; offset?: number; sections?: TimelineSection[]; levels?: Levels; span: [number, number]; showBpm: number }
// A clock from outside (MIDI clock, timecode) said the song is at `pos` at engine moment `at`: it runs
// on at `rate`, at most `max` s on from there (a clock that stalls stalls the song), the lights
// `early` s ahead (timeline/player.svelte.ts extNow, the same sum)
export interface SongExt { pos: number; at: number; rate: number; max: number; early: number }
// a box whose pixel universes give way (output/pace.ts): every n-th frame, and what went out last
// second (frames a second for each plain universe and each pixel universe, on average)
export interface Paced { every: number; plain: number; pixel: number; pixels: number }
export interface Inputs { programmer: Record<string, Values>; live: Record<string, Values>; fxOver: Engine['fxOver']; fxPhase: Engine['fxPhase']; bpmAt: number; levelOver: Engine['levelOver']; grandMaster: number; gentle: number; blackout: boolean; uniLevels: string; bpm: number; sound: number; fxSpeed: number; fxSpeedAt: number; fxMoves: Engine['fxMoves']; fxSize: number; overlay: Engine['overlay']; armed: boolean; groupMasters: Record<string, number>; heldSeed: Record<string, number>; timedLive: Engine['timedLive']; gmFade: Engine['gmFade']; haze: Engine['haze'] }

const PERIOD = 25, LATE = 10;
// The page says something at least once a second (the beat's sync). Not heard from for this long
// (frozen, or gone without a word): fog, haze and the machines go off on the wire, the look stays.
// Their time limits (a held fog button, a flash) live on the page: without it they'd run on.
export const PAGE_SILENT_MS = 5000;
// The pyro's gate is much shorter: not heard from for PYRO_PAGE_SILENT_S (model/pyro.ts), the safety
// and the key go to 0 here by themselves (the page can't take Stop, Pause, Blackout or Blind then).
export const PYRO_SILENT_MS = PYRO_PAGE_SILENT_S * 1000;
let heardAt = performance.now();
const post = (m: FromThread, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

let show: Show | null = null;
let mainOrigin = performance.timeOrigin;
let at: number | null = null;                         // a command's own moment, while it's applied
let shift = 0;                                        // what an e2e moved the page's engine clock on by (app/clock.ts)
// the page's clock (seconds), so a fade started there starts at the same moment here
// (a probe frame, tests only: worked out for a moment of its own, see probeFrames)
let frameAt: number | null = null;
const pageNow = () => frameAt ?? (performance.now() + performance.timeOrigin - mainOrigin) / 1000 + shift;
const now = () => at ?? pageNow();
const EMPTY = { fixtures: [], cueLists: [], effects: [], groups: [], presets: [], fixtureTypes: [], pages: [] } as unknown as Show;
const engine = new Engine(() => show ?? EMPTY, now);
setOutputs(() => show?.outputs);  // (the sACN priority and what's left to a house desk: the show's)
engine.cacheTracks = true;        // (the show here is a fresh copy after every edit)
engine.pyro.enabled = true;       // (this is the engine whose frames go out: its pyro runs, engine/pyro.ts)
engine.pyro.realNow = pageNow;    // (how late a shot is asked for: against the clock, not the command's moment)
engine.wantLook = false;          // (nothing records here)
let modes = new Map<string, FixtureMode | undefined>();
// The universes with a pyro node (model/pyro.ts): sent every frame to Link, not only on a change (the
// node wants a steady stream, at least 20 a second), and only unicast to the nodes that play them
let pyroUnis = new Set<number>();
// every pyro node's universe and start addresses, absent ones too (told to Link, zeroed on letting go)
let pyroAt = new Map<number, number[]>();
let quiet = true, blind: Map<number, Uint8Array> | null = null, failing = false;
let last: Map<number, Uint8Array> | null = null;
const recent = new Map<number, number>();

// ---- where frames go
// (pixels: the universes its pixel ports listen on; pace: how often its pixel-only universes go when
// it falls behind; n: what went out to it this second, plain and pixel)
interface Port { port: MessagePort; outputs: { en: boolean; uni: number }[]; pixels: number[]; sent: Sent; pace: Pace; pix: Set<number>; n: { plain: number; pixel: number; pu: Set<number>; lu: Set<number> }; said: Paced | null; plain: number; heard: { at: number; plain: number } }
const ports = new Map<string, Port>();
// the universes only pixel lights play, in the show (a box's pixel ports add their own)
let pixelUnis: { universes: number[]; pixel: boolean }[] = [];
const newPort = (port: MessagePort, outputs: Port['outputs'], pixels: number[] = []): Port =>
  ({ port, outputs, pixels, sent: new Map(), pace: new Pace(), pix: pixelOnly(pixelUnis, pixels), n: { plain: 0, pixel: 0, pu: new Set(), lu: new Set() }, said: null, plain: 0, heard: { at: performance.now(), plain: 0 } });
// LuxDMX Link: a socket of its own (Link takes frames from any of its pages; the page's socket shows
// the nodes and the state)
let pageId = '';                  // the page's, for Link (output/link.ts PAGE_ID)
// The pyro universes (Link 1.6.0 on): Link hands each to one connection at a time, the first to ask
// (route "nodes") until it lets go or goes. This thread asks for them while its page holds the pyro
// lock (`pyroMine`, app/pyro.svelte.ts) and sends a pyro universe only while Link says it's ours;
// refused (another window has it, or our page's own socket for a moment), it asks again with a claim
// alone (Link 1.6.1, never all its routes again), after CLAIM_RETRY_MS, doubling up to
// CLAIM_RETRY_MAX_MS, and at once when Link says it's free. A Link older than 1.6.1 gets no pyro
// universe at all. Letting one go (the lock, Link switched off, the page going): ZERO_FRAMES frames
// with the nodes at 0 first (and Link sends its own when this socket goes).
const link = { on: false, url: '', proto: 'artnet' as LinkProto, protos: {} as LinkProtos, ws: null as WebSocket | null, ready: false, version: '', unis: new Set<number>(), sentProto: '', sent: new Map() as Sent, retry: 0,
  claimed: new Set<number>(), other: false, askedAt: -1e9, wait: CLAIM_RETRY_MS, said: '', pyroSaid: '' };
let pyroMine = false, pyroOtherTab = false;
function linkOpen() {
  if (!link.on || (link.ws && link.ws.readyState <= 1)) return;
  let ws: WebSocket;
  try { ws = new WebSocket(link.url); } catch { link.retry = setTimeout(linkOpen, 2500) as unknown as number; return; }
  ws.binaryType = 'arraybuffer';
  link.ws = ws; link.ready = false; link.claimed.clear(); link.other = false;
  // (the page's id too: Link counts this connection and the page's own as one page)
  ws.onmessage = (e) => {
    if (typeof e.data !== 'string') return;
    let m: { type?: string; version?: string; uni?: number; ok?: boolean; page?: string };
    try { m = JSON.parse(e.data); } catch { return; }
    if (m.type === 'hello') { link.ready = true; link.version = m.version ?? ''; link.sent.clear(); link.claimed.clear(); link.pyroSaid = ''; if (pageId) ws.send(JSON.stringify({ type: 'page', id: pageId })); linkRoutes(); tellClaim(); }
    else if (m.type === 'claim' && typeof m.uni === 'number') {
      if (m.ok) { link.claimed.add(m.uni); link.other = false; link.wait = CLAIM_RETRY_MS; }
      else { link.claimed.delete(m.uni); link.other = m.page !== pageId; }
      tellClaim();
    } else if (m.type === 'free' && pyroAsk().has(m.uni as number)) { link.wait = CLAIM_RETRY_MS; claimAgain(); }
  };
  ws.onclose = () => { if (link.ws === ws) { link.ws = null; link.ready = false; link.claimed.clear(); engine.pyro.gate = { ...engine.pyro.gate, link: false }; tellClaim(); if (link.on) link.retry = setTimeout(linkOpen, 2500) as unknown as number; } };
}
const linkOld = () => link.ready && !linkNewEnough(link.version, LINK_PYRO);
// the pyro universes we ask Link for (none for an old Link, none while another window holds the lock)
const pyroAsk = () => (pyroMine && link.ready && !linkOld() ? pyroUnis : new Set<number>());
const pyroOurs = () => [...pyroUnis].every((u) => link.claimed.has(u));
function linkRoutes() {
  if (!link.ready || link.ws?.readyState !== 1) return;
  link.sentProto = protoKey(link.proto, link.protos);
  link.askedAt = performance.now(); link.wait = CLAIM_RETRY_MS;
  const ask = pyroAsk();
  // (Link 1.6.1: every pyro node's universe, so it never sends one but from its holder)
  const ps = linkPyro([...pyroAt.keys()].sort((a, b) => a - b));
  if (ps !== link.pyroSaid) { link.pyroSaid = ps; if (!linkOld()) link.ws.send(ps); }
  // (one we hold and let go now: the nodes at 0 first, ZERO_FRAMES frames)
  for (const u of link.claimed) if (!ask.has(u)) zeros(u);
  // (a pyro universe we don't ask for isn't in the routes at all: nothing of it goes from here)
  link.ws.send(routesOf(new Set([...[...link.unis].filter((u) => !pyroUnis.has(u)), ...ask]), link.proto, ask, link.protos));
  // (what we don't ask for any more isn't ours: Link let it go with these routes)
  for (const u of link.claimed) if (!ask.has(u)) link.claimed.delete(u);
}
// refused: a claim alone for what isn't ours yet (PZ-6: never all the routes again), waiting longer each time
function claimAgain() {
  if (!link.ready || link.ws?.readyState !== 1) return;
  link.askedAt = performance.now();
  for (const u of pyroAsk()) if (!link.claimed.has(u)) link.ws.send(linkClaim(u, link.proto));
}
// a held pyro universe about to be let go: its last frame with every node at 0 (safety, key, every
// fire), ZERO_FRAMES times, while it's still ours
function zeros(uni: number) {
  if (!link.claimed.has(uni) || link.ws?.readyState !== 1) return;
  const b = (link.sent.get(uni)?.data ?? new Uint8Array(512)).slice();
  for (const at of pyroAt.get(uni) ?? []) writeNode(b, at - 1, false, new Set());
  for (let i = 0; i < ZERO_FRAMES; i++) link.ws.send(linkFrame(uni, b));
  link.sent.set(uni, { data: b, at: performance.now() });
}
function tellClaim() {
  const c = { t: 'claim' as const, ok: pyroUnis.size > 0 && pyroOurs() && link.ready, other: link.other, old: linkOld() };
  const k = JSON.stringify(c);
  if (k !== link.said) { link.said = k; post(c); }
}
// (true: handed to Link)
function linkSend(uni: number, data: Uint8Array, t: number): boolean {
  if (!link.ready || link.ws?.readyState !== 1) return false;
  if (protoKey(link.proto, link.protos) !== link.sentProto) linkRoutes();
  if (pyroUnis.has(uni)) {
    // (a pyro universe: only while Link says it's ours, every frame, the node wants a steady stream)
    if (!pyroMine || !link.claimed.has(uni)) return false;
    if (!link.unis.has(uni)) link.unis.add(uni);
    link.sent.set(uni, { data: data.slice(), at: t }); link.ws.send(linkFrame(uni, data));
    return true;
  }
  if (!link.unis.has(uni)) { link.unis.add(uni); linkRoutes(); }
  if (due(link.sent, uni, data, t)) { link.ws.send(linkFrame(uni, data)); return true; }
  return false;
}

// The plain universes first, then the pixel-only ones, each on its turn while the box falls behind
// (output/pace.ts): what the box's page queues up first goes first.
let frameNo = 0;
function send(frames: Map<number, Uint8Array>, t: number) {
  frameNo++;
  for (const p of ports.values()) {
    let i = 0;
    for (const pass of [false, true]) for (const [uni, data] of frames) {
      if (p.pix.has(uni) !== pass) continue;
      if (p.outputs.length && !p.outputs.some((o) => o.en && o.uni === uni)) continue;
      if (pass && !p.pace.lets(frameNo, i++)) continue;
      if (!due(p.sent, uni, data, t)) continue;
      p.port.postMessage(dmxMessage(uni, data));
      if (pass) { p.n.pixel++; p.n.pu.add(uni); } else { p.n.plain++; p.n.lu.add(uni); p.plain++; }
    }
  }
  if (link.on) for (const [uni, data] of frames) if (linkSend(uni, data, t) && pyroUnis.has(uni)) handed.set(uni, data);
}
// the pyro universes handed to Link in this frame (engine/pyro.ts handed: a shot is fired once it's out)
const handed = new Map<number, Uint8Array>();
// what went out to each box over the last stretch (said with the stats), counted afresh
function pacedNow(span: number): Record<string, Paced> | undefined {
  let out: Record<string, Paced> | undefined;
  for (const [key, p] of ports) {
    const s = span / 1000, n = p.n;
    p.said = { every: p.pace.every, plain: n.lu.size ? Math.round(n.plain / n.lu.size / s) : 0, pixel: n.pu.size ? Math.round(n.pixel / n.pu.size / s) : 0, pixels: p.pix.size };
    p.n = { plain: 0, pixel: 0, pu: new Set(), lu: new Set() };
    (out ??= {})[key] = p.said;
  }
  return out;
}

// The winches' held heights, for the page to keep over a reload and to freeze for Blind: what
// went on the wire. Said on the frame they change (they only change while armed).
let heldSaid = '', wasArmed = false;
function tellHeld() {
  const armed = engine.armed;
  if (!armed && !wasArmed && heldSaid) return;
  wasArmed = armed;
  const h = engine.heldOwn(), s = JSON.stringify(h);
  if (s === heldSaid) return;
  heldSaid = s;
  post({ t: 'held', held: h });
}

// the pyro as it went out: the safety when it changes, every shot asked for once
let pyroSaid = 0, pyroSafety = false;
function tellPyro() {
  const p = engine.pyro, log = p.log.filter((r) => r.n > pyroSaid);
  if (!log.length && p.safety === pyroSafety) return;
  pyroSafety = p.safety;
  if (log.length) pyroSaid = log[log.length - 1].n;
  post({ t: 'pyro', safety: p.safety, log });
}

// ---- the song (R40-8, R58-F1)
// The page steps the song's items (a cue, an effect bar, a blackout) as its song clock reaches them,
// and its commands come here. The page tells this thread every frame where the song is (`pos` at
// engine moment `at`, running at `rate`), up to where it has done what's due (`done`), and up to
// where the song may go without its word (`stop`: a part's end it loops at, a Next part's bar line,
// the song's end).
// R40-8: a page stalled for seconds stepped nothing, and the wire kept the look from before the stall
// (6.9 s of an 8 s stall). So when the song is more than SONG_STALL past `done`, this thread does what's
// due itself, each at its own moment, and keeps their ids: the page's own commands for them, coming
// late once it runs again, are skipped.
// R58-F1: and not only in a stall. On the song's own clock (`own`) this thread plays every item it
// gets to before the page does, at its own moment, in the frame that gets there: a fader's move, a
// flash held for its seconds, a cue. The wire is then a function of the song's time: what a frame
// sends doesn't depend on when the page's frames fell (they came up to 0.7 s apart on a loaded
// machine, and a take's grand master, group master, flash or strobe showed on the wire that much
// late in one replay and on time in the other; a cue's first 0.1 s waited for the page's command).
// Still the page's: a song's pyro (never fired from here: this thread doesn't know a loop, a Next part
// or a clock that stopped; noted as skipped in a stall), a burst's machines, the tempo, the haze, and
// a song followed from a clock outside (it can stall with that clock: the stall rule only).
export const SONG_STALL = 0.1;
let song: { run: number; seg: number; playing: boolean; pos: number; at: number; rate: number; done: number; own: boolean; stop: number; items: TimelineItem[]; stepped: number; pyroStepped: number; applied: Map<string, number>; tl: SongMeta | null; tempo: boolean; beats: boolean; ext: SongExt | null } | null = null;
let songSteps = 0;                                     // (how many items this thread did itself: the tests ask)
// what this thread holds for a song item it played (R58-F1): a list's flash to end at its moment
const flashEnds = new Map<string, number>();
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
// A take's hands as this thread plays them (the page's app.handNow does the same on its side, and
// tells this thread what it set: the same values). True: done here.
function handHere(a: TimelineItem['do'], t: number): boolean {
  if (a.do === 'fader') {
    const k = a.fader;
    if (k === 'grand') {
      const to = clamp(a.v, 0, 1);
      if (a.fade && a.fade > 0) engine.gmFade = { from: engine.gmAt(t), to, start: t * 1000, dur: a.fade * 1000 };
      else { engine.gmFade = null; engine.grandMaster = to; }
    } else if (k === 'fxSpeed') {
      const v = clamp(a.v, 0.25, 4);
      engine.fxSpeed = v; engine.fxSpeedAt = t;
      // (a move with the song's effect bars' places at its moment, as the page's app.fxSpeed adds it:
      // a bar with a Speed curve goes on from there, not from a line through this thread's frames)
      const ph = songPhases(t);
      if (ph) engine.fxMoves = [...engine.fxMoves.filter((m) => m.at > t - 10).slice(-63), { n: (engine.fxMoves.at(-1)?.n ?? 0) + 1, at: t, v, ph }];
    }
    else if (k === 'fxSize') engine.fxSize = clamp(a.v, 0, 2);
    else if (k.startsWith('group:')) { const g = k.slice(6); if (!show?.groups.some((x) => x.id === g)) return false; engine.groupMasters = { ...engine.groupMasters, [g]: clamp(a.v, 0, 1) }; }
    // (the haze's level, as app/haze.svelte.ts setHazeLevel rounds it; off, the page's: it keeps the level)
    else if (k === 'haze') { const hz = engine.haze; if (!hz || !show) return false; engine.haze = { ...hz, level: Math.round(clamp(a.v, 0, hazeMaxOf(show.settings.haze)) * 100) / 100 }; }
    else return false;
    return true;
  }
  if (a.do === 'flash' && show) {
    const until = t + burstSecs(a.seconds);
    if (a.list) {
      const list = a.list;
      if (!show.cueLists.some((l) => l.id === list)) return false;
      engine.flash(list, true); flashEnds.set(list, until);
      return true;
    }
    const h = flashHold(show, modes, a, () => engine.litAt(t));
    if (h) engine.ownTimed = [...engine.ownTimed.filter((x) => x.key !== h.key), { key: h.key, from: t, until, values: h.values }];
    return true;
  }
  return false;
}
// the song's place on this thread's clock at engine moment `t` (a clock from outside: where it said,
// run on at most its `max`, as the page's player works it out; a moment before its word, back along
// the same line: an item's own moment, worked out in a frame after a later word)
function songAt(s: NonNullable<typeof song>, t: number) {
  const e = s.ext;
  if (e) return e.pos + (Math.min(e.max, t - e.at) + e.early) * e.rate;
  return s.pos + (t - s.at) * s.rate;
}
const songNow = (s: NonNullable<typeof song>) => songAt(s, pageNow());
// the engine moment the song gets to place `x` (on the song's clock as last said), to the microsecond:
// worked out from whichever word or frame came last, the sum's last bits differ, and a burst ending
// right on a frame was on in one replay and off in the other (app.doTimelineNow rounds the same)
function momentOf(s: NonNullable<typeof song>, x: number) {
  const e = s.ext;
  return toMicro(e ? e.at + (x - e.pos) / e.rate - e.early : s.at + (x - s.pos) / s.rate);
}
// the effect bars' places on the song at engine moment `t` (model/tempomap phasesAt), while this thread
// plays the song itself and it has curves; else null
function songPhases(t: number) {
  const s = song;
  if (!s || !s.own || !s.playing || !s.tl || !s.items.some((i) => i.curves)) return null;
  return phasesAt({ ...s.tl, items: s.items } as Parameters<typeof phasesAt>[0], placeOf(s, t), s.tl.showBpm);
}
// the song's place as the page shows it (app.timeline.position): inside the stretch it plays over
const placeOf = (s: NonNullable<typeof song>, t: number) => (s.tl ? clamp(songAt(s, t), s.tl.span[0], s.tl.span[1]) : songAt(s, t));
// What depends on the song's place, worked out for this frame's own moment (round 60): an effect
// bar's curves and how far a bar with a Speed curve has got, the lists' level lanes, and the beat
// when the song's tempo is the beat. The page worked these out for its own frame and sent them: on a
// loaded machine up to 0.7 s old, a chase on a curved bar a step or more off and a level lane behind.
// While this thread plays the song (`own`); else the page's (paused, held, a stall-only song).
const pageSong: Partial<Pick<Inputs, 'fxOver' | 'fxPhase' | 'levelOver'>> = {};
let songOwned = false;
function songPlace(now: number) {
  const s = song;
  const owns = !!s && s.playing && s.own && !!s.tl;
  // A MIDI clock's beat (its tempo the page's tempo, its place known): the DAW's count run on from its
  // last tick, at this frame's moment (R60-2a). The page's beat words aren't taken meanwhile; the 1
  // is the DAW's bar 1, beat 0.
  if (clockWord && !(owns && (s!.beats || s!.tempo))) {
    engine.setBpm(clockWord.bpm, now);
    engine.syncBeats(clockBeatAt(clockWord, now));
    engine.downbeat = 0;
    songBeat = true;
    if (!owns) { if (songOwned) { songOwned = false; engine.fxOver = pageSong.fxOver ?? {}; engine.fxPhase = pageSong.fxPhase ?? {}; engine.levelOver = pageSong.levelOver ?? {}; } return; }
  }
  if (!owns) {
    songBeat = false;
    if (songOwned) { songOwned = false; engine.fxOver = pageSong.fxOver ?? {}; engine.fxPhase = pageSong.fxPhase ?? {}; engine.levelOver = pageSong.levelOver ?? {}; }
    return;
  }
  songOwned = true;
  const tl = s!.tl!, x = placeOf(s!, now);
  const curved = s!.items.some((i) => i.curves);
  engine.fxOver = curved ? curvesAt(s!.items, x) : {};
  engine.fxPhase = curved ? phasesAt({ ...tl, items: s!.items } as Parameters<typeof phasesAt>[0], x, tl.showBpm) : {};
  engine.levelOver = tl.levels ? levelsAt(tl.levels, x) : {};
  // The beat, when the song says it: its own tempo (`beats`), or a take's tempo moments while the show's
  // tempo counts (`tempo`, from its first one on). Set at every frame's moment from the song's place
  // (the clock's, not the shown one: counting in, the beats run before the song's start), so the page's
  // steering (a glide once a second, from its own frames) has nothing to do here: songBeat.
  const sx = songAt(s!, now);
  let bpm: number | undefined, b: number | undefined, one: number | undefined;
  if (s!.beats) { bpm = bpmAt(tl, sx); b = beatAt(tl, sx); }
  else if (s!.tempo) { const tp = tempoAt(s!.items, sx); if (tp) { bpm = tp.bpm; b = tp.beat; one = tp.one; } }
  if (clockWord && b === undefined) return;
  songBeat = b !== undefined;
  if (bpm !== undefined) engine.setBpm(bpm, now);
  if (b !== undefined) engine.syncBeats(b);
  if (one !== undefined) engine.downbeat = one;
}
// (the beat is the song's place's here this frame, or a clock's: the page's beat words and tempo aren't taken)
let songBeat = false;
let clockWord: ClockBeat | null = null;
function stepSong() {
  const s = song;
  if (!s || !s.playing || !s.items.length) return;
  const t = songNow(s);
  const stalled = t - s.done > SONG_STALL;
  const to = s.own ? Math.min(t, s.stop) : stalled ? t : -Infinity;
  const from = Math.max(s.done, s.stepped);
  if (to > from) {
    for (const i of dueItems(s.items, from, to)) {
      const a = i.do;
      // (a song is the page's; so is the pyro, below; a take's tempo only while the show's tempo is the beat)
      if (a.do === 'song' || a.do === 'pyro' || (a.do === 'tempo' && !s.tempo)) continue;
      at = momentOf(s, i.at);
      let did = true;
      try {
        if (a.do === 'effect') { if (a.hand) engine.handEffect(a.effect, a.on); else if (a.on) engine.startEffect(a.effect, 0); else engine.stopEffect(a.effect, 0.1); }
        else if (a.do === 'fader' || a.do === 'flash') did = handHere(a, at);
        // (a burst: held from its moment for its seconds, as the page's app.hold does, by the same key:
        // the page's copy takes over when it gets there, round 60)
        else if (a.do === 'burst') { did = !!show; if (show) { const v = burstValues(show, modes, a.attr); if (Object.keys(v).length) engine.ownTimed = [...engine.ownTimed.filter((h) => h.key !== `tl:${a.attr}`), { key: `tl:${a.attr}`, from: at, until: at + burstSecs(a.seconds), values: v }]; } }
        // (a take's tempo moment: the tempo from its moment, the beat set there, as app.handNow does)
        else if (a.do === 'tempo') { engine.setBpm(a.bpm, at); engine.syncBeats(a.beat); if (a.one !== undefined) engine.downbeat = a.one; }
        else engine.act(a);
      } catch { /* the page does it when it's back */ } finally { at = null; }
      if (!did) continue;
      s.applied.set(i.id, i.at);
      songSteps++;
    }
    s.stepped = to;
  }
  // (a pyro moment the song played past while the page stalled: never fired from here, this thread
  // doesn't know where the song really goes (a loop, Next part, a clock that stopped): noted as
  // skipped, and the page's own late command for it is skipped too)
  if (stalled) {
    const pf = Math.max(s.done, s.pyroStepped);
    if (t > pf) for (const i of dueItems(s.items, pf, t)) {
      const a = i.do;
      if (a.do !== 'pyro') continue;
      engine.pyro.note(`song:${i.id}`, a.shots, momentOf(s, i.at), 'stalled');
      s.applied.set(i.id, i.at);
      songSteps++;
    }
    s.pyroStepped = Math.max(s.pyroStepped, t);
  }
}
// what this thread holds for song items, ended at their own moments (before the frame that's past it)
function endHolds(now: number) {
  for (const [list, until] of flashEnds) if (now >= until) { flashEnds.delete(list); at = until; try { engine.flash(list, false); } finally { at = null; } }
  if (engine.ownTimed.length && engine.ownTimed.some((h) => h.until < now - 1)) engine.ownTimed = engine.ownTimed.filter((h) => h.until >= now - 1);
}

// ---- the tap (tests only, R58-F1): nothing kept and nothing worked out while it's off (one check a frame)
let tap: { n: number; unis: number[] | null; frames: TapFrame[]; probes: number[]; pi: number } | null = null;
// Probe frames (R60-2b): a frame at exactly the song times asked for, as well as the 25 ms grid's, so
// an e2e can hold a frame of one replay against this replay's frame for that very time instead of the
// two round it (a state less than a frame long, a blink's edge a few ms before a flash lets go, is in
// one replay's frames and not the other's; both are right). It is a frame like the others (the song's
// items up to its moment, sent), worked out when the loop gets past its moment; one at or before the
// last frame's moment is left out (a frame can't go back in time).
let lastFrame = -Infinity;
function probeFrames() {
  const k = tap, s = song;
  if (!k || k.pi >= k.probes.length || !s || !s.playing) return;
  const real = pageNow();
  while (k.pi < k.probes.length) {
    const m = momentOf(s, k.probes[k.pi]);
    if (m > real) break;
    k.pi++;
    if (m <= lastFrame) continue;
    frameAt = m;
    try { frame(true); } finally { frameAt = null; }
  }
}
export function tapHash(frames: Map<number, Uint8Array>): number {
  let h = 0x811c9dc5;
  for (const u of [...frames.keys()].sort((a, b) => a - b)) {
    h = Math.imul(h ^ (u & 0xff), 0x01000193); h = Math.imul(h ^ (u >> 8), 0x01000193);
    const d = frames.get(u)!;
    for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 0x01000193);
  }
  return h >>> 0;
}
function tapFrame(t: number, out: Map<number, Uint8Array>) {
  const k = tap!, s = song;
  const ch: Record<number, number[]> = {};
  for (const u of k.unis ?? out.keys()) { const d = out.get(u); if (d) ch[u] = Array.from(d.subarray(0, k.n)); }
  k.frames.push({ at: t, song: s && s.playing ? songAt(s, t) : null, hash: tapHash(out), ch, sent: !quiet, gate: engine.flashGate.held, ...(frameAt !== null ? { probe: true as const } : {}) });
}

// ---- the clock
const ticks: number[] = [];
let statAt = 0, pacedAt = performance.now(), paced: Record<string, Paced> | undefined;
function frame(probe = false) {
  if (!show) return;
  const t0 = performance.now();
  lastFrame = pageNow();
  let frames: Map<number, Uint8Array> | null;
  // the pyro's gate as this thread sends (engine/pyro.ts): on stage, Link's socket up, the page heard from
  // (and the pyro universes ours at Link, this window holding the pyro lock; the page heard from
  // lately, PYRO_SILENT_MS, not the machines' 5 s)
  if (pyroMine && link.ready && !linkOld() && pyroUnis.size && !pyroOurs() && t0 - link.askedAt > link.wait) { claimAgain(); link.wait = Math.min(CLAIM_RETRY_MAX_MS, link.wait * 2); }
  engine.pyro.gate = { live: !blind, link: link.on && link.ready && pyroMine && pyroOurs(), page: t0 - heardAt <= PYRO_SILENT_MS, out: !quiet, other: (!pyroMine && pyroOtherTab) || link.other, oldLink: linkOld() };
  stepSong();
  if (armed.size) fireArmed(pageNow());
  endHolds(pageNow());
  songPlace(pageNow());
  const tickAt = tap ? engine.now() : 0;
  try { frames = engine.tick().frames; failing = false; tellHeld(); } catch (e) {
    // a frame that throws: the look that went out, fog and the machines off; said once
    if (!failing) { failing = true; post({ t: 'broken', why: (e as Error)?.message ?? String(e) }); }
    frames = last && zeroedFrames(last, show.fixtures, (f) => modes.get(f.id), atmosAndMachines);
  }
  if (frames && t0 - heardAt > PAGE_SILENT_MS) frames = zeroedFrames(frames, show.fixtures, (f) => modes.get(f.id), atmosAndMachines);
  if (frames) {
    // a universe nothing drives any more gets zeros for a couple of seconds (as the page does)
    for (const u of frames.keys()) recent.set(u, t0);
    for (const [u, w] of recent) { if (frames.has(u)) continue; if (t0 - w > 2000) recent.delete(u); else frames.set(u, new Uint8Array(512)); }
    if (!failing) last = frames;
    const out = blind ?? frames;
    handed.clear();
    if (!quiet) send(out, t0);
    if (tap) tapFrame(tickAt, out);
    // (only this frame's own: a frozen Blind look never counts as a shot that went out)
    if (out === frames) engine.pyro.handed(handed);
  }
  if (probe) return;
  tellPyro();
  ticks.push(t0); while (ticks.length && t0 - ticks[0] > 5000) ticks.shift();
  if (t0 - statAt > 500) {
    let worst = 0, late = 0;
    for (let i = 1; i < ticks.length; i++) { const g = ticks[i] - ticks[i - 1]; worst = Math.max(worst, g); if (g > PERIOD + LATE) late++; }
    const span = ticks.length > 1 ? ticks[ticks.length - 1] - ticks[0] : 0;
    // (what went to each box: counted over a second, said every other time)
    if (t0 - pacedAt >= 1000) { paced = pacedNow(t0 - pacedAt); pacedAt = t0; }
    post({ t: 'stats', rate: span > 500 ? Math.round(((ticks.length - 1) / span) * 1000) : 0, worst: Math.round(worst), late, quiet, link: link.ready, ...(paced ? { paced } : {}), ...(songSteps ? { songSteps } : {}) });
    statAt = t0;
  }
}
// due every 25 ms from the start, not 25 ms after the last one (a late frame doesn't push the rest)
let next = performance.now();
function loop() {
  if (tap) probeFrames();
  frame();
  // (the show's new pieces read between frames, a few ms at a time: a 5 MB show read in one go
  // held the wire for 60 ms on every universe, R46-5)
  takeShow(SHOW_SLICE_MS);
  next += PERIOD;
  const t = performance.now();
  if (next < t - PERIOD) next = t;                  // (asleep for a while: start again from now)
  setTimeout(loop, Math.max(0, next - t));
}

// ---- the show
// It comes as pieces (app/showText.ts): only what changed, each parsed once, the rest kept as it was.
// A message's pieces are read between frames, at most SHOW_SLICE_MS of parsing after each, and the
// show is swapped for the new one in one go when they're all read (the frames until then are the
// old show's, whole, never half of each). A command waits for nothing: what's still to read is
// read first, so it finds the show the page had when it gave it (a list just made).
const SHOW_SLICE_MS = 6;
const fromParts = new ShowFromParts();
let pending: { layout: ShowLayout; parts: [number, string][]; i: number; changed: Set<number> } | null = null;
function takeShow(budget: number) {
  const p = pending;
  if (!p) return;
  const t0 = performance.now();
  while (p.i < p.parts.length) {
    const part = p.parts[p.i++];
    fromParts.take([part]); p.changed.add(part[0]);
    if (p.i < p.parts.length && performance.now() - t0 > budget) return;
  }
  pending = null;
  setShow(fromParts.build(p.layout, p.changed));
}
function setShow(s: Show) {
  const was = show;
  show = s;
  // (the lights and their types the same objects: what's worked out from them stays)
  if (was && was.fixtures === s.fixtures && was.fixtureTypes === s.fixtureTypes) return;
  const types = typeMap(s);
  modes = new Map(s.fixtures.map((f: Fixture) => [f.id, modeIn(types.get(f.typeId), f.mode)]));
  pixelUnis = s.fixtures.filter((f) => !f.absent).map((f) => { const m = modes.get(f.id); return { universes: spansOf(f, m).map((x) => x.universe), pixel: isPixelType(types.get(f.typeId), m) }; });
  {
    const pf = s.fixtures.filter((f) => isPyro(modes.get(f.id)));
    pyroAt = new Map();
    for (const f of pf) pyroAt.set(f.universe, [...(pyroAt.get(f.universe) ?? []), f.address]);
    const pu = new Set(pf.filter((f) => !f.absent).map((f) => f.universe));
    if ([...pu].join() !== [...pyroUnis].join() || linkPyro([...pyroAt.keys()].sort((a, b) => a - b)) !== link.pyroSaid) { pyroUnis = pu; linkRoutes(); tellClaim(); }
  }
  for (const p of ports.values()) p.pix = pixelOnly(pixelUnis, p.pixels);
}

// ---- what the page says
const COMMAND = new Set<string>(COMMANDS);
// A moment armed ahead (R61-1, a timetable row counted down to): the command with its moment, done by
// this thread's own frame once that moment comes, not when the page's frame gets to it (a busy page
// is a frame or ten late; this thread runs on its own). The page gives the same command with the same
// item when it gets there: done already, it's left out. A few kept, the newest.
const armed = new Map<string, { m: Command; a: unknown[]; at: number }>();
const armedDone: string[] = [];
function fireArmed(now: number) {
  for (const [item, c] of armed) {
    if (c.at > now) continue;
    armed.delete(item);
    armedDone.push(item); if (armedDone.length > 8) armedDone.shift();
    takeShow(Infinity);
    at = c.at;
    try { (engine as unknown as Record<string, (...a: unknown[]) => unknown>)[c.m](...c.a); } catch { /* the page's engine says what happened */ } finally { at = null; }
  }
}
self.onmessage = (e: MessageEvent<ToThread>) => {
  const m = e.data;
  heardAt = performance.now();
  switch (m.t) {
    case 'init': mainOrigin = m.origin; pageId = m.page ?? ''; shift = m.shift ?? 0; loop(); break;
    case 'clock': shift = m.shift; break;
    case 'show': pending = null; fromParts.reset(); setShow(JSON.parse(m.json)); break;
    case 'parts':
      if (pending) { pending.layout = m.layout; pending.parts.push(...m.parts); }
      else pending = { layout: m.layout, parts: m.parts, i: 0, changed: new Set() };
      // (the first show, nothing playing yet: at once)
      if (!show) takeShow(Infinity);
      break;
    // (a tempo with the moment it changed on the page: R39-9)
    case 'inputs': {
      const { bpm, bpmAt, ...v } = m.v;
      // (what depends on the song's place: kept, and the engine's only while this thread doesn't work
      // it out itself, songPlace)
      for (const k of ['fxOver', 'fxPhase', 'levelOver'] as const) if (k in v) { (pageSong as Record<string, unknown>)[k] = v[k]; if (songOwned) delete v[k]; }
      Object.assign(engine, v);
      // (the song's tempo is the beat here: its own, from the song's place, songPlace)
      if (bpm !== undefined && !songBeat) engine.setBpm(bpm, bpmAt);
      break;
    }
    case 'song': {
      if (!m.playing) { song = null; break; }
      // (another play, or the same play jumped: a seek, a loop, a followed clock resynced backwards,
      // PY-11: what this thread did or stepped before belongs to the stretch before)
      const own = !!m.own, stop = m.stop ?? Infinity, ext = m.ext ?? null;
      if (!song || song.run !== m.run || song.seg !== (m.seg ?? 0)) song = { run: m.run, seg: m.seg ?? 0, playing: true, pos: m.pos, at: m.at, rate: m.rate, done: m.done, own, stop, items: m.items ?? song?.items ?? [], stepped: m.done, pyroStepped: m.done, applied: new Map(), tl: m.tl ?? song?.tl ?? null, tempo: !!m.tempo, beats: !!m.beats, ext };
      else {
        song.pos = m.pos; song.at = m.at; song.rate = m.rate; song.done = m.done; song.own = own; song.stop = stop; song.tempo = !!m.tempo; song.beats = !!m.beats; song.ext = ext;
        if (m.items) song.items = m.items;
        if (m.tl) song.tl = m.tl;
        // (the page got past them: its commands for them came before this, and were skipped)
        for (const [id, t] of song.applied) if (t <= m.done + 1e-9) song.applied.delete(id);
      }
      break;
    }
    case 'disarm': armed.delete(m.item); break;
    case 'beat': clockWord = m.w; if (!clockWord) songBeat = false; break;
    case 'call':
      if (!COMMAND.has(m.m)) break;
      // (in seconds from now, by this thread's clock: the page's and this one's can be apart by a bit)
      if (m.armed !== undefined && m.item) { if (!armedDone.includes(m.item)) armed.set(m.item, { m: m.m, a: m.a, at: pageNow() + m.armed }); break; }
      // (a song item this thread did itself while the page was stalled: done already, R40-8; a moment
      // armed ahead that this thread got to first: the same)
      if (m.item && song?.applied.has(m.item)) break;
      if (m.item && armedDone.includes(m.item)) break;
      if (m.item) armed.delete(m.item);
      // The page's beat count as it was when it was said: on here by how long the message took (a
      // page busy for a moment sent it late), glided onto when it's a small step either way (it took
      // no step back under a tenth of a beat, and the wire sat that far ahead of the page for good),
      // and at once when it's really another beat (a jump in a song).
      if (m.m === 'syncBeats' || m.m === 'steerBeats' || (m.m === 'alignBeat' && songBeat)) {
        // (the song's tempo is the beat and this thread plays the song: its beat is the song's place's)
        if (songBeat) break;
        const said = m.a[0] as number, late = Math.max(0, pageNow() - m.at);
        const to = said + late * engine.bpm / 60;
        if (Number.isFinite(to)) engine.steerBeats(to);
        break;
      }
      // (the show's pieces still to read first: the command is about the show the page has)
      takeShow(Infinity);
      at = m.at;
      try { (engine as unknown as Record<string, (...a: unknown[]) => unknown>)[m.m](...m.a); } catch { /* the page's engine said what happened */ } finally { at = null; }
      // (a song's list flash the page played first: it ends here at its own moment too, R58-F1)
      if (m.item && m.m === 'flash' && m.a[1] === true) { const i = song?.items.find((x) => x.id === m.item); if (i?.do.do === 'flash' && i.do.list) flashEnds.set(i.do.list, m.at + burstSecs(i.do.seconds)); }
      break;
    case 'jumped': if (m.op === 'add' && m.id) engine.jumped.add(m.id); else if (m.op === 'delete' && m.id) engine.jumped.delete(m.id); else if (m.op === 'clear') engine.jumped.clear(); break;
    case 'policy': quiet = m.quiet; blind = m.blind ? new Map(m.blind) : null; break;
    case 'port': ports.set(m.key, newPort(m.port, m.outputs, m.pixels)); break;
    case 'outputs': { const p = ports.get(m.key); if (p) { p.outputs = m.outputs; p.pixels = m.pixels ?? []; p.pix = pixelOnly(pixelUnis, p.pixels); } break; }
    case 'box': {
      // (with what went to it since its last report: the plain universes' messages a second)
      const p = ports.get(m.key);
      if (!p) break;
      if (!p.pix.size) { p.pace.reset(); break; }          // (nothing to give way: no pixel-only universes)
      const now = performance.now(), s = Math.max(0.25, (now - p.heard.at) / 1000);
      p.pace.said(m.fps, m.drops, (p.plain - p.heard.plain) / s, p.pix.size, 1000 / PERIOD);
      p.heard = { at: now, plain: p.plain };
      break;
    }
    case 'drop': { const p = ports.get(m.key); p?.port.close(); ports.delete(m.key); break; }
    // The page is going (pagehide): its safe look (fog and the machines off) out on every box's
    // channel, after every frame this thread sent, then the channels shut and the thread ends. The
    // page's own 'bye' to the box's window doesn't get there when that window runs in another
    // process (a real box always does: another site) and the page is torn down right after: Chromium
    // drops it, and the last thing the box had was the look before (a flame at full, R35-7).
    case 'bye': {
      for (const p of ports.values()) {
        for (const [uni, data] of m.frames) if (!p.outputs.length || p.outputs.some((o) => o.en && o.uni === uni)) p.port.postMessage(dmxMessage(uni, data));
        p.port.close();
      }
      ports.clear();
      // (a pyro universe's safe look ZERO_FRAMES times: the node takes the safety down with the first)
      if (link.on) for (const [uni, data] of m.frames) for (let i = 0; i < (pyroUnis.has(uni) ? ZERO_FRAMES : 1); i++) linkSend(uni, data, performance.now());
      self.close();
      break;
    }
    case 'alive': break;
    case 'tap': tap = m.on ? { n: Math.max(1, Math.min(512, m.n ?? 512)), unis: m.unis ?? null, frames: [], probes: [...(m.probes ?? [])].filter(Number.isFinite).sort((x, y) => x - y), pi: 0 } : null; break;
    case 'tapTake': post({ t: 'tap', frames: tap?.frames.splice(0) ?? [] }); break;
    case 'pyroMine': pyroOtherTab = m.other; if (m.on !== pyroMine) { pyroMine = m.on; linkRoutes(); tellClaim(); } break;
    case 'pyroSpent': engine.pyro.spendAll(m.spent); break;
    case 'link':
      link.on = m.on; link.url = m.url; link.proto = m.proto; link.protos = m.protos ?? {};
      // (switched off: the held pyro universes' nodes at 0 first, then the socket shut)
      if (m.on) linkOpen(); else { clearTimeout(link.retry); for (const u of link.claimed) zeros(u); link.ws?.close(); link.ws = null; link.ready = false; link.claimed.clear(); tellClaim(); }
      break;
  }
};
