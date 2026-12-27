// What the pyro did, kept with the show (Show.pyroRuns, 1.17.0): one record per run of a song or a
// cue list that has pyro. Each shot it has: still due, fired, or skipped and why; after the run, what
// the node's jack said (fired, or still "match ok": it didn't go off). Pure, so it's all tested.
import { jackOk, JACK_STATE, type JackState, type PyroShot, type PyroSkip, SKIP_SAID } from './pyro';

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
export function shotWhy(s: PyroRunShot): string {
  if (s.state === 'due') return 'still to come';
  if (s.state === 'skipped') return SKIP_SAID[s.why ?? 'stopped'];
  if (s.before === 'fired') return `sent, but its jack had already fired before the run: ${ALREADY_FIRED_SAID}`;
  return s.went === 'yes' ? 'fired, the jack says fired' : s.went === 'no' ? `sent, but the jack says ${s.after === 'ok' ? 'match ok: it didn\'t go off' : s.after ?? 'not fired'}` : s.went === 'unknown' ? 'sent (the node couldn\'t be asked afterwards)' : 'sent';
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
