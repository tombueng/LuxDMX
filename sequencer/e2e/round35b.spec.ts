// Round 35, batch B (the weekly mobile DJ, busking from a phone next to the controller), on the fake
// box. A hazer at a level all night with its own limit, on the wire (R35-5); one Autopilot on Live,
// in the DJ show and on the phone remote through the generic specials (R35-4); the phone layout's
// sticky hits bar (R35-8); input lag measured and said in the load chip (R35-9). Every show is made
// in the test. Art-Net and sACN aren't separate here: the bridge sends the same frame, the box puts
// it out on both (the haze channel is a plain DMX value either way).
import type { Browser, Page } from '@playwright/test';
import { FAKE, openConnected, resetFake, channels, skipClock, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });

const app = <T>(page: Page, f: (a: any) => T) => page.evaluate((src) => (0, eval)(src)((window as any).__luxdmx), f.toString()) as Promise<T>;
// (a second Blackout press right after the first is taken as a bounce: the guard forgotten, no sleep)
const unguard = (page: Page) => app(page, (a) => { a.lastPress.blackout = -1e9; });
const live = (page: Page) => page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
const tile = (page: Page, text: string) => page.locator('.live .grid .tile', { hasText: text }).first();

// a DJ's own small rig: two RGB PARs (1-3, 4-6), a hazer (haze 7, fan 8), four looks, calm to big
async function djRig(page: Page, autopilot = true) {
  await page.evaluate((ap) => {
    const a = (window as any).__luxdmx;
    a.show.fixtures.push(
      { id: 'pa', name: 'PAR 1', typeId: 'gen-rgb', mode: '', universe: 0, address: 1, x: 0.3, y: 0.3 },
      { id: 'pb', name: 'PAR 2', typeId: 'gen-rgb', mode: '', universe: 0, address: 4, x: 0.7, y: 0.3 },
      { id: 'hz', name: 'Hazer', typeId: 'gen-hazer', mode: '', universe: 0, address: 7, x: 0.5, y: 0.8 });
    const c = (id: string, name: string, r: number, b: number, energy: string) => ({ id, name, values: { pa: { intensity: 1, color: { r, g: 0, b } }, pb: { intensity: 1, color: { r, g: 0, b } } }, fade: 0, advance: { mode: 'manual' }, energy });
    a.show.cueLists.push({ id: 'LK', name: 'Looks', end: 'loop', cues: [c('k1', 'Dinner', 0.2, 0.2, 'calm'), c('k2', 'Warm', 0.6, 0, 'calm'), c('k3', 'Groove', 0, 1, 'medium'), c('k4', 'Peak', 1, 1, 'big')] });
    if (ap) a.show.settings.autopilot = true;
    a.markDirty(0); a.checkpoint();
  }, autopilot);
}

test('R35-5 Haze for the night: on at its level on the wire, the fader up to the limit (kept with the show, no undo step), Blackout pauses it, a reload keeps it, Release all ends it', async ({ page }) => {
  test.setTimeout(90_000);
  await openConnected(page);
  await djRig(page, false);
  await live(page);
  const haze = tile(page, 'Haze'), level = page.locator('.live .grid [role="slider"]', { hasText: 'Haze level' });
  await expect(haze).toContainText(/off · 25 %/i);
  expect((await channels(0, 8)).every((v) => v === 0)).toBe(true);   // (nothing on yet; nothing sent at all is fine too)
  await haze.click();
  await expect(page.getByRole('status').filter({ hasText: 'Haze at 25 %, all night' })).toBeVisible();
  // 25 % = 64 on the haze channel, its fan at half
  await expect.poll(async () => (await channels(0, 8)).slice(6)).toEqual([64, 128]);
  await expect(haze).toHaveAttribute('aria-pressed', 'true');
  // no "Fog on · Stop": that's for fog a cue left on
  await expect(page.locator('.live').getByRole('button', { name: 'Stop', exact: true })).toHaveCount(0);
  // the fader: its top is the limit (60 %), kept with the show, no undo step
  const steps = await app(page, (a) => a.history.undoDepth);
  await level.focus();
  await page.keyboard.press('End');
  await expect.poll(async () => (await channels(0, 8))[6]).toBe(153);
  await expect.poll(() => app(page, (a) => JSON.parse(a.lastSnap).settings.haze?.level)).toBe(0.6);
  expect(await app(page, (a) => a.history.undoDepth)).toBe(steps);
  await level.press('ArrowDown'); await level.press('ArrowDown');
  await expect.poll(async () => (await channels(0, 8))[6]).toBe(138);   // (54 %: two steps of 5 % of the fader's 60)
  // Blackout pauses it (dark means dark), off again it comes back
  await page.locator('.strip .bo').click();
  await expect.poll(async () => (await channels(0, 8)).slice(6)).toEqual([0, 0]);
  await unguard(page);
  await page.locator('.strip .bo').click();
  await expect.poll(async () => (await channels(0, 8))[6]).toBe(138);
  // a reload in the middle of the night: still hazing
  await page.reload();
  await expect.poll(() => app(page, (a) => a.hazeOn), { timeout: 15_000 }).toBe(true);
  await expect.poll(async () => (await channels(0, 8))[6], { timeout: 15_000 }).toBe(138);
  // Release all ends it
  await live(page);
  await tile(page, 'Release all').click();
  await expect.poll(async () => (await channels(0, 8)).slice(6)).toEqual([0, 0]);
  expect(await app(page, (a) => a.hazeOn)).toBe(false);
});

test('R35-5 a hazer is not under the fog limit, a fog machine is: ten seconds of haze held up, then the fog still has its whole share', async ({ page }) => {
  await openConnected(page);
  await djRig(page, false);
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    a.show.fixtures.push({ id: 'fg', name: 'Fog', typeId: 'gen-fog', mode: '', universe: 0, address: 9, x: 0.2, y: 0.8 });
    a.show.settings.fogDuty = { on: 4, per: 300 };
    a.markDirty(0); a.checkpoint();
  });
  await live(page);
  // the page: Fog (held, for the fog machine) and Haze (on/off, for the hazer)
  await expect(tile(page, 'Fog')).toContainText(/hold · max 10 s/i);
  const fog = await app(page, (a) => a.pages[0].widgets.find((w: any) => w.type === 'fog'));
  expect(fog.fixtures).toEqual(['fg']);
  // a held hazer: no thicker than the limit, and not counted
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.fireWidget({ id: 'h', type: 'fog', fixtures: ['hz'], level: 1, burst: 3, max: 10 }, true); });
  await expect.poll(async () => (await channels(0, 9))[6]).toBe(153);
  await page.waitForTimeout(5000);                                      // (more than the fog's whole share)
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.fireWidget({ id: 'h', type: 'fog', fixtures: ['hz'], level: 1, burst: 3, max: 10 }, false); });
  await expect.poll(async () => (await channels(0, 9))[6]).toBe(0);
  const t = tile(page, 'Fog');
  await t.hover(); await page.mouse.down();
  await expect.poll(async () => (await channels(0, 9))[8]).toBe(255);
  await expect(page.getByRole('status').filter({ hasText: /Fog holds back|only: 4 s/ })).toHaveCount(0);
  await page.mouse.up();
  await expect.poll(async () => (await channels(0, 9))[8]).toBe(0);
});

test('R35-4 the DJ show opens dark with the Autopilot first; one tap starts it (looks change on the bar, own tempo), Energy calm or party, off leaves the look', async ({ page }) => {
  test.setTimeout(90_000);
  await openConnected(page);
  await djRig(page);
  await live(page);
  // the page starts with it, nothing running, nothing by itself
  const ap = tile(page, 'Autopilot'), strip = page.getByRole('group', { name: 'Autopilot' });
  await expect(ap).toContainText(/off · tap to start/i);
  expect(await app(page, (a) => [a.autoGo, a.status.LK?.running ?? false])).toEqual([0, false]);
  await expect.poll(async () => (await channels(0, 6)).every((v) => v === 0)).toBe(true);
  // one tap on the GO bar's Autopilot: the first look now, a new one every 4 bars on its own tempo
  await strip.getByRole('button', { name: 'Autopilot' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Autopilot on: a new look every 4 bars, on its own tempo/ })).toBeVisible();
  await expect(strip.getByRole('button', { name: 'Autopilot' })).toHaveAttribute('aria-pressed', 'true');
  await expect(strip.getByLabel('Auto GO')).toHaveValue('4');
  await expect.poll(async () => (await channels(0, 6)).some((v) => v > 0)).toBe(true);
  await expect(ap).toContainText(/every 4 bars · 120 BPM/i);
  // the engine's clock on: the next look comes on a bar
  const at = await app(page, (a) => a.status.LK.cue);
  await skipClock(page, 9);
  await expect.poll(() => app(page, (a) => a.status.LK.cue)).not.toBe(at);
  // Energy: calm (only the calm looks, half as often), party
  await strip.getByLabel('Energy').selectOption('calm');
  await expect(ap).toContainText(/every 8 bars/i);
  await expect(tile(page, 'Energy')).toContainText(/calm/i);
  await skipClock(page, 17);
  await expect.poll(() => app(page, (a) => a.status.LK.cue)).toMatch(/^k[12]$/);
  await tile(page, 'Energy').click();                                    // (round: calm to party)
  await expect(strip.getByLabel('Energy')).toHaveValue('big');
  await expect(ap).toContainText(/every 2 bars/i);
  // off: the look stays
  await ap.click();
  await expect(page.getByRole('status').filter({ hasText: 'Autopilot off' })).toBeVisible();
  expect(await app(page, (a) => [a.autoGo, a.status.LK.running])).toEqual([0, true]);
});

async function remoteOn(page: Page) {
  await page.locator('.live').getByRole('button', { name: 'Phone as a remote' }).click();
  const dlg = page.getByRole('dialog', { name: 'Phone as a remote' });
  await dlg.getByRole('button', { name: 'Switch the phone remote on' }).click();
  const code = (await dlg.locator('.code').textContent())!.trim();
  await page.keyboard.press('Escape');
  return code;
}
async function phoneFor(browser: Browser, code: string) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const phone = await ctx.newPage();
  await phone.goto(`http://${FAKE}/remote#k=${code}`);
  return phone;
}

test('R35-4 + R35-5 on the phone remote (no firmware change): Autopilot, Energy, Haze and its level are tiles like any other', async ({ page, browser }) => {
  test.setTimeout(90_000);
  await openConnected(page);
  await djRig(page);
  await live(page);
  const phone = await phoneFor(browser, await remoteOn(page));
  const pt = (text: string) => phone.locator('#grid .tile', { hasText: text }).first();
  await expect(pt('Autopilot')).toContainText(/off · tap to start/i);
  // the first tiles of the page: the autopilot and its energy, before the looks
  const order = await phone.locator('#grid .tile .t').evaluateAll((els) => els.slice(0, 3).map((e) => e.textContent));
  expect(order).toEqual(['Autopilot', 'Energy', 'Dinner']);
  await pt('Autopilot').click();
  await expect.poll(() => app(page, (a) => a.autoGo)).toBe(4);
  await expect(pt('Autopilot')).toHaveAttribute('aria-pressed', 'true');
  await expect(pt('Autopilot')).toContainText(/every 4 bars/i);
  await pt('Energy').click();
  await expect.poll(() => app(page, (a) => a.moodNow)).toBe('calm');
  await expect(pt('Energy')).toContainText(/calm/i);
  // the haze: on from the phone, on the wire
  await pt('Haze').click();
  await expect.poll(async () => (await channels(0, 8)).slice(6)).toEqual([64, 128]);
  await expect(pt('Haze')).toContainText(/on · 25 %/i);
  await expect(phone.locator('#grid [role="slider"][aria-label="Haze level level"]')).toBeVisible();
  // and off again from the phone
  await pt('Autopilot').click();
  await expect.poll(() => app(page, (a) => a.autoGo)).toBe(0);
  await phone.context().close();
});

test.describe('R35-8 a phone (390 × 844, touch)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('the hits stay at the bottom: Autopilot, Blinder, Drop, Blackout in a bar, 44 px targets, nothing under it, keys reach it', async ({ page }) => {
    test.setTimeout(90_000);
    await openConnected(page);
    await djRig(page);
    await live(page);
    const bar = page.getByRole('group', { name: 'Hits' });
    await expect(bar).toBeVisible();
    await expect(bar.locator('.tile .t')).toHaveText(['Autopilot', 'Blinder', 'Drop', 'Haze', 'Blackout']);
    // at the bottom of the screen, every target 44 px and more
    const vb = page.viewportSize()!;
    const b = (await bar.boundingBox())!;
    expect(Math.round(b.y + b.height)).toBe(vb.height);
    for (const t of await bar.locator('.tile').all()) { const r = (await t.boundingBox())!; expect(r.height).toBeGreaterThanOrEqual(44); expect(r.width).toBeGreaterThanOrEqual(44); }
    // the page's last control can be scrolled clear of it
    const last = page.locator('.live .grid .cell').last();
    await last.evaluate((el) => {   // (whatever scrolls the page, to its end)
      for (let p = el.parentElement; p; p = p.parentElement) if (p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY)) p.scrollTop = p.scrollHeight;
      document.scrollingElement!.scrollTop = document.scrollingElement!.scrollHeight;
    });
    const lr = (await last.boundingBox())!;
    expect(lr.y + lr.height).toBeLessThanOrEqual(b.y + 1);
    // Blinder held in the bar: every PAR full white on the wire, let go: back
    const blinder = bar.locator('.tile', { hasText: 'Blinder' });
    const r = (await blinder.boundingBox())!;
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await page.mouse.down();
    await expect.poll(() => channels(0, 6)).toEqual([255, 255, 255, 255, 255, 255]);
    await expect(tile(page, 'Blinder')).toHaveAttribute('aria-pressed', 'true');     // (the page's own lights too)
    await page.mouse.up();
    await expect.poll(() => channels(0, 6)).toEqual([0, 0, 0, 0, 0, 0]);
    // the keyboard: Enter on the bar's Blackout
    await bar.locator('.tile', { hasText: 'Blackout' }).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => app(page, (a) => a.blackout)).toBe(true);
    await unguard(page);
    await page.keyboard.press('Enter');
    await expect.poll(() => app(page, (a) => a.blackout)).toBe(false);
    // the Autopilot in the bar: one tap
    await bar.locator('.tile', { hasText: 'Autopilot' }).click();
    await expect.poll(() => app(page, (a) => a.autoGo)).toBe(4);
    // editing the page: the bar steps aside
    await page.locator('.live .editbtn').click();
    await expect(bar).toHaveCount(0);
  });

  test('a laptop-sized window has no bar', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openConnected(page);
    await djRig(page);
    await live(page);
    await expect(tile(page, 'Autopilot')).toBeVisible();
    await expect(page.getByRole('group', { name: 'Hits' })).toHaveCount(0);
  });
});

test('R35-9 input lag: presses that take long to show are measured and said in the load chip, with what helps; the 3D quality stays as chosen', async ({ page }) => {
  await openConnected(page);
  await djRig(page);
  await live(page);
  const chip = page.getByRole('button', { name: 'Load and drawing quality' });
  const before = await page.evaluate(() => { const l = (window as any).__luxload; return [l.quality, l.level]; });
  // a page busy for 180 ms after every press (what a software-drawn 3D stage does to it)
  await page.evaluate(() => window.addEventListener('pointerdown', () => { const t = performance.now(); while (performance.now() - t < 180) { /* busy */ } }));
  for (let i = 0; i < 5; i++) await page.locator('.live .bar').click({ position: { x: 5, y: 5 } });
  await expect(chip).toContainText(/Slow to react: \d+ ms/);
  expect(await page.evaluate(() => (window as any).__luxload.lag)).toBeGreaterThanOrEqual(170);
  await expect(page.getByRole('status').filter({ hasText: /Buttons react slowly on this computer/ })).toBeVisible();
  await chip.click();
  const pop = page.getByRole('dialog', { name: 'Load and quality' });
  await expect(pop).toContainText(/A tap shows\s*after 1\d\d ms/);
  await expect(pop.getByRole('note')).toContainText('hardware acceleration');
  await expect(pop.getByRole('note')).toContainText(/hide the stage|switch the stage to 2D/);
  // never lowered for it
  expect(await page.evaluate(() => { const l = (window as any).__luxload; return [l.quality, l.level]; })).toEqual(before);
});
