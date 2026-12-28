// What the pyro did, kept with the show (Show.pyroRuns, 1.17.0): one record per run of a song or a
// cue list that has pyro. Each shot it has: still due, fired, or skipped and why; after the run, what
// the node's jack said (fired, or still "match ok": it didn't go off). Pure, so it's all tested.
import { jackOk, JACK_STATE, shotsSaid, type JackState, type PyroShot, type PyroSkip, SKIP_SAID } from './pyro';

export interface PyroRunShot {
  key: string;            // 'song:<item id>' or 'cue:<list id>:<cue id>' (the engine's key for it)
  fixture: string; jack: number;
  label: string;          // where it is, in words: "0:42.5" on the song, "Cue 3 Finale" in the list
  at?: number;            // the song's seconds (a song's shots)
  state: 'due' | 'fired' | 'skipped';
  why?: PyroSkip;
  firedAt?: string;       // when it went out (ISO)
  went?: 'yes' | 'no' | 'unknown';   // after the run: the jack said fired / didn't / nobody could ask
  after?: JackState;      // what the jack said then
  // what its jack said before the run, when that was "fired" (only that is kept): the node refuses a
  // jack that has fired ("already fired") until it's unplugged or the node restarts, so the shot
  // was sent and refused, and the jack saying fired afterwards says nothing about this run (PF-1)
  before?: 'fired';
  // what the app knew about its node during the run that keeps a shot from going off (1.22.0, R47-7):
  // 'notarmed' the node wasn't ARMED when the run started, 'unseen' it didn't see the safety (DMX off
  // on the node, a wrong universe or address), 'noanswer' it couldn't be asked over RDM at all
  cause?: PyroCause;
}
export type PyroCause = 'notarmed' | 'unseen' | 'noanswer';
export const CAUSES: readonly PyroCause[] = ['notarmed', 'unseen', 'noanswer'];
// a cause in plain words, with what to do
export const CAUSE_SAID: Record<PyroCause, string> = {
  notarmed: 'the node wasn\'t ARMED when the run started: arm it in its own page',
  unseen: 'the node never saw your safety: DMX off on the node? (dmx on in its console), or a wrong universe or address',
  noanswer: 'the node wasn\'t found over RDM: Ask the nodes in the Pyro panel (it scans the rig)',
};
// a node's cause onto the run's shots on it (the first one known stays: not armed says more than unseen)
export function markCause(run: PyroRunRecord, fixture: string, cause: PyroCause) {
  let n = 0;
  for (const s of run.shots) if (s.fixture === fixture && !s.cause) { s.cause = cause; n++; }
  return n;
}
// anomalies: each node's count (PYRO_STATUS byte 31) at the start and after the run, by fixture id
export interface PyroRunRecord { id: string; kind: 'song' | 'list'; source: string; name: string; started: string; ended?: string; shots: PyroRunShot[]; warnings?: string[]; checked?: true; anomalies?: Record<string, { from: number; to: number }> }
export const RUNS_MAX = 20;

export function newRun(kind: PyroRunRecord['kind'], source: string, name: string, shots: (PyroShot & { key: string; label: string; at?: number })[], warnings: string[], now = new Date()): PyroRunRecord {
  return { id: `pr${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`, kind, source, name, started: now.toISOString(),
    shots: shots.map((s) => ({ key: s.key, fixture: s.fixture, jack: s.jack, label: s.label, ...(s.at !== undefined ? { at: s.at } : {}), state: 'due' })), ...(warnings.length ? { warnings } : {}) };
}
// what the engine said about a shot (fired, or skipped and why): onto the first one still due with that
// key and jack; a shot fired again (a list that loops round) is added
export function applyResult(run: PyroRunRecord, r: { key: string; fixture: string; jack: number; ok: boolean; why?: PyroSkip }, now = new Date()): boolean {
  if (!run.shots.some((s) => s.key === r.key)) return false;
  let s = run.shots.find((x) => x.key === r.key && x.fixture === r.fixture && x.jack === r.jack && x.state === 'due');
  if (!s) { const like = run.shots.find((x) => x.key === r.key); s = { key: r.key, fixture: r.fixture, jack: r.jack, label: like?.label ?? '', ...(like?.at !== undefined ? { at: like.at } : {}), state: 'due' }; run.shots.push(s); }
  if (r.ok) { s.state = 'fired'; s.firedAt = now.toISOString(); delete s.why; } else { s.state = 'skipped'; s.why = r.why ?? 'stopped'; }
  return true;
}
// these keys' shots that are still due count as skipped (before a jump or resume point)
export function markSkipped(run: PyroRunRecord, keys: ReadonlySet<string>, why: PyroSkip) {
  let n = 0;
  for (const s of run.shots) if (s.state === 'due' && keys.has(s.key)) { s.state = 'skipped'; s.why = why; n++; }
  return n;
}
// the run is over: what's still due didn't come
export function finishRun(run: PyroRunRecord, why: PyroSkip, now = new Date()) {
  for (const s of run.shots) if (s.state === 'due') { s.state = 'skipped'; s.why = why; }
  run.ended ??= now.toISOString();
}
// After the run: each fired shot against its jack as the node says it now. "fired": it went; anything
// else the node knows ("match ok", open, short, no plug): it didn't; not known: unknown. A jack that
// said fired before the run already: the node refused it, it didn't go off (whatever it says now).
export function checkRun(run: PyroRunRecord, jackOf: (fixture: string, jack: number) => JackState | undefined) {
  for (const s of run.shots) {
    if (s.state !== 'fired') continue;
    const j = jackOf(s.fixture, s.jack);
    s.after = j;
    s.went = s.before === 'fired' ? 'no' : j === undefined || j === 'unknown' ? 'unknown' : j === 'fired' ? 'yes' : 'no';
    if (j === undefined) delete s.after;
  }
  run.checked = true;
}
// the shots that didn't go off: fired but the jack didn't say so, or never fired at all
export const notOff = (run: PyroRunRecord) => run.shots.filter((s) => s.state === 'skipped' || s.went === 'no');
// ... of them, the ones sent to a jack that had fired before the run (the node refused them)
export const refusedFired = (run: PyroRunRecord) => run.shots.filter((s) => s.state === 'fired' && s.before === 'fired');
export const ALREADY_FIRED_SAID = 'the node refuses a jack that has fired until it\'s unplugged and plugged in again, or the node restarts (disarming doesn\'t reset it)';
// A shot in words, with the reason when it didn't go off (R47-6, R47-7): "the jack says fired" only
// when the node said so; a node that wasn't asked is said as that, never as fired
export function shotWhy(s: PyroRunShot): string {
  if (s.state === 'due') return 'still to come';
  if (s.state === 'skipped') return SKIP_SAID[s.why ?? 'stopped'];
  if (s.before === 'fired') return `sent, but its jack had already fired before the run: ${ALREADY_FIRED_SAID}`;
  if (s.went === 'yes') return 'fired, the jack says fired';
  if (s.went === 'no') {
    const jack = s.after === 'ok' ? 'match ok' : s.after ?? 'not fired';
    return s.cause && s.cause !== 'noanswer' ? `sent, but it didn't go off (the jack says ${jack}): ${CAUSE_SAID[s.cause]}` : `sent, but the jack says ${jack}: it didn't go off`;
  }
  if (s.went === 'unknown') return s.cause ? `sent, the node wasn't asked afterwards, so whether it went off isn't known: ${CAUSE_SAID[s.cause]}` : 'sent, the node wasn\'t asked afterwards, so whether it went off isn\'t known';
  return 'sent';
}
// why a shot didn't go off, short (for the toast after the run): its skip reason, the node's cause,
// or the jack still saying "match ok"
export function shotWhyShort(s: PyroRunShot): string {
  if (s.state === 'skipped') return SKIP_SAID[s.why ?? 'stopped'];
  if (s.before === 'fired') return 'its jack had already fired before the run (unplug and plug in again, or restart the node)';
  if (s.cause && s.cause !== 'noanswer') return CAUSE_SAID[s.cause];
  return `the jack still says ${s.after === 'ok' ? 'match ok' : s.after ?? 'not fired'}`;
}
// the run in numbers: shots sent (a frame with them went to Link), went off (the jack says fired),
// not known (the node couldn't be asked)
export function runCount(run: PyroRunRecord) {
  const sent = run.shots.filter((s) => s.state === 'fired');
  return { all: run.shots.length, sent: sent.length, off: sent.filter((s) => s.went === 'yes').length, unknown: sent.filter((s) => s.went === 'unknown' || s.went === undefined).length };
}
// The words after a run (the toast; `warn` when something didn't go off or isn't known). Pure, tested.
export function afterSaid(run: PyroRunRecord, name: (id: string) => string): { text: string; warn: boolean } {
  const bad = notOff(run), c = runCount(run), n = c.all, one = n === 1 ? run.shots[0] : undefined;
  const head = `Pyro, ${run.name}: `;
  if (!bad.length && !c.unknown) return { text: one ? `${head}${shotsSaid([one], name)} fired, the jack says fired.` : `${head}all ${n} shots fired, the jacks say fired.`, warn: false };
  if (!bad.length) {
    const asked = c.sent - c.unknown;
    return { warn: true, text: `${head}${one ? `${shotsSaid([one], name)} was sent` : `${c.sent} sent${asked ? `, ${c.off} of them the jacks say fired` : ''}`}. The node${new Set(run.shots.filter((s) => s.went !== 'yes').map((s) => s.fixture)).size > 1 ? 's weren\'t' : ' wasn\'t'} asked afterwards, so whether ${one || c.unknown === 1 ? 'it' : 'they'} went off isn't known${run.shots.some((s) => s.cause === 'noanswer') ? ' (not found over RDM: Ask the nodes in the Pyro panel scans the rig)' : ''}.` };
  }
  // (a shot sent to a jack that had fired before the run: refused by the node, said why, PF-1)
  const refused = refusedFired(run);
  const why = refused.length ? ` ${shotsSaid(refused, name)} had already fired before the run: the node refused ${refused.length > 1 ? 'them' : 'it'}. Unplug and plug in again, or restart the node.` : '';
  // (the others' reasons, each once: not armed, never saw the safety, too late, Link too old...)
  const reasons = [...new Set(bad.filter((s) => s.before !== 'fired').map(shotWhyShort))];
  const because = reasons.length ? ` Why: ${reasons.slice(0, 3).join('; ')}${reasons.length > 3 ? '; and more (the Pyro panel has each)' : ''}.` : '';
  const count = one ? (c.sent ? `${shotsSaid([one], name)} was sent but didn't go off.` : `${shotsSaid([one], name)} didn't fire.`) : `${bad.length} of ${n} shots didn't go off (${c.sent} sent, ${c.off} went off).`;
  return { warn: true, text: `${head}${count}${why}${because}` };
}

// at most RUNS_MAX, the newest last
export const keepRuns = (runs: PyroRunRecord[]) => runs.slice(-RUNS_MAX);

// ---- as a show file has them (mend): the records that make sense, the rest left out
const SKIPS = Object.keys(SKIP_SAID);
export function cleanRuns(v: unknown): PyroRunRecord[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: PyroRunRecord[] = [];
  for (const r of v) {
    if (!r || typeof r !== 'object') continue;
    const x = r as PyroRunRecord;
    if (typeof x.id !== 'string' || (x.kind !== 'song' && x.kind !== 'list') || typeof x.source !== 'string' || typeof x.name !== 'string' || typeof x.started !== 'string' || !Array.isArray(x.shots)) continue;
    const shots = x.shots.filter((s) => s && typeof s === 'object' && typeof s.key === 'string' && typeof s.fixture === 'string' && jackOk(s.jack) && typeof s.label === 'string' && ['due', 'fired', 'skipped'].includes(s.state));
    for (const s of shots) {
      if (s.why !== undefined && !SKIPS.includes(s.why)) delete s.why;
      if (s.went !== undefined && !['yes', 'no', 'unknown'].includes(s.went)) delete s.went;
      if (s.after !== undefined && !(JACK_STATE as readonly string[]).includes(s.after)) delete s.after;
      if (s.before !== undefined && s.before !== 'fired') delete s.before;
      if (s.cause !== undefined && !CAUSES.includes(s.cause)) delete s.cause;
      if (s.at !== undefined && !Number.isFinite(s.at)) delete s.at;
    }
    const rec: PyroRunRecord = { id: x.id, kind: x.kind, source: x.source, name: x.name.slice(0, 200), started: x.started, shots };
    if (typeof x.ended === 'string') rec.ended = x.ended;
    if (Array.isArray(x.warnings)) { const w = x.warnings.filter((s) => typeof s === 'string').map((s) => s.slice(0, 300)); if (w.length) rec.warnings = w; }
    if (x.checked === true) rec.checked = true;
    if (x.anomalies && typeof x.anomalies === 'object') {
      const a = Object.fromEntries(Object.entries(x.anomalies).filter(([, v]) => v && Number.isInteger(v.from) && Number.isInteger(v.to) && v.from >= 0 && v.to >= 0 && v.from <= 255 && v.to <= 255).map(([k, v]) => [k, { from: v.from, to: v.to }]));
      if (Object.keys(a).length) rec.anomalies = a;
    }
    out.push(rec);
  }
  return out.length ? keepRuns(out) : undefined;
}
