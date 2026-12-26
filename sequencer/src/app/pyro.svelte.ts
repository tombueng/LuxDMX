// The pyro desk (model/pyro.ts, engine/pyro.ts): what the page does around the safety protocol. The
// engines decide every frame and every shot; this side
//  - puts the gate as this page sends (on stage, Link up) on the page's engine,
//  - opens the song's window when a song plays from somewhere (the safety up LEAD_S before its first
//    pyro moment still to come) and shuts it the moment it pauses or stops,
//  - keeps a record per run (Show.pyroRuns, model/pyroRuns.ts): every shot fired or skipped and why,
//    and after the run what the jacks say (which cues didn't go off),
//  - says what's wrong before a run starts (a node not ARMED, a jack that isn't "match ok", Arm off,
//    Blind, an old Link): it warns, it never blocks.
// It never writes a channel and never fires: the engines' pyroFire / playedCue do (engine.ts).
import type { app as theApp } from '../app.svelte';
import { ui } from '../ui/ui.svelte';
import { rig } from '../rdm/rig.svelte';
import { LINK } from '../output/link';
import { playedItems } from '../model/tempomap';
import { clockOf, type TimelineItem } from '../model/timeline';
import type { Fixture, Show } from '../model/types';
import type { PyroResult } from '../engine/pyro';
import { isOpenFireworks, isPyro, JACK_SAID, LEAD_S, NODE_STATE_SAID, NODES_PER_FIRE, overlaps, pyroUsable, REVALID_GAP_S, SEEN_CHECK_S, SHORT_LEAD_S, songPlan, songWindowFrom, tooManyNodes, type JackState, type NodeHealth, type PyroShot, type SongPyroItem } from '../model/pyro';
import { applyResult, checkRun, finishRun, keepRuns, markSkipped, newRun, notOff, type PyroRunRecord } from '../model/pyroRuns';

type App = typeof theApp;
// Link from this version on sends a pyro node's universe only unicast to it (route "nodes")
export const LINK_PYRO = '1.5.0';
const newer = (v: string, than: string) => { const a = v.split('.').map(Number), b = than.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0); } return true; };
// how long after a run the jacks are asked (the node's sensors catch up)
const CHECK_MS = 2500;

export class PyroDesk {
  constructor(private app: App) {}
  // the safety as it goes out (the output thread's while it sends, else this page's engine)
  safety = $state(false);
  // the runs going on (a song's: 'song'; a list's: 'list:<id>'), and the last one that ended
  runs = $state.raw<Record<string, PyroRunRecord>>({});
  last = $state.raw<PyroRunRecord | null>(null);
  private threadSafety = false;
  private pageSeen = 0;
  private seg = -1;               // the timeline's play stretch the song's window is for
  private songWindow = false;

  // ---- the show's nodes
  private cache: { show: Show; rev: number; nodes: Fixture[]; unis: Set<number> } | null = null;
  private scan() {
    const show = this.app.show, rev = this.app.rev;
    if (this.cache?.show === show && this.cache.rev === rev) return this.cache;
    const nodes = show.fixtures.filter((f) => !f.absent && isPyro(this.app.modeOf(f.id)));
    return (this.cache = { show, rev, nodes, unis: new Set(nodes.map((f) => f.universe)) });
  }
  get nodes(): Fixture[] { return this.scan().nodes; }
  get universes(): ReadonlySet<number> { return this.scan().unis; }
  get has() { return this.nodes.length > 0; }
  name(id: string) { return this.app.show.fixtures.find((f) => f.id === id)?.name ?? 'a removed node'; }
  // the node's RDM device: the one the fixture was matched with, else the node at its address
  device(f: Fixture) { return rig.devices.find((d) => d.uid === f.uid) ?? rig.devices.find((d) => isOpenFireworks(d) && d.uni === f.universe && d.addr === f.address); }
  health(f: Fixture): NodeHealth | undefined { const d = this.device(f); return d ? rig.pyroHealth[d.uid] : undefined; }
  jack(fixture: string, jack: number): JackState | undefined {
    const f = this.app.show.fixtures.find((x) => x.id === fixture);
    return f ? this.health(f)?.jacks[jack - 1] : undefined;
  }

  // ---- every frame, before the page's engine works its frame out
  gate() {
    const a = this.app, link = a.bridges.find((b) => b.host === LINK);
    a.engine.pyro.gate = { live: a.output === 'live' && !a.handedOver, link: link?.state === 'ready', page: true, out: !a.quiet };
  }
  // ... and after the song's tick: its window, the shots' results, the runs
  frame() {
    const a = this.app;
    if (!this.has && !Object.keys(this.runs).length && !this.songWindow) { this.pageSeen = a.engine.pyro.log.at(-1)?.n ?? this.pageSeen; return; }
    this.song();
    // (the thread's results arrive by themselves, onThread, and count while the thread is what sends
    // to Link; this page's engine's are read here, and count while the page sends)
    const log = a.engine.pyro.log, fresh = log.filter((r) => r.n > this.pageSeen);
    if (fresh.length) this.pageSeen = fresh[fresh.length - 1].n;
    const byThread = this.threadSends();
    if (!byThread) for (const r of fresh) this.result(r);
    const s = byThread ? this.threadSafety : a.engine.pyro.safety;
    if (s !== this.safety) { this.safety = s; if (s) this.seenCheck(); }
    // a list's run ends when the list stops or fades out
    for (const [k, run] of Object.entries(this.runs)) {
      if (run.kind !== 'list') continue;
      const st = a.engine.status(run.source);
      if (!st.running || st.releasing) this.finish(k, 'stopped');
    }
  }
  onThread(safety: boolean, log: PyroResult[]) {
    this.threadSafety = safety;
    if (this.threadSends()) for (const r of log) this.result(r);
  }
  private threadSends() { const link = this.app.bridges.find((b) => b.host === LINK); return !!link && this.app.thread.serves(link as Parameters<App['thread']['serves']>[0]); }

  // ---- the song: a window per play stretch (timeline/player.svelte.ts segment)
  private songItems(): SongPyroItem[] {
    const tl = this.app.show.timeline;
    if (!tl?.items.length) return [];
    return playedItems(tl).filter((i: TimelineItem) => i.do.do === 'pyro').map((i) => ({ id: i.id, at: i.at, shots: (i.do as { shots: PyroShot[] }).shots }));
  }
  private song() {
    const P = this.app.timeline;
    if (!P.playing) { if (this.songWindow) this.songPaused(); return; }
    if (P.segment === this.seg) return;
    this.seg = P.segment;
    const items = this.songItems();
    if (!items.length) { if (this.songWindow) this.closeSong(); return; }
    const plan = songPlan(items, P.segLast, false);
    // (the run: one per song from its Play until it ends or stops; a pause and Play again, a jump,
    // stay in it, what was jumped over counts as skipped)
    let run = this.runs.song;
    if (!run) {
      run = newRun('song', this.app.show.timeline?.name ?? 'song', this.app.show.timeline?.name || 'The song', items.flatMap((i) => i.shots.map((s) => ({ ...s, key: `song:${i.id}`, label: clockOf(i.at), at: i.at }))), []);
      this.runs = { ...this.runs, song: run };
      void this.warnBefore(run, plan.ahead[0] ? plan.ahead[0].at - P.clock : undefined);
    }
    markSkipped(run, new Set(plan.skipped.map((i) => `song:${i.id}`)), 'jumped');
    this.runs = { ...this.runs };
    const from = songWindowFrom(plan.ahead, P.clock);
    const e = this.app.engine;
    if (from === undefined) { this.closeSong(); return; }
    e.pyroWindow('song', e.now() + (from - P.clock) / (P.rate || 1));
    this.songWindow = true;
  }
  private closeSong() { this.app.engine.pyroWindow('song', null); this.songWindow = false; }
  // (paused, stopped, at its end: the safety down at once; app.timelinePaused / timelineOver)
  songPaused() { if (this.songWindow) this.closeSong(); this.seg = -1; }
  songOver() { this.songPaused(); if (this.runs.song) this.finish('song', 'stopped'); }

  // ---- a list: a GO press on a list with pyro starts its run (app.go)
  listGo(id: string) {
    const l = this.app.show.cueLists.find((x) => x.id === id);
    if (!l || !l.cues.some((c) => c.pyro?.length) || this.runs[`list:${id}`]) return;
    const shots = l.cues.flatMap((c, i) => (c.pyro ?? []).map((s) => ({ ...s, key: `cue:${id}:${c.id}`, label: `${l.name}, cue ${i + 1}${c.name ? ` ${c.name}` : ''}` })));
    const run = newRun('list', id, l.name, shots, []);
    this.runs = { ...this.runs, [`list:${id}`]: run };
    const st = this.app.engine.status(id), next = l.cues.findIndex((c, i) => i > st.index && c.pyro?.length);
    void this.warnBefore(run, next === st.index + 1 ? 0 : undefined);
  }

  // ---- a shot's result: onto its run (a list's run made here when a GO press didn't come through
  // app.go: the phone's GO, a MIDI GO)
  private result(r: PyroResult) {
    let k = Object.keys(this.runs).find((x) => this.runs[x].shots.some((s) => s.key === r.key));
    if (!k && r.key.startsWith('cue:')) { const id = r.key.split(':')[1]; this.listGo(id); k = this.runs[`list:${id}`] ? `list:${id}` : undefined; }
    if (!k && r.key.startsWith('song:')) return;
    if (!k) return;
    applyResult(this.runs[k], r);
    this.runs = { ...this.runs };
    if (!r.ok && r.why === 'early') this.sayEarly(r);
  }
  private saidEarly = new Set<string>();
  private sayEarly(r: PyroResult) {
    if (this.saidEarly.has(r.key)) return;
    this.saidEarly.add(r.key);
    ui.warn(`J${r.jack} of ${this.name(r.fixture)} didn't fire: the safety wasn't up long enough before it (${LEAD_S} s; ${SHORT_LEAD_S} s after a pause shorter than ${REVALID_GAP_S} s). Put a cue or some time before it.`, 12000);
  }

  // ---- the end of a run: what's still due didn't come; the jacks asked a moment later
  private finish(k: string, why: 'stopped') {
    const run = this.runs[k];
    if (!run) return;
    finishRun(run, why);
    const { [k]: _, ...rest } = this.runs;
    this.runs = rest;
    this.last = run;
    const fired = run.shots.some((s) => s.state === 'fired');
    const keep = () => {
      const show = this.app.show;
      show.pyroRuns = keepRuns([...(show.pyroRuns ?? []).filter((x) => x.id !== run.id), run]);
      this.app.markDirty(0);
    };
    keep();
    if (!fired) { this.sayAfter(run); return; }
    setTimeout(async () => {
      try { await rig.pyroAll(); } catch { /* no RDM: unknown then */ }
      checkRun(run, (f, j) => this.jack(f, j));
      // (and how many anomalies each node counted during it)
      for (const [id, n] of Object.entries(this.anomaliesNow(run))) run.anomalies = { ...run.anomalies, [id]: { from: run.anomalies?.[id]?.from ?? n, to: n } };
      this.last = { ...run };
      keep();
      this.sayAfter(run);
    }, CHECK_MS);
  }
  private sayAfter(run: PyroRunRecord) {
    const bad = notOff(run), n = new Set(run.shots.map((s) => s.key)).size;
    if (!run.shots.length) return;
    const fired = run.shots.filter((s) => s.state === 'fired').length;
    const text = bad.length ? `Pyro, ${run.name}: ${bad.length} of ${run.shots.length} shot${run.shots.length > 1 ? 's' : ''} didn't go off (${fired} fired, ${n} cue${n > 1 ? 's' : ''}).` : `Pyro, ${run.name}: all ${fired} shots fired${run.checked ? ', the jacks say fired' : ''}.`;
    (bad.length ? ui.warn : ui.toast).call(ui, text, 12000, { label: 'Pyro report', run: () => (ui.modal = 'pyro') });
  }

  // ---- the safety went up: does each node of the runs see it? PYRO_STATUS byte 30 should be 1 by
  // SEEN_CHECK_S later (a node that only has sensors can't say: not checked)
  private seenTimer: ReturnType<typeof setTimeout> | undefined;
  private seenCheck() {
    clearTimeout(this.seenTimer);
    this.seenTimer = setTimeout(async () => {
      if (!this.safety) return;
      const ids = new Set(Object.values(this.runs).flatMap((r) => r.shots.map((s) => s.fixture)));
      if (!ids.size) return;
      try { await rig.pyroAll(); } catch { return; }
      if (!this.safety) return;
      for (const f of this.nodes.filter((x) => ids.has(x.id))) {
        const h = this.health(f);
        if (h?.valid !== false) continue;
        const text = `${f.name} doesn't see your safety: DMX off on the node (dmx on in its console), wrong universe or address, or not reachable`;
        for (const r of Object.values(this.runs)) if (r.shots.some((s) => s.fixture === f.id) && !r.warnings?.includes(text)) r.warnings = [...(r.warnings ?? []), text];
        this.runs = { ...this.runs };
        ui.warn(`Pyro: ${text}`, 20000, { label: 'Pyro', run: () => (ui.modal = 'pyro') });
      }
    }, SEEN_CHECK_S * 1000 + 300);
  }
  // each node's anomaly count when a run starts (PYRO_STATUS byte 31), for its change in the run
  private anomaliesNow(run: PyroRunRecord) {
    const out: Record<string, number> = {};
    for (const id of new Set(run.shots.map((s) => s.fixture))) { const f = this.app.show.fixtures.find((x) => x.id === id), a = f ? this.health(f)?.anomalies : undefined; if (a !== undefined) out[id] = a; }
    return out;
  }

  // ---- before a run: what would keep it from firing, said (never blocks). `first`: seconds to the
  // first shot still to come
  async warnBefore(run: PyroRunRecord, first?: number) {
    const a = this.app, out: string[] = [];
    const link = a.bridges.find((b) => b.host === LINK) as { state?: string; version?: string } | undefined;
    if (a.output !== 'live') out.push('Blind: nothing goes out, no pyro fires');
    if (!a.sfxArmed) out.push('Arm is off: no pyro fires until it\'s on');
    if (!link || link.state !== 'ready') out.push('LuxDMX Link isn\'t connected: pyro nodes are only played through it');
    else if (link.version && !newer(link.version, LINK_PYRO)) out.push(`LuxDMX Link ${link.version} is too old for pyro (${LINK_PYRO} sends a node's universe to the node only): update it`);
    if (first !== undefined && first < LEAD_S) out.push(`the first shot comes ${first.toFixed(1)} s after the start: the safety needs ${LEAD_S} s before it, so it's skipped`);
    const used = [...new Set(run.shots.map((s) => s.fixture))];
    const nodes = used.map((id) => a.show.fixtures.find((f) => f.id === id)).filter((f): f is Fixture => !!f);
    if (nodes.length < used.length) out.push('a shot is on a node that isn\'t in the patch any more');
    for (const f of nodes) if (!pyroUsable(a.modeOf(f.id))) out.push(`${f.name} isn't patched as a 26-channel OpenFireworks node`);
    // (two nodes on the same channels: the node ignores both, v0.2a)
    for (const [x, y] of overlaps(this.nodes)) out.push(`${x} and ${y} share channels: the nodes ignore both, neither fires. Give each its own 26 channels`);
    // (more than NODES_PER_FIRE nodes in one moment: the fleet may split it, the rest comes late)
    const byKey = new Map<string, PyroShot[]>();
    for (const s of run.shots) byKey.set(s.key, [...(byKey.get(s.key) ?? []), s]);
    for (const [k, ss] of byKey) if (tooManyNodes(ss)) out.push(`${run.shots.find((s) => s.key === k)?.label}: jacks on more than ${NODES_PER_FIRE} nodes at once, the fleet may split it and fire some of them late`);
    // the nodes themselves, freshly asked (RDM through Link)
    if (link?.state === 'ready') { try { await rig.pyroAll(); } catch { /* said below */ } }
    for (const f of nodes) {
      const h = this.health(f);
      if (!h) { out.push(`${f.name}: no RDM answer, so its state and jacks can't be checked`); continue; }
      if (h.state !== 'armed') out.push(`${f.name} is ${h.state ? NODE_STATE_SAID[h.state] : 'in an unknown state'}, not ARMED: arm it in its own page`);
      const bad = run.shots.filter((s) => s.fixture === f.id && h.jacks[s.jack - 1] !== 'ok');
      for (const s of bad.slice(0, 6)) out.push(`J${s.jack} of ${f.name} (${s.label}): ${JACK_SAID[h.jacks[s.jack - 1] ?? 'unknown']}, not "match ok"`);
      if (bad.length > 6) out.push(`and ${bad.length - 6} more jacks of ${f.name} not "match ok"`);
    }
    const an = this.anomaliesNow(run);
    if (Object.keys(an).length) run.anomalies = Object.fromEntries(Object.entries(an).map(([k, v]) => [k, { from: v, to: v }]));
    if (out.length) { run.warnings = out; this.runs = { ...this.runs }; ui.warn(`Pyro: ${out[0]}${out.length > 1 ? ` (and ${out.length - 1} more)` : ''}`, 15000, { label: 'Pyro', run: () => (ui.modal = 'pyro') }); }
    return out;
  }
}
