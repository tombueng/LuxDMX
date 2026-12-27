// A browser too old for the app (R42-10): public/too-old.js, a plain script before the app's own
// code, finds what the build needs missing (ES2022 bits, CSS color-mix(), :has(), container
// queries), says so in the page and the app doesn't start. Here the old browser is made by taking
// those away in an init script (no old Safari to run): what's verified is the check and the
// message, not how an old WebKit fails without it.
import { test, expect } from './helpers';

test('a browser without color-mix() is told it is too old, and with which versions it works; the app does not start', async ({ page }) => {
  await page.addInitScript(() => {
    const real = CSS.supports.bind(CSS);
    (CSS as any).supports = (a: string, b?: string) => (String(b ?? a).includes('color-mix') ? false : b === undefined ? real(a) : real(a, b));
  });
  await page.goto('/');
  const msg = page.locator('[data-too-old]');
  await expect(msg).toBeVisible();
  await expect(msg).toHaveAttribute('role', 'alert');
  await expect(msg).toContainText('This browser is too old for the LuxDMX Sequencer');
  await expect(msg).toContainText('Safari 16.2');
  await expect(msg).toContainText('Chrome or Edge 111');
  await expect(msg).toContainText('Missing here: CSS color-mix');
  await expect(page.locator('.app')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__luxdmxTooOld)).toEqual(['CSS color-mix']);
});

test('an old iPad (no structuredClone, no Array.at): told how to update, or to use a computer', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5, configurable: true });
    (window as any).structuredClone = undefined;
    (Array.prototype as any).at = undefined;
  });
  await page.context().addInitScript(() => Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (iPad; CPU OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1', configurable: true }));
  await page.goto('/');
  const msg = page.locator('[data-too-old]');
  await expect(msg).toContainText('Settings, General, Software Update');
  await expect(msg).toContainText('structuredClone, Array.at');
  await expect(page.locator('.app')).toHaveCount(0);
});

test('a browser new enough: no message, the app starts', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.app')).toBeVisible();
  await expect(page.locator('[data-too-old]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__luxdmxTooOld)).toBeUndefined();
});
