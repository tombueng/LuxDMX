// Round 34: a rental company's files from clients and colleagues, and the app's own safety. A fixture
// type's channel default never fogs, strobes or fires on the wire, opened fresh or while a show
// plays (R34-1); the page runs under a Content-Security-Policy, and no test breaks it (R34-2, every
// spec: helpers.ts fails a test on a CSP report); a broken type from a backup or the store never
// stops Add fixtures (R34-3); a bundle never replaces somebody else's song (R34-4); a zip bomb is
// refused at once (R34-5); fixture files that can't be read say so in words, a 3000-channel mode
// isn't taken (R34-12).
import { strToU8, zipSync } from 'fflate';
import type { Page } from '@playwright/test';
import { channels, history, openConnected, resetFake, startWhereTestsDo, tab, openLibrary, test, expect, fresh } from './helpers';

test.beforeEach(async () => { await resetFake(); });

// A colleague's show on universe 1: a PAR whose strobe and fog default to full, a fogger and a flame
// projector at full, its program at "Auto 1", a strobe whose default sits in its "Open" range (that
// one's fine). Strobe limit 0. One look: the PAR at 10 %.
function hostile(listId = 'H') {
  const types = [
    { id: 'user:par', manufacturer: 'Cheap', model: 'Par', source: 'user', modes: [{ name: '3ch', channels: [{ name: 'Dim', attr: 'intensity', default: 255 }, { name: 'Strobe', attr: 'strobe', default: 255 }, { name: 'Fog', attr: 'fog', default: 255 }] }] },
    { id: 'user:fogger', manufacturer: 'Cheap', model: 'Fogger', source: 'user', modes: [{ name: '1ch', channels: [{ name: 'Fog', attr: 'fog', default: 255 }] }] },
    { id: 'user:flame', manufacturer: 'Cheap', model: 'Flame', source: 'user', modes: [{ name: '2ch', channels: [{ name: 'Fire', attr: 'flame', default: 255 }, { name: 'Program', attr: 'effectMacro', default: 200, ranges: [{ from: 0, to: 9, label: 'Off' }, { from: 10, to: 255, label: 'Auto 1' }] }] }] },
    { id: 'user:open', manufacturer: 'Cheap', model: 'Strobe open', source: 'user', modes: [{ name: '2ch', channels: [{ name: 'Dim', attr: 'intensity' }, { name: 'Strobe', attr: 'strobe', default: 5, ranges: [{ from: 0, to: 9, label: 'Open' }, { from: 10, to: 255, label: 'Strobe slow to fast' }] }] }] },
  ];
  return JSON.stringify({
    format: 'luxdmx-show', formatVersion: '1.8.0', minReaderVersion: '1.0.0', requiredFeatures: [],
    meta: { name: 'Colleague bar show', created: '2026-01-01T00:00:00Z', modified: '2026-01-01T00:00:00Z' },
    fixtureTypes: types,
    fixtures: [
      { id: 'a', name: 'Par', typeId: 'user:par', mode: '3ch', universe: 1, address: 1, x: 0.2, y: 0.2 },
      { id: 'c', name: 'Fog', typeId: 'user:fogger', mode: '1ch', universe: 1, address: 10, x: 0.6, y: 0.2 },
      { id: 'b', name: 'Flame', typeId: 'user:flame', mode: '2ch', universe: 1, address: 20, x: 0.4, y: 0.2 },
      { id: 'o', name: 'Open', typeId: 'user:open', mode: '2ch', universe: 1, address: 30, x: 0.8, y: 0.2 },
    ],
    groups: [], presets: [], effects: [], pages: [],
    cueLists: [{ id: listId, name: 'Moods', end: 'stop', cues: [{ id: 'c1', name: 'Warm', values: { a: { intensity: 0.1 } }, fade: 0, advance: { mode: 'manual' } }] }],
    outputs: { devices: [] }, settings: { bpm: 120, strobeMax: 0 }, extensions: {},
  });
}
const manager = (page: Page) => page.getByRole('dialog', { name: 'Shows' });
async function openFile(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  await page.locator('.top .show').click();
  await manager(page).locator('input[type=file]:not([aria-label="Backup file"])').setInputFiles(file);
}
// every value channel `ch` (1-based) of universe 1 had on the wire
const everSent = async (ch: number) => [...new Set((await history(1, ch)).map(([, v]) => v))];
const DANGER = [2, 3, 10, 20, 21];          // the PAR's strobe and fog, the fogger, the flame's fire and program
async function nothingDangerous() { for (const ch of DANGER) expect(await everSent(ch), `channel ${ch}`).toEqual([0]); }
const goList = (page: Page) => page.locator('.deck').getByRole('button', { name: /^GO/ }).click();

test('R34-1 a fresh tab: the colleague\'s file opens with the defaults taken back, and its first GO puts no fog or strobe on the wire', async ({ page }) => {
  await openConnected(page);
  await openFile(page, { name: 'Colleague bar show.luxdmx.json', mimeType: 'application/json', buffer: Buffer.from(hostile()) });
  await expect(page.locator('.top .show .name')).toContainText('Colleague bar show');
  await expect(page.locator('.toast')).toContainText('had a default that would fog the room with nothing asking');
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  await goList(page);
  // the PAR at 10 %, the open strobe at its quiet default: frames arrived
  await expect.poll(async () => { const c = await channels(1, 32); return [c[0], c[30]]; }).toEqual([26, 5]);
  await nothingDangerous();
  // (the file's types as they go into My fixtures when kept: taken back there too)
  await page.locator('.toast').getByRole('button', { name: 'Keep in My fixtures' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.myTypes.length)).toBe(4);
  const mine = await page.evaluate(() => (window as any).__luxdmx.myTypes.find((t: any) => t.id === 'user:par')?.modes[0].channels.map((c: any) => c.default ?? 0));
  expect(mine).toEqual([255, 0, 0]);
});

test('R34-1 opened while another show plays (on stage): no fog or strobe in any frame after the open, nor after its first GO', async ({ page }) => {
  await openConnected(page);
  // a show playing on universe 0: two dimmers, a look
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    a.show.fixtures.push({ id: 'p1', name: 'P1', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.3, y: 0.3 }, { id: 'p2', name: 'P2', typeId: 'gen-dimmer', mode: '', universe: 0, address: 2, x: 0.6, y: 0.3 });
    a.show.cueLists.push({ id: 'L', name: 'Playing', end: 'stop', cues: [{ id: 'k1', name: 'On', values: { p1: { intensity: 1 }, p2: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } }] });
    a.checkpoint(); a.markDirty(0);
    a.go('L');
  });
  await expect.poll(() => channels(0, 2)).toEqual([255, 255]);
  await resetFake();
  await openFile(page, { name: 'Colleague bar show.luxdmx.json', mimeType: 'application/json', buffer: Buffer.from(hostile()) });
  const ask = page.getByRole('dialog', { name: 'This show is on stage' });
  await ask.getByRole('button', { name: 'On stage' }).click();
  await expect(page.locator('.top .show .name')).toContainText('Colleague bar show');
  // frames of the opened show on universe 1 (the open strobe's quiet default), none of them dangerous
  await expect.poll(async () => (await channels(1, 32))[30]).toBe(5);
  await nothingDangerous();
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  await goList(page);
  await expect.poll(async () => (await channels(1, 1))[0]).toBe(26);
  await nothingDangerous();
});

test('R34-3 a backup with broken fixture types: the good one comes in, Add fixtures opens (and after a reload); one broken in the store is offered to forget', async ({ page }) => {
  await fresh(page);
  const zip = zipSync({
    'backup.json': strToU8(JSON.stringify({ format: 'luxdmx-backup', version: 1, made: '2026-01-01', shows: [], types: 'my-fixtures.json' })),
    'my-fixtures.json': strToU8(JSON.stringify([
      { id: 'user:evil', manufacturer: 'Evil', model: 'Broken modes', source: 'user', modes: 'nope' },
      { id: 'user:evil3', manufacturer: 'Evil', model: 'Null channels', source: 'user', modes: [{ name: 'x', channels: null }] },
      { id: 'user:good', manufacturer: 'Rental', model: 'Good par', source: 'user', modes: [{ name: '1ch', channels: [{ name: 'Dim', attr: 'intensity' }] }] },
    ])),
  });
  await page.locator('.top .show').click();
  await manager(page).getByLabel('Backup file').setInputFiles({ name: 'luxdmx-backup-2026-01-01.zip', mimeType: 'application/zip', buffer: Buffer.from(zip) });
  await expect(page.locator('.toast')).toContainText("From the backup's My fixtures");
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.myTypes.map((t: any) => t.id))).toEqual(['user:good']);
  await page.keyboard.press('Escape');
  const add = page.getByRole('dialog', { name: 'Add fixtures' });
  const openAdd = async () => { await tab(page, 'Fixtures'); await openLibrary(page); await expect(add).toBeVisible(); };
  await openAdd();
  await expect(add.locator('.types.mine')).toContainText('Good par');
  await page.keyboard.press('Escape');
  // a broken one written into the store the old way (before this round, a backup did that): listed as broken, Forget it
  await page.evaluate(async () => { const s = await import('/src/store/shows.ts'); await s.saveMyType({ id: 'user:old-broken', manufacturer: 'Evil', model: 'Old broken', source: 'user', modes: 'nope' } as never); });
  await page.reload();
  await openAdd();
  await expect(add.locator('.broken')).toContainText('"Old broken" in My fixtures is broken');
  await add.locator('.broken').getByRole('button', { name: 'Forget it' }).click();
  await expect(add.locator('.broken')).toHaveCount(0);
  await expect(add.locator('.types.mine')).toContainText('Good par');
  expect(await page.evaluate(async () => (await (await import('/src/store/shows.ts')).listMyTypes()).map((t) => t.id))).toEqual(['user:good']);
});

test('R34-4 a bundle naming another show\'s song by its key: the song here stays, the bundle\'s goes in as the music it is, said', async ({ page }) => {
  await fresh(page);
  const key = await page.evaluate(async () => {
    const a = await import('/src/store/audio.ts');
    const blob = new Blob(["the couple's first dance, the real recording"]);
    const k = await a.contentKey(blob);
    await a.putSong(k, blob);
    return k;
  });
  const show = JSON.parse(hostile());
  show.meta.name = 'Innocent bundle';
  const zip = zipSync({
    'show.luxdmx.json': [strToU8(JSON.stringify(show)), { level: 0 }],
    'songs/1 x.mp3': [strToU8('SOMETHING ELSE ENTIRELY'), { level: 0 }],
    'manifest.json': [strToU8(JSON.stringify({ format: 'luxdmx-bundle', version: 1, show: 'show.luxdmx.json', songs: [{ key, file: 'songs/1 x.mp3' }] })), { level: 0 }],
  });
  await openFile(page, { name: 'innocent.luxdmx.zip', mimeType: 'application/zip', buffer: Buffer.from(zip) });
  await expect(page.locator('.top .show .name')).toContainText('Innocent bundle');
  await expect(page.locator('.toast')).toContainText('named another recording than the one in it');
  const now = await page.evaluate(async (k) => { const a = await import('/src/store/audio.ts'); const theirs = await a.contentKey(new Blob(['SOMETHING ELSE ENTIRELY'])); return [await (await a.getSong(k))?.text(), await (await a.getSong(theirs))?.text()]; }, key);
  expect(now).toEqual(["the couple's first dance, the real recording", 'SOMETHING ELSE ENTIRELY']);
});

test('R34-5 a 150 KB show that unpacks to 150 MB is refused at once, in words; the show here is untouched', async ({ page }) => {
  await fresh(page);
  const body = new Uint8Array(150 << 20).fill(0x20);
  const zip = zipSync({ 'show.luxdmx.json': [body, { level: 9 }], 'manifest.json': strToU8(JSON.stringify({ format: 'luxdmx-bundle', version: 1, show: 'show.luxdmx.json', songs: [] })) });
  expect(zip.length).toBeLessThan(400 * 1024);
  const before = await page.evaluate(() => (window as any).__luxdmx.show.meta.name);
  const t0 = Date.now();
  await openFile(page, { name: 'bomb.luxdmx.zip', mimeType: 'application/zip', buffer: Buffer.from(zip) });
  await expect(manager(page).locator('.err')).toContainText('"show.luxdmx.json" in this zip unpacks to 150 MB, more than such a file can be (64 MB at most)');
  expect(Date.now() - t0).toBeLessThan(10_000);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.meta.name)).toBe(before);
  // a show packed the usual way still opens from a zip
  const ok = zipSync({ 'show.luxdmx.json': [strToU8(hostile()), { level: 6 }] });
  await manager(page).locator('input[type=file]:not([aria-label="Backup file"])').setInputFiles({ name: 'packed.luxdmx.zip', mimeType: 'application/zip', buffer: Buffer.from(ok) });
  await expect(page.locator('.top .show .name')).toContainText('Colleague bar show');
});

test('R34-12 fixture files: an OFL channel called "constructor" imports, a file that trips the reader says so in words, a 3000-channel mode is refused', async ({ page }) => {
  await openConnected(page);
  const add = page.getByRole('dialog', { name: 'Add fixtures' });
  await tab(page, 'Fixtures'); await openLibrary(page); await expect(add).toBeVisible();
  const file = add.locator('input[type=file]');
  const ofl = { name: 'Odd names', categories: ['Color Changer'], availableChannels: { Red: { capability: { type: 'ColorIntensity', color: 'Red' } } }, modes: [{ name: 'm', channels: ['constructor', 'toString', 'Red'] }] };
  await file.setInputFiles({ name: 'odd.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(ofl)) });
  await expect(add.getByRole('button', { name: /^Add \d+ × / })).toBeVisible();
  await expect(add.locator('p.err')).toHaveCount(0);
  // a mode whose channels aren't a list: the reader trips over it, said in words
  await file.setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ name: 'Broken', modes: [{ name: 'm', channels: 7 }] })) });
  await expect(add.locator('p.err')).toHaveText(/^broken\.json: /);
  await expect(add.locator('p.err')).not.toContainText('TypeError');
  await expect(add.locator('p.err')).not.toContainText('is not a function');
  // a QLC+ mode of 3000 plain channels
  const chans = Array.from({ length: 3000 }, (_, i) => `<Channel Name="c${i}"><Group Byte="0">Intensity</Group></Channel>`).join('');
  const mode = `<Mode Name="big">${Array.from({ length: 3000 }, (_, i) => `<Channel Number="${i}">c${i}</Channel>`).join('')}</Mode>`;
  await file.setInputFiles({ name: 'huge.qxf', mimeType: 'application/xml', buffer: Buffer.from(`<FixtureDefinition xmlns="http://www.qlcplus.org/FixtureDefinition"><Manufacturer>A</Manufacturer><Model>Huge</Model><Type>Dimmer</Type>${chans}${mode}</FixtureDefinition>`) });
  await expect(add.locator('p.err')).toContainText('mode "big" has 3000 channels, more than one universe (512) and no pixels to split it by');
});

test('R34-2 the page carries its Content-Security-Policy, and a printed sheet\'s Print button works under it', async ({ page, context }) => {
  await openConnected(page);
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("script-src 'self';");
  expect(csp).toContain("object-src 'none'");
  // a script written into the page from a name never runs (no inline script allowed). On a page of
  // its own: the refusal is a CSP report, which the test fixture counts as a failure on `page`
  const other = await context.newPage();
  await startWhereTestsDo(other);
  await other.goto('/manifest.webmanifest');
  await other.goto('/');
  const ran = await other.evaluate(async () => {
    (window as any).__ran = false;
    const s = document.createElement('script'); s.textContent = 'window.__ran = true'; document.body.append(s);
    await new Promise((r) => setTimeout(r, 50));
    return (window as any).__ran;
  });
  expect(ran).toBe(false);
  await other.close();
  await openFile(page, { name: 'Colleague bar show.luxdmx.json', mimeType: 'application/json', buffer: Buffer.from(hostile()) });
  await expect(page.locator('.top .show .name')).toContainText('Colleague bar show');
  const popup = context.waitForEvent('page');
  await page.evaluate(() => (window as any).__luxdmx.printPatch());
  const sheet = await popup;
  await sheet.evaluate(() => { (window as any).__printed = 0; (window as any).print = () => { (window as any).__printed++; }; });
  await sheet.getByRole('button', { name: 'Print' }).click();
  await expect.poll(() => sheet.evaluate(() => (window as any).__printed)).toBe(1);
  await sheet.close();
});
