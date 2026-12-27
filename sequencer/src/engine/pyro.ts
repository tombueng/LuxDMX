// The pyro protocol as the engine runs it (model/pyro.ts has the interface's numbers and the writer).
// One per engine; only the page's engine and the output thread's have it switched on (`enabled`): a
// render, the 3D preview, a song analysis or a test engine never fire anything, whatever they play.
//
// The safety (channel 1, and the key on channel 2 with it) is up while
//   - a source wants it: a window, opened by a cue list's GO or Start on a list with pyro cues still
//     to come, or by a song playing with pyro moments still to come (from LEAD_S before the first one),
//   - and the gate is open: Arm on (app.sfxArmed), no Blackout, on stage (not Blind, output not
//     quiet), LuxDMX Link connected, the page heard from.
// It goes to 0 in the very frame any of those goes (stop, pause, the song's end, Blackout, Blind,
// disarming, Link gone, the page gone). A shot fires (its fire channel at FIRE_ON for PULSE_S) only
// when the safety has been up without a break for LEAD_S at its moment; otherwise it's skipped and
// said why, never kept for later: releasing Blackout, arming or going back on stage fires nothing.
//
// A shot is decided at its own moment (a cue's delay puts it later than its GO): the gate open, the
// safety up for its lead before that moment, asked for not more than PYRO_LATE_S after it, its jack
// not fired already in this run. Its rising edge must be in an output frame built within
// PYRO_LATE_S + PYRO_FRAME_S of its moment (the frame after it was asked for; lateness is the
// output frame's time against the shot's moment, not the page's frame timing). It counts as fired
// only once a frame with its fire channel at FIRE_ON was handed to the output (`handed`, called by
// whoever sends: the output thread, or the page without one); a pulse that never got onto the wire
// is skipped ("late"), never sent later.
//
// A gap in the stream to the nodes (no frame handed to Link for more than STREAM_RESET_S: a stalled
// page or thread, Link gone a moment) counts as a resume, like the safety coming up again: the next
// shot needs the short lead after it (SHORT_LEAD_S; LEAD_S when the safety was last valid
// REVALID_GAP_S or more before), else it's skipped ("gap"). The node resets after 2 s without a
// frame (firmware notes, "Gaps in the stream"); every fire channel is 0 in the frames of that lead.
//
// `fire()` is the only way in for a shot, and `write()` (through model/pyro.ts writeNode) the only
// writer of a node's channels: the engine calls it last in every frame, over everything else.
import { FIRE_CH, FIRE_HIGH, isPyro, jackOk, LEAD_S, PULSE_S, PYRO_FRAME_S, PYRO_LATE_S, pyroUsable, REVALID_GAP_S, SHORT_LEAD_S, STREAM_RESET_S, writeNode, type PyroShot, type PyroSkip } from '../model/pyro';
import type { Fixture, FixtureMode } from '../model/types';

// a shot asked for: fired (`ok`) or skipped and why. `n` counts up per engine (in the order the
// results came), `at` is the shot's moment on the engine's clock.
export interface PyroResult { n: number; key: string; fixture: string; jack: number; at: number; ok: boolean; why?: PyroSkip }
// live: on stage (not Blind, not handed over); link: Link's socket up and the pyro universes ours
// (Link 1.6 hands a node's universe to one sender at a time); page: the page heard from;
// out: anything goes out at all (a fresh start sends nothing until something plays): a shot while
// nothing goes out is skipped as "early", the node hasn't seen the safety.
// other: another window sends to the nodes (Link said so, or the window lock is another tab's);
// oldLink: Link is older than 1.6.1 (it gets no pyro universe at all: 1.6.0 let an unclaimed one through as auto)
export interface PyroGate { live: boolean; link: boolean; page: boolean; out?: boolean; other?: boolean; oldLink?: boolean }
const LOG_MAX = 500;
// the run a shot's key belongs to: 'song' or 'list:<id>' (keys are 'song:<item>', 'cue:<list>:<cue>')
export const sourceOf = (key: string) => key.startsWith('cue:') ? `list:${key.split(':')[1]}` : key.split(':')[0];
interface Pulse { key: string; fixture: string; jack: number; from: number; until: number; live: boolean; sent: boolean; uni?: number; ch?: number }

export class PyroRun {
  enabled = false;
  // what the host says each frame (the output thread: its own policy, its socket to Link, the page
  // heard from; the page: on stage, Link's state)
  gate: PyroGate = { live: false, link: false, page: true };
  // the real clock (the engine's own `now` is the moment a command was given while it's applied):
  // how late a shot is asked for. Not set: never late (a test's bare PyroRun).
  realNow?: () => number;
  private windows = new Map<string, number>();           // source -> engine time the safety may go up from
  private okSince: number | null = null;                 // the gate open since (engine time)
  private pulses: Pulse[] = [];
  // the jacks fired (or about to fire) in the runs going on, by 'fixture:jack' -> the run's source:
  // a jack fires once per run (`forget` when the run ends)
  private spent = new Map<string, string>();
  // the engine time of the frame being worked out, and of the last one whose pyro universes were
  // handed to Link (null: none yet), and the rise a gap in that stream made (PZ-3)
  private frameT: number | null = null;
  private handedAt: number | null = null;
  private gapRise: number | null = null;
  private dead = false;            // this frame: nothing handed for more than STREAM_RESET_S
  private upHere = false;          // this frame has the safety up for its whole lead
  private deadSeen = false;
  log: PyroResult[] = [];
  private n = 0;
  safety = false;                                        // as the last frame had it
  upSince: number | null = null;
  // the last moment the safety was valid on the node (the node takes it back after a short gap in
  // REVALID_FRAMES frames, v0.2), and how long a shot needs it up before it since it last came up
  private lastUp: number | null = null;
  private lead = LEAD_S;
  private leadFor: number | null = null;
  // how long the safety must be up before a shot, when it came up at `since` (the node's short-gap rule)
  leadAt(since: number) {
    if (this.leadFor !== since) { this.leadFor = since; this.lead = this.lastUp !== null && since - this.lastUp < REVALID_GAP_S ? SHORT_LEAD_S : LEAD_S; }
    return this.lead;
  }

  // why nothing may fire now (null: the gate is open)
  blocked(armed: boolean, blackout: boolean): PyroSkip | null {
    if (!this.gate.page) return 'page';
    if (!this.gate.live) return 'blind';
    if (!armed) return 'disarmed';
    if (blackout) return 'blackout';
    if (this.gate.oldLink) return 'oldlink';
    if (this.gate.other) return 'other';
    if (!this.gate.link) return 'link';
    if (this.gate.out === false) return 'early';
    return null;
  }
  // ---- the windows
  open(key: string, from: number) { if (!this.windows.has(key)) this.windows.set(key, from); }
  // (a run's window shut: its shots not yet on the wire don't come)
  close(key: string) { this.windows.delete(key); this.drop((p) => !p.sent && sourceOf(p.key) === key, 'stopped'); }
  closeAll() { this.windows.clear(); this.drop((p) => !p.sent, 'stopped'); this.pulses = []; }
  isOpen(key: string) { return this.windows.has(key); }
  keys() { return [...this.windows.keys()]; }
  // a shot of this run still to come or on the wire at `t`
  busy(source: string, t: number) { return this.pulses.some((p) => sourceOf(p.key) === source && (!p.sent || p.until > t)); }
  pulsing(key: string, t: number) { return this.pulses.some((p) => p.key === key && p.until > t); }
  // the run is over: its jacks may fire again in the next one (undefined: every run)
  forget(source?: string) { for (const [k, s] of this.spent) if (source === undefined || s === source) this.spent.delete(k); }
  // The jacks fired in the runs going on ('fixture:jack' -> the run), and taking over another
  // engine's: the output thread's results on the page's engine as they come (the page may take over
  // if the thread breaks), the page's to the thread when the thread takes over (PZ-2). A jack fires
  // once a run, whichever engine sent it.
  spentNow(): [string, string][] { return [...this.spent]; }
  spend(fixture: string, jack: number, source: string) { this.spent.set(`${fixture}:${jack}`, source); }
  spendAll(list: readonly [string, string][]) { for (const [k, s] of list) if (typeof k === 'string' && typeof s === 'string') this.spent.set(k, s); }
  // since when the safety is up at `t` (null: it isn't). `ok`: the gate as it is.
  private upAt(t: number, ok: boolean): number | null {
    if (!this.enabled || !ok) return null;
    let from = Infinity;
    for (const f of this.windows.values()) if (f <= t + 1e-9 && f < from) from = f;
    if (!Number.isFinite(from)) return null;
    return Math.max(from, this.okSince ?? t);
  }
  private push(r: Omit<PyroResult, 'n'>) {
    this.log.push({ n: ++this.n, ...r });
    if (this.log.length > LOG_MAX) this.log.splice(0, this.log.length - LOG_MAX);
  }
  // pulses that won't fire: said, their jacks free again
  private drop(which: (p: Pulse) => boolean, why: PyroSkip) {
    const keep: Pulse[] = [];
    for (const p of this.pulses) {
      if (!which(p)) { keep.push(p); continue; }
      if (!p.sent) { this.unspend(p); this.push({ key: p.key, fixture: p.fixture, jack: p.jack, at: p.from, ok: false, why }); }
    }
    this.pulses = keep;
  }
  private unspend(p: { fixture: string; jack: number; key: string }) { const k = `${p.fixture}:${p.jack}`; if (this.spent.get(k) === sourceOf(p.key)) this.spent.delete(k); }
  // the lead a shot at `at` had: the safety up since before it for long enough
  private early(at: number) { const up = this.safety ? this.upSince : null; return up === null || at - up < this.leadAt(up) - 1e-9; }
  // ... and why: "gap" when the safety's last rise was a gap in the stream (PZ-3)
  private tooSoon(at: number): PyroSkip | undefined { return this.dead ? 'gap' : this.early(at) ? (this.safety && this.upSince !== null && this.upSince === this.gapRise ? 'gap' : 'early') : undefined; }

  // ---- a shot (from cue playback only: engine.ts firePyro). Each jack is skipped now (said why) or
  // goes into a pulse that fires at `at` (a cue's delay: later) if everything still holds then.
  fire(key: string, shots: readonly PyroShot[], at: number, armed: boolean, blackout: boolean, node: (id: string) => { f: Fixture; m: FixtureMode | undefined } | undefined): PyroResult[] {
    if (!this.enabled) return [];
    const now = this.realNow?.() ?? at, due = at <= now + 1e-9;
    const block = this.blocked(armed, blackout), from = this.log.length ? this.log[this.log.length - 1].n : 0;
    for (const s of shots) {
      const n = node(s.fixture), jk = `${s.fixture}:${s.jack}`;
      const why: PyroSkip | undefined = !n || n.f.absent || !pyroUsable(n.m) || !jackOk(s.jack) ? 'nonode'
        : due && block ? block
        : due && now - at > PYRO_LATE_S + 1e-9 ? 'late'
        : this.spent.has(jk) ? 'again'
        : due ? this.tooSoon(at) : undefined;
      if (why) { this.push({ key, fixture: s.fixture, jack: s.jack, at, ok: false, why }); continue; }
      this.spent.set(jk, sourceOf(key));
      this.pulses.push({ key, fixture: s.fixture, jack: s.jack, from: at, until: at + PULSE_S, live: due, sent: false });
    }
    return this.log.filter((r) => r.n > from);
  }
  // a shot that can't be (before a jump or resume point, a stalled page): only noted
  note(key: string, shots: readonly PyroShot[], at: number, why: PyroSkip) {
    for (const s of shots) this.push({ key, fixture: s.fixture, jack: s.jack, at, ok: false, why });
  }

  // ---- every frame: is the safety up, the shots due now decided, then the nodes' channels, last of all
  frame(t: number, armed: boolean, blackout: boolean) {
    const block = this.enabled ? this.blocked(armed, blackout) : 'page';
    const ok = this.enabled && !block;
    // Nothing handed to Link for more than STREAM_RESET_S (a stall, Link gone a moment, frames not
    // ours): the node may have reset, so the safety counts as down (and goes out as 0) until frames
    // go again, then rises anew with its lead; it was never valid at the node meanwhile.
    this.dead = this.handedAt !== null && t - this.handedAt > STREAM_RESET_S + 1e-9;
    this.frameT = t;
    const live = ok && !this.dead;
    if (!live) this.okSince = null; else if (this.okSince === null) this.okSince = t;
    const was = this.safety ? this.upSince : null, up = this.upAt(t, live);
    // (up without a break: since it went up, whatever window opened meanwhile)
    this.upSince = up === null ? null : was ?? Math.max(up, t);
    // (the first rise after a dead stretch: a shot too soon after it is said as "gap")
    if (this.dead) this.deadSeen = true;
    else { if (was === null && this.upSince !== null) this.gapRise = this.deadSeen ? this.upSince : null; this.deadSeen = false; }
    this.safety = this.upSince !== null;
    // (the lead fixed as it comes up, from the last moment it was up before: the short-gap rule)
    // (and the last moment the node took it as valid: up for its whole lead by then, so a safety that
    // came up and went again before the node took it never counts as "valid a moment ago")
    // (once frames are handed to the output, only a frame that went counts: handed confirms it)
    this.upHere = this.safety && t - this.upSince! >= this.leadAt(this.upSince!) - 1e-9;
    if (this.upHere && this.handedAt === null) this.lastUp = t;
    // the pulses: a shot due now decided (gate, late, lead); one decided but not on the wire within
    // PYRO_LATE_S of its moment dropped; one on the wire runs its PULSE_S. No safety: nothing in
    // flight survives it, the next rise starts with every fire channel at 0.
    const keep: Pulse[] = [];
    for (const p of this.pulses) {
      let why: PyroSkip | undefined;
      if (p.sent) { if (this.safety && p.until > t) keep.push(p); continue; }
      if (!p.live) {
        if (p.from > t + 1e-9) { keep.push(p); continue; }
        why = block ?? (t - p.from > PYRO_LATE_S + PYRO_FRAME_S + 1e-9 ? 'late' : this.tooSoon(p.from));
        if (!why) p.live = true;
      } else if (!this.safety) why = block ?? (this.dead ? 'gap' : 'stopped');
      // (the safety rose anew since it was decided: a gap in the stream, PZ-3)
      else if (this.tooSoon(p.from)) why = this.tooSoon(p.from);
      else if (t - p.from > PYRO_LATE_S + PYRO_FRAME_S + 1e-9) why = 'late';
      if (why) { this.unspend(p); this.push({ key: p.key, fixture: p.fixture, jack: p.jack, at: p.from, ok: false, why }); continue; }
      keep.push(p);
    }
    this.pulses = keep;
  }
  write(frames: Map<number, Uint8Array>, here: readonly Fixture[], modeOf: (f: Fixture) => FixtureMode | undefined, t: number) {
    for (const f of here) {
      const m = modeOf(f);
      if (!isPyro(m)) continue;
      let buf = frames.get(f.universe);
      if (!buf) { buf = new Uint8Array(512); frames.set(f.universe, buf); }
      const firing = new Set<number>();
      if (this.safety) for (const p of this.pulses) if (p.live && p.fixture === f.id && p.from <= t + 1e-9 && t < p.until) {
        firing.add(p.jack);
        if (!p.sent) { p.uni = f.universe; p.ch = f.address - 1 + FIRE_CH + p.jack - 1; }
      }
      writeNode(buf, f.address - 1, this.safety, firing, pyroUsable(m));
    }
  }
  // The frames that were handed to the output (Link) just now, by universe: a shot whose fire channel
  // is high in one of them has fired (said once, `ok`). Only the sender calls this.
  handed(sent: ReadonlyMap<number, Uint8Array>) {
    if (sent.size && this.frameT !== null) { this.handedAt = this.frameT; if (this.upHere) this.lastUp = this.frameT; }
    for (const p of this.pulses) {
      if (!p.live || p.sent || p.uni === undefined || p.ch === undefined) continue;
      const b = sent.get(p.uni);
      if (!b || p.ch >= b.length || b[p.ch] < FIRE_HIGH) continue;
      p.sent = true;
      this.push({ key: p.key, fixture: p.fixture, jack: p.jack, at: p.from, ok: true });
    }
  }
}
