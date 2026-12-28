import { test, expect, openConnected, tab, channels } from './helpers';
import type { Page } from '@playwright/test';

// Patch N lights on a rig of a few kinds (review 46): the overlap is said with only a universe
// typed (R46-2), a run past 512 goes on to the next universe (R46-3), the numbering order is
// said and can be picked (R46-8).
async function rig(page: Page) {
  await openConnected(page);
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    for (const [t, n, u, name] of [['gen-spotgobo', 4, 0, 'Spot'], ['gen-drgb', 6, 1, 'Wash'], ['gen-bar16', 12, 4, 'Bar']] as const) { const r = a.addFixtures(t, '', n, u, name); if (r) throw new Error(r); }
    a.checkpoint();
  });
  await tab(page, 'Fixtures');
}
const pick = (page: Page, prefix: string, reverse = false) => page.evaluate(([p, r]) => {
  const a = (window as any).__luxdmx, ids = a.show.fixtures.filter((f: any) => f.name.startsWith(p + ' ')).map((f: any) => f.id);
  a.selected = r ? ids.reverse() : ids;
  return a.selected[0] as string;
}, [prefix, reverse] as const);
async function openPatchMany(page: Page, prefix: string, reverse = false) {
  const id = await pick(page, prefix, reverse);
  await page.locator(`.olist [data-id="${id}"]`).click({ button: 'right' });
  await page.getByRole('menuitem', { name: /^Patch the \d+ selected/ }).click();
  const dlg = page.getByRole('dialog', { name: /^Patch \d+ lights/ });
  await expect(dlg).toBeVisible();
  return dlg;
}
const where = (page: Page, prefix: string) => page.evaluate((p) => (window as any).__luxdmx.show.fixtures.filter((f: any) => f.name.startsWith(p + ' ')).map((f: any) => `${f.universe}.${f.address}`), prefix);
const clashing = (page: Page) => page.evaluate(() => (window as any).__luxdmx.clashing().size);

test('only a universe typed: the overlap with the lights there is said, the button says anyway, the toast says it', async ({ page }) => {
  await rig(page);
  const dlg = await openPatchMany(page, 'Spot');
  await dlg.getByLabel('Universe for all').fill('1');
  await expect(dlg.getByText('Each keeps its own address, on universe 1.')).toBeVisible();
  await expect(dlg.locator('.err')).toContainText('Shares channels with Wash 1, Wash 2, Wash 3, Wash 4 and 2 more');
  await expect(dlg.getByRole('button', { name: 'Patch them anyway' })).toBeVisible();
  // the way out: the next free start, then no overlap and a plain Patch them
  await dlg.getByRole('button', { name: 'Start at 25, the next free one' }).click();
  await expect(dlg.locator('.err')).toHaveCount(0);
  await expect(dlg.getByRole('status').first()).toContainText('68 channels: 25 to 92 on universe 1');
  await dlg.getByLabel('Start address').fill('');
  await dlg.getByRole('button', { name: 'Patch them anyway' }).click();
  await expect(page.locator('.toast').filter({ hasText: /Patched 4 lights on universe 1\. \d+ of them share channels with other lights \(Wash 1, Wash 2 and \d+ more\): marked in the list/ })).toBeVisible();
  expect(await clashing(page)).toBeGreaterThan(0);
  await page.keyboard.press('Control+z');
  await expect.poll(() => clashing(page)).toBe(0);
  expect(await where(page, 'Spot')).toEqual(['0.1', '0.18', '0.35', '0.52']);
});

test('bars from 1 that need more than 512: the rest go on to the next universe, none dark on the wire', async ({ page }) => {
  await rig(page);
  const dlg = await openPatchMany(page, 'Bar');
  await dlg.getByLabel('Universe for all').fill('0');
  await dlg.getByLabel('Start address').fill('100');
  // (the spots hold 0.1 to 68: from 100 that's 8 bars on 0, then universe 1 after the washes, 1.25)
  await expect(dlg.getByRole('status').first()).toContainText('12 lights, 576 channels: 100 to 483 on universe 0, then universe 1');
  await expect(dlg.getByText(/the rest go on to the next universe/)).toBeVisible();
  await expect(dlg.locator('.err')).toHaveCount(0);
  await dlg.getByRole('button', { name: 'Patch them', exact: true }).click();
  await expect(page.locator('.toast').filter({ hasText: 'Patched 12 lights from 100 on universe 0 to 1' })).toBeVisible();
  const at = await where(page, 'Bar');
  expect(at.slice(7, 9)).toEqual(['0.436', '1.25']);
  expect(await page.evaluate(() => (window as any).__luxdmx.pastEnd().size)).toBe(0);
  expect(await clashing(page)).toBe(0);
  // the last bar really answers on universe 1 (1.169 to 216): all bars up
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.selected = a.show.fixtures.filter((f: any) => f.name.startsWith('Bar ')).map((f: any) => f.id); });
  await page.locator('.prog').getByLabel('Intensity', { exact: true }).fill('1');
  await expect.poll(async () => (await channels(1, 216)).slice(168, 216).some((v) => v > 0)).toBe(true);
});

test('the numbering order is said and picked: as listed, as picked, left to right', async ({ page }) => {
  await rig(page);
  const dlg = await openPatchMany(page, 'Bar', true);
  await dlg.getByLabel('Names').fill('Back bar');
  await expect(dlg.getByText('Addresses and names go as they are in the list: Bar 1 first, Bar 12 last.')).toBeVisible();
  await dlg.getByLabel('Numbered in the order').selectOption('picked');
  await expect(dlg.getByText('Addresses and names go in the order you picked them: Bar 12 first, Bar 1 last.')).toBeVisible();
  await dlg.getByRole('button', { name: 'Patch them', exact: true }).click();
  const names = await page.evaluate(() => (window as any).__luxdmx.show.fixtures.filter((f: any) => f.typeId === 'gen-bar16').map((f: any) => f.name));
  expect(names[0]).toBe('Back bar 12');
  expect(names[11]).toBe('Back bar 1');
  // left to right on the stage
  await page.keyboard.press('Control+z');
  await page.evaluate(() => { const a = (window as any).__luxdmx; const b = a.show.fixtures.filter((f: any) => f.typeId === 'gen-bar16'); b[5].x = -0.5; a.checkpoint(); });
  const dlg2 = await openPatchMany(page, 'Bar');
  await dlg2.getByLabel('Numbered in the order').selectOption('stage');
  await dlg2.getByLabel('Names').fill('Back bar');
  await expect(dlg2.getByText(/left to right on the stage: Bar 6 first/)).toBeVisible();
});
