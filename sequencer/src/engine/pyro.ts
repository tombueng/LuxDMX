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
// `fire()` is the only way in for a shot, and `write()` (through model/pyro.ts writeNode) the only
// writer of a node's channels: the engine calls it last in every frame, over everything else.
import { isPyro, jackOk, LEAD_S, PULSE_S, pyroUsable, REVALID_GAP_S, SHORT_LEAD_S, writeNode, type PyroShot, type PyroSkip } from '../model/pyro';
import type { Fixture, FixtureMode } from '../model/types';

// a shot asked for: fired (`ok`) or skipped and why. `n` counts up per engine, `at` is the engine's clock.
export interface PyroResult { n: number; key: string; fixture: string; jack: number; at: number; ok: boolean; why?: PyroSkip }
// live: on stage (not Blind, not handed over); link: Link's socket up; page: the page heard from;
// out: anything goes out at all (a fresh start sends nothing until something plays): a shot while
// nothing goes out is skipped as "early", the node hasn't seen the safety
export interface PyroGate { live: boolean; link: boolean; page: boolean; out?: boolean }
const LOG_MAX = 500;

export class PyroRun {
  enabled = false;
  // what the host says each frame (the output thread: its own policy, its socket to Link, the page
  // heard from; the page: on stage, Link's state)
  gate: PyroGate = { live: false, link: false, page: true };
  private windows = new Map<string, number>();           // source -> engine time the safety may go up from
  private okSince: number | null = null;                 // the gate open since (engine time)
  private pulses: { key: string; fixture: string; jack: number; from: number; until: number }[] = [];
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
    if (!this.gate.link) return 'link';
    if (this.gate.out === false) return 'early';
    return null;
  }
  // ---- the windows
  open(key: string, from: number) { if (!this.windows.has(key)) this.windows.set(key, from); }
  close(key: string) { this.windows.delete(key); this.pulses = this.pulses.filter((p) => p.key !== key || this.windows.size > 0); }
  closeAll() { this.windows.clear(); this.pulses = []; }
  isOpen(key: string) { return this.windows.has(key); }
  keys() { return [...this.windows.keys()]; }
  pulsing(key: string, t: number) { return this.pulses.some((p) => p.key === key && p.until > t); }
  // since when the safety is up at `t` (null: it isn't). `ok`: the gate as it is.
  private upAt(t: number, ok: boolean): number | null {
    if (!this.enabled || !ok) return null;
    let from = Infinity;
    for (const f of this.windows.values()) if (f <= t + 1e-9 && f < from) from = f;
    if (!Number.isFinite(from)) return null;
    return Math.max(from, this.okSince ?? t);
  }

  // ---- a shot (from cue playback only: engine.ts firePyro). Each jack fires now or is skipped.
  fire(key: string, shots: readonly PyroShot[], at: number, armed: boolean, blackout: boolean, node: (id: string) => { f: Fixture; m: FixtureMode | undefined } | undefined): PyroResult[] {
    if (!this.enabled) return [];
    const block = this.blocked(armed, blackout);
    // (the safety as the frames sent it, not as it would be: up since the frame it went out in)
    const up = block || !this.safety ? null : this.upSince;
    const out: PyroResult[] = [];
    for (const s of shots) {
      const n = node(s.fixture);
      const why: PyroSkip | undefined = !n || n.f.absent || !pyroUsable(n.m) || !jackOk(s.jack) ? 'nonode'
        : block ?? (up === null || at - up < this.leadAt(up) - 1e-9 ? 'early' : undefined);
      const r: PyroResult = { n: ++this.n, key, fixture: s.fixture, jack: s.jack, at, ok: !why, ...(why ? { why } : {}) };
      if (!why) this.pulses.push({ key, fixture: s.fixture, jack: s.jack, from: at, until: at + PULSE_S });
      out.push(r);
    }
    this.log.push(...out);
    if (this.log.length > LOG_MAX) this.log.splice(0, this.log.length - LOG_MAX);
    return out;
  }
  // a shot that can't be (before a jump or resume point): only noted
  note(key: string, shots: readonly PyroShot[], at: number, why: PyroSkip) {
    for (const s of shots) this.log.push({ n: ++this.n, key, fixture: s.fixture, jack: s.jack, at, ok: false, why });
  }

  // ---- every frame: is the safety up, then the nodes' channels, last of all
  frame(t: number, armed: boolean, blackout: boolean) {
    const ok = this.enabled && !this.blocked(armed, blackout);
    if (!ok) this.okSince = null; else if (this.okSince === null) this.okSince = t;
    const was = this.safety ? this.upSince : null, up = this.upAt(t, ok);
    // (up without a break: since it went up, whatever window opened meanwhile)
    this.upSince = up === null ? null : was ?? Math.max(up, t);
    this.safety = this.upSince !== null;
    // (the lead fixed as it comes up, from the last moment it was up before: the short-gap rule)
    // (and the last moment the node took it as valid: up for its whole lead by then, so a safety that
    // came up and went again before the node took it never counts as "valid a moment ago")
    if (this.safety && t - this.upSince! >= this.leadAt(this.upSince!) - 1e-9) this.lastUp = t;
    // (no safety: nothing in flight survives it, the next rise starts with every fire channel at 0)
    if (!this.safety) this.pulses = [];
    else this.pulses = this.pulses.filter((p) => p.until > t);
  }
  write(frames: Map<number, Uint8Array>, here: readonly Fixture[], modeOf: (f: Fixture) => FixtureMode | undefined, t: number) {
    for (const f of here) {
      const m = modeOf(f);
      if (!isPyro(m)) continue;
      let buf = frames.get(f.universe);
      if (!buf) { buf = new Uint8Array(512); frames.set(f.universe, buf); }
      const firing = new Set<number>();
      if (this.safety) for (const p of this.pulses) if (p.fixture === f.id && p.from <= t + 1e-9 && t < p.until) firing.add(p.jack);
      writeNode(buf, f.address - 1, this.safety, firing, pyroUsable(m));
    }
  }
}
