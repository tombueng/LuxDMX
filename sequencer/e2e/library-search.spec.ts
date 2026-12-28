// R44-5, R44-6, R44-11: the fixture library finds the jam session's lights. An uplight is a battery
// PAR, colour letters count in any order (RGBWA+UV = RGBAW+UV), words no light has all of give the
// best partial hits and say the word left out, a light sold under another name is found by the name
// on its box (an OFL redirect, labelled with the light it is), a redirect file picks its light, and
// offline the dialog says how many of the ones found still need the internet (not "all kept").
import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, openConnected, tab, openLibrary } from './helpers';

const addDialog = (page: Page) => page.getByRole('dialog', { name: 'Add fixtures' });
async function openAdd(page: Page) {
  await tab(page, 'Fixtures');
  await openLibrary(page);
  await expect(addDialog(page)).toBeVisible();
}
// the libraries' downloads from the test fixtures (never the internet)
async function libraries(page: Page) {
  await page.route('https://cdn.jsdelivr.net/gh/OpenLightingProject/**', (r) => {
    const key = decodeURIComponent(new URL(r.request().url()).pathname.split('/fixtures/')[1]).replace('.json', '');
    const f = `test/fixtures/ofl/${key.replace('/', '__')}.json`;
    return fs.existsSync(f) ? r.fulfill({ path: f, contentType: 'application/json' }) : r.fulfill({ status: 404 });
  });
  await page.route('https://raw.githubusercontent.com/mcallegari/qlcplus/**', (r) => r.fulfill({ status: 404 }));
}
const tile = (page: Page, name: string | RegExp) => addDialog(page).locator('.tcard.lib').filter({ has: page.locator('b', { hasText: name }) });

test('search: uplight finds the battery PAR, colour letters in any order, a word nothing has is left out and said', async ({ page }) => {
  await openConnected(page);
  await libraries(page);
  await openAdd(page);
  const dlg = addDialog(page), q = dlg.getByLabel('Search fixtures');
  await q.fill('shehds battery uplight');
  await expect(tile(page, 'PAR Light Battery 6x18W RGBAW+UV').first()).toBeVisible();
  await expect(dlg.locator('.partly')).toHaveCount(0);
  await q.fill('shehds rgbwa+uv');
  await expect(tile(page, 'PAR Light Battery 6x18W RGBAW+UV').first()).toBeVisible();
  await q.fill('sonicpulse battery bar');
  await expect(tile(page, 'SonicPulse LED Bar 10').first()).toBeVisible();
  await expect(dlg.locator('.partly')).toHaveText('Nothing has all 3 words. These have 2 of them, without "battery".');
  await q.fill('cameo flat pro 18');
  await expect(dlg.locator('.partly')).toHaveCount(0);
});

test('a light under the name on its box: the Lixada tile says what it is and picks the Stage Right wash; its redirect file does too', async ({ page }) => {
  await openConnected(page);
  await libraries(page);
  await openAdd(page);
  const dlg = addDialog(page);
  await dlg.getByLabel('Search fixtures').fill('lixada mini moving head');
  const t = tile(page, 'Mini Moving Head RGBW').filter({ hasText: 'Lixada' }).first();
  await expect(t).toContainText('same light as Stage Right Stage Wash 7x10W LED Moving Head');
  await t.click();
  await expect(dlg.locator('.side h2')).toContainText('Stage Wash 7x10W LED Moving Head');
  await expect(dlg.locator('.err')).toHaveCount(0);
  // the OFL file of the Lixada name: it has no channels of its own, it points to the wash
  await dlg.getByLabel('Search fixtures').fill('');
  await dlg.locator('input[type=file]').setInputFiles('test/fixtures/ofl/lixada__mini-moving-head-rgbw.json');
  await expect(page.locator('.toast')).toContainText('points to Stage Right Stage Wash 7x10W LED Moving Head (the same light under another name): that one is picked');
  await expect(dlg.locator('.side h2')).toContainText('Stage Wash 7x10W LED Moving Head');
  await expect(dlg.locator('.err')).toHaveCount(0);
  await expect(dlg.getByRole('button', { name: /^Add \d+ × .*Stage Wash/ })).toBeVisible();
});

test('a redirect file whose light is not in the index: said in words, and nothing picked before is left to add', async ({ page }) => {
  await openConnected(page);
  await openAdd(page);
  const dlg = addDialog(page);
  await dlg.locator('.tcard[data-type="gen-drgbw"]').click();
  await expect(dlg.getByRole('button', { name: /^Add \d+ × / })).toBeVisible();
  await dlg.locator('input[type=file]').setInputFiles({ name: 'gone.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ name: 'Gone', redirectTo: 'nobody/no-such-light', reason: 'FixtureRenamed' })) });
  await expect(dlg.locator('p.err')).toContainText('this file only points to another light in the Open Fixture Library (nobody/no-such-light)');
  await expect(dlg.getByRole('button', { name: /^Add \d+ × / })).toBeDisabled();
});

test('offline: the header says how many of the lights found need the internet once, not "all kept"', async ({ page, context }) => {
  await openConnected(page);
  await openAdd(page);
  const dlg = addDialog(page);
  await context.setOffline(true);
  try {
    await page.keyboard.press('Escape');
    await openAdd(page);
    await dlg.getByLabel('Search fixtures').fill('sonicpulse led bar 10');
    await expect(dlg.locator('.tcard.lib.away').first()).toBeDisabled();
    await expect(dlg.getByText('all kept for offline')).toHaveCount(0);
    await expect(dlg.locator('.keepn')).toHaveText(/need(s)? the internet once$/);
  } finally { await context.setOffline(false); }
});
