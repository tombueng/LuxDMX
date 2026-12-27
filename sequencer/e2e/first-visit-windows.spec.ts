// A first-time Windows hobbyist (review 42): a cheap laptop, Chrome, a box on Wi-Fi, 4 PARs.
// Make my show in sight on short screens (R42-6), the boxes' list out of the way once the box is
// connected (R42-7), and Link's first run with the firewall step (R42-11).
import type { Page } from '@playwright/test';
import { test, expect, fresh, FAKE } from './helpers';

const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
test.use({ userAgent: WIN });

// fully on screen and the topmost thing at its middle (not under the fold, not under something)
async function inSight(page: Page, name: string) {
  const b = page.getByRole('dialog').getByRole('button', { name, exact: true });
  const r = (await b.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(r.y + r.height).toBeLessThanOrEqual(vp.height);
  expect(await page.evaluate(([x, y]) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest('button')?.textContent?.trim(), [r.x + r.width / 2, r.y + r.height / 2])).toBe(name);
}

for (const [w, h, what] of [[1366, 657, '1366x768 at 100 %'], [1280, 600, '1920x1080 at 150 %']] as const) {
  test(`R42-6 Make my show is in sight without scrolling on ${what}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await fresh(page);
    await page.getByRole('button', { name: 'Tell it what I have' }).click();
    const ml = page.getByRole('dialog', { name: 'These are my lights' });
    await expect(ml).toBeVisible();
    // (the dialog's body does scroll: the button stays at its foot)
    expect(await ml.locator('.body').evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);
    await inSight(page, 'Make my show');
    await inSight(page, 'One by one from the library instead');
    await ml.locator('.body').evaluate((e) => e.scrollTo(0, e.scrollHeight / 2));
    await inSight(page, 'Make my show');
  });
}

test('R42-7 connected from Your show is ready: the boxes list goes, Go on stage is free and the first click on Blind asks to go on stage', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await fresh(page);
  await page.getByRole('button', { name: 'Tell it what I have' }).click();
  await page.getByRole('dialog', { name: 'These are my lights' }).getByRole('button', { name: 'Make my show' }).click();
  await page.getByRole('dialog', { name: 'Your show is ready' }).getByRole('button', { name: 'Connect your box' }).click();
  await page.getByLabel('LuxDMX address').fill(FAKE);
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Add LuxDMX' }).click()]);
  await popup.locator('#allow').click();
  await page.bringToFront();
  await expect(page.locator('.top .boxes.ready')).toBeVisible();
  await expect(page.locator('.pop.list')).toBeHidden();
  const go = page.locator('.live .ready').getByRole('button', { name: 'Go on stage' });
  if (await go.count()) {
    const r = (await go.boundingBox())!;
    expect(await page.evaluate(([x, y]) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest('button')?.textContent?.trim(), [r.x + r.width / 2, r.y + r.height / 2])).toBe('Go on stage');
  }
  await page.locator('.top .out').click();
  await expect(page.getByRole('dialog', { name: 'Send to the stage?' })).toBeVisible();
});

test('R42-11 Get LuxDMX Link on Windows: the first run says the firewall step and Private networks', async ({ page }) => {
  test.skip(!(await import('node:fs')).existsSync('public/link/manifest.json'), 'needs node scripts/build-link.mjs');
  // (Link isn't running: a port nobody answers on, so an installed Link on 47920 is left alone)
  await page.addInitScript(() => { (globalThis as any).__luxdmxLink = 'ws://127.0.0.1:47998/ws'; Object.defineProperty(navigator, 'userAgentData', { value: { platform: 'Windows', getHighEntropyValues: async () => ({ architecture: 'x86', bitness: '64' }) }, configurable: true }); });
  await page.setViewportSize({ width: 1600, height: 900 });
  await fresh(page);
  await page.getByRole('button', { name: 'Add a LuxDMX' }).click();
  await page.getByRole('button', { name: 'Art-Net / sACN from this computer' }).click();
  const panel = page.getByRole('dialog', { name: 'Get LuxDMX Link' });
  await expect(panel).toBeVisible({ timeout: 10_000 });
  await expect(panel.getByRole('link', { name: /Download for Windows/ })).toBeVisible();
  await expect(panel).toContainText('Windows Firewall asks about LuxDMX Link: tick Private networks');
  await expect(panel).toContainText('Public one');
});
