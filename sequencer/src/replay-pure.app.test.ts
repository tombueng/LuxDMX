// @vitest-environment happy-dom
// A take's replay is a function of the song's time (R58-F1, the owner's rule: the whole state is
// deterministic at every moment). The busk of record-set.spec recorded once, then replayed from the top
// with the page's frames 25 ms apart, 20 to 700 ms apart and with a 2 s freeze, and with the output
// thread's own frames late: the real output thread runs in the same realm (every message between page
// and thread as it goes) and its tap says every frame it worked out with the song time it was for.
// Equal song times may never differ (the wire exactly; the page's own frames within a count where a
// fade is under way). The strobe limit's backstop (engine/flashLimit.ts) remembers what went out, so
// a frame it held a light back in is only counted. Red before the fix: 95 frames of 4703 off, in 15
// stretches (a flash, the grand master and a group master late by the page's frame, a cue's first
// frames, the strobe's start and end), and the page's own frames off at most probes.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp, type App } from './app.harness';
import type { TapFrame } from './output/thread';

afterEach(() => { vi.useRealTimers(); });

const BUSK: [number, string][] = [
  [0.5, 'go'], [8, 'flash-down'], [9.2, 'flash-up'], [12, 'gm-half'], [14.5, 'gm-full'], [20, 'look3'],
  [30, 'fx'], [38, 'fxspeed'], [45, 'fx'], [50, 'bo'], [52, 'bo'], [58, 'fx'], [66, 'stopfx'],
  [72, 'strobe-down'], [73, 'strobe-up'], [80, 'go'], [90, 'release'], [95, 'go'], [104, 'group-half'], [112, 'look1'],
];
function doStep(a: App, what: string) {
  const l = a.show.cueLists[0], g = a.show.groups[0], e = a.show.effects[0];
  const now = performance.now();
  const fl = { id: 'wg', type: 'group', group: g.id, level: 1 }, st = { id: 'ws', type: 'special', do: 'strobe' };
  switch (what) {
    case 'go': a.go(l.id); break;
    case 'look1': a.jump(l.id, 0); break;
    case 'look3': a.jump(l.id, 2); break;
    case 'flash-down': a.fireWidget(fl, true, false, now); break;
    case 'flash-up': a.fireWidget(fl, false, false, now); break;
    case 'strobe-down': a.fireWidget(st, true, false, now); break;
    case 'strobe-up': a.fireWidget(st, false, false, now); break;
    case 'gm-half': a.grandMaster = 0.5; break;
    case 'gm-full': a.grandMaster = 1; break;
    case 'group-half': a.groupMasters = { [g.id]: 0.5 }; break;
    case 'fx': a.toggleEffect(e.id); break;
    case 'fxspeed': a.fxSpeed = 2; break;
    case 'stopfx': a.stopAllEffects(); break;
    case 'bo': a.setBlackout(!a.blackout); break;
    case 'release': a.releaseAll(); break;
  }
}

// the app with the real output thread in the same realm: every message between them as it goes
async function rig() {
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

async function buskShow(app: App) {
  const { Builder } = await import('./content/templates');
  const b = new Builder('Busk');
  const ids = b.add('gen-drgb', 8, 'PAR', 0.5);
  const gr = b.group('PARs', ids);
  b.effect('Chase', 'chase', gr, { speed: 6 });
  const l = b.list('Looks');
  const colours = [{ r: 1, g: 0, b: 0 }, { r: 0, g: 0, b: 1 }, { r: 0, g: 1, b: 0 }, { r: 1, g: 1, b: 1 }];
  for (let k = 0; k < 4; k++) b.cue(l, `Look ${k + 1}`, [[ids, { intensity: 0.4 + (k % 4) * 0.2, color: colours[k % 4] }]], { fade: 1 });
  const s = b.done();
  s.timeline = { duration: 0, items: [] };
  await app.startShow(s);
}
const step = (app: App, ms: number) => { vi.advanceTimersByTime(ms); app.tick(); };
async function dark(app: App) {
  app.releaseAll(); app.setBlackout(false); app.grandMaster = 1; app.groupMasters = {}; app.fxSpeed = 1;
  app.skipClock(5); step(app, 25); step(app, 25);
}

// record the busk once (frames 25 ms apart), the take as the show has it
async function recordTake() {
  const h = await rig();
  const { app } = h;
  await buskShow(app);
  await dark(app);
  app.recordSet();
  let k = 0;
  for (let n = 0; n < 20000; n++) {
    step(app, 25);
    const t = app.timeline.position;
    while (k < BUSK.length && BUSK[k][0] <= t) doStep(app, BUSK[k++][1]);
    if (t > 121) break;
  }
  app.stopRecording();
  return JSON.parse(JSON.stringify(app.show));
}

// The take played from the top up to `to` s of song time. `gap(n, song)`: the page's next frame
// that many ms on (null: none at all until the song is that far, a freeze); `probes`: song times the
// page has a frame at exactly, its own output read there; `late(n)`: ms the output thread's n-th
// frame comes late (a busy thread), none by default. What the thread worked out (the tap) and what
// the page had at the probes.
type Opts = { gap: (n: number, song: number) => number | { until: number }; probes?: number[]; late?: (n: number) => number; to?: number; shift?: number };
async function replay(show: unknown, o: Opts) {
  const to = o.to ?? 118, probes = [...(o.probes ?? [])].sort((x, y) => x - y);
  const h = await rig();
  const { app, worker } = h;
  await app.startShow(JSON.parse(JSON.stringify(show)));
  await dark(app);
  // (the song's start on the thread's 25 ms grid, the same moment every run)
  const T0 = 60_000; vi.advanceTimersByTime(T0 - performance.now()); app.tick();
  worker.postMessage({ t: 'tap', on: true, n: 32, unis: [0] });
  // (a busy output thread: its frames late, its loop's timer the one named so)
  const g = globalThis as any, st = g.setTimeout;
  let k = 0;
  if (o.late) g.setTimeout = (fn: (...a: unknown[]) => void, ms?: number, ...a: unknown[]) => st(fn, fn?.name === 'loop' ? (ms ?? 0) + o.late!(k++) : ms, ...a);
  try {
    app.timeline.reset(); await app.timeline.play(true);
    const songAt = () => (performance.now() - T0) / 1000;
    const page = new Map<number, number[]>();
    let p = 0;
    for (let n = 0; songAt() < to; n++) {
      const gp = o.gap(n, songAt());
      let next = typeof gp === 'number' ? songAt() + gp / 1000 : gp.until;
      // (a probe before that: a frame exactly there)
      while (p < probes.length && probes[p] <= songAt() + 1e-9) p++;
      const probe = p < probes.length && probes[p] <= next + 1e-9;
      if (probe) next = probes[p];
      vi.advanceTimersByTime(Math.max(0, Math.round((T0 + next * 1000) - performance.now())));
      // (a probe's frame worked out and shown, whatever the load governor says: perf/load.svelte.ts)
      if (probe) app.uiN = 1e9;
      app.tick();
      if (probe) { if (!app.engine.flashGate.held) page.set(probes[p], [...(app.frames.get(0) ?? []).slice(0, 32)]); p++; }
    }
    const got: TapFrame[] = [];
    const take = new Promise<void>((r) => { const was = worker.onmessage; worker.onmessage = (e: any) => { if (e.data.t === 'tap') { got.push(...e.data.frames); worker.onmessage = was; r(); } else was?.(e); }; });
    worker.postMessage({ t: 'tapTake' }); await take;
    app.timeline.pause();
    return { tap: got.filter((f) => f.song !== null).map((f) => ({ ...f, song: f.song! + (o.shift ?? 0) })), page };
  } finally { g.setTimeout = st; }
}

function rnd(seed: number) { let x = seed; return () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; }; }
// The thread's frames of two replays at the same song times (to the ms): how many, how many the
// same, and where they differ (runs of frames, the most a channel is off)
function compare(a: { tap: TapFrame[] }, b: { tap: TapFrame[] }) {
  const key = (t: number) => Math.round(t * 1000);
  const am = new Map(a.tap.map((f) => [key(f.song!), f]));
  let same = 0, n = 0;
  const runs: { from: number; to: number; max: number }[] = [];
  for (const f of b.tap) {
    const g = am.get(key(f.song!));
    if (!g) continue;
    n++;
    if (g.hash === f.hash) { same++; continue; }
    const d = Math.max(...f.ch[0].map((v, c) => Math.abs(v - g.ch[0][c])));
    const last = runs.at(-1);
    if (last && f.song! - last.to < 0.03) { last.to = f.song!; last.max = Math.max(last.max, d); } else runs.push({ from: f.song!, to: f.song!, max: d });
  }
  return { n, same, runs: runs.map((x) => `${x.from.toFixed(3)}..${x.to.toFixed(3)} off by ${x.max}`) };
}

// The thread's frames of B against A's where they don't fall at the same times: each of B's frames
// between A's two around it (at most `gap` s apart), channel by channel, within `tol` (A the same on
// both sides: B exactly that). Where B is off, and how many were held against A.
// (a frame where the strobe limit's backstop held a light back, on either side, isn't held against the
// other: the backstop remembers what went out, so there a frame depends on the frames before it, by
// design; counted in `gated`)
function between(a: { tap: TapFrame[] }, b: { tap: TapFrame[] }, gap = 0.03, tol = 1) {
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

let take: unknown;
const theTake = async () => (take ??= await recordTake());
const r = rnd(7);
const RANDOM = () => 20 + Math.floor(r() * 680);
// (25 ms frames with a 2 s freeze at 60 s: nothing from the page from 60 to 62 s)
const FREEZE = (_n: number, t: number) => (t >= 60 && t < 60.02 ? { until: 62 } : 25);

describe('R58-F1 a take\'s replay is a function of the song\'s time', () => {
  it('the busk\'s take holds what the e2e plays: cues, a flash, faders, FX speed, blackouts, the strobe, Release all', async () => {
    const items = ((await theTake()) as any).timeline.items as { do: { do: string } }[];
    for (const kind of ['goto', 'flash', 'fader', 'effect', 'blackout', 'off']) expect(items.map((i) => i.do.do), kind).toContain(kind);
  }, 120_000);
  it('the wire: the same frame at the same song time whenever the page\'s frames fall (25 ms, 20 to 700 ms, a 2 s freeze)', async () => {
    const show = await theTake();
    const a = await replay(show, { gap: () => 25 });
    for (const gap of [RANDOM, FREEZE]) {
      const b = await replay(show, { gap });
      const c = compare(a, b);
      expect(c.n).toBeGreaterThan(4500);
      expect(c.runs, `${c.same} of ${c.n} the same`).toEqual([]);
    }
  }, 300_000);
  it('the wire: the same frame at the same song time whenever the output thread\'s own frames fall (late by 25 to 300 ms, a 2 s stall)', async () => {
    const show = await theTake();
    const a = await replay(show, { gap: () => 25 });
    // (its frames at other moments than A's: each held against A's two around it)
    const q = rnd(11);
    const b = await replay(show, { gap: RANDOM, late: () => Math.floor(q() * 300) });
    const c1 = between(a, b);
    expect(c1.n).toBeGreaterThan(300);
    expect(c1.gated).toBeLessThan(c1.n / 20);
    expect(c1.off).toEqual([]);
    let n = 0;
    const s = await replay(show, { gap: () => 25, late: () => (n++ === 2400 ? 2000 : 0) });
    const c2 = between(a, s);
    expect(c2.n).toBeGreaterThan(4000);
    expect(c2.off).toEqual([]);
  }, 300_000);
  it('the page\'s own frames at probe times: the same (fades within a count) whatever frames came before', async () => {
    const show = await theTake();
    const items = (show as any).timeline.items as { at: number }[];
    const probes = [...new Set([...Array.from({ length: 116 }, (_, k) => k + 0.513), ...items.flatMap((i) => [i.at + 0.011, i.at + 0.137, i.at + 0.611])])].filter((t) => t > 0.2 && t < 117.5).map((t) => Math.round(t * 1000) / 1000);
    const a = await replay(show, { gap: () => 25, probes });
    for (const gap of [RANDOM, FREEZE]) {
      const b = await replay(show, { gap, probes });
      const off: string[] = [];
      let n = 0;
      for (const [t, f] of b.page) {
        const g = a.page.get(t);
        if (!g || !f.length) continue;
        n++;
        const d = Math.max(...f.map((v, c) => Math.abs(v - g[c])));
        if (d > 1) off.push(`${t}: off by ${d} (${g.slice(0, 8)} / ${f.slice(0, 8)})`);
      }
      expect(n).toBeGreaterThan(gap === FREEZE ? 150 : 160);
      expect(off).toEqual([]);
    }
  }, 300_000);
  // (the e2e's demo beat and fog at 0:00 caught it: a burst is a timed hold now, and with nothing
  // else live a fresh page thought nothing played yet and kept quiet, so the burst never went out)
  it('a burst on its own, nothing else live, goes out on the thread and ends there at its moment', async () => {
    const { app, worker } = await rig();
    await buskShow(app);
    await dark(app);
    worker.postMessage({ t: 'tap', on: true, n: 32, unis: [0] });
    const takeTap = () => new Promise<TapFrame[]>((r) => { const was = worker.onmessage; worker.onmessage = (e: any) => { if (e.data.t === 'tap') { worker.onmessage = was; r(e.data.frames); } else was?.(e); }; worker.postMessage({ t: 'tapTake' }); });
    (app as any).quiet = true;              // (as on a fresh start: nothing has played yet)
    step(app, 25);
    const before = (await takeTap()).at(-1)!.ch[0];
    app.doTimeline({ do: 'burst', attr: 'blinder', seconds: 1 } as any, false);
    for (let i = 0; i < 20; i++) step(app, 25);
    const on = await takeTap();
    expect(on.at(-1)!.sent).toBe(true);      // (to the boxes, not only worked out)
    expect(on.at(-1)!.ch[0]).not.toEqual(before);
    expect(on.at(-1)!.ch[0].filter((v) => v === 255).length).toBeGreaterThan(before.filter((v) => v === 255).length);
    for (let i = 0; i < 60; i++) step(app, 25);
    const off = await takeTap();
    expect(off.at(-1)!.ch[0]).toEqual(before);
  }, 60_000);
  it('and the measure sees a difference: the same replay a second late is off', async () => {
    const show = await theTake();
    const a = await replay(show, { gap: () => 25 });
    const b = await replay(show, { gap: () => 25, shift: 1 });
    const c = compare(a, b);
    expect(c.runs.length).toBeGreaterThan(5);
  }, 300_000);
});
