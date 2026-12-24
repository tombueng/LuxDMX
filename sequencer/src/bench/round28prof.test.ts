// @vitest-environment happy-dom
// Where a page frame's time and garbage go on the round 28 pixel rig (BENCH=1; PROF=alloc writes an
// allocation profile with what the GC took too, to test-results/round28/prof/alloc.heapprofile).
import { describe, it } from 'vitest';
import fs from 'node:fs';
import { Session } from 'node:inspector/promises';
import { freshApp } from '../app.harness';
import { pixelRig } from './pixelRig';
describe.skipIf(!process.env.BENCH)('prof', () => {
  it('page frames K=32', async () => {
    const { app, tick } = await freshApp();
    const { load } = await import('../perf/load.svelte');
    await app.startShow(pixelRig(32), false);
    app.go(app.show.cueLists[0].id);
    load.uiEvery = Number(process.env.EVERY ?? 6);
    tick(80);
    const s = new Session(); s.connect();
    if (process.env.PROF === 'alloc') await s.post('HeapProfiler.startSampling', { samplingInterval: 16384, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
    tick(Number(process.env.N ?? 400));
    if (process.env.PROF === 'alloc') { const { profile } = await s.post('HeapProfiler.stopSampling'); fs.mkdirSync('test-results/round28/prof', { recursive: true }); fs.writeFileSync('test-results/round28/prof/alloc.heapprofile', JSON.stringify(profile)); }
    s.disconnect();
  }, 300000);
});
