// R44-2 (SAFETY) and R44-7: a no-name light found with the channel wizard. Its first channel is a
// dimmer with a strobe in the top part, like the Lixada's (0-7 off, 8-134 dimmer, 135-239 strobe,
// 240-255 full). Gentle mode capped the dimmer at 102, so the strobe was never seen and the type was
// saved as a plain dimmer: full sent 255, the light strobed. Now the dimmer gets one walk at its real
// value (the colours stay gentle) and the strobe part is named; Add then takes the address the light
// was tried on (101, not 1) and one light (not 4).
import type { Page } from '@playwright/test';
import { test, expect, openConnected, resetFake, channels, tab, openLibrary } from './helpers';

const addDialog = (page: Page) => page.getByRole('dialog', { name: 'Add fixtures' });
async function wizardAt(page: Page, address: number, n: number) {
  await page.addInitScript(() => localStorage.removeItem('luxdmx.seq.gentletry'));      // (gentle, as on a fresh browser)
  await resetFake();
  await openConnected(page);
  await tab(page, 'Fixtures');
  await openLibrary(page);
  await addDialog(page).getByRole('button', { name: 'Make my own…' }).click();
  const ed = page.getByRole('dialog', { name: 'New fixture type' });
  await ed.getByLabel('Model').fill('Mini wash');
  await ed.getByRole('button', { name: 'Find the channels on the fixture…' }).first().click();
  const wz = page.getByRole('dialog', { name: 'Find the channels' });
  await wz.getByLabel('Start address').fill(String(address));
  await wz.getByLabel('Channels', { exact: true }).fill(String(n));
  await wz.getByRole('button', { name: 'Start', exact: true }).click();
  return { ed, wz };
}
const mode = (page: Page) => page.evaluate(() => { const a = (window as any).__luxdmx, f = a.show.fixtures.at(-1); return { address: f.address, chs: a.modeOf(f.id).channels }; });

test('the dimmer is walked to the top at its real value: the strobe part is named, full stays out of it, Add lands at 101', async ({ page }) => {
  const { ed, wz } = await wizardAt(page, 101, 3);
  await wz.getByRole('button', { name: 'Dimmer', exact: true }).click();
  await expect(wz).toContainText('Many cheap lights flash (strobe) or jump to full in the top part of their dimmer');
  // its real value goes out (gentle would have been 80 for 200)
  await wz.getByLabel('Test value').fill('200');
  await expect.poll(async () => (await channels(0, 101))[100]).toBe(200);
  const walk = wz.getByLabel('Its values');
  await wz.getByLabel('Test value').fill('135');
  await walk.getByRole('button', { name: 'Flashing starts at 135' }).click();
  await wz.getByLabel('Test value').fill('240');
  await walk.getByRole('button', { name: 'Full and steady from 240' }).click();
  await wz.getByRole('button', { name: 'Next channel' }).click();
  await wz.getByRole('button', { name: 'Red', exact: true }).click();
  await wz.getByRole('button', { name: 'Green', exact: true }).click();
  await expect(wz).toBeHidden();
  await ed.getByRole('button', { name: 'Save type' }).click();
  // R44-7: where it was tried, one of it
  await expect(addDialog(page).getByLabel('Start address')).toHaveValue('101');
  await expect(addDialog(page).getByLabel('How many')).toHaveValue('1');
  await addDialog(page).getByRole('button', { name: /^Add 1 × / }).click();
  await expect(addDialog(page)).toBeHidden();
  const m = await mode(page);
  expect(m.address).toBe(101);
  expect(m.chs[0].ranges.map((r: any) => [r.from, r.to, r.kind])).toEqual([[0, 134, 'other'], [135, 239, 'strobe'], [240, 255, 'open']]);
  expect(m.chs[0].span).toEqual([0, 134]);
  // full on the light: the top of its dimmer part, never in the strobe
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.selected = [a.show.fixtures.at(-1).id]; a.set({ intensity: 1 }); });
  await expect.poll(async () => (await channels(0, 101))[100]).toBe(134);
});

test('a plain dimmer: "It never flashes" only once the slider was at the top', async ({ page }) => {
  const { wz } = await wizardAt(page, 20, 2);
  await wz.getByRole('button', { name: 'Dimmer', exact: true }).click();
  const never = wz.getByRole('button', { name: 'It never flashes: next channel' });
  await expect(never).toBeDisabled();
  await wz.getByLabel('Test value').fill('180');
  await expect(never).toBeDisabled();
  await wz.getByLabel('Test value').fill('255');
  await expect.poll(async () => (await channels(0, 20))[19]).toBe(255);
  await expect(never).toBeEnabled();
  await never.click();
  await expect(wz.getByText('Channel 2 of 2')).toBeVisible();
});

test('stopped before the dimmer was walked: it says so', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('luxdmx.seq.gentletry'));
  await resetFake();
  await openConnected(page);
  await tab(page, 'Fixtures');
  await openLibrary(page);
  await addDialog(page).getByRole('button', { name: 'Make my own…' }).click();
  const ed = page.getByRole('dialog', { name: 'New fixture type' });
  await ed.getByLabel('Start from a usual layout').selectOption('gen-drgbws');
  await ed.getByRole('button', { name: 'Check them on the fixture…' }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'The rest is right, done' }).click();
  await expect(page.locator('.toast')).toContainText("Channel 1 (dimmer) wasn't tried to the top");
});
