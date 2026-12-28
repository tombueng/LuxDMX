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
import { LINK_PYRO, linkNewEnough } from '../output/wire';
import { hasLocks } from './resume.svelte';
import { playedItems } from '../model/tempomap';
import { clockOf, type TimelineItem } from '../model/timeline';
import type { Cue, Fixture, Show } from '../model/types';
import { newId } from './ids';
import { sourceOf, type PyroResult } from '../engine/pyro';
import { isOpenFireworks, isPyro, JACK_SAID, TEST_DELAY, TEST_LIST, jackUses, LEAD_S, NODE_STATE_SAID, NODES_PER_FIRE, overlaps, PULSE_S, PYRO_LATE_S, pyroUsable, REVALID_GAP_S, SEEN_CHECK_S, SHORT_LEAD_S, SKIP_SAID, songPlan, songWindowFrom, tooManyNodes, type JackState, type NodeHealth, type PyroShot, type SongPyroItem } from '../model/pyro';
import { afterSaid, applyResult, checkRun, finishRun, keepRuns, markCause, markSkipped, newRun, type PyroRunRecord } from '../model/pyroRuns';

type App = typeof theApp;
// Link from this version on is given a pyro node's universe (one sender at a time, one protocol,
// only unicast to the node: output/wire.ts); an older one gets none and no pyro fires
export { LINK_PYRO };
export const OLD_LINK = `LuxDMX Link ${LINK_PYRO} needed for pyro`;
export const OTHER_WINDOW = 'another window is sending to the pyro nodes';
// how long after a run the jacks are asked (the node's sensors catch up)
const CHECK_MS = 2500;
// The pyro lock: one window of this browser sends to the pyro nodes, whatever show each has open
// (the output lock is per show: two tabs with two shows would both drive the same node). Taken when
// Arm goes on with nodes in the show (or a run starts), let go a while after neither is so.
export const PYRO_LOCK = 'luxdmx-pyro';
const LOCK_RETRY_MS = 1000, LOCK_KEEP_MS = 3000;
// after its last pyro moment (and the pulse) the song's safety goes down, not at the song's end
const SONG_AFTER_S = PULSE_S + PYRO_LATE_S + 0.1;
export const CLOCK_QUIET_SAID = 'Pyro: the clock the song follows (MIDI clock or timecode) went quiet. The safety is down until it comes back';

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
  private holdRev = -1;           // ... and the hold it was worked out with (R40-7)
  private songWindow = false;
  private songLast = -1;          // the song's last pyro moment still to come in this stretch (song s)

  // ---- the pyro lock (PYRO_LOCK): this window may send to the nodes
  // Without Web Locks (an insecure http page, an older browser) there's no lock to share between
  // the tabs, so none counts as held (PZ-7): a window that wants it may only ASK Link for the pyro
  // universes (`asks`), and the gate opens only once Link's claim says they're ours. Link's one
  // sender per universe is the real guard then; another window is said from Link's refusal.
  mine = $state(false);
  other = $state(false);          // another window has it
  private wants = false;
  // this window may ask Link for the pyro universes: it holds the lock, or there are no locks and it wants it
  get asks() { return hasLocks() ? this.mine : this.wants; }
  private lockFree: (() => void) | undefined;
  private lockAsking = false;
  private lockAskedAt = -1e9;
  private unwantedAt = -1;
  private lockNow(want: boolean) {
    const t = performance.now();
    if (!hasLocks()) {
      // (no lock: asking Link for as long as the lock would be held, the same moment more after)
      this.mine = false;
      if (want) { this.wants = true; this.unwantedAt = -1; }
      else if (this.wants) { if (this.unwantedAt < 0) this.unwantedAt = t; if (t - this.unwantedAt > LOCK_KEEP_MS) { this.wants = false; this.unwantedAt = -1; } }
      return;
    }
    if (!want) {
      if (!this.mine) { this.other = false; return; }
      if (this.unwantedAt < 0) this.unwantedAt = t;
      // (a moment more: the zeros go on for the node, a GO right after doesn't wait for the lock)
      if (t - this.unwantedAt > LOCK_KEEP_MS) { this.lockFree?.(); this.lockFree = undefined; this.mine = false; this.unwantedAt = -1; }
      return;
    }
    this.unwantedAt = -1;
    if (this.mine || this.lockAsking || t - this.lockAskedAt < LOCK_RETRY_MS) return;
    this.lockAsking = true; this.lockAskedAt = t;
    (navigator as unknown as { locks: LockManager }).locks.request(PYRO_LOCK, { ifAvailable: true }, (lock) => {
      this.lockAsking = false;
      if (!lock) { if (!this.other) { this.other = true; this.sayOther(); } return; }
      this.mine = true; this.other = false;
      return new Promise<void>((done) => (this.lockFree = done));
    }).catch(() => { this.lockAsking = false; });
  }
  // (said once per stretch it's refused: by the lock or by Link)
  private otherSaid = false;
  sayOther() {
    if (this.otherSaid) return;
    this.otherSaid = true;
    ui.warn(`Pyro: ${OTHER_WINDOW}. Nothing fires from this one: close the other window (or disarm there) first.`, 15000, { label: 'Pyro', run: () => (ui.modal = 'pyro') });
  }
  // the Link bridge as it is now
  private link() { return this.app.bridges.find((b) => b.host === LINK) as (ReturnType<App['bridges']['find']> & { state?: string; version?: string; pyroOk?: boolean; pyroOld?: boolean; claimOther?: boolean }) | undefined; }

  // ---- the show's nodes
  private cache: { show: Show; rev: number; nodes: Fixture[]; unis: Set<number>; at: Map<number, number[]> } | null = null;
  private scan() {
    const show = this.app.show, rev = this.app.rev;
    if (this.cache?.show === show && this.cache.rev === rev) return this.cache;
    const all = show.fixtures.filter((f) => isPyro(this.app.modeOf(f.id))), nodes = all.filter((f) => !f.absent);
    const at = new Map<number, number[]>();
    for (const f of all) at.set(f.universe, [...(at.get(f.universe) ?? []), f.address]);
    return (this.cache = { show, rev, nodes, unis: new Set(nodes.map((f) => f.universe)), at });
  }
  get nodes(): Fixture[] { return this.scan().nodes; }
  // every pyro node's universe and start addresses, absent ones too (Link is told; zeroed on letting go)
  get addresses(): ReadonlyMap<number, readonly number[]> { return this.scan().at; }
  get universes(): ReadonlySet<number> { return this.scan().unis; }
  get has() { return this.nodes.length > 0; }
  name(id: string) { return this.app.show.fixtures.find((f) => f.id === id)?.name ?? 'a removed node'; }
  // the node's RDM device: the one the fixture was matched with, else the node at its address
  device(f: Fixture) { return rig.devices.find((d) => d.uid === f.uid) ?? rig.devices.find((d) => isOpenFireworks(d) && d.uni === f.universe && d.addr === f.address); }
  // Ask the nodes (the Pyro panel, R47-4): every node's state read again; a node of the show that
  // isn't found over RDM yet (patched from the library, never scanned) gets the rig scanned for it,
  // and a node found at its address takes that node's UID so it sticks. `asked`: pressed (scans at
  // once); else the panel's own poll (a scan at most once a minute, it takes the RDM line a while).
  private findAt = -1e9;
  finding = $state(false);
  async ask(asked = false): Promise<void> {
    await rig.pyroAll();
    const missing = this.nodes.filter((f) => !this.device(f));
    if (!missing.length || rig.scanning || this.finding || (!asked && Date.now() - this.findAt < 60_000)) return;
    this.findAt = Date.now();
    this.finding = true;
    try {
      await rig.scan();
      for (const f of missing) { const d = this.device(f); if (d && !f.uid) rig.link(d.uid, f.id); }
      await rig.pyroAll();
    } finally { this.finding = false; }
  }
  health(f: Fixture): NodeHealth | undefined { const d = this.device(f); return d ? rig.pyroHealth[d.uid] : undefined; }
  jack(fixture: string, jack: number): JackState | undefined {
    const f = this.app.show.fixtures.find((x) => x.id === fixture);
    return f ? this.health(f)?.jacks[jack - 1] : undefined;
  }

  // ---- every frame, before the page's engine works its frame out
  // (Link: up, too old or not, and the pyro universes ours there; the page's engine counts only
  // while it's the sender, output/host.svelte.ts pyroSends)
  gate() {
    const a = this.app, link = this.link(), ready = link?.state === 'ready';
    const old = ready && !linkNewEnough(link?.version, LINK_PYRO);
    a.engine.pyro.gate = { live: a.output === 'live' && !a.handedOver, link: ready && this.asks && link?.pyroOk === true, page: true, out: !a.quiet, other: (!this.asks && this.other) || !!link?.claimOther, oldLink: old };
  }
  // ... and after the song's tick: its window, the shots' results, the runs
  frame() {
    const a = this.app;
    const want = this.has && (a.engine.armed || Object.keys(this.runs).length > 0 || a.engine.pyro.keys().length > 0);
    this.lockNow(want);
    a.thread.pyroMine(this.asks, this.other);
    // (the thread takes over sending: the jacks this page fired in the runs going on go with it, PZ-2)
    const byThreadNow = this.threadSends();
    if (byThreadNow && !this.wasThread) a.thread.pyroSpent(a.engine.pyro.spentNow());
    this.wasThread = byThreadNow;
    if (!want) this.otherSaid = false;
    else if (a.thread.pyroSends ? a.thread.pyroClaim.other : this.link()?.claimOther) { if (!this.other) this.sayOther(); }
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
    // (what the thread fired is spent on this page's engine too: if the thread breaks and this page
    // takes over mid-run, a jack still fires once a run, PZ-2)
    for (const r of log) if (r.ok) this.app.engine.pyro.spend(r.fixture, r.jack, sourceOf(r.key));
    if (this.threadSends()) for (const r of log) this.result(r);
  }
  private wasThread = false;
  // (the thread sends the pyro whenever there is one: output/host.svelte.ts pyroSends)
  private threadSends() { return this.app.thread.pyroSends; }

  // ---- the song: a window per play stretch (timeline/player.svelte.ts segment)
  private songItems(): SongPyroItem[] {
    const tl = this.app.show.timeline;
    if (!tl?.items.length) return [];
    // (a moment the song won't fire now, its part held or gone round: no safety for it, R40-7)
    const P = this.app.timeline;
    return playedItems(tl).filter((i: TimelineItem) => i.do.do === 'pyro' && !P.pyroHeldAt(i.at)).map((i) => ({ id: i.id, at: i.at, shots: (i.do as { shots: PyroShot[] }).shots }));
  }
  private clockQuiet = false;
  private song() {
    const P = this.app.timeline;
    if (!P.playing) { this.clockQuiet = false; if (this.songWindow) this.songPaused(); return; }
    // (a followed clock gone quiet: the safety down until it ticks again; then the window anew, PZ-8)
    if (P.followed && this.app.followQuiet()) {
      if (!this.clockQuiet) { this.clockQuiet = true; if (this.songWindow && this.runs.song) ui.warn(`${CLOCK_QUIET_SAID}.`, 12000, { label: 'Pyro', run: () => (ui.modal = 'pyro') }); }
      if (this.songWindow) this.closeSong();
      this.seg = -1;
      return;
    }
    this.clockQuiet = false;
    // (its last moment and the pulse through: the safety down, as a list's after its last shot)
    if (this.songWindow && P.segment === this.seg && P.clock > this.songLast + SONG_AFTER_S) this.closeSong();
    if (P.segment === this.seg && P.holdRev === this.holdRev) return;
    this.seg = P.segment; this.holdRev = P.holdRev;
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
    markSkipped(run, new Set(plan.skipped.map((i) => `song:${i.id}`)), P.segWhy);
    this.runs = { ...this.runs };
    const from = songWindowFrom(plan.ahead, P.clock);
    const e = this.app.engine;
    if (from === undefined) { this.closeSong(); return; }
    this.songLast = plan.ahead[plan.ahead.length - 1].at;
    // (a jump while it plays, a part going round: the window anew when its next moment is a while
    // off, so the safety isn't kept up over a held part; one coming right away keeps it up)
    if (this.songWindow && from > P.clock + 0.05) this.closeSong();
    e.pyroWindow('song', e.now() + (from - P.clock) / (P.rate || 1));
    this.songWindow = true;
  }
  // a moment the song passed while its part was held or had gone round (R40-7): never fired, and
  // in the run as held when it hadn't had its turn yet (the first time through it fired or not)
  held(item: string) {
    const run = this.runs.song;
    if (run && markSkipped(run, new Set([`song:${item}`]), 'held')) this.runs = { ...this.runs };
  }
  private closeSong() { this.app.engine.pyroWindow('song', null); this.songWindow = false; }
  // (paused, stopped, at its end: the safety down at once; app.timelinePaused / timelineOver)
  songPaused() { if (this.songWindow) this.closeSong(); this.seg = -1; }
  songOver() { this.songPaused(); if (this.runs.song) this.finish('song', 'stopped'); }

  // ---- a list: a GO press on a list with pyro starts its run (app.go; `fromTop`: the GO starts it
  // from its first cue, whatever cue it stands on)
  listGo(id: string, fromTop = false) {
    const l = this.app.show.cueLists.find((x) => x.id === id);
    if (!l || !l.cues.some((c) => c.pyro?.length) || this.runs[`list:${id}`]) return;
    const shots = l.cues.flatMap((c, i) => (c.pyro ?? []).map((s) => ({ ...s, key: `cue:${id}:${c.id}`, label: `${l.name}, cue ${i + 1}${c.name ? ` ${c.name}` : ''}` })));
    const run = newRun('list', id, l.name, shots, []);
    this.runs = { ...this.runs, [`list:${id}`]: run };
    const at = fromTop ? -1 : this.app.engine.status(id).index, next = l.cues.findIndex((c, i) => i > at && c.pyro?.length);
    // (the cue this GO plays: its shots come after its delay, which counts for the safety's lead)
    void this.warnBefore(run, next === at + 1 ? l.cues[next].delay ?? 0 : undefined);
  }

  // ---- "Make a test cue" (the Pyro panel, R47-8): one list "Pyro test" with one cue that fires this
  // jack 2 s after its GO (over the safety's lead, so the list's first cue may fire), nothing else in
  // it. The deck goes to that list, at its start. It never arms, never goes on stage, never fires:
  // the person holds Arm and presses GO, as for any pyro cue. Made again: the same list, its cue
  // anew. One undo step.
  testCue(fixture: string, jack: number): { list: string; cue: string } | undefined {
    const a = this.app, f = this.nodes.find((x) => x.id === fixture);
    if (!f || !(jack >= 1 && jack <= 24)) return undefined;
    a.checkpoint();
    let l = a.show.cueLists.find((x) => x.name === TEST_LIST);
    if (l && a.engine.status(l.id).running) a.engine.stop(l.id);
    if (!l) { l = { id: newId('l'), name: TEST_LIST, cues: [], end: 'stop', play: false }; a.show.cueLists.push(l); l = a.show.cueLists[a.show.cueLists.length - 1]; }
    const cue: Cue = { id: newId('c'), name: `Fire J${jack} of ${f.name}`, values: {}, fade: 0, delay: TEST_DELAY, advance: { mode: 'manual' }, pyro: [{ fixture, jack }] };
    l.cues.splice(0, l.cues.length, cue);
    l.end = 'stop';
    a.currentList = l.id;
    a.cueSel = [cue.id];
    a.markDirty(0);
    return { list: l.id, cue: cue.id };
  }

  // ---- a shot's result: onto its run (a list's run made here when a GO press didn't come through
  // app.go: the phone's GO, a MIDI GO)
  private result(r: PyroResult) {
    let k = Object.keys(this.runs).find((x) => this.runs[x].shots.some((s) => s.key === r.key));
    if (!k && r.key.startsWith('cue:')) { const id = r.key.split(':')[1]; this.listGo(id); k = this.runs[`list:${id}`] ? `list:${id}` : undefined; }
    // (a moment added or brought back by Undo while the song plays: into the song's run, said like the rest)
    if (!k && r.key.startsWith('song:') && this.runs.song) {
      const id = r.key.slice(5), item = this.app.show.timeline?.items.find((i) => i.id === id);
      this.runs.song.shots.push({ key: r.key, fixture: r.fixture, jack: r.jack, label: item ? clockOf(item.at) : 'a moment since removed', ...(item ? { at: item.at } : {}), state: 'due' });
      k = 'song';
    }
    if (!k) return;
    applyResult(this.runs[k], r);
    this.runs = { ...this.runs };
    if (!r.ok && r.why === 'early') this.sayEarly(r);
    else if (!r.ok && r.why && ['late', 'stalled', 'again', 'other', 'oldlink', 'gap'].includes(r.why)) this.saySkip(r);
  }
  private saySkip(r: PyroResult) {
    if (this.saidEarly.has(r.key)) return;
    this.saidEarly.add(r.key);
    ui.warn(`J${r.jack} of ${this.name(r.fixture)} didn't fire: ${SKIP_SAID[r.why!]}.`, 12000, { label: 'Pyro report', run: () => (ui.modal = 'pyro') });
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
    // (both engines: its jacks may fire again in the next run; a command, so the thread hears it too)
    this.app.engine.pyroForget(k === 'song' ? 'song' : k);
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
  // After a run (R47-6, R47-7): "the jacks say fired" only when every node said so; a node that
  // wasn't asked is said as that; what didn't go off is counted (sent, went off) with the reasons
  private sayAfter(run: PyroRunRecord) {
    if (!run.shots.length) return;
    const a = afterSaid(run, (id) => this.name(id));
    (a.warn ? ui.warn : ui.toast).call(ui, a.text, 12000, { label: 'Pyro report', run: () => (ui.modal = 'pyro') });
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
        for (const r of Object.values(this.runs)) if (r.shots.some((s) => s.fixture === f.id)) { markCause(r, f.id, 'unseen'); if (!r.warnings?.includes(text)) r.warnings = [...(r.warnings ?? []), text]; }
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
    else if (!linkNewEnough(link.version, LINK_PYRO)) out.push(`${OLD_LINK}: this one is ${link.version || 'older'} and gets no pyro universe at all, nothing fires. Update it (Devices)`);
    if (this.other || (this.app.thread.pyroSends ? this.app.thread.pyroClaim.other : (link as { claimOther?: boolean } | undefined)?.claimOther)) out.push(`${OTHER_WINDOW}: nothing fires from this one until it stops`);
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
    // (a jack on two cues or moments: it fires once a run, the second is skipped)
    const ids = new Set(run.shots.map((s) => `${s.fixture}:${s.jack}`));
    for (const u of jackUses(a.show).values()) if (ids.has(`${u.fixture}:${u.jack}`)) out.push(`J${u.jack} of ${this.name(u.fixture)} is on ${u.where.length} cues or moments (${u.where.slice(0, 3).join('; ')}): it fires once a run, the others are skipped`);
    // the nodes themselves, freshly asked (RDM through Link)
    if (link?.state === 'ready') { try { await rig.pyroAll(); } catch { /* said below */ } }
    for (const f of nodes) {
      const h = this.health(f);
      if (!h) { markCause(run, f.id, 'noanswer'); out.push(link?.state === 'ready' ? `${f.name} wasn't found over RDM yet, so its state and jacks can't be checked: Ask the nodes in the Pyro panel (it scans the rig)` : `${f.name}: no RDM answer, so its state and jacks can't be checked`); continue; }
      if (h.state !== 'armed') { markCause(run, f.id, 'notarmed'); out.push(`${f.name} is ${h.state ? NODE_STATE_SAID[h.state] : 'in an unknown state'}, not ARMED: arm it in its own page`); }
      // (a jack that fired before, in an earlier run or by hand: the node refuses it again until it's
      // unplugged or the node restarts; disarming doesn't reset it. Kept with its shots, so the
      // report after the run says why it didn't go off, PF-1)
      // (only shots still to come: one this run fired while the node was being asked made it fired)
      const spent = run.shots.filter((s) => s.fixture === f.id && s.state === 'due' && h.jacks[s.jack - 1] === 'fired');
      for (const s of spent) s.before = 'fired';
      for (const j of [...new Set(spent.map((s) => s.jack))]) out.push(`J${j} of ${f.name} already fired: unplug and plug it in again, or restart the node (disarming doesn't reset it)`);
      const bad = run.shots.filter((s) => s.fixture === f.id && h.jacks[s.jack - 1] !== 'ok' && h.jacks[s.jack - 1] !== 'fired');
      for (const s of bad.slice(0, 6)) out.push(`J${s.jack} of ${f.name} (${s.label}): ${JACK_SAID[h.jacks[s.jack - 1] ?? 'unknown']}, not "match ok"`);
      if (bad.length > 6) out.push(`and ${bad.length - 6} more jacks of ${f.name} not "match ok"`);
    }
    const an = this.anomaliesNow(run);
    if (Object.keys(an).length) run.anomalies = Object.fromEntries(Object.entries(an).map(([k, v]) => [k, { from: v, to: v }]));
    if (out.length) { run.warnings = out; this.runs = { ...this.runs }; ui.warn(`Pyro: ${out[0]}${out.length > 1 ? ` (and ${out.length - 1} more)` : ''}`, 15000, { label: 'Pyro', run: () => (ui.modal = 'pyro') }); }
    return out;
  }
}
