// All channels: every channel's DMX value is shown and typed straight in (a light that wants exactly
// 178 on one channel and 90 on another); a pyro node's channels are shown, not taken (the app writes them).
import { openConnected, patch, selectAll, channels, test, expect } from './helpers';

test('All channels: each value shown in a number field, typed in goes out exactly, × lets go', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover8', 1, 0, 'Head');
  await selectAll(page);
  await page.getByText('All channels').click();
  const ch = page.locator('#pg-all-ch .ch');
  await expect(ch.first()).toBeVisible();
  const f1 = ch.nth(0).locator('input[type=number]'), f2 = ch.nth(1).locator('input[type=number]');
  await expect(f1).toBeVisible(); await expect(f2).toBeVisible();
  await f1.fill('178'); await f1.press('Enter');
  await f2.fill('90'); await f2.press('Enter');
  await expect.poll(async () => (await channels(0, 2))).toEqual([178, 90]);
  // the field and the slider both say what's held
  await expect(f1).toHaveValue('178');
  await expect(ch.nth(0).locator('input[type=range]')).toHaveValue('178');
  // out of range is clamped, not refused: 300 is 255
  await f2.fill('300'); await f2.press('Enter');
  await expect.poll(async () => (await channels(0, 2))[1]).toBe(255);
  // let go of the first: it goes back to what the show has
  await ch.nth(0).getByRole('button', { name: /let go/i }).or(ch.nth(0).locator('button.x')).first().click();
  await expect.poll(async () => (await page.evaluate(() => { const a = (window as any).__luxdmx; return a.programmer[a.show.fixtures[0].id]?.raw?.['0']; }))).toBeUndefined();
});

test('a pyro node in All channels: what goes out shown, nothing typed in, the reason said', async ({ page }) => {
  await openConnected(page);
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    a.show.fixtures.push({ id: 'N1', name: 'Node', typeId: 'ofw-node24', mode: '26 ch', universe: 100, address: 1, x: 0.5, y: 0.2 });
    a.markDirty(0); a.checkpoint();
  });
  await selectAll(page);
  await page.getByText('All channels').click();
  await expect(page.locator('#pg-all-ch .note')).toContainText('Safety goes to 178 and Key to 90');
  const first = page.locator('#pg-all-ch .ch').first();
  await expect(first.locator('input[type=number]')).toBeDisabled();
  await expect(first.locator('input[type=range]')).toBeDisabled();
});
