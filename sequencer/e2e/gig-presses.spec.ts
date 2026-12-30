// Review 21, things that went wrong in the middle of a gig: Tap on Live timed by the press, the
// Live page's list fader starting and letting go of its list like the console's, a double tap on
// Blackout or Fade out not undoing itself, the top bar's Blackout put back, and a reload during
// Fade out carrying the fade on.
import type { Page } from '@playwright/test';
import { openConnected, resetFake, channels, test, expect, startTemplate } from './helpers';

async function djShow(page: Page) {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'DJ / Party');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.live')).toBeVisible();
}
const tile = (page: Page, id: string) => page.locator(`.live [data-widget="${id}"]`);
const gm = (page: Page) => page.evaluate(() => (window as any).__luxdmx.grandMaster as number);
const bpm = (page: Page) => page.evaluate(() => (window as any).__luxdmx.show.settings.bpm as number);

test.beforeEach(async () => { await resetFake(); });

test('Tap on Live goes on the press, timed by it: a busy page and long presses leave the tempo alone', async ({ page }) => {
  await djShow(page);
  await page.evaluate(() => { (window as any).__luxdmx.show.settings.bpm = 90; });
  const t = tile(page, 'tap');
  await t.scrollIntoViewIfNeeded();
  const box = (await t.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  // a press counts as the finger comes down, before it lifts
  await page.mouse.down();
  expect(await page.evaluate(() => (window as any).__luxdmx.tapTimes.length)).toBe(1);
  await page.mouse.up();
  await page.waitForTimeout(2200);                                  // (a new run)
  // 120 BPM, every other press held long and handled while the page is busy for 250 ms
  for (let i = 0; i < 6; i++) {
    const t0 = Date.now();
    if (i % 2) await page.evaluate(() => { setTimeout(() => { const s = performance.now(); while (performance.now() - s < 250) { /* busy drawing */ } }, 0); });
    await page.mouse.down();
    await page.waitForTimeout(i % 2 ? 300 : 40);
    await page.mouse.up();
    await page.waitForTimeout(Math.max(0, 500 - (Date.now() - t0)));
  }
  // the tempo of the presses as the page took them by their own time (a loaded test machine sends
  // them a little late itself): the busy page and the long holds must not pull it off that
  await expect.poll(() => bpm(page)).toBeGreaterThanOrEqual(100);
  const pressed = await page.evaluate(() => { const t = (window as any).__luxdmx.tapTimes as number[]; return 60 * (t.length - 1) / (t[t.length - 1] - t[0]); });
  expect(Math.abs(await bpm(page) - pressed)).toBeLessThanOrEqual(3);
  expect(await bpm(page)).toBeLessThanOrEqual(128);
  // its key (N) the same
  await page.evaluate(() => { (window as any).__luxdmx.show.settings.bpm = 90; });
  await page.waitForTimeout(2200);
  for (let i = 0; i < 5; i++) { const t0 = Date.now(); await page.keyboard.press('n'); await page.waitForTimeout(Math.max(0, 500 - (Date.now() - t0))); }
  // (by the presses' own times again: a loaded machine sends the keys a little late, 111 was seen)
  await expect.poll(() => bpm(page)).toBeGreaterThanOrEqual(100);
  const keyed = await page.evaluate(() => { const t = (window as any).__luxdmx.tapTimes as number[]; return 60 * (t.length - 1) / (t[t.length - 1] - t[0]); });
  expect(Math.abs(await bpm(page) - keyed)).toBeLessThanOrEqual(3);
  expect(await bpm(page)).toBeLessThanOrEqual(128);
});

test('a list fader on Live starts its list from 0 and lets it go at 0, as the console fader does', async ({ page }) => {
  await djShow(page);
  const id = await page.evaluate(() => { const a = (window as any).__luxdmx; const l = a.show.cueLists[0]; a.engine.release(l.id, 0); return l.id; });
  const f = tile(page, `lvl-${id}`);
  await f.scrollIntoViewIfNeeded();
  await expect(f).toHaveAttribute('aria-valuenow', '0');              // a list that isn't playing sits at 0
  await f.focus();
  await page.keyboard.press('End');
  await expect.poll(() => page.evaluate((x) => (window as any).__luxdmx.engine.isOn(x), id)).toBe(true);
  await expect(f).toHaveAttribute('aria-valuenow', '100');
  await expect.poll(async () => (await channels(0, 24)).some((v) => v > 0)).toBe(true);
  await page.keyboard.press('Home');
  await expect.poll(() => page.evaluate((x) => (window as any).__luxdmx.engine.isOn(x), id)).toBe(false);
  await expect(f).toHaveAttribute('aria-valuenow', '0');
  // let go by its fader: GO plays it at full again
  await page.evaluate((x) => (window as any).__luxdmx.go(x), id);
  await expect.poll(() => page.evaluate((x) => (window as any).__luxdmx.engine.status(x).master, id)).toBe(1);
});

test('a double tap on Blackout or Fade out is one press', async ({ page }) => {
  await djShow(page);
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.ownPages()[0].widgets.push({ id: 'bo', type: 'special', do: 'blackout', label: 'BO' }); a.markDirty(0); });
  await page.locator('.live .tile.cue').first().click();
  await expect.poll(async () => (await channels(0, 3)).some((v) => v > 0)).toBe(true);
  const bo = tile(page, 'bo');
  await bo.scrollIntoViewIfNeeded();
  await bo.dblclick();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(true);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(true);
  await page.waitForTimeout(200);
  await bo.click();                                                  // a press later: back
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(false);
  const fade = tile(page, 'fade');
  await fade.scrollIntoViewIfNeeded();
  await fade.dblclick();
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => (window as any).__luxdmx.gmFade?.to)).toBe(0);   // still going out
  expect(await gm(page)).toBeLessThan(0.9);
});

test('Blackout on the top bar is a press Put back brings back from', async ({ page }) => {
  await djShow(page);
  await page.locator('.live .tile.cue').first().click();
  const list = await page.evaluate(() => { const a = (window as any).__luxdmx; return a.show.cueLists.find((l: any) => a.engine.isOn(l.id)).id; });
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  await page.locator('.top').getByRole('button', { name: 'Blackout' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(true);
  await expect.poll(() => channels(0, 24)).toEqual(Array(24).fill(0));
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.strip').getByRole('button', { name: 'As it was before' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(false);
  // back to the look before the Blackout, not to the stage before the look (the press was skipped)
  await expect.poll(() => page.evaluate((x) => (window as any).__luxdmx.engine.isOn(x), list)).toBe(true);
  await expect.poll(async () => (await channels(0, 24)).some((v) => v > 0)).toBe(true);
});

test('a reload in the middle of Fade out: the fade goes on to dark, and the next press brings back the level it left', async ({ page }) => {
  await djShow(page);
  await page.locator('.live .tile.cue').first().click();
  await page.evaluate(() => { (window as any).__luxdmx.grandMaster = 0.8; });
  const list = await page.evaluate(() => { const a = (window as any).__luxdmx; const l = a.show.cueLists[1] ?? a.show.cueLists[0]; if (!a.engine.isOn(l.id)) a.setMaster(l.id, 0.4); return a.engine.isOn(l.id) ? '' : l.id; });
  await page.waitForTimeout(300);
  await tile(page, 'fade').scrollIntoViewIfNeeded();
  await tile(page, 'fade').click();
  await page.waitForTimeout(1500);
  // where the fade is and how long it has left, on the wall clock (a reload on a loaded machine
  // takes seconds of the 5 s fade: the check goes by where it should be when it's read)
  const pre = await page.evaluate(() => { const a = (window as any).__luxdmx, f = a.gmFade; return { gm: a.grandMaster as number, left: f.start + f.dur - performance.now(), at: Date.now() }; });
  await page.reload();
  await expect(page.locator('.live')).toBeVisible();
  // R53-1: back as the page shows up, never at full meanwhile (it read 1 while the start waited on
  // the durable record), and where the fade is by now
  const post = await page.evaluate(() => { const a = (window as any).__luxdmx; return { gm: a.grandMaster as number, to: a.gmFade?.to as number | undefined, at: Date.now() }; });
  const want = pre.gm * Math.max(0, 1 - (post.at - pre.at) / pre.left);
  expect(post.gm).toBeLessThan(0.75);                                        // not jumped back up
  expect(post.gm).toBeLessThanOrEqual(pre.gm + 0.01);
  expect(Math.abs(post.gm - want)).toBeLessThan(0.06);                       // on its way, where it would be by now
  if (post.at - pre.at < pre.left - 300) { expect(post.to).toBe(0); expect(post.gm).toBeGreaterThan(0); }   // still going
  await expect.poll(() => gm(page), { timeout: 7000 }).toBe(0);
  if (list) expect(await page.evaluate((x) => (window as any).__luxdmx.engine.status(x).master, list)).toBeCloseTo(0.4);   // a stopped list's level kept
  await tile(page, 'fade').scrollIntoViewIfNeeded();
  await tile(page, 'fade').click();
  await expect.poll(() => gm(page), { timeout: 7000 }).toBeCloseTo(0.8, 2);
});
