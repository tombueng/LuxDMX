// The song after the page went away mid-song (review 40), measured on the fake box's wire. The
// show: a song on the timeline (no file, the page's clock) with a cue every 2 s, cue k puts channel 1
// at k + 1, so every frame says which cue it is; "expected" is the cue the song would be on at that
// moment had nothing happened. A browser restart (the tab and the box's window closed, a new tab):
// the song comes back with the cues, playing on where it is by now, and after the one tap on
// Connect the box gets that cue, never the one from before the restart; Play is a pause, not cue 1
// (R40-5). A crash (CDP Page.crash) and the tab's Reload: the first frame after it is already the
// song's cue for now, not 1.4 s of the look from before the crash (R40-9), and every frame after it
// too: the song runs on from the moment it's back, not once its sound has woken (a cue it passed
// meanwhile went out up to 0.7 s late, a frame of the cue before: R40-9b). (The app talks to the box
// over its web socket: Art-Net and sACN are the box's side, the same for both.)
import type { Page } from '@playwright/test';
import { history, openConnected, resetFake, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });

async function songShow(page: Page) {
  await page.evaluate(async () => {
    const a = (window as any).__luxdmx;
    const { Builder } = await import(/* @vite-ignore */ `${location.origin}/src/content/templates.ts`);
    const b = new Builder('Recovery');
    const ids = b.add('gen-dimmer', 1, 'D', 0.5);
    const l = b.list('Song');
    for (let k = 0; k < 200; k++) b.cue(l, `C${k}`, [[ids, { intensity: (k + 1) / 255 }]], { fade: 0 });
    const s = b.done();
    s.timeline = { name: 'Song', duration: 420, bpm: 120, offset: 0, items: l.cues.map((c: any, k: number) => ({ id: `i${k}`, at: 2 * k, lane: `list:${l.id}`, do: { do: 'goto', list: l.id, cue: c.id } })) };
    await a.startShow(s);
    (window as any).__ui.stage3d = false;
  });
}
// plays the song from its start; the wall time (ms) of song time 0
async function play(page: Page) {
  await page.evaluate(() => (window as any).__luxdmx.timeline.playFrom(0));
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.timeline.clock)).toBeGreaterThan(0.2);
  return page.evaluate(() => Date.now() - (window as any).__luxdmx.timeline.clock * 1000);
}
const songAt = (page: Page) => page.evaluate(() => (window as any).__luxdmx.timeline.clock as number);
// the frames on channel 1 between a and b (wall ms) that aren't the cue for their moment (a frame
// within 150 ms of a cue change may be either side of it)
async function wrong(t0: number, a: number, b = Date.now()) {
  const h = (await history(0, 1)).filter(([t]) => t >= a && t <= b);
  const off = h.filter(([t, v]) => { const exp = Math.floor((t - t0) / 2000) + 1, e = (t - t0) % 2000; return Math.abs(v - exp) > (e < 150 || e > 1850 ? 1 : 0); });
  return { frames: h.length, wrong: off.length, first: h[0], off: off.map(([t, v]) => ({ ms: t - a, v, exp: Math.floor((t - t0) / 2000) + 1, inCue: (t - t0) % 2000 })) };
}

test('R40-5 browser restart mid-song: the song comes back playing where it is by now; after Connect the box gets that cue, Play pauses', async ({ page, context }) => {
  await openConnected(page);
  await songShow(page);
  const t0 = await play(page);
  // (what's kept for a cold start: written at least once a second while the song plays)
  const id: string = await page.evaluate(() => (window as any).__luxdmx.showId);
  const kept = () => page.evaluate((id) => JSON.parse(localStorage.getItem(`luxdmx.seq.lastplay.${id}`) ?? '{}').data?.tl, id);
  await expect.poll(async () => (await kept())?.pos ?? 0, { timeout: 10000 }).toBeGreaterThan(4);
  expect(await kept()).toMatchObject({ song: 0, name: 'Song', playing: true });
  // the browser restarts: the box's window and the tab go
  for (const p of context.pages()) if (p !== page) await p.close();
  await page.close();
  // it was gone 20 s more than the test took (the time kept moved back: no 20 s wait here)
  const GONE = 20_000;
  await context.addInitScript((ms) => {
    for (const k of Object.keys(localStorage)) if (k.startsWith('luxdmx.seq.lastplay.')) { const r = JSON.parse(localStorage.getItem(k)!); if (r?.data?.at && !r.data.moved) { r.data.at -= ms; r.data.moved = 1; localStorage.setItem(k, JSON.stringify(r)); } }
    // (and the record kept for sure, R51-1: the same time moved back. Its write goes before the app's
    // read, the same database asked first; a browser that never made the database: left alone)
    const q = indexedDB.open('luxdmx-play');
    q.onupgradeneeded = () => q.transaction!.abort();
    q.onsuccess = () => {
      const db = q.result;
      if (!db.objectStoreNames.contains('place')) { db.close(); return; }
      const t = db.transaction('place', 'readwrite'), cur = t.objectStore('place').openCursor();
      cur.onsuccess = () => { const c = cur.result; if (!c) return; const v = c.value; if (v?.at && !v.moved) { v.at -= ms; v.moved = 1; c.update(v); } c.continue(); };
      t.oncomplete = () => db.close();
    };
  }, GONE);
  const p2 = await context.newPage();
  await p2.goto('/');
  await expect.poll(() => p2.evaluate(() => !!(window as any).__luxdmx?.started), { timeout: 20000 }).toBe(true);
  const T0 = t0 - GONE;                                              // song time 0 as the new tab sees it
  // the song plays on where it is by now (before R40-5: 0:00, stopped, the list on the old cue)
  await expect.poll(() => p2.evaluate(() => (window as any).__luxdmx.timeline.playing), { timeout: 10000 }).toBe(true);
  expect(Math.abs((await songAt(p2)) - (Date.now() - T0) / 1000)).toBeLessThan(1.5);
  await expect(p2.locator('.toast', { hasText: 'Back on as it was' })).toContainText('"Song" playing on at');
  // the one tap on Connect: from the first frame the box gets, the cue for that moment
  const c = Date.now();
  const [popup] = await Promise.all([p2.waitForEvent('popup'), p2.locator('.lost').getByRole('button', { name: 'Connect', exact: true }).click()]);
  await popup.locator('#allow').click({ timeout: 5000 }).catch(() => { /* a box's window that asks nothing */ });
  await expect.poll(async () => (await wrong(T0, c)).frames, { timeout: 10000 }).toBeGreaterThan(8);
  const w = await wrong(T0, c);
  expect(w.wrong).toBe(0);                                           // (before: 15 of 15 frames the old cue)
  // Play pauses the song where it is; it never starts from cue 1
  const idx = await p2.evaluate(() => { const a = (window as any).__luxdmx; return a.engine.status(a.show.cueLists[0].id).index; });
  await p2.evaluate(() => (window as any).__luxdmx.songPlay());
  await expect.poll(() => p2.evaluate(() => (window as any).__luxdmx.timeline.playing)).toBe(false);
  expect(await p2.evaluate(() => { const a = (window as any).__luxdmx; return a.engine.status(a.show.cueLists[0].id).index; })).toBeGreaterThanOrEqual(idx);
});

test('R40-9 a crash mid-song and the tab\'s Reload: the first frame after it is already the song\'s cue for now', async ({ page }) => {
  await openConnected(page);
  await songShow(page);
  const t0 = await play(page);
  await expect.poll(() => songAt(page)).toBeGreaterThan(3);
  const url = page.url();
  // Aw, Snap: the box holds the last look meanwhile (no frames)
  const cdp = await page.context().newCDPSession(page);
  const crashed = new Promise((r) => page.once('crash', r));
  void cdp.send('Page.crash').catch(() => {});
  await Promise.race([crashed, new Promise((r) => setTimeout(r, 5000))]);
  // (the crash lasts 6 s: three cues the song goes on through while the tab is dead; that's the
  // scenario, not a wait for something)
  await new Promise((r) => setTimeout(r, 6000));
  // the tab's own Reload, through the browser's CDP (Playwright won't reload a crashed page)
  const bc = await page.context().browser()!.newBrowserCDPSession();
  const { targetInfos } = await bc.send('Target.getTargets') as any;
  const tg = targetInfos.find((t: any) => t.type === 'page' && t.url.startsWith(url.split('#')[0].replace(/\/$/, '')));
  expect(tg).toBeTruthy();
  const { sessionId } = await bc.send('Target.attachToTarget', { targetId: tg.targetId, flatten: false }) as any;
  const r = Date.now();
  await (bc as any).send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id: 1, method: 'Page.reload', params: {} }) });
  // frames again (the box's window stayed open and the reloaded app takes it back): from the first
  // one, the song's cue for that moment (before R40-9: 9 frames, 1.4 s, of the crash-time cue; before
  // R40-9b about one run in four had a frame of the cue before, 0.7 s after the song had passed it)
  await expect.poll(async () => (await wrong(t0, r)).frames, { timeout: 20000 }).toBeGreaterThan(12);
  const w = await wrong(t0, r);
  expect(w.wrong, JSON.stringify(w.off)).toBe(0);
  expect(w.first[1]).toBeGreaterThan(4);                             // (past the crash-time cue)
  await bc.detach().catch(() => {});
});
