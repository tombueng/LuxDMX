// What review 9 ran into: a church volunteer's locked page, a theatre volunteer running a play.
import { lockPage, openConnected, patch, resetFake, test, expect, startTemplate } from './helpers';

test.beforeEach(async () => { await resetFake(); });

// Locked for the service: no "Show it off" (a kid tapped it and the church got a techno beat)
test('a locked page has no Show it off, and the demo refuses while locked', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 3, 0, 'P');
  const so = page.locator('.stage-wrap').getByRole('button', { name: 'Show it off' });
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(so.first()).toBeVisible();
  await lockPage(page);
  await expect(so).toHaveCount(0);
  const before = await page.evaluate(() => (window as any).__luxdmx.show.timeline?.items.length ?? 0);
  await page.evaluate(async () => (await import('/src/ui/showOff.ts')).showOff());
  await expect(page.locator('.toast', { hasText: 'Locked for the show' })).toBeVisible();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.timeline?.items.length ?? 0)).toBe(before);
  expect(await page.evaluate(() => (window as any).__luxdmx.timeline.playing)).toBe(false);
});

// A play on Live: Release wants holding, no Auto GO or Tap, and the page's effects have no letters
test('a play: Release wants holding, no Auto GO or Tap, no letter keys on effects and lists', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const strip = page.locator('.live .strip');
  await expect(strip).toBeVisible();
  await expect(strip.getByLabel('Auto GO')).toHaveCount(0);
  await expect(strip.getByRole('button', { name: /^Tap the tempo/ })).toHaveCount(0);
  await page.keyboard.press('Space');
  const running = () => page.evaluate(() => { const a = (window as any).__luxdmx; return a.engine.status(a.liveList.id).running; });
  await expect.poll(running).toBe(true);
  const rel = strip.getByRole('button', { name: 'Release', exact: true });
  await rel.click();
  await expect(page.locator('.toast', { hasText: 'hold it a moment' })).toBeVisible();
  expect(await running()).toBe(true);
  const b = (await rel.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down(); await page.waitForTimeout(600); await page.mouse.up();
  await expect.poll(running).toBe(false);
  // the page made for a play: no letter on an effect or a list, Release all and Fade out want holding
  const keys = await page.evaluate(async () => {
    const { buskingPage } = await import('/src/content/busking.ts');
    const a = (window as any).__luxdmx, p = buskingPage(a.show, a.liveList.id);
    return { keyed: p.widgets.filter((w: any) => w.key && (w.type === 'effect' || w.type === 'list')).length, held: p.widgets.filter((w: any) => w.hold).map((w: any) => w.do) };
  });
  expect(keys).toEqual({ keyed: 0, held: ['fadeOut', 'releaseAll'] });
});
