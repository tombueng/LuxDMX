// Rig costs and parts list: from Ctrl+K on a small rig (two spot heads, four PARs, a fog machine),
// the lights by type, truss, clamps, cables and crew; rent for more days costs more, buying more
// still; a price typed in is kept with the show; the CSV download has the rows and the totals.
import fs from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { test, expect, fresh, patch } from './helpers';

test.use({ locale: 'en-US' });

const money = async (l: Locator) => Number((await l.innerText()).replace(/[^0-9.]/g, ''));
const total = (d: Locator, which: 'equipment' | 'crew' | 'total') => money(d.locator(`[data-total="${which}"]`));
const line = (d: Locator, key: string) => d.locator(`tr[data-key="${key}"]`);
async function open(page: Page) {
  await page.locator('body').press('Control+k');
  await page.getByRole('combobox', { name: 'Find anything' }).fill('parts list');
  await page.keyboard.press('Enter');
  const d = page.getByRole('dialog', { name: 'Rig costs and parts list' });
  await expect(d).toBeVisible();
  return d;
}

test('the parts list from Ctrl+K: rows by group, totals follow rent/buy, days and prices; CSV has it all', async ({ page }) => {
  test.setTimeout(120_000);
  await fresh(page);
  await patch(page, 'gen-spotgobo', 2);
  await patch(page, 'gen-drgbw', 4);
  await patch(page, 'gen-fog', 1);
  const d = await open(page);
  await expect(d.getByRole('note').first()).toContainText('An estimate');

  // the lights by type, with their counts; hung ones need clamps; truss, cables and crew are there
  await expect(line(d, 'light.spot')).toContainText('LED spot / profile moving head');
  await expect(line(d, 'light.spot').locator('td').nth(1)).toHaveText('2');
  await expect(line(d, 'light.par').locator('td').nth(1)).toHaveText('4');
  await expect(line(d, 'light.fog').locator('td').nth(1)).toHaveText('1');
  await expect(line(d, 'rig.clamp').locator('td').nth(1)).toHaveText('6');
  await expect(line(d, 'truss.3')).toBeVisible();
  for (const g of ['lights', 'truss', 'cables', 'crew']) await expect(d.locator(`tbody[data-group="${g}"]`)).toBeVisible();
  await expect(d.locator('tbody[data-group="cables"] tr[data-key^="dmx."]').first()).toBeVisible();
  await expect(line(d, 'crew.op')).toContainText('10 h');

  // rent: a day, then three days (equipment three times, the operator three days)
  const eq1 = await total(d, 'equipment'), crew1 = await total(d, 'crew');
  expect(eq1).toBeGreaterThan(500);
  await d.getByLabel('Days', { exact: true }).fill('3'); await d.getByLabel('Days', { exact: true }).blur();
  // (whole euros shown: three times a rounded day, give or take a euro or two)
  await expect.poll(async () => Math.abs(await total(d, 'equipment') - eq1 * 3)).toBeLessThanOrEqual(2);
  expect(await total(d, 'crew')).toBe(crew1 + 2 * 10 * 45);
  await expect(line(d, 'crew.op')).toContainText('30 h');

  // buy: once, much more than renting; the price column says so
  await d.getByRole('radio', { name: 'Buy' }).click();
  await expect(d.locator('thead')).toContainText('Buy each');
  const bought = await total(d, 'equipment');
  expect(bought).toBeGreaterThan(eq1 * 3 * 5);
  await expect(line(d, 'light.spot').locator('td').last()).toHaveText(/10,000/);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.bom)).toEqual({ days: 3, buy: true });

  // a price of your own: the PAR at 400 to buy, kept with the show; back to the estimates
  await d.getByLabel('Price of LED PAR (RGBW / 6-in-1)').fill('400'); await d.getByLabel('Price of LED PAR (RGBW / 6-in-1)').blur();
  await expect(line(d, 'light.par').locator('td').last()).toHaveText('1,600 €');
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.bomPrices)).toEqual({ 'light.par': { buy: 400 } });
  await expect.poll(async () => Math.abs(await total(d, 'equipment') - (bought - 4 * (650 - 400)))).toBeLessThanOrEqual(1);
  // the crew rate: crew costs follow
  await d.getByLabel('Crew rate an hour').fill('60'); await d.getByLabel('Crew rate an hour').blur();
  await expect.poll(() => total(d, 'crew')).toBeGreaterThan(crew1 + 2 * 10 * 45);

  // the CSV: a header, the rows, the totals, as shown (buy, 3 days, the PAR at 400)
  const [dl] = await Promise.all([page.waitForEvent('download'), d.getByRole('button', { name: 'CSV' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/-rig-costs\.csv$/);
  const csv = fs.readFileSync((await dl.path())!, 'utf8');
  expect(csv).toContain('Group,Item,Note,Quantity,Unit,Buy (EUR),Total (EUR)');
  expect(csv).toContain('Lights,LED spot / profile moving head');
  expect(csv).toMatch(/Lights,LED PAR \(RGBW \/ 6-in-1\),[^\n]*,4\.00,pc,400\.00,1600\.00/);
  expect(csv).toMatch(/Truss and rigging,Truss clamp \(half coupler\),,6\.00,pc/);
  expect(csv).toContain('Crew,"Operator, a show day (10 h)",per show day,30.00,h,60.00,1800.00');
  const sum = Number(/"Total \(estimate, net\)",,,,,([0-9.]+)/.exec(csv)?.[1]);
  expect(Math.abs(sum - await total(d, 'total'))).toBeLessThanOrEqual(1);

  // back to the estimates: the PAR's price again, nothing kept
  await d.getByRole('button', { name: 'Back to the estimated prices' }).click();
  await expect(line(d, 'light.par').locator('td').last()).toHaveText('2,600 €');
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.bomPrices)).toBeUndefined();

  // kept with the show: opened again, it's still buy over 3 days at 60 an hour
  await page.keyboard.press('Escape');
  await expect(d).toBeHidden();
  const again = await open(page);
  await expect(again.getByRole('radio', { name: 'Buy' })).toHaveAttribute('aria-checked', 'true');
  await expect(again.getByLabel('Days', { exact: true })).toHaveValue('3');
  await expect(again.getByLabel('Crew rate an hour')).toHaveValue('60');
});

test('also from the top menu and from Shows; an empty show says there is nothing yet', async ({ page }) => {
  await fresh(page);
  await page.locator('.top').getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Rig costs and parts list…' }).click();
  const d = page.getByRole('dialog', { name: 'Rig costs and parts list' });
  await expect(d).toContainText('No lights in this show yet');
  await page.keyboard.press('Escape');
  await patch(page, 'gen-drgbw', 2);
  await page.locator('.top button.show').click();
  await page.getByRole('dialog', { name: 'Shows' }).getByRole('button', { name: 'Rig costs and parts list' }).click();
  await expect(d).toBeVisible();
  await expect(line(d, 'light.par').locator('td').nth(1)).toHaveText('2');
});
