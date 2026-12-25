// Round 28 (review 28: a big pixel rig on a weak laptop). The output thread always plays the show
// that's open: opening another show from the Shows dialog and deleting the open show. (The race
// itself, a save of the old show booked by the click and sent to the thread after the new one, is
// pinned down in src/round28.app.test.ts: in the browser it depends on timing.) And a
// laptop at a quarter of its speed with 16 pixel universes stays usable: its timers and clicks get
// their turn, GO shows, the lights get frames.
// (The app talks to the box over its web socket: Art-Net and sACN are the box's side, the same for
// all of this; the wire is checked on the fake box.)
import type { Page } from '@playwright/test';
import { openConnected, resetFake, test, expect, channels, frames, go, goLive, pixelPorts } from './helpers';

test.beforeEach(async () => { await resetFake(); });

const manager = (page: Page) => page.getByRole('dialog', { name: 'Shows' });
async function openManager(page: Page) {
  await page.locator('.top .show').click();
  await expect(manager(page)).toBeVisible();
}
const card = (page: Page, name: string) => manager(page).locator('.card').filter({ has: page.locator('.title', { hasText: new RegExp(`^${name}$`) }) });
async function openFromManager(page: Page, name: string) {
  await openManager(page);
  await card(page, name).locator('.pic').click();
  // (something is playing: it asks whether the other show goes on on stage)
  const ask = page.getByRole('dialog', { name: 'This show is on stage' });
  await expect.poll(async () => (await ask.isVisible()) || (await page.locator('.top .show .name').textContent()) === name).toBe(true);
  if (await ask.isVisible()) await ask.getByRole('button', { name: 'On stage' }).click();
  await expect(page.locator('.top .show .name')).toHaveText(name);
}

// Two shows with one dimmer each: Alpha's at address 1, Beta's at 5; their one look puts it at full.
async function twoShows(page: Page) {
  await page.evaluate(async () => {
    const a = (window as any).__luxdmx;
    const show = (name: string, id: string, address: number) => {
      const s = JSON.parse(JSON.stringify(a.show));
      delete s.meta.id;
      s.meta.name = name;
      s.fixtures = [{ id, name: `Dimmer ${name}`, typeId: 'gen-dimmer', mode: '', universe: 0, address, x: 0.5, y: 0.5 }];
      s.cueLists = [{ id: 'L', name: 'Show', end: 'stop', cues: [{ id: 'q1', name: 'Full', fade: 0, advance: { mode: 'manual' }, values: { [id]: { intensity: 1 } } }] }];
      return s;
    };
    await a.startShow(show('Alpha', 'da', 1));
    await a.startShow(show('Beta', 'db', 5));
    await a.flushSave();
  });
}

test('opening a show from the Shows dialog: the wire plays the show that is open, not the one before', async ({ page }) => {
  await openConnected(page);
  await twoShows(page);
  await openFromManager(page, 'Alpha');
  await go(page);
  await expect.poll(() => channels(0, 6)).toEqual([255, 0, 0, 0, 0, 0]);
  await openFromManager(page, 'Beta');
  await go(page);
  await expect.poll(() => channels(0, 6)).toEqual([0, 0, 0, 0, 255, 0]);
  // and it stays on it (the old show's save came a moment later, and with it the old show)
  await page.waitForTimeout(1500);
  expect(await channels(0, 6)).toEqual([0, 0, 0, 0, 255, 0]);
  // back to Alpha, played: its dimmer again
  await openFromManager(page, 'Alpha');
  await go(page);
  await expect.poll(() => channels(0, 6)).toEqual([255, 0, 0, 0, 0, 0]);
});

test('deleting the open show: the wire leaves its look, and the deleted show is not written back', async ({ page }) => {
  await openConnected(page);
  await twoShows(page);
  await go(page);
  await expect.poll(() => channels(0, 6)).toEqual([0, 0, 0, 0, 255, 0]);
  await openManager(page);
  await card(page, 'Beta').getByRole('button', { name: 'Delete Beta' }).click();
  await page.getByRole('dialog', { name: 'Delete "Beta"?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(card(page, 'Beta')).toHaveCount(0);
  // a fresh show is open, with no lights: nothing of Beta's look on the wire
  await expect.poll(() => channels(0, 6), { timeout: 10_000 }).toEqual([0, 0, 0, 0, 0, 0]);
  await page.waitForTimeout(1500);
  expect(await channels(0, 6)).toEqual([0, 0, 0, 0, 0, 0]);
  const names = await page.evaluate(async () => { const a = (window as any).__luxdmx; await a.flushSave(); await a.refreshShows(); return a.shows.map((s: any) => s.name); });
  expect(names).not.toContain('Beta');
  expect(names).toContain('Alpha');
});

// The bench's pixel rig (src/bench/pixelRig.ts, from the dev server): k strips of 170 (a universe
// each), dimmers, PARs and moving heads on universe 0, rainbow or fire on the wall, a circle on the
// heads (universe 0 changes every frame), 4 looks with 2 s fades.
async function pixelRig(page: Page, k: number) {
  await page.evaluate(async (k) => {
    const a = (window as any).__luxdmx;
    const { pixelRig } = await import(/* @vite-ignore */ `${location.origin}/src/bench/pixelRig.ts`);
    await a.startShow(pixelRig(k));
    (window as any).__ui.stage3d = false;
  }, k);
}

test('a laptop at a quarter of its speed, 16 pixel universes: timers and clicks get their turn, GO shows, the lights get frames', async ({ page }) => {
  test.setTimeout(150_000);
  // (the box: universes 0 and 1 on its DMX outputs, 2 to 16 on a pixel port)
  await pixelPorts([[2, 15]]);
  await openConnected(page);
  await pixelRig(page, 16);
  await goLive(page);
  await go(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  // (the box's window runs in its own process now, as on a real box (R35-7): a slow laptop is slow
  // there too, so it gets the same quarter speed)
  const others = page.context().pages().filter((p) => p !== page);
  const boxes = await Promise.all(others.map(async (p) => {
    const c = await page.context().newCDPSession(p); await c.send('Emulation.setCPUThrottlingRate', { rate: 4 }); return c;
  }));
  try {
    await page.waitForTimeout(3000);
    // the page's own timers: a 0 ms timer every 250 ms for 5 s, how late each came
    const late: number[] = await page.evaluate(() => new Promise((done) => {
      const out: number[] = [];
      const one = () => { const t = performance.now(); setTimeout(() => { out.push(performance.now() - t); if (out.length < 20) setTimeout(one, 250); else done(out); }, 0); };
      one();
      setTimeout(() => done(out), 15000);
    }));
    late.sort((x, y) => x - y);
    expect(late.length).toBeGreaterThanOrEqual(15);
    expect(late[Math.floor(late.length / 2)]).toBeLessThan(250);
    // the lights get frames: universe 0 (the heads circling) and, giving way to it, the strips
    const f0 = await frames();
    await page.waitForTimeout(4000);
    const f1 = await frames();
    const rate = (u: number) => ((f1[u]?.count ?? 0) - (f0[u]?.count ?? 0)) / 4;
    console.log(`frames a second: universe 0 ${rate(0)}, strips ${[1, 8, 16].map(rate).join(' / ')}`);
    // (the box's little window at a quarter speed too can't take every frame: the strips give way,
    // down to a look a second, universe 0 keeps going; it got 0.2 a second before, every universe
    // the same)
    const paced = await page.evaluate(() => Object.values((window as any).__luxdmx.thread.paced)[0] as { every: number; plain: number; pixel: number });
    expect(rate(0)).toBeGreaterThan(8);
    // (whether the box's window at a quarter speed keeps up depends on the machine running the test,
    // it has its own process since R35-7. Both ways are right: it drops frames and the pixels give
    // way, said on screen; or it keeps up and the strips get every frame)
    if (paced.every > 1) {
      expect(paced.plain).toBeGreaterThan(paced.pixel);
      expect(rate(8)).toBeGreaterThanOrEqual(0.5);
      // and it says so, with what the pixels get
      await expect(page.locator('.note.paced')).toContainText("can't take every frame: its 16 pixel universes get about");
    } else {
      expect(rate(8)).toBeGreaterThan(20);
      await expect(page.locator('.note.paced')).toHaveCount(0);
    }
    // GO to the next look: on the screen (the cue's card marked current) within a few seconds
    const t0 = Date.now();
    await go(page);
    await expect(page.locator('.deck .card.cur', { hasText: 'Look 2' })).toBeVisible({ timeout: 5000 });
    expect(Date.now() - t0).toBeLessThan(5000);
  } finally {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {});
    for (const c of boxes) await c.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {});
  }
});
