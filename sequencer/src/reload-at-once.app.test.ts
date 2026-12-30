// @vitest-environment happy-dom
// R53-1: a reload in the middle of Fade out came back with the grand master at full on a loaded
// machine. Since R51-1 every start waited for the durable record (IndexedDB) before putting anything
// back, and the Live page was up meanwhile with nothing playing and the master at 1 (0.4 to 0.8 s
// measured under load; a press in that window acted on the empty state). A reload whose tab copy the
// page before wrote as it went can't be beaten by the durable record, so it goes back at once; a tab
// copy older than this page's start (a crashed tab, a copy from an old session) still waits for it.
// (happy-dom has no IndexedDB: the record's store is a stand-in here whose read can be held back,
// the way a busy browser holds it)
import { afterEach, describe, expect, it, vi } from 'vitest';

let gate: Promise<unknown> | null = null, release: (v: unknown) => void = () => {};
vi.doMock('./store/playPlace', () => ({
  placeKept: () => true,
  writePlace: () => {},
  readPlace: () => gate ?? Promise.resolve(undefined),
  placesWritten: () => 0,
  placeSettled: async () => {},
  forgetPlace: async () => {},
}));
const { freshApp, smallShow } = await import('./app.harness');
const { freshTabCopy, READ_WAIT } = await import('./app/resume.svelte');

const hold = () => { gate = new Promise((r) => (release = r)); };
afterEach(() => { release(undefined); gate = null; });

// a show playing, the master on its way down, the page going (its pagehide writes the tab's copy)
async function fadingThenGone() {
  const h = await freshApp();
  smallShow(h.app);
  h.app.go('L'); h.tick(3);
  h.app.grandMaster = 0.8; h.tick();
  h.app.fadeOut(5);
  h.tick();
  h.app.pbAt = -1e9; h.app.pbSaved = ''; h.app.savePlayback(performance.now());
  return h;
}

describe('R53-1 a reload goes back at once, not after the durable read', { timeout: 30000 }, () => {
  it('the tab copy from the page that just went: playing, the fade on its way, before any read comes back', async () => {
    await fadingThenGone();
    hold();                                                   // (the durable read never answers here)
    const { app } = await freshApp({ keepStorage: true });
    expect(app.resuming).toBe(false);
    expect(app.engine.status('L').running).toBe(true);
    expect(app.grandMaster).toBeLessThan(0.8);
    expect(app.grandMaster).toBeGreaterThan(0.5);
    expect(app.gmFade?.to).toBe(0);
  });

  it('a tab copy from before this page began still waits for the durable record', async () => {
    await fadingThenGone();
    const k = 'luxdmx.seq.playing', w = JSON.parse(sessionStorage.getItem(k)!);   // ({ v, data }: store/kept.ts)
    sessionStorage.setItem(k, JSON.stringify({ ...w, data: { ...w.data, at: performance.timeOrigin - 5000 } }));
    hold();
    const { app } = await freshApp({ keepStorage: true });
    expect(app.resuming).toBe(true);
    expect(app.engine.status('L').running).toBe(false);
    release(undefined);                                       // (no durable record: the tab copy it is)
    await new Promise((r) => setTimeout(r, 0));
    expect(app.resuming).toBe(false);
    expect(app.engine.status('L').running).toBe(true);
  });

  // R54-1: the screen is drawn once `resumed` settles (main.ts), so nothing is pressed on the empty state
  it('resumed: pending while the read is held, settled with the show back once it answers', async () => {
    await fadingThenGone();
    const k = 'luxdmx.seq.playing', w = JSON.parse(sessionStorage.getItem(k)!);
    sessionStorage.setItem(k, JSON.stringify({ ...w, data: { ...w.data, at: performance.timeOrigin - 5000 } }));
    hold();
    const { app } = await freshApp({ keepStorage: true });
    let done = false; void app.resumed.then(() => (done = true));
    await new Promise((r) => setTimeout(r, 20));
    expect(done).toBe(false);
    expect(app.pickingUpSay).toBe(true);                     // (a copy to pick up: main.ts says so)
    release(undefined);
    await app.resumed;
    expect(app.engine.status('L').running).toBe(true);
    expect(app.pickingUpSay).toBe(false);
  });

  it('a read that never answers: given up after READ_WAIT, the tab copy goes back, the screen comes up', async () => {
    await fadingThenGone();
    const k = 'luxdmx.seq.playing', w = JSON.parse(sessionStorage.getItem(k)!);
    sessionStorage.setItem(k, JSON.stringify({ ...w, data: { ...w.data, at: performance.timeOrigin - 5000 } }));
    hold();                                                   // (and never released)
    const t0 = performance.now();
    const { app } = await freshApp({ keepStorage: true });
    await app.resumed;
    expect(performance.now() - t0).toBeGreaterThanOrEqual(READ_WAIT - 50);
    expect(performance.now() - t0).toBeLessThan(READ_WAIT + 2000);
    expect(app.resuming).toBe(false);
    expect(app.coldPending).toBe(false);
    expect(app.engine.status('L').running).toBe(true);
  });

  it('a fresh tab copy: resumed is settled at once (nothing waits)', async () => {
    await fadingThenGone();
    hold();
    const { app } = await freshApp({ keepStorage: true });
    let done = false; void app.resumed.then(() => (done = true));
    await Promise.resolve();
    expect(done).toBe(true);
  });

  it('freshTabCopy: written at or after the page began (1.5 s slack), nothing older', () => {
    expect(freshTabCopy({ at: 10_000 }, 10_000)).toBe(true);
    expect(freshTabCopy({ at: 10_200 }, 10_000)).toBe(true);
    expect(freshTabCopy({ at: 8_600 }, 10_000)).toBe(true);
    expect(freshTabCopy({ at: 8_400 }, 10_000)).toBe(false);
    expect(freshTabCopy({}, 10_000)).toBe(false);
    expect(freshTabCopy({ at: 10_000 }, NaN)).toBe(false);
  });
});
