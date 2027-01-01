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
import type { App } from './app.harness';
import type { TapFrame } from './output/thread';
import { between, compare, dark, replay, rig, rnd, step } from './replay.testkit';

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
  // R60-2b: B's frames fall at other song times than A's (its thread late), so the e2e held each
  // against A's two round it, and a state shorter than a frame (a blink's dark half starting a few ms
  // before the strobe flash lets go) was in one and not the other. The thread can work out a frame at
  // exactly the song times asked for (probe frames): A's at B's times are B's frames, bit for bit.
  it('a probe frame at another replay\'s song time is that replay\'s frame (the strobe\'s end too)', async () => {
    const show = await theTake();
    const q = rnd(13);
    const b = await replay(show, { gap: RANDOM, late: () => Math.floor(q() * 40) });
    const times = b.tap.map((f) => f.song!).filter((t, i) => (t > 71.5 && t < 74.5) || i % 10 === 0);
    const a = await replay(show, { gap: () => 25, tapProbes: times });
    const probes = a.tap.filter((f) => f.probe);
    expect(probes.length).toBeGreaterThan(times.length * 0.9);
    const at = new Map(probes.map((f) => [Math.round(f.song! * 1e4), f]));
    let n = 0, gated = 0;
    const off: string[] = [];
    for (const f of b.tap) {
      const g = at.get(Math.round(f.song! * 1e4));
      if (!g) continue;
      if (f.gate || g.gate) { gated++; continue; }
      n++;
      if (g.hash !== f.hash) off.push(`${f.song!.toFixed(4)}: ${f.ch[0].slice(0, 8).join(',')} / ${g.ch[0].slice(0, 8).join(',')}`);
    }
    expect(n).toBeGreaterThan(times.length * 0.8);
    expect(gated).toBeLessThan(n / 10);
    expect(off).toEqual([]);
    // (the grid's frames are as they were: the probes are frames between them, nothing else changes)
    const plain = await replay(show, { gap: () => 25 });
    expect(compare(plain, { tap: a.tap.filter((f) => !f.probe) }).runs).toEqual([]);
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
