// Pixel data goes to the box's pixel port, DMX to its DMX outputs (R39-4); lights nobody plays are
// named (R39-7). The fake box: DMX outputs on universes 0 and 1, a pixel port where the test says.
import type { Page } from '@playwright/test';
import { openConnected, openLibrary, patch, frames, pixelPorts, resetFake, selectAll, tab, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });
const dlg = (page: Page) => page.getByRole('dialog', { name: 'Add fixtures' });
const fx = (page: Page) => page.evaluate(() => (window as any).__luxdmx.show.fixtures.map((f: any) => [f.name, f.universe, f.address]));
async function addEffect(page: Page, kind: string) {
  await tab(page, 'Effects');
  await page.locator('.ep').getByRole('button', { name: 'Add', exact: true }).click();
  const lib = page.getByRole('dialog', { name: 'Add an effect' });
  await lib.locator(`[data-effect="${kind}"]`).click();
  await expect(lib).toBeHidden();
}

test('a new pixel light starts on the pixel port; on a DMX output it is said, asked, and moved back with one tap; the DMX lines never get its data', async ({ page }) => {
  await pixelPorts([[10, 24]]);
  await openConnected(page);
  await patch(page, 'gen-drgb', 1, 0, 'PAR');
  await tab(page, 'Fixtures');
  await openLibrary(page);
  await dlg(page).locator('[data-type="gen-matrix16x16"]').click();
  // (256 pixels on two universes: the first free ones of the pixel port)
  await expect(dlg(page).getByLabel('Universe', { exact: true })).toHaveValue('10');
  await expect(dlg(page).getByTestId('wrong-port')).toHaveCount(0);
  // on universe 0 (a DMX output): said in the dialog, and the way back is a button
  await dlg(page).getByLabel('Universe', { exact: true }).fill('0');
  const warn = dlg(page).getByTestId('wrong-port');
  // (the PAR has universe 0: the panel would go on the next free ones, 1 and 2, the DMX output 1)
  await expect(warn).toContainText("Universe 1 is");
  await expect(warn).toContainText('pixel data there makes every DMX light on that line flash and move');
  await expect(warn).toContainText('Its pixel port plays universe 10 to 33');
  await warn.getByRole('button', { name: 'Use universe 10' }).click();
  await expect(dlg(page).getByLabel('Universe', { exact: true })).toHaveValue('10');
  await expect(warn).toHaveCount(0);
  // Add there anyway: asked first; No keeps the dialog
  await dlg(page).getByLabel('Universe', { exact: true }).fill('0');
  await dlg(page).getByLabel('Name', { exact: true }).fill('Wall');
  await dlg(page).getByRole('button', { name: /^Add \d+ × / }).click();
  const ask = page.getByRole('dialog', { name: /^Put pixel data on .+'s DMX output\?$/ });
  await expect(ask).toContainText('The pixel port plays universe 10.');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(dlg(page)).toBeVisible();
  expect((await fx(page)).length).toBe(1);
  await dlg(page).getByRole('button', { name: /^Add \d+ × / }).click();
  await page.getByRole('dialog', { name: /^Put pixel data on / }).getByRole('button', { name: 'Add it there anyway' }).click();
  await expect(dlg(page)).toBeHidden();
  // Live says it, loud; one tap puts it on the pixel port
  const alert = page.getByTestId('pixel-on-dmx');
  await expect(alert).toContainText('Pixel data on a DMX line');
  await expect(alert).toContainText('Wall is on universe 1, which');
  await alert.getByRole('button', { name: 'Move it to universe 10, the pixel port' }).click();
  await expect(alert).toHaveCount(0);
  expect((await fx(page)).find((f: any) => f[0] === 'Wall')).toEqual(['Wall', 10, 1]);
  // on the wire: the panel's colours on 10 and 11, the PAR's universe 0 only the PAR's channels
  await selectAll(page);
  await addEffect(page, 'plasmaClouds');
  await expect.poll(async () => { const f = await frames(); return (f['10']?.ch ?? []).filter((v) => v > 0).length; }, { timeout: 8000 }).toBeGreaterThan(40);
  const f = await frames();
  expect((f['0']?.ch ?? []).slice(4).filter((v) => v > 0)).toEqual([]);        // (the PAR is 1 to 4)
  expect(f['1']?.ch.filter((v) => v > 0) ?? []).toEqual([]);
});

test('a DMX light on the pixel port: said in the dialog and on Live; picked after a pixel light it goes back to a DMX output', async ({ page }) => {
  await pixelPorts([[10, 2]]);
  await openConnected(page);
  await tab(page, 'Fixtures');
  await openLibrary(page);
  await dlg(page).locator('[data-type="gen-disc241"]').click();
  await expect(dlg(page).getByLabel('Universe', { exact: true })).toHaveValue('10');
  await dlg(page).locator('[data-type="gen-drgb"]').click();
  await expect(dlg(page).getByLabel('Universe', { exact: true })).toHaveValue('0');
  await dlg(page).getByLabel('Universe', { exact: true }).fill('11');
  await expect(dlg(page).getByTestId('wrong-port')).toContainText("pixel port, not a DMX output: a DMX light there gets nothing");
  await expect(dlg(page).getByTestId('wrong-port').getByRole('button', { name: 'Use universe 0' })).toBeVisible();
  await dlg(page).getByLabel('Name', { exact: true }).fill('PAR');
  await dlg(page).getByRole('button', { name: /^Add \d+ × / }).click();
  await expect(dlg(page)).toBeHidden();
  await expect(page.getByTestId('dmx-on-pixel')).toContainText('PAR');
  await expect(page.getByTestId('dmx-on-pixel')).toContainText('no DMX line plays it');
});

test('a box with no pixel port: a strip on a DMX output is said quietly (a DMX pixel decoder is fine), not asked', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-strip60', 1, 0, 'Strip');
  const note = page.getByTestId('pixel-on-dmx');
  await expect(note).toContainText('Strip on a DMX output');
  await expect(note).toContainText('Fine for a DMX pixel decoder');
  await note.getByRole('button', { name: 'OK' }).click();
  await expect(note).toHaveCount(0);
});

test('every light no box plays is named: on Live and in the patch check', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 1, 0, 'Front');
  await patch(page, 'gen-mover16', 3, 5, 'Head');
  const note = page.getByTestId('pixels-unserved');
  await expect(note).toContainText('No box plays universe 5: 3 lights there get nothing (Head 1, Head 2, Head 3)');
  await page.locator('.fl').getByRole('button', { name: 'Check the patch' }).click();
  await expect(page.getByTestId('patch-unplayed')).toContainText('3 of the 4 lights are on universe 5, which no connected box plays');
});

test('How many: up to 512 at once, and more than that is said', async ({ page }) => {
  await openConnected(page);
  await tab(page, 'Fixtures');
  await openLibrary(page);
  await dlg(page).locator('[data-type="gen-mover16"]').click();
  await dlg(page).getByLabel('How many').fill('600');
  await expect(dlg(page).getByText('At most 512 at once: Add puts in 512, then add the rest.')).toBeVisible();
  await dlg(page).getByLabel('How many').fill('200');
  await expect(dlg(page).getByText('At most 512 at once')).toHaveCount(0);
  const grouped = dlg(page).getByLabel('Make them a group');
  if (await grouped.isVisible()) await grouped.uncheck();
  await dlg(page).getByRole('button', { name: /^Add 200 × / }).click();
  await expect(dlg(page)).toBeHidden();
  expect((await fx(page)).length).toBe(200);
});
