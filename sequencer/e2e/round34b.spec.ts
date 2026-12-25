// Round 34, batch B: a rental company / installer that builds many shows for many clients and hands
// installs over to people who know nothing about lighting. The patch as a spreadsheet, out and back in
// with a preview and one undo (R34-11).
import type { Page } from '@playwright/test';
import { channels, fresh, openConnected, resetFake, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });

const menu = async (page: Page, item: RegExp | string) => {
  await page.locator('.top').getByRole('button', { name: 'More', exact: true }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: item }).click();
};
// two dimmers at 1 and 2 on universe 0, a group "Front" with both, a look with both at full
async function twoDimmers(page: Page) {
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    a.show.fixtures.push({ id: 'p1', name: 'P1', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.3, y: 0.3 }, { id: 'p2', name: 'P2', typeId: 'gen-dimmer', mode: '', universe: 0, address: 2, x: 0.6, y: 0.3 });
    a.show.groups.push({ id: 'g1', name: 'Front', fixtures: ['p1', 'p2'] });
    a.show.cueLists.push({ id: 'L', name: 'Moods', end: 'stop', cues: [{ id: 'k1', name: 'Warm', values: { p1: { intensity: 1 }, p2: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } }] });
    a.checkpoint(); a.markDirty(0);
  });
}

test('R34-11 the patch out as CSV, a changed sheet back in: every row said first, Apply moves the light on the wire, Ctrl+Z takes it all back', async ({ page }) => {
  await openConnected(page);
  await twoDimmers(page);
  await menu(page, /The patch as a spreadsheet/);
  const d = page.getByRole('dialog', { name: 'The patch as a spreadsheet' });
  const [dl] = await Promise.all([page.waitForEvent('download'), d.getByRole('button', { name: 'Save the patch as CSV' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/-patch\.csv$/);
  const text = (await (await dl.createReadStream()).toArray()).map(String).join('');
  expect(text).toMatch(/No.Name.Maker.Type.Mode.Universe.Address.Groups.Channels/);
  expect(text).toMatch(/P2.Generic.Dimmer.1 ch.0.2.Front.1/);
  // back in, changed: P2 to address 9, a new RGBW wash, a type nobody has, a bad address
  const sheet = 'Name;Type;Mode;Universe;Address;Group\nP1;Dimmer;;0;1;Front\nP2;Dimmer;;0;9;Front\nWash;RGBW;;0;20;Wash\nGhost;Laser 3000;;0;40;\nBad;Dimmer;;0;700;';
  await d.getByLabel('Patch CSV file').setInputFiles({ name: 'venue patch.csv', mimeType: 'text/csv', buffer: Buffer.from(sheet) });
  await expect(d.getByRole('status')).toContainText('venue patch.csv: 1 new, 1 changed, 1 as they are, 2 left out');
  await expect(d.locator('tr[data-line="3"]')).toContainText('Changes: Address 2 to 9');
  await expect(d.locator('tr[data-line="4"]')).toContainText('New: RGBW, 4 ch, universe 0 at 20, in Wash');
  await expect(d.locator('tr[data-line="5"]')).toContainText('No type "Laser 3000"');
  await expect(d.locator('tr[data-line="6"]')).toContainText('The address "700"');
  // nothing changed yet
  expect(await page.evaluate(() => (window as any).__luxdmx.show.fixtures.length)).toBe(2);
  await d.getByRole('button', { name: 'Apply 2 changes' }).click();
  await expect(d).toBeHidden();
  await expect(page.locator('.toast')).toContainText('1 light added, 1 changed');
  // the look plays P2 on its new address
  await page.evaluate(() => (window as any).__luxdmx.go('L'));
  await expect.poll(async () => { const c = await channels(0, 10); return [c[0], c[1], c[8]]; }).toEqual([255, 0, 255]);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.groups.map((g: any) => `${g.name}:${g.fixtures.length}`))).toEqual(['Front:2', 'Wash:1']);
  // one undo: the patch as it was
  await page.keyboard.press('Control+z');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.show.fixtures.map((f: any) => `${f.name}@${f.address}`))).toEqual(['P1@1', 'P2@2']);
});

test('R34-11 a file that isn\'t a patch says why and changes nothing', async ({ page }) => {
  await fresh(page);
  await menu(page, /The patch as a spreadsheet/);
  const d = page.getByRole('dialog', { name: 'The patch as a spreadsheet' });
  await expect(d.getByRole('button', { name: 'Save the patch as CSV' })).toBeDisabled();
  await d.getByLabel('Patch CSV file').setInputFiles({ name: 'shopping.csv', mimeType: 'text/csv', buffer: Buffer.from('Item,Price\nMilk,1') });
  await expect(d.getByRole('alert')).toContainText('No column says which light a row is');
  await expect(d.getByRole('button', { name: 'Apply' })).toBeDisabled();
});
