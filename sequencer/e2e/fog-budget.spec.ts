// The fog limit on the wire (R41-5): a look's fog counts in the same budget as the Fog button, the
// fog channel goes to 0 when it's used up, and Live says so.
import { openConnected, patch, channels, skipClock, test, expect } from './helpers';

test('R41-5: a Smoke look left up: 30 s of fog, then 0 on the wire; Live says "Fog held"; the share free again, it fogs again', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-fog', 1, 0, 'Fog');
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  // a look with the fog machine at full (the way a DJ builds a "Smoke" look while busking)
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    a.selectAll(); a.set({ intensity: 1, fog: 1 });
    a.record(); a.clearProgrammer();
    a.selected = [];
  });
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live .tile.cue').first().click();
  await expect.poll(() => channels(0, 2)).toEqual([255, 255]);
  // 40 s with it up (skipped): the machine has had its 30 s
  await skipClock(page, 40);
  await expect.poll(() => channels(0, 2)).toEqual([0, 255]);            // fog 0, the light stays
  await expect(page.locator('.live .chip.fogheld')).toContainText('Fog held');
  await expect(page.locator('.toast', { hasText: 'Fog held back: 30 s in 5 min is its limit' })).toBeVisible();
  // the Fog button finds the same share used up
  await page.evaluate(() => (window as any).__luxdmx.fogOn('t', [(window as any).__luxdmx.show.fixtures[0].id], 1, 5));
  await expect(page.locator('.toast', { hasText: 'Fog holds back' })).toBeVisible();
  // five minutes on, the first fog has left the window: the look fogs again
  await skipClock(page, 300);
  await expect.poll(() => channels(0, 1)).toEqual([255]);
  await expect(page.locator('.live .chip.fogheld')).toHaveCount(0);
});
