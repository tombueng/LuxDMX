// @vitest-environment happy-dom
// Review 16: a second tab with the app opened by mistake mid-gig, and put on stage.
import { describe, expect, it } from 'vitest';
import { freshApp, installLocks, settle, smallShow } from './app.harness';

describe('a second tab on the same show goes on stage while the first plays', () => {
  it('only one tab should drive the box (the first holds the show\'s output lock)', async () => {
    const L = installLocks();
    try {
      L.as('A');
      const A = await freshApp();
      smallShow(A.app);
      A.app.jump('L', 0); A.tick(3); await settle();
      expect(L.held.get(`luxdmx.out.${A.app.showId}`)?.owner).toBe('A');
      sessionStorage.clear();                         // a new tab: its own session storage
      L.as('B');
      const B = await freshApp({ keepStorage: true });
      await settle(20); B.tick(3);
      expect(B.app.output).toBe('blind');             // starts blind: good
      expect(B.sent.length).toBe(0);
      // the operator, in the wrong tab, presses Blind -> "Go on stage" (askOnStage's confirm, then this)
      expect(B.app.goLive()).toBe(false); expect(await B.app.askOnStage()).toBe(false);
      B.app.jump('L', 1); B.tick(3); await settle(20); B.tick(2);
      A.tick(2);
      const bSent = B.sent.length, aSent = A.sent.length;
      const lockOwner = L.held.get(`luxdmx.out.${A.app.showId}`)?.owner;
      expect({ bSent: bSent > 0, othersPlay: B.app.othersPlay, lockOwner }, 'both tabs now send different looks to the same box').toEqual({ bSent: false, othersPlay: true, lockOwner: 'A' });
      void aSent;
    } finally { L.uninstall(); }
  });
});
