// @vitest-environment happy-dom
// Review 13: Auto GO's "waits on this look" survives a reload.
import { describe, expect, it } from 'vitest';
import { freshApp, smallShow, settle } from './app.harness';

describe('R13 Auto GO', () => {
  it('a look picked by hand while Auto GO runs: after a reload Auto GO still waits on it', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.chooseLiveList('L');
    app.go('L');
    app.autoGo = 1;
    app.jump('L', 1);                          // the first dance, picked by hand: Auto GO waits on it
    expect(app.autoHeld).toBe(true);
    app.savePlayback(performance.now() + 1e6);
    await settle(20);
    const saved = JSON.parse(sessionStorage.getItem('luxdmx.seq.playing') ?? '{}').data ?? {};
    expect(saved.autoGo).toBe(1);              // Auto GO itself is kept...
    const again = await freshApp({ keepStorage: true });
    await settle(20);
    expect(again.app.autoGo).toBe(1);
    expect(again.app.autoHeld).toBe(true);     // ...but not that it waits on the look picked by hand
  });
});
