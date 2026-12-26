// The show library's safety (review 21): a browser may clear what it keeps (Safari after seven days
// unvisited, Chrome when the disk is short). The app asks it once to keep the shows, says so calmly
// when it won't, backs every show up in one .zip and puts a backup back, asking before it replaces a
// show that's here. A card says when its show changed since it was last saved as a file.
import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';
import { fresh, test, expect, startTemplate } from './helpers';

const manager = (page: Page) => page.getByRole('dialog', { name: 'Shows' });
async function openManager(page: Page) {
  await page.locator('.top .show').click();
  await expect(manager(page)).toBeVisible();
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');   // (a show name as plain text in a RegExp)
const card = (page: Page, name: string) => manager(page).locator('.card').filter({ has: page.locator('.title', { hasText: new RegExp(`^${esc(name)}$`) }) });
// what the browser answers when asked to keep the storage for good (before the app starts)
const storageSays = (page: Page, grants: boolean) => page.addInitScript((g) => {
  (window as any).__persistAsked = 0;
  Object.defineProperty(navigator, 'storage', { configurable: true, value: { ...navigator.storage, estimate: () => Promise.resolve({ usage: 0, quota: 1e9 }),
    persisted: () => Promise.resolve(sessionStorage.getItem('__kept') === '1'), persist: () => { (window as any).__persistAsked++; if (g) sessionStorage.setItem('__kept', '1'); return Promise.resolve(g); } } });
}, grants);

test('the browser won\'t keep the shows for good: asked, not again on a reload right after (R38-7: again at better moments, storage-safety.spec), and the Shows dialog says so calmly, with the backup right there', async ({ page }) => {
  await storageSays(page, false);
  await fresh(page);
  await openManager(page);
  await expect(manager(page).getByRole('note')).toHaveText('The browser may clear these one day: keep a backup.');
  await expect(manager(page).getByRole('button', { name: 'Back up all shows' })).toBeVisible();
  // a reload right after doesn't ask again
  await page.reload();
  await expect(page.locator('.top .show')).toBeVisible();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as any).__persistAsked)).toBe(0);
  await openManager(page);
  await expect(manager(page).getByRole('note')).toBeVisible();
});

test('the browser keeps them: no note', async ({ page }) => {
  await storageSays(page, true);
  await fresh(page);
  await openManager(page);
  await expect(manager(page).getByRole('button', { name: 'Back up all shows' })).toBeVisible();
  await expect(manager(page).getByRole('note')).toHaveCount(0);
});

test('Back up all shows: one zip with every show; a card changed since says so; Open a backup brings a deleted show back and asks about the one here', async ({ page }) => {
  test.setTimeout(90_000);
  await fresh(page);
  await openManager(page);
  await startTemplate(page, 'Bar');
  await openManager(page);
  await startTemplate(page, 'Wedding');
  await openManager(page);
  // the backup: both shows, each as its own show file, and the manifest with their ids
  const [dl] = await Promise.all([page.waitForEvent('download'), manager(page).getByRole('button', { name: 'Back up all shows' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^luxdmx-backup-\d{4}-\d\d-\d\d\.zip$/);
  const file = test.info().outputPath(dl.suggestedFilename());
  await dl.saveAs(file);
  const zip = unzipSync(new Uint8Array(await readFile(file)));
  const man = JSON.parse(strFromU8(zip['backup.json']));
  expect(man.shows.map((s: { name: string }) => s.name).sort()).toEqual(['Bar', 'Wedding']);
  for (const s of man.shows) expect(JSON.parse(strFromU8(zip[s.file])).meta.name).toBe(s.name);
  await expect(page.locator('.toast')).toContainText('2 shows');
  await expect(manager(page).locator('.since')).toHaveCount(0);

  // the open show (Wedding) changes after the backup: its card says so (after the save's grace)
  await page.keyboard.press('Escape');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.cueLists[0].cues[0].name = 'Changed after the backup'; a.markDirty(0); });
  await page.waitForTimeout(3600);
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.cueLists[0].cues[1].name = 'And again'; a.markDirty(0); });
  await page.waitForTimeout(600);
  await openManager(page);
  await expect(card(page, 'Wedding').locator('.since')).toContainText('changed since it was saved as a file');
  await expect(card(page, 'Bar').locator('.since')).toHaveCount(0);

  // Bar deleted; the backup opened: Bar is back, Wedding (changed here) is asked about
  await card(page, 'Bar').getByRole('button', { name: 'Delete Bar' }).click();
  await page.getByRole('dialog', { name: 'Delete "Bar"?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(card(page, 'Bar')).toHaveCount(0);
  await manager(page).getByLabel('Backup file').setInputFiles(file);
  const ask = page.getByRole('dialog', { name: '"Wedding" is here already' });
  await expect(ask).toBeVisible();
  await expect(ask).toContainText('Keep both adds the backup\'s as "Wedding (from the backup)"');
  await ask.getByRole('button', { name: 'Keep both' }).click();
  await expect(page.locator('.toast')).toContainText('Backup opened: 1 added, 1 kept as a copy');
  await expect(card(page, 'Bar')).toHaveCount(1);
  await expect(card(page, 'Wedding (from the backup)')).toHaveCount(1);
  // the one here untouched
  expect(await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues[0].name)).toBe('Changed after the backup');

  // again, Replace it: the open show is the backup's now (nothing changed without the question)
  await manager(page).getByLabel('Backup file').setInputFiles(file);
  const again = page.getByRole('dialog', { name: '"Wedding" is here already' });
  await again.getByRole('button', { name: 'Replace it' }).click();
  await expect(page.locator('.toast')).toContainText('1 replaced');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues[0].name)).not.toBe('Changed after the backup');
});

test('a backup dropped on "Open a show file" is put back the same way, never opened as one show', async ({ page }) => {
  await fresh(page);
  await openManager(page);
  await startTemplate(page, 'Bar');
  await openManager(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), manager(page).getByRole('button', { name: 'Back up all shows' }).click()]);
  const file = test.info().outputPath('b.zip');
  await dl.saveAs(file);
  await manager(page).locator('input[type=file][accept^=".json"]').setInputFiles(file);
  await expect(page.locator('.toast')).toContainText('Backup opened: 1 already here as they are');
  await openManager(page);
  await expect(manager(page).locator('.card')).toHaveCount(1);
});

test('Ctrl+K finds the backup', async ({ page }) => {
  await fresh(page);
  await page.locator('body').press('Control+k');
  await page.keyboard.type('backup');
  const pal = page.getByRole('dialog');
  await expect(pal.getByText('Backup of every show: back up all shows in one .zip')).toBeVisible();
  await expect(pal.getByText('Open a backup (bring the shows back)…')).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
  expect(dl.suggestedFilename()).toMatch(/^luxdmx-backup-/);
});
