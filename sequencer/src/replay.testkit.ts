// The rig of the determinism tests (R58-F1, round 60): the app with the real output thread in the same
// realm (a Worker stand-in that hands every message over as it goes, fake timers for both), a replay
// with the page's frames as far apart as a test says, and the thread's tap (every frame it worked out,
// with the song time it was for) to compare two replays by. replay-pure.app.test.ts (a take) and
// song-pure.app.test.ts (a programmed song, a song on a clock from outside, a cue list) use it.
import { vi } from 'vitest';
import { freshApp, type App } from './app.harness';
import type { TapFrame } from './output/thread';

// the app with the real output thread in the same realm: every message between them as it goes
export async function rig() {
  vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout', 'clearTimeout'] });
  const g = globalThis as any;
  vi.resetModules();
  let worker: any = null;
  g.self = globalThis; g.postMessage = (m: unknown) => worker?.onmessage?.({ data: m });
  await import('./output/thread');
  const threadIn = g.onmessage; g.onmessage = null;
  class FakeWorker {
    onmessage: any; onerror: any;
    constructor(url: unknown) { if (String(url).includes('thread')) worker = this; else this.inert = true; }
    inert = false;
    postMessage(m: any) { if (!this.inert) threadIn({ data: m }); }
    terminate() {}
  }
  const h = await freshApp({ worker: FakeWorker });
  const app = h.app;
  // the thread's frames on a box of its own
  worker.postMessage({ t: 'port', key: 'tapbox', port: { postMessage() {}, close() {} }, outputs: [] });
  return { ...h, app, worker };
}

export const step = (app: App, ms: number) => { vi.advanceTimersByTime(ms); app.tick(); };
export async function dark(app: App) {
  app.releaseAll(); app.setBlackout(false); app.grandMaster = 1; app.groupMasters = {}; app.fxSpeed = 1;
  app.skipClock(5); step(app, 25); step(app, 25);
}
export function takeTap(worker: any): Promise<TapFrame[]> {
  return new Promise((r) => { const was = worker.onmessage; worker.onmessage = (e: any) => { if (e.data.t === 'tap') { worker.onmessage = was; r(e.data.frames); } else was?.(e); }; worker.postMessage({ t: 'tapTake' }); });
}

// A show played from the top up to `to` s. `gap(n, t)`: the page's next frame that many ms on (or
// none until t is that far: a freeze); `probes`: times the page has a frame at exactly, its own output
// read there; `late(n)`: ms the output thread's n-th frame comes late. `start`: how it starts (the
// song from its top by default); `before(app, t)`: called before each of the page's frames (a clock
// from outside saying where it is, by its own moments: `at(t)` the fake clock's ms at time t). `key`:
// what a frame is compared by, the song time the thread worked it out for (default) or the time since
// the start (`clock`: a cue list, no song). What the thread worked out (the tap, `song` the key) and
// what the page had at the probes.
export type Opts = {
  gap: (n: number, t: number) => number | { until: number }; probes?: number[]; late?: (n: number) => number; to?: number; shift?: number;
  start?: (app: App) => unknown; before?: (app: App, t: number, at: (t: number) => number) => void; key?: 'song' | 'clock'; unis?: number[]; n?: number;
  setup?: (app: App) => unknown;
  // song times the output thread works out a frame at exactly, besides its grid (R60-2b, thread.ts probeFrames)
  tapProbes?: number[];
  // things that come between the page's frames at their own moments (a clock's ticks: a page whose
  // frames are late, a tab in the background, still gets its events): `events` the times, in order
  events?: number[]; onEvent?: (app: App, k: number, t: number) => void;
};
export const T0 = 60_000;
export async function replay(show: unknown, o: Opts) {
  const to = o.to ?? 118, probes = [...(o.probes ?? [])].sort((x, y) => x - y);
  const h = await rig();
  const { app, worker } = h;
  await app.startShow(JSON.parse(JSON.stringify(show)));
  await dark(app);
  await o.setup?.(app);
  // (the start on the thread's 25 ms grid, the same moment every run)
  vi.advanceTimersByTime(T0 - performance.now()); app.tick();
  worker.postMessage({ t: 'tap', on: true, n: o.n ?? 32, unis: o.unis ?? [0], ...(o.tapProbes ? { probes: o.tapProbes } : {}) });
  // (a busy output thread: its frames late, its loop's timer the one named so)
  const g = globalThis as any, st = g.setTimeout;
  let k = 0;
  if (o.late) g.setTimeout = (fn: (...a: unknown[]) => void, ms?: number, ...a: unknown[]) => st(fn, fn?.name === 'loop' ? (ms ?? 0) + o.late!(k++) : ms, ...a);
  try {
    const e0 = app.engine.now();
    if (o.start) { await o.start(app); for (let i = 0; i < 8; i++) await Promise.resolve(); } else { app.timeline.reset(); await app.timeline.play(true); }
    const at = (t: number) => T0 + t * 1000;
    const tNow = () => (performance.now() - T0) / 1000;
    const page = new Map<number, number[]>();
    let p = 0, ev = 0;
    for (let n = 0; tNow() < to; n++) {
      const gp = o.gap(n, tNow());
      let next = typeof gp === 'number' ? tNow() + gp / 1000 : gp.until;
      // (a probe before that: a frame exactly there)
      while (p < probes.length && probes[p] <= tNow() + 1e-9) p++;
      const probe = p < probes.length && probes[p] <= next + 1e-9;
      if (probe) next = probes[p];
      while (o.events && ev < o.events.length && o.events[ev] <= next + 1e-9) {
        vi.advanceTimersByTime(Math.max(0, Math.round(at(o.events[ev]) - performance.now())));
        o.onEvent?.(app, ev, o.events[ev]); ev++;
        // (what it started that waits for a promise, a play, gets on before the next one: a page
        // that hears events runs its promises between them)
        for (let i = 0; i < 4; i++) await Promise.resolve();
      }
      vi.advanceTimersByTime(Math.max(0, Math.round(at(next) - performance.now())));
      o.before?.(app, tNow(), at);
      // (a probe's frame worked out and shown, whatever the load governor says: perf/load.svelte.ts)
      if (probe) app.uiN = 1e9;
      app.tick();
      if (probe) { if (!app.engine.flashGate.held) page.set(probes[p], [...(app.frames.get(0) ?? []).slice(0, 32)]); p++; }
    }
    const got = await takeTap(worker);
    app.timeline.pause();
    const keyOf = (f: TapFrame) => (o.key === 'clock' ? f.at - e0 : f.song);
    return { tap: got.map((f) => ({ ...f, song: keyOf(f) })).filter((f) => f.song !== null).map((f) => ({ ...f, song: f.song! + (o.shift ?? 0) })), page, app, worker };
  } finally { g.setTimeout = st; }
}

export function rnd(seed: number) { let x = seed; return () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; }; }
// The thread's frames of two replays at the same song times (to the ms): how many, how many the
// same, and where they differ (runs of frames, the most a channel is off, which: universe.channel)
export function compare(a: { tap: TapFrame[] }, b: { tap: TapFrame[] }) {
  const key = (t: number) => Math.round(t * 1000);
  const am = new Map(a.tap.map((f) => [key(f.song!), f]));
  let same = 0, n = 0;
  const runs: { from: number; to: number; max: number; ch: string }[] = [];
  for (const f of b.tap) {
    const g = am.get(key(f.song!));
    if (!g) continue;
    n++;
    if (g.hash === f.hash) { same++; continue; }
    let d = 0, ch = '';
    for (const [u, xs] of Object.entries(f.ch)) xs.forEach((v, c) => { const x = Math.abs(v - (g.ch[+u]?.[c] ?? 0)); if (x > d) { d = x; ch = `${u}.${c + 1}`; } });
    const last = runs.at(-1);
    if (last && f.song! - last.to < 0.03) { last.to = f.song!; if (d > last.max) { last.max = d; last.ch = ch; } } else runs.push({ from: f.song!, to: f.song!, max: d, ch });
  }
  return { n, same, runs: runs.map((x) => `${x.from.toFixed(3)}..${x.to.toFixed(3)} off by ${x.max} (${x.ch || 'past the channels kept'})`) };
}

// The thread's frames of B against A's where they don't fall at the same times: each of B's frames
// between A's two around it (at most `gap` s apart), channel by channel, within `tol` (A the same on
// both sides: B exactly that). Where B is off, and how many were held against A.
// (a frame where the strobe limit's backstop held a light back, on either side, isn't held against the
// other: the backstop remembers what went out, so there a frame depends on the frames before it, by
// design; counted in `gated`)
export function between(a: { tap: TapFrame[] }, b: { tap: TapFrame[] }, gap = 0.03, tol = 1) {
  const A = [...a.tap].sort((x, y) => x.song! - y.song!);
  let n = 0, j = 0, gated = 0;
  const off: string[] = [];
  for (const f of b.tap) {
    const t = f.song!;
    while (j + 1 < A.length && A[j + 1].song! <= t) j++;
    const lo = A[j], hi = A[j + 1];
    if (!lo || !hi || lo.song! > t || hi.song! - lo.song! > gap) continue;
    if (f.gate || lo.gate || hi.gate) { gated++; continue; }
    n++;
    const x = f.ch[0], p = lo.ch[0], q = hi.ch[0];
    const bad = x.findIndex((v, c) => v < Math.min(p[c], q[c]) - (p[c] === q[c] ? 0 : tol) || v > Math.max(p[c], q[c]) + (p[c] === q[c] ? 0 : tol));
    if (bad >= 0 && off.length < 20) off.push(`${t.toFixed(3)} ch ${bad + 1}: ${x[bad]} not within ${p[bad]}..${q[bad]}`);
  }
  return { n, off, gated };
}
