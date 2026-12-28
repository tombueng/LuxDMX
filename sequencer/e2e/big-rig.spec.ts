// Review 46's big rig (e2e/bigRig.ts: 173 lights on 8 universes, 300 cues with every light, 4.9 MB
// as text), reloaded and clicked (R46-1, R46-9). The reload took 6.4 s to the fixture list with
// 4.7 s of long tasks; every click in the list after it froze the page for half a second (the
// whole show made into text through its proxies, to see whether the click changed it).
import { test, expect, openConnected, stored, tab } from './helpers';
import { buildRig, instrument } from './bigRig';

test('the big rig: a reload gets the list up, and picking in it freezes nothing', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(instrument);
  await openConnected(page);
  await buildRig(page);
  await stored(page, 30_000);
  const t0 = Date.now();
  await page.reload();
  await tab(page, 'Fixtures');
  await expect(page.locator('.fl li.oitem').first()).toBeVisible({ timeout: 30_000 });
  const tList = Date.now() - t0;
  // the show as it opened: its text is the plain show's (made before it was a $state)
  expect(await page.evaluate(() => { const a = (window as any).__luxdmx; return a.lastSnap === a.showJson() && a.show.fixtures.length; })).toBe(173);
  // (the pieces made in the background meanwhile; then a pick costs nothing)
  await page.waitForTimeout(3000);
  const n0 = await page.evaluate(() => (window as any).__lt.length);
  for (const i of [3, 40, 90]) await page.locator('.fl li.oitem').nth(i).click();
  await page.locator('.side .tabs').getByRole('tab', { name: 'Groups' }).click();
  await page.locator('.side .tabs').getByRole('tab', { name: 'Fixtures' }).click();
  await page.waitForTimeout(800);                                   // (past the compare a click booked, had it booked one)
  const lt = await page.evaluate((n0) => ((window as any).__lt as { d: number }[]).slice(n0).map((e) => Math.round(e.d)), n0);
  console.log('big rig: list after reload', tList, 'ms; long tasks after the picks', JSON.stringify(lt));
  expect(tList).toBeLessThan(20_000);                                // (6.4 s before, 3.2 s now: generous)
  expect(Math.max(0, ...lt)).toBeLessThan(250);                      // (488 ms each before)
  expect(await page.evaluate(() => (window as any).__luxdmx.savePending)).toBe(false);
});
