// @vitest-environment happy-dom
// Review 16: the browser's storage is full in the middle of the gig.
import { describe, expect, it } from 'vitest';
import { freshApp, smallShow } from './app.harness';

describe('storage full', () => {
  it('the output keeps going when every setItem throws QuotaExceededError', async () => {
    const { app, sent, tick } = await freshApp();
    smallShow(app);
    app.jump('L', 0); tick(3);
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); };
    try {
      const n = sent.length;
      app.pbAt = -1e9; app.go('L'); tick(20); app.checkpoint(); app.markDirty(0); tick(20);
      expect(sent.length).toBeGreaterThan(n);
      expect(sent.filter((x) => x.uni === 0).at(-1)!.data[0]).toBe(128);     // Late: p1 50 %
    } finally { Storage.prototype.setItem = real; }
  });
  it('a reload after the session copy could not be written: picked up, or at least said', async () => {
    let r = await freshApp();
    smallShow(r.app);
    r.app.jump('L', 0); r.app.pbAt = -1e9; r.tick(3);
    r.app.go('L'); 
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) { if (k === 'luxdmx.seq.playing') throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); };
    try { r.app.pbAt = -1e9; r.tick(3); } finally { Storage.prototype.setItem = real; }
    r.app.checkpoint();
    r.app.channel?.close();
    r = await freshApp({ keepStorage: true });
    r.tick(3);
    // the old copy (cue 1) was left in place: the reload puts back a look from before the GO
    expect(r.app.status.L?.cue, 'a stale session copy from before the failed write brings back the older cue').toBe('c2');
  });
});
