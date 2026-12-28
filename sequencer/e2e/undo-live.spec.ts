// R45-1: Undo never takes the look on stage away without a word. On Live the top bar's arrow does
// what Ctrl+Z does there (it refuses a step that takes cues out); in Program an Undo that would take
// the playing look out asks first, and Redo right after puts it back on stage. Measured on the wire.
import { openConnected, patch, channels, skipClock, wireLikePage, test, expect } from './helpers';

test('the arrow on Live refuses, Program asks, Redo puts the look back on stage', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgbw', 2, 0, 'PAR');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  // (no looks yet: the GO bar offers them, R45-10)
  await page.locator('.live .strip').getByRole('button', { name: 'Make starter looks' }).click();
  await expect(page.locator('.toast')).toContainText('starter looks');
  await page.keyboard.press('1');
  await expect.poll(() => channels(0, 1)).not.toEqual([0]);
  await skipClock(page, 5);                                                // (its fade done)
  await wireLikePage(page, 0, 0, 10);
  const lit = await channels(0, 10);
  expect(lit[0]).toBeGreaterThan(100);
  // the arrow on Live: refused, the stage as it is
  await page.locator('.top').getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('That would take cues out of the show: do it in Program');
  await skipClock(page, 3); await wireLikePage(page, 0, 0, 10);
  expect(await channels(0, 10)).toEqual(lit);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues.length)).toBe(10);
  // in Program: it asks
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  await page.locator('body').click({ position: { x: 5, y: 300 } }).catch(() => {});
  await page.keyboard.press('Control+z');
  const ask = page.getByRole('dialog', { name: /^Undo takes "Warm wash"/ });
  await expect(ask).toContainText('Redo right after puts it back on stage');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await skipClock(page, 3); await wireLikePage(page, 0, 0, 10);
  expect(await channels(0, 10)).toEqual(lit);
  await page.locator('.top').getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('dialog', { name: /^Undo takes/ }).getByRole('button', { name: 'Undo anyway' }).click();
  await expect.poll(() => channels(0, 1)).toEqual([0]);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0]?.cues.length ?? 0)).toBe(0);
  // Redo: the looks back, "Warm wash" on stage again, the same on the wire
  await page.keyboard.press('Control+Shift+z');
  await expect(page.locator('.toast')).toContainText('is on stage again');
  await skipClock(page, 3);
  await expect.poll(() => channels(0, 10)).toEqual(lit);
});
