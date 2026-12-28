// R45-2: every show has a strobe limit unless it says otherwise (3 a second); Live says it beside the
// page's Drop, and a tap there changes it. The Drop measured on the wire, in a new show.
import { openConnected, patch, history, test, expect } from './helpers';

async function onsets(since: number) {
  const h = (await history(0, 1)).filter(([t]) => t >= since);
  const out: number[] = [];
  for (let k = 1; k < h.length; k++) if (h[k][1] > 127 && h[k - 1][1] <= 127) out.push(h[k][0]);
  return out;
}
const gaps = (o: number[]) => o.slice(1).map((t, i) => t - o[i]);

test('a new show: the Drop strobes at 3 a second at most on the wire, the chip says so and changes it', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.strobeMax)).toBeUndefined();
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const chip = page.locator('.live').getByRole('button', { name: /^Strobe limit: 3 a second/ });
  await expect(chip).toHaveText('Strobe ≤ 3/s');
  // hold the Drop (') and count the flashes on the box
  const since = Math.max(0, ...(await history(0, 1)).map(([t]) => t));
  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.down("'");
  await expect.poll(async () => (await onsets(since)).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(5);
  await page.keyboard.up("'");
  const g = gaps(await onsets(since));
  expect(Math.min(...g)).toBeGreaterThanOrEqual(1000 / 3 - 30);          // (a frame of slack, 25 ms at 40 fps)
  // the chip: no limit (empty), said in orange, and kept in the show
  await chip.click();
  const d = page.getByRole('dialog', { name: 'Strobe at most' });
  await d.getByLabel('Flashes a second (0 to 20)').fill('');
  await d.getByRole('button', { name: 'Set the limit' }).click();
  await page.getByRole('dialog', { name: 'Faster than 3 flashes a second?' }).getByRole('button', { name: 'Take the limit away' }).click();
  await expect(page.locator('.live .strobelim')).toHaveText('Strobe no limit');
  await expect(page.locator('.live .strobelim')).toHaveClass(/open/);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.strobeMax)).toBe(1);
});
