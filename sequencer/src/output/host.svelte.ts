// The page's side of the output thread (output/thread.ts). It starts the thread, wraps the page's
// engine so every command goes there too (with the moment it was given), sends what's set by hand
// and the show when they change, gives the thread a channel to each box's bridge page, and tells it
// about LuxDMX Link. A box whose page takes no channel (older firmware) gets its frames from the
// page, as before.
//
// The thread only takes over the sending once it has said it's running; if it goes quiet, the page
// sends again by itself. Without workers (unit tests, an old browser) nothing changes: the page sends.
import type { PyroResult } from '../engine/pyro';
import type { Engine } from '../engine/engine';
import type { Bridge } from './bridge';
import { LINK, LINK_URL, PAGE_ID } from './link';
import type { FromThread, Inputs, Paced, SongExt, SongMeta, TapFrame, ToThread } from './thread';
import { protoKey, type LinkProto, type LinkProtos } from './wire';
import { COMMANDS, type Command } from './commands';
import { engineShift } from '../app/clock';
import type { Show } from '../model/types';
import type { TimelineItem } from '../model/timeline';
import type { ShowText } from '../app/showText';
import type { ClockBeat } from '../input/midiClock';

const ASK_MS = 1500;           // a box's page that doesn't take a channel by then: the page sends to it
const SHOW_EVERY_MS = 150;    // a show that keeps changing goes over at most this often
const QUIET_MS = 1500;        // the thread not heard from for this long: the page sends again
const WOKE_GRACE_MS = 300;    // the page back from a stall that long: the thread's messages read first

export class OutputThread {
  private w: Worker | null = null;
  private heardAt = 0;
  private depth = 0;
  private prev: Record<string, unknown> = {};
  private refs: Record<string, unknown> = {};
  private movesSent: unknown = null;
  private showSentAt = -1e9;
  private showJson = '';
  private showDirty = true;
  private quietSent: boolean | null = null;
  private boxes = new Map<Bridge, { mode: 'asking' | 'port' | 'page'; since: number; outputs: string; port?: MessagePort; page: number; said?: unknown }>();
  private linkKey = '';
  // the thread's own timing (shown by the load display)
  stats = $state({ rate: 0, worst: 0, late: 0, quiet: true, link: false });
  // how many song items the thread did itself while the page was stalled (R40-8; for the tests)
  songSteps = 0;
  // the boxes whose pixel universes give way (by host; output/pace.ts): how often, and what went out
  paced = $state.raw<Record<string, Paced>>({});
  onBroken?: (why: string) => void;
  // the pyro as the thread sends it: its safety, and every shot it was asked for (app/pyro.svelte.ts)
  onPyro?: (safety: boolean, log: PyroResult[]) => void;
  // Link's answer to the thread about the pyro universes (ours, another window's, too old a Link)
  pyroClaim = { ok: false, other: false, old: false };
  onClaim?: () => void;
  // the winches' heights as the output thread holds them (what's on the wire)
  held: Record<string, number> | null = null;
  onHeld?: () => void;

  // it sends (it's running and was heard from lately). The page itself just back from a stall (a
  // long task) hasn't read the thread's messages yet: the thread counts as heard for a moment more,
  // or the page sent one frame of its own stale look over the thread's (R40-8).
  get running() { const now = performance.now(); return !!this.w && (now - this.heardAt < QUIET_MS || now - this.wokeAt < WOKE_GRACE_MS); }
  private syncAt = 0;
  private wokeAt = -1e9;

  private getShow: () => Show = () => ({}) as Show;
  // the show's pieces (app/showText.ts): the thread gets only the ones that changed (R46-5)
  private text: ShowText | null = null;
  private layoutSent = '';
  // (first: the show's text as it starts, sent whole)
  start(engine: Engine, getShow: () => Show, text?: ShowText, first?: string): boolean {
    this.getShow = getShow;
    this.text = text ?? null;
    if (typeof Worker === 'undefined') return false;
    try { this.w = new Worker(new URL('./thread.ts', import.meta.url), { type: 'module' }); } catch { this.w = null; return false; }
    this.w.onmessage = (e: MessageEvent<FromThread>) => this.heard(e.data);
    this.w.onerror = () => { this.w?.terminate(); this.w = null; };      // (the page goes on sending)
    this.post({ t: 'init', origin: performance.timeOrigin, page: PAGE_ID, shift: engineShift() });
    if (first && this.text) this.sendWhole(first);
    this.wrap(engine);
    return true;
  }
  // (a message that can't go, something in it that can't be copied: said in the console, not lost silently)
  // (an e2e moved the engine clock on, app/clock.ts: the thread's moves with it)
  clockMoved() { this.post({ t: 'clock', shift: engineShift() }); }
  private post(m: ToThread, transfer: Transferable[] = []) { try { this.w?.postMessage(m, transfer); } catch (e) { console.warn(`output thread: ${m.t} not sent`, e); } }
  private heard(m: FromThread) {
    this.heardAt = performance.now();
    this.heardOnce = true;
    if (m.t === 'stats') {
      this.stats = { rate: m.rate, worst: m.worst, late: m.late, quiet: m.quiet, link: m.link };
      this.songSteps = m.songSteps ?? 0;
      if (m.paced && JSON.stringify(m.paced) !== JSON.stringify(this.paced)) this.paced = m.paced;
    }
    // (broken: the page sends from now on, its own engine still runs; the thread held the box and
    // the wire stayed on the last look until a reload, review 16)
    else if (m.t === 'broken') { this.final(); this.onBroken?.(m.why); }
    else if (m.t === 'held') { this.held = m.held; this.onHeld?.(); }
    else if (m.t === 'pyro') this.onPyro?.(m.safety, m.log);
    else if (m.t === 'claim') { this.pyroClaim = { ok: m.ok, other: m.other, old: m.old }; this.onClaim?.(); }
    else if (m.t === 'tap') this.tapWait.shift()?.(m.frames);
  }
  // The tap (tests only, R58-F1, thread.ts TapFrame): every frame the thread works out from now on,
  // with its moment and the song's place, kept there until taken. Off: nothing kept, nothing worked out.
  private tapWait: ((f: TapFrame[]) => void)[] = [];
  tapStart(o: { n?: number; unis?: number[]; probes?: number[] } = {}) { this.post({ t: 'tap', on: true, ...o }); }
  tapStop() { this.post({ t: 'tap', on: false }); }
  // (what it kept since the last take; nothing without a thread)
  tapTake(): Promise<TapFrame[]> {
    if (!this.w) return Promise.resolve([]);
    return new Promise((r) => { this.tapWait.push(r); this.post({ t: 'tapTake' }); });
  }
  // Who sends the pyro universes to Link: the output thread whenever there is one (from its start, and
  // whatever its socket is doing: nothing goes to the nodes then, rather than from two senders at
  // once); the page only without a thread (no Workers, or the thread broke and was ended, which
  // closes its socket so Link lets go of the universes). Never both: it switches the moment the
  // thread is gone, not on a stats message. (From the thread's first word on, which it says in its
  // first frame: a Worker that never runs at all leaves it to the page. Link hands each pyro
  // universe to one socket at a time, so even the hand-over can't put two senders on a node.)
  get pyroSends() { return !!this.w && this.heardOnce; }
  private heardOnce = false;
  // this window holds the pyro lock (app/pyro.svelte.ts): the thread may ask Link for the universes
  private mineSent: string | null = null;
  pyroMine(on: boolean, other: boolean) { const k = `${on}:${other}`; if (k !== this.mineSent) { this.mineSent = k; this.post({ t: 'pyroMine', on, other }); } }
  // the jacks the page fired in the runs going on, as the thread takes over sending (PZ-2)
  pyroSpent(spent: [string, string][]) { this.post({ t: 'pyroSpent', spent }); }

  // Every command to the page's engine goes to the thread's too, once (not the ones a command makes
  // itself), with the moment it was given: a fade starts at the same time in both.
  private wrap(engine: Engine) {
    const e = engine as unknown as Record<string, (...a: unknown[]) => unknown>;
    for (const m of COMMANDS) {
      const orig = e[m].bind(engine);
      e[m] = (...a: unknown[]) => {
        const at = engine.now();
        this.depth++;
        try { return orig(...a); } finally {
          this.depth--;
          if (this.depth === 0) {
            // the show first, as it is now: a command about a list just made (a fog timer started
            // as it's made) must find that list there (not the beat's sync, every frame)
            // (without settling it: the command may come in the middle of a change, a new show
            // stopping the old one's lists before it's there; the next frame sends it as it ends up)
            // (a refresh is "the show changed under what's playing": a preset recoloured, swapped in
            // the cues. The show goes first, or the thread refreshes from its old copy and the wire
            // keeps the old colour until the next GO, R55-3)
            if (m === 'refresh') this.showDirty = true;
            if (m !== 'syncBeats' && !this.holdShow) { this.beforeCommand?.(); this.flushShow(undefined, false); }
            this.post({ t: 'call', m, a: $state.snapshot(a) as unknown[], at, ...(this.songItem ? { item: this.songItem } : {}) });
          }
        }
      };
    }
    // What the engine does by itself within a frame (a cue that follows or waits its turn, a chase's
    // step) the thread's engine does in its own frame: it isn't told. (Told, it ran a cue's actions
    // twice and moved the wire's cue clock to the page's moment, late when the page was busy.)
    const tick = e.tick.bind(engine);
    e.tick = (...a: unknown[]) => { this.depth++; try { return tick(...a); } finally { this.depth--; } };
    // the lists a jump put on a cue (they keep their machines quiet): a set that tells
    const j = engine.jumped, add = j.add.bind(j), del = j.delete.bind(j), clear = j.clear.bind(j);
    j.add = (id: string) => { add(id); if (!this.depth) this.post({ t: 'jumped', op: 'add', id }); return j; };
    j.delete = (id: string) => { const r = del(id); if (!this.depth) this.post({ t: 'jumped', op: 'delete', id }); return r; };
    j.clear = () => { clear(); if (!this.depth) this.post({ t: 'jumped', op: 'clear' }); };
  }

  // The show changed (an edit, Undo, another show): sent at the next frame, and before any command
  // that follows. (Not compared on a timer: turning a big show into text takes a tenth of a second
  // or more on the page. An edit that didn't say so comes with the next save, see showJson.)
  showChanged() { this.showDirty = true; }
  // the page's own: before a command goes to the thread (app.svelte.ts runs a save that's due)
  beforeCommand?: () => void;
  // another show is coming in (app.replaceShow): commands go without the show, which then follows
  holdShow = false;
  private flushShow(show = this.getShow(), settle = true) {
    if (!this.showDirty && this.sentOnce) return;
    if (settle) this.showDirty = false;
    this.sendShow(show);
  }
  // the show is as it is now (app.checkpoint, Undo, Record): what changed goes over, if anything did.
  // `current`: nothing changed since, no need to look again on the next frame. (`json`: the show's
  // text, where there's no piece by piece copy of it)
  // (whole: the thread gets the show as one text, not its pieces: a show just opened, R46-9)
  showJsonIs(json: string, current = false, whole = false) {
    if (current) this.showDirty = false;
    if (whole && this.text) this.sendWhole(json); else this.sendShow(undefined, json);
  }
  // (the show as one text: the thread reads it whole, and gets every piece with the next parts();
  // made from the plain show, the page needn't walk its pieces for it)
  private sendWhole(json: string) {
    if (!this.w) return;
    this.sentOnce = true; this.layoutSent = ''; this.showDirty = false;
    this.text?.sentWhole();
    this.post({ t: 'show', json });
  }
  private sentOnce = false;
  private sendShow(show = this.getShow(), json?: string) {
    if (!this.w) return;
    this.sentOnce = true;
    if (!this.text) {
      json ??= JSON.stringify(show);
      if (json !== this.showJson) { this.showJson = json; this.post({ t: 'show', json }); }
      return;
    }
    // (only the pieces it doesn't have, and how they fit: nothing at all when nothing changed)
    const p = this.text.parts(), lay = JSON.stringify(p.layout);
    if (!p.parts.length && lay === this.layoutSent) return;
    this.layoutSent = lay;
    this.post({ t: 'parts', layout: p.layout, parts: p.parts });
  }

  // The song playing on the timeline, for the thread to step its items itself while the page is
  // stalled (R40-8, thread.ts `song`). Every frame while it plays; once when it stops. The items go
  // over only when they're other ones (another song, an edit) or the song started again.
  // `songItem`: the timeline item whose commands are being given right now (app.doTimeline).
  songItem: string | null = null;
  // A command for the thread to do itself `secs` from now (R61-1: a moment counted down to, on
  // its second even when this page is busy then). The page gives it too when it gets there, with the
  // same `item` (songItem) so it isn't done twice. disarm: it's not coming after all.
  arm(item: string, m: Command, a: unknown[], secs: number) { if (this.w) this.post({ t: 'call', m, a: $state.snapshot(a) as unknown[], at: 0, item, armed: Math.max(0, secs) }); }
  disarm(item: string) { if (this.w) this.post({ t: 'disarm', item }); }
  private songSent: { run: number; items: unknown; tl: string } | null = null;
  // (`own`/`stop`: the thread plays what it gets to first, up to `stop`, R58-F1; `tl`, `tempo`, `beats`,
  // `ext`: what it works out from the song's place itself, round 60, the song's parts and lanes sent
  // along with the items, or when they changed)
  song(s: { run: number; seg?: number; playing: boolean; pos: number; at: number; rate: number; done: number; own?: boolean; stop?: number; items: unknown; played: () => TimelineItem[]; tl?: SongMeta; tempo?: boolean; beats?: boolean; ext?: SongExt | null } | null) {
    if (!this.w) return;
    if (!s) { if (this.songSent) { this.songSent = null; this.post({ t: 'song', run: -1, playing: false, pos: 0, at: 0, rate: 1, done: 0 }); } return; }
    const fresh = !this.songSent || this.songSent.run !== s.run || this.songSent.items !== s.items;
    const tl = s.tl ? JSON.stringify(s.tl) : '';
    const newTl = fresh || this.songSent!.tl !== tl;
    this.songSent = { run: s.run, items: s.items, tl };
    this.post({ t: 'song', run: s.run, seg: s.seg, playing: s.playing, pos: s.pos, at: s.at, rate: s.rate, done: s.done, own: s.own, ...(s.stop !== undefined && Number.isFinite(s.stop) ? { stop: s.stop } : {}), ...(fresh ? { items: $state.snapshot(s.played()) as TimelineItem[] } : {}),
      ...(newTl && tl ? { tl: JSON.parse(tl) as SongMeta } : {}), tempo: !!s.tempo, beats: !!s.beats, ext: s.ext ?? null });
  }

  // A MIDI clock's beat as its last tick said it (R60-2a, input/midiClock.ts ClockBeat), with every
  // tick; null when the clock's count isn't the beat any more. The thread works the beat out from it
  // at each of its own frames (thread.ts songPlace).
  private beatSent = false;
  beat(w: ClockBeat | null) { if (!this.w || (!w && !this.beatSent)) return; this.beatSent = !!w; this.post({ t: 'beat', w }); }

  // Arming, Blackout, the master: at once, not with the next frame (disarming must reach the output
  // the moment it's pressed).
  inputsNow(engine: Engine) {
    const v: Partial<Inputs> = {};
    for (const k of ['grandMaster', 'gentle', 'blackout', 'armed', 'uniLevels'] as const) if (engine[k] !== this.prev[k]) { (v as Record<string, unknown>)[k] = engine[k]; this.prev[k] = engine[k]; }
    if (Object.keys(v).length) this.post({ t: 'inputs', v });
  }

  // Each of the page's frames: what's set by hand, the show, what goes out at all, the boxes.
  sync(engine: Engine, show: Show, quiet: boolean, blind: Map<number, Uint8Array> | null, bridges: Bridge[], linkProto: LinkProto, linkProtos: LinkProtos = {}) {
    if (!this.w) return;
    const t = performance.now();
    if (t - this.syncAt > QUIET_MS) this.wokeAt = t;
    this.syncAt = t;
    const v: Partial<Inputs> = {};
    for (const k of ['grandMaster', 'gentle', 'blackout', 'uniLevels', 'bpm', 'sound', 'armed', 'fxSpeed', 'fxSize'] as const) if (engine[k] !== this.prev[k]) { (v as Record<string, unknown>)[k] = engine[k]; this.prev[k] = engine[k]; }
    // (a new tempo with the moment it changed: the beats up to then at the old one there too, R39-9)
    if (v.bpm !== undefined) v.bpmAt = engine.bpmAt;
    // (and FX speed with the moment it moved: the effects go on from there on the wire too, R54-4)
    if (v.fxSpeed !== undefined) v.fxSpeedAt = engine.fxSpeedAt;
    // (and every move since, R54-1: two in one of the page's frames, or there and back, go over too)
    if (engine.fxMoves !== this.movesSent) { this.movesSent = engine.fxMoves; v.fxMoves = engine.fxMoves; }
    for (const k of ['programmer', 'live', 'fxOver', 'fxPhase', 'levelOver', 'overlay', 'groupMasters', 'heldSeed', 'timedLive', 'gmFade', 'haze'] as const) {
      // (these are only ever replaced whole: the same object, nothing to compare. The live layer and
      // the curves' knobs, phases and levels are made anew every frame: compared as text)
      if (k !== 'live' && k !== 'fxOver' && k !== 'fxPhase' && k !== 'levelOver') { if (engine[k] === this.refs[k]) continue; this.refs[k] = engine[k]; }
      const s = JSON.stringify(engine[k] ?? null);
      if (s !== this.prev[k]) { this.prev[k] = s; (v as Record<string, unknown>)[k] = engine[k] ? JSON.parse(s) : engine[k]; }
    }
    if (Object.keys(v).length) this.post({ t: 'inputs', v });
    // (a show changing at a fader's or a held key's pace goes over a few times a second: as text it's
    // the whole show, made on the page and read on the thread. A command sends it first anyway.)
    if (this.showDirty && t - this.showSentAt >= SHOW_EVERY_MS) { this.flushShow(show); this.showSentAt = t; }
    if (quiet !== this.quietSent || blind !== this.blindSent) { this.quietSent = quiet; this.blindSent = blind; this.post({ t: 'policy', quiet, blind: blind ? [...blind].map(([u, d]) => [u, d.slice()]) : null }); }
    this.boxesNow(bridges, t);
    const lk = bridges.some((b) => b.host === LINK) ? `on:${protoKey(linkProto, linkProtos)}` : 'off';
    if (lk !== this.linkKey) { this.linkKey = lk; this.post({ t: 'link', on: lk !== 'off', url: LINK_URL, proto: linkProto, protos: { ...linkProtos } }); }
    // (every frame, whatever changed or not: the thread's pyro gate shuts PYRO_SILENT_MS after the
    // page's last word)
    this.post({ t: 'alive' });
  }
  private blindSent: Map<number, Uint8Array> | null = null;

  // Each box's page: a channel to it from the thread, if it takes one (it says so); else the page
  // sends to it. A box that goes away, or comes back, is asked again.
  private boxesNow(bridges: Bridge[], t: number) {
    // (and a box whose page is a new one, its window reloaded: the old channel went with the old page)
    // (a box handed over or blind on its own, R43-4: the page sends to it, the thread not)
    for (const [b, s] of this.boxes) if (!bridges.includes(b) || b.state !== 'ready' || s.page !== b.page || b.held) { this.post({ t: 'drop', key: b.host }); s.port?.close(); this.boxes.delete(b); b.portTaken = false; }
    for (const b of bridges) {
      if (b.host === LINK || b.state !== 'ready' || b.held) continue;
      // (to the thread a pixel port is one more thing that plays a universe)
      const outputs = JSON.stringify([...b.outputs.map((o) => ({ en: o.en, uni: o.uni })), ...b.pixels.map((uni) => ({ en: true, uni }))]), pixels = [...b.pixels];
      let s = this.boxes.get(b);
      if (!s) {
        const ch = new MessageChannel();
        s = b.offerPort?.(ch.port2) ? { mode: 'asking', since: t, outputs, port: ch.port1, page: b.page } : { mode: 'page', since: t, outputs, page: b.page };
        this.boxes.set(b, s);
        continue;
      }
      if (s.mode === 'asking') {
        if (b.portTaken && s.port) { s.mode = 'port'; this.post({ t: 'port', key: b.host, port: s.port, outputs: JSON.parse(outputs), pixels }, [s.port]); s.port = undefined; }
        else if (t - s.since > ASK_MS) { s.mode = 'page'; s.port?.close(); s.port = undefined; }
      } else if (s.mode === 'port' && s.outputs !== outputs) { s.outputs = outputs; this.post({ t: 'outputs', key: b.host, outputs: JSON.parse(outputs), pixels }); }
      // what its page said about the last second (frames sent on, frames it had to replace): the
      // thread's pace for it (output/pace.ts)
      const r = b.recent?.at(-1);
      if (s.mode === 'port' && r && r !== s.said) { s.said = r; this.post({ t: 'box', key: b.host, fps: r.fps, drops: r.drops }); }
    }
  }
  // Does the thread send to this one (so the page mustn't: a late frame from the page would put an
  // older look back for a moment)? Link and the boxes with a channel, while the thread runs.
  // (Link: only once the thread's own socket to it is up; till then the page sends, as it did)
  serves(b: Bridge) { return this.running && (b.host === LINK ? this.stats.link : this.boxes.get(b)?.mode === 'port'); }

  // The page is going: the thread stops at once. With the page's safe look it sends that first on
  // the boxes' channels and ends itself (the page sends it to the boxes' windows too: whichever gets
  // there, it's the last look; R35-7).
  final(frames?: Map<number, Uint8Array>) {
    if (frames && this.w) { this.post({ t: 'bye', frames: [...frames] }); this.w = null; return; }
    this.w?.terminate(); this.w = null;
  }
}
