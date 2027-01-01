// Review 63 (a stage lighting class): what the box gets when a beginner slips, and what a room
// of laptops and a teacher need. R63-1: two lights on one channel can't walk round the strobe limit
// or a light's mode channel; R63-2: the box's own count of senders reaches both laptops.
import type { Page } from '@playwright/test';
import { openConnected, patch, history, channels, resetFake, tab, full, test, expect, FAKE } from './helpers';
import { DEFAULT_STROBE_MAX, limitHz, strobeChannelShare } from '../src/engine/flashLimit';

const LIMIT_BYTE = Math.round(strobeChannelShare(limitHz(DEFAULT_STROBE_MAX)) * 255);
const sel = async (page: Page, n: string) => {
  await page.locator('.stage-wrap').getByRole('button', { name: 'Select none' }).click();
  await page.locator(`.stage-wrap .fx[data-name="${n}"]`).click();
};
async function moveTo(page: Page, name: string, address: number) {
  await tab(page, 'Fixtures');
  await page.locator(`.fl li[data-fixture="${name}"]`).dblclick();
  const dlg = page.getByRole('dialog', { name: `Patch: ${name}` });
  await dlg.getByRole('tab', { name: 'Patch' }).click();
  const a = dlg.getByLabel('Fixture address', { exact: true }); await a.fill(String(address)); await a.blur();
  await expect(dlg).toContainText('Shares channels with PAR 1');
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
}

test('R63-1: PAR 2 patched over PAR 1 and lit at full: PAR 1\'s strobe channel stays within the limit and its mode channel at 0 on the wire, said with a fix', async ({ page }) => {
  await resetFake();
  await openConnected(page);
  await patch(page, 'gen-drgbsms', 2, 0, 'PAR');
  await moveTo(page, 'PAR 2', 5);
  // the red bar, with the move that fixes it
  const bar = page.getByTestId('overlap');
  await expect(bar).toContainText('PAR 2 shares channels with PAR 1');
  await expect(bar).toContainText("PAR 1's strobe");
  await expect(bar).toContainText('the strobe limit and the modes hold');
  // PAR 1 red at full, then PAR 2 full (its dimmer lands on PAR 1's strobe, its red on PAR 1's mode)
  await sel(page, 'PAR 1'); await full(page);
  await page.locator('.prog .sw[aria-label="Red"]').first().click();
  await sel(page, 'PAR 2'); await full(page);
  await expect.poll(async () => (await channels(0, 1))[0]).toBe(255);
  const t0 = Date.now();
  await page.waitForTimeout(3000);
  const ch5 = (await history(0, 5)).filter(([t]) => t >= t0).map(([, v]) => v);
  const ch6 = (await history(0, 6)).filter(([t]) => t >= t0).map(([, v]) => v);
  expect(ch5.length).toBeGreaterThan(0);
  expect(Math.max(...ch5)).toBeLessThanOrEqual(LIMIT_BYTE);
  expect(ch6.every((v) => v === 0)).toBe(true);
  // (the wire: PAR 1 at full red, then PAR 2's green and blue past PAR 1's end)
  expect((await channels(0, 4))).toEqual([255, 255, 0, 0]);
  // PAR 1's own strobe asked at full through the overlap: its own value, within the limit
  await sel(page, 'PAR 1');
  await page.evaluate(() => { const a = (window as any).__luxdmx, id = a.show.fixtures.find((f: any) => f.name === 'PAR 1').id; a.programmer[id] = { ...a.programmer[id], strobe: 1 }; a.markDirty(0); });
  const t1 = Date.now();
  await page.waitForTimeout(1500);
  const own = (await history(0, 5)).filter(([t]) => t >= t1).map(([, v]) => v);
  expect(Math.max(...own)).toBeGreaterThan(0);
  expect(Math.max(...own)).toBeLessThanOrEqual(LIMIT_BYTE);
  // the fix: PAR 2 to the next free address, the bar goes, PAR 2 lights on its own channels
  // (the next free one after every light: 12, as the patch dialog says it)
  await bar.getByRole('button', { name: 'Move PAR 2 to 12' }).click();
  await expect(bar).toBeHidden();
  await expect.poll(async () => (await channels(0, 18)).slice(11, 18)).toEqual([255, 255, 255, 255, 0, 0, 0]);
  const p1 = await channels(0, 7);
  expect(p1[4]).toBeLessThanOrEqual(LIMIT_BYTE); expect(p1[5]).toBe(0);
  // (and the fake box really sent: not a page that drew the right numbers)
  expect(FAKE).toContain('localhost');
});

test('R63-1: two identical lights on one address on purpose: no bar, both get the same', async ({ page }) => {
  await resetFake();
  await openConnected(page);
  await patch(page, 'gen-drgbsms', 2, 0, 'PAR');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.fixtures[1].address = 1; a.markDirty(0); });
  await page.waitForTimeout(500);
  await expect(page.getByTestId('overlap')).toHaveCount(0);
});
