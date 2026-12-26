// Guest mode and the house show (review 38): a guest can't delete, rename or replace the house show
// from Shows, a backup or a show file (R38-3); guest mode whose house version the browser cleared
// still guards the show as it is and ends with the PIN, keeping what's there (R38-4).
import type { Page } from '@playwright/test';
import { fresh, test, expect, startTemplate, stored, dialogsLoaded } from './helpers';

const app = <T>(page: Page, f: (a: any) => T | Promise<T>) => page.evaluate((src) => (0, eval)(src)((window as any).__luxdmx), f.toString()) as Promise<T>;
const manager = (page: Page) => page.getByRole('dialog', { name: 'Shows' });
const card = (page: Page, name: string) => manager(page).locator('.card').filter({ has: page.locator('.title', { hasText: new RegExp(`^${name}$`) }) });
async function openManager(page: Page) {
  await dialogsLoaded(page);
  if (!(await manager(page).isVisible())) await page.locator('.top .show').click();
  await expect(manager(page)).toBeVisible();
}
const RULES = { record: true, patch: false, boxes: false, lists: false, safety: false };
async function church(page: Page) {
  await fresh(page);
  await startTemplate(page, 'Bar');
  await stored(page);
  await startTemplate(page, 'Church');
  await stored(page);
}
const startGuest = (page: Page) => app(page, (a) => a.guest.start({ record: true, patch: false, boxes: false, lists: false, safety: false }, 'Normal Sunday', '1234'));

test('R38-3 a guest can\'t delete, rename or replace the house show: no Delete on its card, a backup or a file over it only Keep both', async ({ page }) => {
  test.setTimeout(90_000);
  await church(page);
  // a backup and a show file of the house show as it is, made before the guest came
  await openManager(page);
  const [bk] = await Promise.all([page.waitForEvent('download'), manager(page).getByRole('button', { name: 'Back up all shows' }).click()]);
  const backup = test.info().outputPath('backup.zip'); await bk.saveAs(backup);
  const [sf] = await Promise.all([page.waitForEvent('download'), manager(page).getByRole('button', { name: 'Save as file' }).click()]);
  const showFile = test.info().outputPath('house.luxdmx.json'); await sf.saveAs(showFile);
  await page.keyboard.press('Escape');
  expect(await startGuest(page)).toBe(true);
  void RULES;
  await openManager(page);
  // the house card: no Delete, no Rename, a "house show" chip; the other show as always
  const house = card(page, 'Sunday service');
  await expect(house.getByText('house show')).toBeVisible();
  await expect(house.getByRole('button', { name: 'Delete Sunday service' })).toHaveCount(0);
  await expect(house.getByRole('button', { name: 'Rename Sunday service' })).toHaveCount(0);
  await expect(card(page, 'Bar').getByRole('button', { name: 'Delete Bar' })).toBeVisible();
  // from anywhere else (the palette, a script): refused, said
  expect(await app(page, (a) => a.deleteShow(a.showId))).toBe(false);
  await expect(page.locator('.toast', { hasText: 'Guest mode: the house show "Sunday service" can\'t be deleted' })).toBeVisible();
  // a backup over it: Keep both or Cancel, never Replace it
  await manager(page).getByLabel('Backup file').setInputFiles(backup);
  const ask = page.getByRole('dialog', { name: '"Sunday service" is here already' });
  await expect(ask).toContainText("It's the house show of guest mode: it can't be replaced while a guest is on");
  await expect(ask.getByRole('button', { name: 'Replace it' })).toHaveCount(0);
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('.toast', { hasText: 'Backup opened' })).toContainText('left out');
  // a show file of it: the same
  await openManager(page);
  await manager(page).locator('input[type=file]').first().setInputFiles(showFile);
  const ask2 = page.getByRole('dialog', { name: '"Sunday service" is here already' });
  await expect(ask2).toContainText("It's the house show of guest mode");
  await expect(ask2.getByRole('button', { name: 'Replace it' })).toHaveCount(0);
  await ask2.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('.toast', { hasText: 'Nothing opened: the show here is as it was' })).toBeVisible();
  // the house show and its house version are still there
  expect(await app(page, async (a) => { await a.refreshShows(); await a.versions.refresh(); return [a.shows.map((s: any) => s.name).sort(), a.versions.list.filter((v: any) => v.pinned).map((v: any) => v.label)]; })).toEqual([['Bar', 'Sunday service'], ['Normal Sunday']]);
});

test('R38-4 the browser cleared the house version: guest mode says so, still guards the patch, and End with the PIN ends it, keeping the show', async ({ page }) => {
  test.setTimeout(90_000);
  await church(page);
  expect(await startGuest(page)).toBe(true);
  await stored(page);
  // the versions database cleared (Chrome evicting, a private window), localStorage and the shows kept
  await page.goto('/manifest.webmanifest');
  await page.evaluate(() => new Promise<void>((r) => { const q = indexedDB.deleteDatabase('luxdmx-versions'); q.onsuccess = q.onerror = q.onblocked = () => r(); }));
  await page.goto('/');
  await expect(page.locator('.toast', { hasText: 'Guest mode is on, but the house version "Normal Sunday" isn\'t in this browser any more' })).toBeVisible();
  const chip = page.locator('.top').getByRole('button', { name: 'Guest' });
  await expect(chip).toBeVisible();
  // the guard is on: a guest's address change goes back
  const a0 = await app(page, (a) => a.show.fixtures[0].address);
  await app(page, (a) => { a.checkpoint(); a.show.fixtures[0].address = 400; a.checkpoint(); });
  await expect(page.locator('.toast', { hasText: 'Guest mode: the patch stays as the house has it' })).toBeVisible();
  expect(await app(page, (a) => a.show.fixtures[0].address)).toBe(a0);
  // End with the right PIN: it ends (before: "That version is gone", and guest mode went on for good)
  const before = await app(page, (a) => JSON.stringify(a.show.cueLists));
  await chip.click();
  const ask = page.getByRole('dialog', { name: 'End guest mode' });
  await ask.getByLabel(/PIN/).fill('1234');
  await ask.getByRole('button', { name: 'End guest mode' }).click();
  await expect(page.locator('.toast', { hasText: 'Guest mode ended. The house version "Normal Sunday" isn\'t in this browser any more' })).toBeVisible();
  await expect(chip).toHaveCount(0);
  expect(await app(page, (a) => JSON.stringify(a.show.cueLists))).toBe(before);
  await page.reload();
  await expect.poll(() => app(page, (a) => a.started && !a.guest.on)).toBe(true);
});
