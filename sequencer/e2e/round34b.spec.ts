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

// ---------------------------------------------------------------- R34-8 My fixtures
const colleague = (name = 'Colleague club') => JSON.stringify({
  format: 'luxdmx-show', formatVersion: '1.8.0', minReaderVersion: '1.0.0', requiredFeatures: [],
  meta: { name, created: '2026-01-01T00:00:00Z', modified: '2026-01-01T00:00:00Z', id: `id-${name}` },
  fixtureTypes: [
    { id: 'user:bar7', manufacturer: 'Stairville', model: 'Bar 7', source: 'user', modes: [{ name: '4ch', channels: [{ name: 'D', attr: 'intensity' }, { name: 'R', attr: 'red' }, { name: 'G', attr: 'green' }, { name: 'B', attr: 'blue' }] }] },
    { id: 'user:spot', manufacturer: 'Cheap', model: 'Spot', source: 'user', modes: [{ name: '1ch', channels: [{ name: 'D', attr: 'intensity' }] }] },
  ],
  fixtures: [{ id: 'b1', name: 'Bar', typeId: 'user:bar7', mode: '4ch', universe: 0, address: 1, x: 0.4, y: 0.4 }, { id: 's1', name: 'Spot', typeId: 'user:spot', mode: '1ch', universe: 0, address: 10, x: 0.6, y: 0.4 }],
  groups: [], presets: [], effects: [], pages: [], cueLists: [], outputs: { devices: [] }, settings: { bpm: 120 }, extensions: {},
});
const myTypeIds = (page: Page) => page.evaluate(() => (window as any).__luxdmx.myTypes.map((t: any) => t.id));

test('R34-8 a colleague\'s file keeps its types in that show; My fixtures asks, lists who uses them, renames, saves one as a file, forgets and brings it back', async ({ page }) => {
  await fresh(page);
  await page.locator('.top .show').click();
  await page.getByRole('dialog', { name: 'Shows' }).locator('input[type=file]:not([aria-label="Backup file"])').setInputFiles({ name: 'Colleague club.luxdmx.json', mimeType: 'application/json', buffer: Buffer.from(colleague()) });
  await expect(page.locator('.top .show .name')).toContainText('Colleague club');
  await expect(page.locator('.toast')).toContainText('"Colleague club" brings 2 fixture types of its own (Bar 7, Spot): in this show only');
  expect(await myTypeIds(page)).toEqual([]);
  // the manager offers them too
  await menu(page, /My fixtures \(the types kept/);
  const d = page.getByRole('dialog', { name: 'My fixtures' });
  await expect(d.getByRole('status')).toContainText('"Colleague club" brought 2 fixture types of its own');
  await d.getByRole('button', { name: 'Keep in My fixtures' }).click();
  await expect(d.locator('tr[data-type]')).toHaveCount(2);
  await expect(d.locator('tr[data-type="user:bar7"] .use')).toContainText('Colleague club (1 light)');
  // search
  await d.getByLabel('Search My fixtures').fill('stairville');
  await expect(d.locator('tr[data-type]')).toHaveCount(1);
  // rename
  await d.getByRole('button', { name: 'Rename Bar 7' }).click();
  await d.getByLabel('New name for Bar 7').fill('Bar 7 rental');
  await d.getByLabel('New name for Bar 7').press('Enter');
  await expect(d.locator('tr[data-type="user:bar7"]')).toContainText('Bar 7 rental');
  // one as a file
  const [dl] = await Promise.all([page.waitForEvent('download'), d.getByRole('button', { name: 'Save Bar 7 rental as a file' }).click()]);
  expect(dl.suggestedFilename()).toBe('Stairville_Bar_7_rental.luxdmx-types.json');
  const file = (await (await dl.createReadStream()).toArray()).map(String).join('');
  expect(JSON.parse(file)).toMatchObject({ format: 'luxdmx-types', version: 1, types: [{ id: 'user:bar7', model: 'Bar 7 rental' }] });
  // forget: said that a show uses it, the show keeps its copy
  await d.getByRole('button', { name: 'Forget Bar 7 rental' }).click();
  const q = page.getByRole('dialog', { name: 'Forget "Bar 7 rental"?' });
  await expect(q).toContainText('"Colleague club" uses it, 1 light. That show keeps its own copy');
  await q.getByRole('button', { name: 'Forget it' }).click();
  await expect.poll(() => myTypeIds(page)).toEqual(['user:spot']);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.fixtureTypes.map((t: any) => t.id))).toEqual(['user:bar7', 'user:spot']);
  // and back from its file
  await d.getByLabel('Fixture types file').setInputFiles({ name: 'Stairville_Bar_7_rental.luxdmx-types.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  await expect(page.locator('.toast')).toContainText('1 fixture type in My fixtures');
  await expect.poll(() => myTypeIds(page)).toEqual(['user:spot', 'user:bar7']);
  await d.getByRole('button', { name: 'Done' }).click();
  await expect(d).toBeHidden();
});

// ---------------------------------------------------------------- R34-10 many shows
// three shows for clients, saved; `oldOne`: the first made 20 days ago and never in a file
async function threeShows(page: Page, oldOne = false) {
  await page.evaluate(async (old) => {
    const a = (window as any).__luxdmx;
    const mk = async (name: string, client: string, created?: string) => {
      a.show.meta.name = name;
      if (created) a.show.meta.created = created;
      a.show.fixtures.push({ id: 'p1', name: 'P1', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.3, y: 0.3 });
      a.checkpoint(); a.markDirty(0); await a.flushSave();
      if (client) await a.setClient(a.showId, client);
      await a.flushSave();
    };
    await mk('Zeta bar', 'Hotel Krone', old ? new Date(Date.now() - 20 * 864e5).toISOString() : undefined);
    await a.newShow(); await mk('Alpha wedding', '');
    await a.newShow(); await mk('Mid shop', 'Bakery Huber');
    await a.refreshShows();
  }, oldOne);
}
const names = (d: ReturnType<Page['getByRole']>) => d.locator('.card button.title').allInnerTexts();

test('R34-10 Shows: who each show is for, a search over names and clients, sorted by name, client or last change (kept)', async ({ page }) => {
  await fresh(page);
  await threeShows(page);
  await page.locator('.top .show').click();
  const d = page.getByRole('dialog', { name: 'Shows' });
  await expect(d.locator('.card')).toHaveCount(3);
  expect(await names(d)).toEqual(['Mid shop', 'Alpha wedding', 'Zeta bar']);
  await expect(d.locator('.card', { hasText: 'Zeta bar' }).locator('.client')).toHaveText('Hotel Krone');
  // a client set from the card
  await d.getByRole('button', { name: 'Client or venue of Alpha wedding' }).click();
  await d.getByLabel('Client or venue, Alpha wedding').fill('Schloss Elmau');
  await d.getByLabel('Client or venue, Alpha wedding').press('Enter');
  await expect(d.locator('.card', { hasText: 'Alpha wedding' }).locator('.client')).toHaveText('Schloss Elmau');
  // the search finds a client
  await d.getByLabel('Search shows').fill('krone');
  expect(await names(d)).toEqual(['Zeta bar']);
  await expect(d.locator('.find')).toContainText('1 of 3');
  await d.getByLabel('Search shows').fill('');
  await d.getByLabel('Sort shows').selectOption('name');
  expect(await names(d)).toEqual(['Alpha wedding', 'Mid shop', 'Zeta bar']);
  await d.getByLabel('Sort shows').selectOption('client');
  expect(await names(d)).toEqual(['Mid shop', 'Zeta bar', 'Alpha wedding']);         // (Bakery, Hotel, Schloss)
  // the client is in the show's file too
  const file = await page.evaluate(() => JSON.parse((window as any).__luxdmx.fileText()));
  expect(file.meta.client).toBe('Bakery Huber');
  expect(file.formatVersion).toBe('1.9.0');
  // the sort is kept over a reload
  await page.reload();
  await page.locator('.top .show').click();
  await expect(page.getByRole('dialog', { name: 'Shows' }).getByLabel('Sort shows')).toHaveValue('client');
});

test('R34-10 a show with changes in no file for 20 days: Shows says so with Back up all shows; once a day at the start; Not now quiets it', async ({ page }) => {
  await fresh(page);
  await threeShows(page, true);
  await page.locator('.top .show').click();
  const d = page.getByRole('dialog', { name: 'Shows' });
  await expect(d.locator('.nudge')).toContainText('"Zeta bar" has had changes in no file for over 14 days');
  // the start says it too, in a quiet moment, a while after the app opened
  await page.keyboard.press('Escape');
  await expect(d).toBeHidden();
  await page.reload();
  await expect(page.locator('.toast')).toContainText('"Zeta bar" has had changes in no file for over 14 days', { timeout: 25_000 });
  // (once a day: when it was said is kept)
  expect(await page.evaluate(() => Date.now() - JSON.parse(localStorage.getItem('luxdmx.seq.backupnudgeSaid')!).data < 60e3)).toBe(true);
  // a backup: the nudge is gone
  await page.locator('.top .show').click();
  await expect(d.locator('.nudge')).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), d.locator('.nudge').getByRole('button', { name: 'Back up all shows' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^luxdmx-backup-/);
  await expect(d.locator('.nudge')).toHaveCount(0);
  // Not now: quiet for a week (a show made old again)
  await page.evaluate(() => localStorage.removeItem('luxdmx.seq.backupnudge'));
  await page.evaluate(() => { const k = 'luxdmx.seq.filesaved', v = JSON.parse(localStorage.getItem(k)!); for (const id of Object.keys(v.data)) v.data[id] = new Date(Date.now() - 30 * 864e5).toISOString(); localStorage.setItem(k, JSON.stringify(v)); });
  await page.evaluate(async () => { const a = (window as any).__luxdmx; a.show.fixtures[0].x = 0.7; a.checkpoint(); a.markDirty(0); await a.flushSave(); });
  await page.reload();
  await page.locator('.top .show').click();
  await expect(d.locator('.nudge')).toContainText('in no file for over 14 days');
  await d.locator('.nudge').getByRole('button', { name: 'Not now' }).click();
  await expect(d.locator('.nudge')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('luxdmx.seq.backupnudge')!).data > Date.now() + 6 * 864e5)).toBe(true);
});

// ---------------------------------------------------------------- R34-7 the install handover
test('R34-7 the sheet for the client: who to call kept in the show, their buttons, the timetable, the power cut, the child lock; Print works under the CSP', async ({ page, context }) => {
  await openConnected(page);
  await twoDimmers(page);
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    a.show.meta.client = 'Hotel Krone';
    a.show.pages = [{ id: 'pg', name: 'Bar', widgets: [{ id: 'w1', type: 'cue', list: 'L', cue: 'k1', key: 'w' }, { id: 'w2', type: 'special', do: 'blackout' }] }];
    a.show.settings.schedule = [{ id: 's1', at: '17:00', days: [1, 2, 3, 4, 5], do: { do: 'goto', list: 'L', cue: 'k1' } }];
    a.checkpoint(); a.markDirty(0);
  });
  await page.getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live .lockbtn').click();
  await page.getByRole('menuitem', { name: /Hand over/ }).click();
  const d = page.getByRole('dialog', { name: 'Hand over to somebody else' });
  await d.getByLabel('Who to call (printed on the sheet)').fill('Lichtverleih Maier, 0171 2345678');
  const popup = context.waitForEvent('page');
  await d.getByRole('button', { name: 'Print the sheet for the client' }).click();
  const sheet = await popup;
  // kept in the show (one undo step)
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.contact)).toBe('Lichtverleih Maier, 0171 2345678');
  await expect(sheet.locator('h1')).toHaveText(/Your lights: /);
  const text = await sheet.locator('body').innerText();
  expect(text).toContain('Hotel Krone');
  expect(text).toMatch(/W\s+Warm\s+puts this look on/);
  expect(text).toMatch(/17:00\s+Monday to Friday\s+play 1\. Warm \(Moods\)/);
  expect(text).toContain('Skip tonight');
  expect(text).toContain('tap Connect');
  expect(text).toContain('LuxDMX Link');
  expect(text).toContain(`127.0.0.1:${process.env.FAKE_PORT ?? 8199}`);
  expect(text).toContain('The lock is a child lock, not security');
  expect(text).toContain('Lichtverleih Maier, 0171 2345678');
  await expect(sheet.locator('svg')).toHaveCount(1);
  await sheet.evaluate(() => { (window as any).__printed = 0; (window as any).print = () => { (window as any).__printed++; }; });
  await sheet.getByRole('button', { name: 'Print' }).click();
  await expect.poll(() => sheet.evaluate(() => (window as any).__printed)).toBe(1);
  await sheet.close();
  // in the show's file too
  expect(await page.evaluate(() => JSON.parse((window as any).__luxdmx.fileText()).settings.contact)).toBe('Lichtverleih Maier, 0171 2345678');
});

// ---------------------------------------------------------------- R34-9 My looks
test('R34-9 a cue kept in My looks, put into another show on its own lights by group and kind, on the wire, one undo; a file of it back in', async ({ page }) => {
  await openConnected(page);
  // show A: two RGB PARs in "Front" (amber left, blue right), a fog machine fogging in the same cue
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    a.show.meta.name = 'Hotel bar';
    a.show.fixtures.push({ id: 'a1', name: 'Front L', typeId: 'gen-rgb', mode: '', universe: 0, address: 1, x: 0.2, y: 0.3 }, { id: 'a2', name: 'Front R', typeId: 'gen-rgb', mode: '', universe: 0, address: 4, x: 0.8, y: 0.3 }, { id: 'fg', name: 'Fog', typeId: 'gen-fog', mode: '', universe: 0, address: 20, x: 0.5, y: 0.9 });
    a.show.groups.push({ id: 'g', name: 'Front', fixtures: ['a1', 'a2'] });
    a.show.cueLists.push({ id: 'L', name: 'Moods', end: 'stop', cues: [{ id: 'c1', name: 'Warm bar', fade: 0, advance: { mode: 'manual' }, values: { a1: { intensity: 1, color: { r: 1, g: 0.5, b: 0 } }, a2: { intensity: 1, color: { r: 0, g: 0, b: 1 } }, fg: { fog: 1 } } }] });
    a.currentList = 'L';
    a.checkpoint(); a.markDirty(0);
  });
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  await page.locator('.deck .card').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Keep in My looks (for other shows)' }).click();
  await expect(page.locator('.toast')).toContainText('"Warm bar" is in My looks: 2 lights');
  // show B: four RGBW PARs in a row, the left two in "front", a fog machine
  await page.evaluate(async () => {
    const a = (window as any).__luxdmx;
    await a.newShow();
    a.show.meta.name = 'Wedding';
    for (let i = 0; i < 4; i++) a.show.fixtures.push({ id: `p${i}`, name: `PAR ${i + 1}`, typeId: 'gen-rgbw', mode: '', universe: 1, address: 1 + i * 4, x: 0.15 + i * 0.23, y: 0.4 });
    a.show.fixtures.push({ id: 'fog', name: 'Fog', typeId: 'gen-fog', mode: '', universe: 1, address: 30, x: 0.5, y: 0.9 });
    a.show.groups.push({ id: 'g', name: 'front', fixtures: ['p0', 'p1'] });
    a.show.cueLists.push({ id: 'M', name: 'Dinner', end: 'stop', cues: [] });
    a.currentList = 'M';
    a.checkpoint(); a.markDirty(0);
  });
  await menu(page, /My looks \(looks for every show\)/);
  const d = page.getByRole('dialog', { name: 'My looks' });
  const row = d.locator('tr', { hasText: 'Warm bar' });
  await expect(row).toContainText('2 colours, from Hotel bar');
  await expect(row).toContainText('on 4 lights here');
  await d.getByLabel('Put into which list').selectOption({ label: 'Dinner' });
  // a file of it, for later
  const [dl] = await Promise.all([page.waitForEvent('download'), row.getByRole('button', { name: 'Save Warm bar as a file' }).click()]);
  expect(dl.suggestedFilename()).toBe('Warm_bar.luxdmx-looks.json');
  const file = (await (await dl.createReadStream()).toArray()).map(String).join('');
  await row.getByRole('button', { name: 'Put Warm bar into the show' }).click();
  await expect(d).toBeHidden();
  await expect(page.locator('.toast')).toContainText('"Warm bar" is the last cue of Dinner now, on 4 lights');
  // on the wire: the front pair amber and blue (by group), the row behind as left and right, no fog
  await page.evaluate(() => (window as any).__luxdmx.go('M'));
  await expect.poll(async () => (await channels(1, 16)).join()).toBe('255,128,0,0,0,0,255,0,255,128,0,0,0,0,255,0');
  expect(await channels(1, 30).then((c) => c[29])).toBe(0);
  // one undo
  await page.keyboard.press('Escape');
  await page.evaluate(() => (window as any).__luxdmx.undo());
  expect(await page.evaluate(() => (window as any).__luxdmx.show.cueLists.find((l: any) => l.id === 'M').cues.length)).toBe(0);
  // forget it, bring the file back
  await menu(page, /My looks \(looks for every show\)/);
  await d.locator('tr', { hasText: 'Warm bar' }).getByRole('button', { name: 'Forget Warm bar' }).click();
  await page.getByRole('dialog', { name: 'Forget "Warm bar"?' }).getByRole('button', { name: 'Forget it' }).click();
  await expect(d.locator('tr', { hasText: 'Warm bar' })).toHaveCount(0);
  await d.getByLabel('Looks file').setInputFiles({ name: 'Warm_bar.luxdmx-looks.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  await expect(d.locator('tr', { hasText: 'Warm bar' })).toContainText('on 4 lights here');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('luxdmx.seq.mylooks')!).data.length)).toBe(1);
});
