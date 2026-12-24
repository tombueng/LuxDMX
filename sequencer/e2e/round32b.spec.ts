// Round 32, batch B (review 32: a festival stage with guests, and a first-timer from zero), on the
// fake box. The way to a show of one's own stays in sight on the demo; Add in an empty show; a show
// from the Shows list that names other boxes; bright for the sun; guest mode and the house version;
// a guest's show fitted onto the house rig; finding the box; the words a beginner doesn't know.
import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { channels, expect, keptValue, lockPage, newBlankShow, openConnected, patch, resetFake, startTemplate, test } from './helpers';

test.beforeEach(async () => { await resetFake(); });

const app = <T>(page: Page, f: (a: any) => T) => page.evaluate((src) => (0, eval)(src)((window as any).__luxdmx), f.toString()) as Promise<T>;
const AXE = fs.readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
async function contrast(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || (a.effect?.getComputedTiming().iterations ?? 1) === Infinity), undefined, { timeout: 3000 }).catch(() => {});
  await page.addScriptTag({ content: AXE });
  return page.evaluate(async () => (await (window as any).axe.run(document, { resultTypes: ['violations'] })).violations.map((v: any) => `${v.id}: ${v.nodes.slice(0, 4).map((n: any) => `${n.target.join(' ')} ${n.any?.[0]?.message ?? ''}`).join(' | ')}`));
}

test('R32-7 bright for the sun: a light screen with black words and a bigger GO, kept after a reload, axe clean on Live and Program; Dim and Sun never together', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Band');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const sun = page.locator('.live').getByRole('button', { name: 'Bright for the sun' });
  const goSize = () => page.locator('.strip .go').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const before = await goSize();
  await sun.click();
  await expect(sun).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveClass(/\bsun\b/);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(238, 240, 243)');
  expect(await goSize()).toBeGreaterThan(before);
  expect(await keptValue(page, 'luxdmx.seq.sun')).toBe(true);
  expect(await contrast(page), 'live, sun').toEqual([]);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/\bsun\b/);
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  expect(await contrast(page), 'program, sun').toEqual([]);
  await page.locator('.top .modes').getByRole('tab', { name: 'Console' }).click();
  expect(await contrast(page), 'console, sun').toEqual([]);
  await page.locator('.top .modes').getByRole('tab', { name: 'Timeline' }).click();
  expect(await contrast(page), 'timeline, sun').toEqual([]);
  await page.locator('.top .show').click();
  expect(await contrast(page), 'shows, sun').toEqual([]);
  await page.keyboard.press('Escape');
  // the moon switches the sun off, the sun the moon
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: 'Dim the screen' }).click();
  await expect(page.locator('html')).toHaveClass(/\bdim\b/);
  await expect(page.locator('html')).not.toHaveClass(/\bsun\b/);
  expect(await keptValue(page, 'luxdmx.seq.sun')).toBe(false);
  await sun.click();
  await expect(page.locator('html')).not.toHaveClass(/\bdim\b/);
  // locked too: the sun is there and takes it back
  await lockPage(page);
  await page.locator('.live').getByRole('button', { name: 'Bright for the sun' }).click();
  await expect(page.locator('html')).not.toHaveClass(/\bsun\b/);
});
