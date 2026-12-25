// Live's pages (review 21): a key nothing on the page on screen has plays it on the first other page
// that has it (as MIDI does), PageUp / PageDown step through the pages, Next / Previous page
// buttons do the same, and the generated page puts looks past 48 on further pages, "Looks 2"...,
// instead of leaving them out. A warning (the DMX output broke) stays when an ordinary toast follows.
import type { Page } from '@playwright/test';
import { lockPage, openConnected, resetFake, channels, test, expect, startTemplate, allLooksOnPage } from './helpers';

const tabs = (page: Page) => page.locator('.live .pages [role="tab"]');
const current = (page: Page) => page.locator('.live .pages [role="tab"][aria-selected="true"]');
async function djShow(page: Page) {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'DJ / Party');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.live')).toBeVisible();
}
// the generated page made the show's own, and a second page with nothing but a heading on it
const addBallads = (page: Page) => page.evaluate(() => {
  const a = (window as any).__luxdmx;
  a.ownPages(); a.show.pages.push({ id: 'ballads', name: 'Ballads', widgets: [{ id: 'bh', type: 'label', label: 'Slow songs' }] }); a.markDirty(0);
});

test.beforeEach(async () => { await resetFake(); });

test('PageUp / PageDown step through the pages; a key from another page still plays (on the wire); not while locked', async ({ page }) => {
  await djShow(page);
  await addBallads(page);
  await expect(tabs(page)).toHaveText(['Main', 'Ballads']);
  await page.locator('body').press('PageDown');
  await expect(current(page)).toHaveText('Ballads');
  await expect(page.locator('.live .cell[data-w="bh"]')).toBeVisible();
  // 1 is Warm-up on Main: pressed on Ballads it plays there all the same
  await page.keyboard.press('1');
  await expect(page.locator('.strip .now')).toContainText('1. Warm-up');
  await expect.poll(async () => (await channels(0, 24)).some((v) => v > 0), { timeout: 3000 }).toBe(true);
  // B on a page without its own B stays Blackout
  await page.keyboard.press('b');
  await expect.poll(() => channels(0, 24)).toEqual(Array(24).fill(0));
  await page.waitForTimeout(350);
  await page.keyboard.press('b');
  // round at the ends
  await page.keyboard.press('PageDown');
  await expect(current(page)).toHaveText('Main');
  await page.keyboard.press('PageUp');
  await expect(current(page)).toHaveText('Ballads');
  await page.keyboard.press('PageUp');
  await expect(current(page)).toHaveText('Main');
  // a fader in focus keeps PageUp / PageDown for itself, the page stays
  const gm = page.locator('.live [data-widget="gm"]');
  await gm.scrollIntoViewIfNeeded();
  await gm.focus();
  await page.keyboard.press('PageDown');
  await expect(current(page)).toHaveText('Main');
  // locked for the service: the page it's locked on, and no other
  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await lockPage(page);
  await page.locator('body').press('PageDown');
  await expect(tabs(page)).toHaveText(['Main']);
});

test('Next and Previous page buttons from the Add menu switch pages, and keep working as a pedal would', async ({ page }) => {
  await djShow(page);
  await addBallads(page);
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('.live').getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Previous and next page (PageUp / PageDown)' }).click();
  const next = page.locator('.live .tile', { hasText: 'Next page' });
  await expect(next).toHaveCount(1);
  await expect(page.locator('.live .tile', { hasText: 'Previous page' })).toHaveCount(1);
  await page.locator('.live').getByRole('button', { name: 'Done', exact: true }).click();
  await next.click();
  await expect(current(page)).toHaveText('Ballads');
  // what it is kept as in the show
  expect(await page.evaluate(() => (window as any).__luxdmx.show.pages[0].widgets.filter((w: any) => w.type === 'special' && /Page$/.test(w.do)).map((w: any) => w.do))).toEqual(['prevPage', 'nextPage']);
});

test('more than 48 looks: the rest on "Looks 2", said on Main, played from there; the staff page the same', async ({ page }) => {
  await djShow(page);
  const n = await page.evaluate(() => {
    const a = (window as any).__luxdmx, l = a.show.cueLists[0], base = l.cues[0];
    for (let i = l.cues.length; i < 60; i++) l.cues.push({ ...JSON.parse(JSON.stringify(base)), id: `extra${i}`, name: `Extra ${i + 1}` });
    a.markDirty(0);
    return l.cues.length;
  });
  expect(n).toBe(60);
  await expect(tabs(page)).toHaveText(['Main', 'Looks 2']);
  await expect(page.locator('.live .tile.cue')).toHaveCount(48);
  await expect(page.locator('.live .cell[data-w="h-more"]')).toContainText('12 more looks on "Looks 2"');
  await page.locator('body').press('PageDown');
  await expect(current(page)).toHaveText('Looks 2');
  await expect(page.locator('.live .tile.cue')).toHaveCount(12);
  await page.locator('.live .tile.cue', { hasText: 'Extra 60' }).click();
  await expect(page.locator('.live .tile.cue', { hasText: 'Extra 60' })).toHaveClass(/\bon\b/);
  await expect(page.locator('.strip .now')).toContainText('Extra 60');
  // the staff page: 60 looks, 48 on it, the other 12 on a page after it, and said
  await page.locator('.live').getByRole('button', { name: 'New page' }).click();
  await page.getByRole('menuitem', { name: 'Just the looks (for staff)' }).click();
  await allLooksOnPage(page);
  await expect(page.locator('.toast')).toContainText('60 looks: 48 here, the other 12 on "Looks 2"');
  await expect(page.locator('.live .tile.cue')).toHaveCount(48);
});

test('a warning stays when an ordinary toast follows: in its own row (role=alert), closed with its button', async ({ page }) => {
  await djShow(page);
  // what the app does when its DMX output thread breaks
  await page.evaluate(() => (window as any).__luxdmx.thread.onBroken('a test'));
  await lockPage(page);                                                          // an ordinary message: "Locked for the show..." 
  const toast = page.locator('.toast');
  await expect(toast.getByRole('alert')).toContainText('The DMX output hit a problem (a test)');
  await expect(toast.getByRole('status')).toContainText('Locked for the show');
  await page.waitForTimeout(3300);                                              // the ordinary one goes, the warning stays
  await expect(toast.getByRole('status')).toHaveText('');                        // (the region stays, empty, R36-5)
  await expect(toast.getByRole('alert')).toBeVisible();
  await toast.getByRole('button', { name: 'Dismiss' }).click();
  await expect(toast).toHaveClass(/empty/);
});
