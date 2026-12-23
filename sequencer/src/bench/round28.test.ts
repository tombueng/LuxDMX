// @vitest-environment happy-dom
// A big pixel rig on a weak laptop (round 28; run with BENCH=1 npx vitest run src/bench/round28).
// K pixel strips of 170 RGB (one universe each) plus a church rig on universe 0 (dimmers, PARs, 16-bit
// heads), rainbow / fire on the wall, a circle on the heads, 4 looks with 2 s fades. Prints the page's
// frame (with the screen shown every frame and every 6th), the output thread's engine alone, the
// garbage per frame (bytes allocated, the sampling heap profiler), and what a save costs with a colour on
// every pixel in 4 looks.
import { describe, expect, it } from 'vitest';
import { Session } from 'node:inspector/promises';
import { freshApp } from '../app.harness';
import { Engine } from '../engine/engine';
import { pixelRig } from './pixelRig';

const stats = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return `p50 ${s[Math.floor(s.length / 2)].toFixed(2)} p95 ${s[Math.floor(s.length * 0.95)].toFixed(2)} ms`; };
// bytes allocated while f runs (the sampling heap profiler, counting what the GC took again too)
async function allocated(f: () => void) {
  const s = new Session(); s.connect();
  await s.post('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  f();
  const { profile } = await s.post('HeapProfiler.stopSampling');
  s.disconnect();
  let n = 0;
  const walk = (x: { selfSize: number; children: unknown[] }) => { n += x.selfSize; for (const c of x.children) walk(c as typeof x); };
  walk(profile.head as unknown as { selfSize: number; children: unknown[] });
  return n;
}

describe.skipIf(!process.env.BENCH)('round 28: a big pixel rig', () => {
  for (const K of [16, 32]) it(`frames K=${K}`, async () => {
    const s = pixelRig(K);
    let t = 0; const e = new Engine(() => s, () => t); e.cacheTracks = true; e.wantLook = false;
    e.go(s.cueLists[0].id);
    for (let i = 0; i < 40; i++) { t += 0.025; e.tick(); }
    const et: number[] = [];
    for (let i = 0; i < 200; i++) { t += 0.025; const a = performance.now(); e.tick(); et.push(performance.now() - a); }
    const ge = await allocated(() => { for (let i = 0; i < 200; i++) { t += 0.025; e.tick(); } });
    const { app, tick } = await freshApp();
    // (the app's own: freshApp loads the modules afresh)
    const { load } = await import('../perf/load.svelte');
    await app.startShow(pixelRig(K), false);
    app.go(app.show.cueLists[0].id);
    const out: string[] = [];
    // the screen shown every frame (an idle laptop), and every 6th with the output on its own thread
    for (const [every, safe] of [[1, false], [6, true]] as const) {
      load.uiEvery = every;
      // (the output thread sends to the box: nothing goes out from the page)
      app.thread.serves = () => safe;
      tick(40);
      const pt: number[] = [];
      for (let i = 0; i < 240; i++) { load.uiEvery = every; const a = performance.now(); tick(); pt.push(performance.now() - a); }
      const ga = await allocated(() => { for (let i = 0; i < 240; i++) { load.uiEvery = every; tick(); } });
      out.push(`page frame (screen every ${every}${safe ? ', the thread sends' : ''}) ${stats(pt)}, ${(ga / 240 / 1e3).toFixed(0)} kB/frame`);
    }
    load.uiEvery = 1;
    console.log(`K=${K}: thread engine ${stats(et)}, ${(ge / 200 / 1e3).toFixed(0)} kB/frame | ${out.join(' | ')}`);
    expect(et.length).toBe(200);
  }, 300000);
  for (const K of [16, 32]) it(`save K=${K}, a colour per pixel in 4 looks`, async () => {
    const { app } = await freshApp();
    await app.startShow(pixelRig(K, true), false);
    await app.flushSave();
    const runs: string[] = [];
    for (let i = 0; i < 3; i++) {
      app.show.cueLists[0].cues[0].name = `R${i}`;
      const a = performance.now(); app.checkpoint(); const b = performance.now();
      await app.flushSave(); const c = performance.now();
      runs.push(`${(b - a).toFixed(0)} + ${(c - b).toFixed(0)}`);
    }
    const stored = Object.keys(localStorage).reduce((n, k) => n + (localStorage.getItem(k)?.length ?? 0), 0);
    const f0 = performance.now(); const file = app.fileText(); const f1 = performance.now();
    console.log(`K=${K} save: show ${(JSON.stringify(app.show).length / 1e6).toFixed(2)} MB, checkpoint + write ${runs.join(' / ')} ms, localStorage ${(stored / 1e6).toFixed(2)} MB, file ${(file.length / 1e6).toFixed(2)} MB in ${(f1 - f0).toFixed(0)} ms`);
  }, 300000);
});
