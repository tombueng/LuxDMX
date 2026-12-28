// The show library when the browser's storage lets the app down (review 38, the data safety drill):
// IndexedDB full while localStorage has room (R38-1), IndexedDB cleared by the browser while
// localStorage stays (R38-2), the versions store full (R38-5), everything cleared and a backup put back
// (R38-6), the browser asked again to keep the shows (R38-7), a show a backup can't read (R38-11).
// A full store is made the way the review did it (CDP's quota override does nothing headless):
// IDBObjectStore.put throws QuotaExceededError; eviction: the IndexedDB databases deleted from a plain
// file of the site, localStorage kept; "clear browsing data": CDP Storage.clearDataForOrigin.
import type { Page } from '@playwright/test';
import { fresh, test, expect, startTemplate, stored, dialogsLoaded } from './helpers';

const ORIGIN = `http://127.0.0.1:${process.env.PW_PORT ?? 5174}`;
const app = <T>(page: Page, f: (a: any) => T | Promise<T>) => page.evaluate((src) => (0, eval)(src)((window as any).__luxdmx), f.toString()) as Promise<T>;
const manager = (page: Page) => page.getByRole('dialog', { name: 'Shows' });
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');   // (a show name as plain text in a RegExp)
const card = (page: Page, name: string) => manager(page).locator('.card').filter({ has: page.locator('.title', { hasText: new RegExp(`^${esc(name)}$`) }) });
async function openManager(page: Page) {
  await dialogsLoaded(page);
  if (!(await manager(page).isVisible())) await page.locator('.top .show').click();
  await expect(manager(page)).toBeVisible();
}
// IndexedDB refuses every write from now on (only the versions database: `db`)
const fillStore = (page: Page, db = '') => page.evaluate((only) => {
  const put = IDBObjectStore.prototype.put;
  (window as any).__full = true;
  IDBObjectStore.prototype.put = function (...a: any[]) { if ((window as any).__full && (!only || this.transaction.db.name === only)) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); return (put as any).apply(this, a); };
}, db);
const rename = (page: Page, name: string) => page.evaluate((n) => { const a = (window as any).__luxdmx; a.checkpoint(); a.show.cueLists[0].cues[0].name = n; a.markDirty(0); }, name);
// what the browser keeps, cleared the way Chrome does when the disk runs short: IndexedDB, not localStorage
async function evict(page: Page) {
  await page.goto('/manifest.webmanifest');
  await page.evaluate(async () => {
    for (const db of ['luxdmx-sequencer', 'luxdmx-versions', 'luxdmx-audio'])
      await new Promise<void>((r) => { const q = indexedDB.deleteDatabase(db); q.onsuccess = q.onerror = q.onblocked = () => r(); });
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => !!(window as any).__luxdmx?.started)).toBe(true);
}
// Church with a pinned "Normal Sunday", then a second show (Bar); Church open
async function sunday(page: Page) {
  await fresh(page);
  await startTemplate(page, 'Church');
  await stored(page);
  await app(page, async (a) => { await a.keepVersionNow('Normal Sunday'); await a.versions.settled(); });
  await startTemplate(page, 'Bar');
  await stored(page);
  const ids = await app(page, async (a) => { await a.refreshShows(); return Object.fromEntries(a.shows.map((s: any) => [/Sunday/.test(s.name) ? 'church' : 'bar', s.id])); });
  await app(page, (a) => a.openShow(a.shows.find((s: any) => /Sunday/.test(s.name)).id));
  await stored(page);
  return ids as { church: string; bar: string };
}

test('R38-1 IndexedDB full, localStorage with room: "not saved", said loud with the backup; another show keeps it aside; it comes back and goes in once there is room', async ({ page }) => {
  test.setTimeout(90_000);
  const ids = await sunday(page);
  await fillStore(page);
  await rename(page, 'EDIT-UNDER-QUOTA');
  const saved = page.locator('.top .saved');
  await expect(saved).toHaveText('not saved');
  await expect(saved).toHaveAttribute('title', /only a quick copy has the changes/);
  const warn = page.locator('.toast', { hasText: "The browser's storage is full: this show's changes are only in a quick copy, not really saved" });
  await expect(warn).toBeVisible();
  await expect(warn.getByRole('button', { name: 'Back up all shows' })).toBeVisible();
  // the other show from Shows: the edit is put aside, said
  await openManager(page);
  await card(page, 'Bar').locator('.title').click();
  await expect(page.locator('.toast', { hasText: 'is kept aside (the browser\'s storage is full)' })).toBeVisible();
  expect(await page.evaluate((id) => localStorage.getItem('luxdmx.seq.aside.' + id)?.includes('EDIT-UNDER-QUOTA'), ids.church)).toBe(true);
  // back: the week's edit is there (before, it was "Welcome" again)
  await openManager(page);
  await card(page, 'Sunday service').locator('.title').click();
  await expect.poll(() => app(page, (a) => a.show.cueLists[0].cues[0].name)).toBe('EDIT-UNDER-QUOTA');
  // room again: the next save goes into the store, "saved", nothing aside
  await page.evaluate(() => { (window as any).__full = false; });
  await app(page, (a) => { a.checkpoint(); a.show.cueLists[0].cues[0].fade = 7.5; a.markDirty(0); });
  await stored(page);
  await expect(saved).toHaveText('saved');
  await expect.poll(() => page.evaluate((id) => localStorage.getItem('luxdmx.seq.aside.' + id), ids.church)).toBeNull();
  // and after a reload it's the stored show that has it
  await page.reload();
  await expect.poll(() => app(page, (a) => a.started && a.show.cueLists[0].cues[0].name)).toBe('EDIT-UNDER-QUOTA');
});

test('R38-2 the browser cleared IndexedDB, localStorage kept: said at the start (the other show, the pinned version), in Shows until Got it, with Open a backup', async ({ page }) => {
  test.setTimeout(90_000);
  await sunday(page);
  await evict(page);
  const warn = page.locator('.toast', { hasText: 'This browser cleared what the app had saved' });
  await expect(warn).toBeVisible();
  await expect(warn).toContainText('Gone from here: the show "Bar", the versions of every show, the pinned version "Normal Sunday" and the songs kept here.');
  await expect(warn).toContainText('The open show "Sunday service" came back from its quick copy.');
  await expect(warn.getByRole('button', { name: 'Open a backup…' })).toBeVisible();
  await openManager(page);
  const note = manager(page).getByRole('alert');
  await expect(note).toContainText('This browser cleared what the app had saved');
  await expect(note.getByRole('button', { name: 'Open a backup…' })).toBeVisible();
  // said again at the next start, until it's acknowledged
  await page.reload();
  await expect(page.locator('.toast', { hasText: 'This browser cleared what the app had saved' })).toBeVisible();
  await openManager(page);
  await manager(page).getByRole('alert').getByRole('button', { name: 'Got it' }).click();
  await expect(manager(page).getByRole('alert')).toHaveCount(0);
  await page.reload();
  await expect.poll(() => app(page, (a) => a.started)).toBe(true);
  await expect(page.locator('.toast', { hasText: 'This browser cleared' })).toHaveCount(0);
});

test('R38-5 the versions store full: Go back to a version asks, and the toast never claims the show was kept', async ({ page }) => {
  test.setTimeout(90_000);
  await sunday(page);
  await rename(page, 'THIS WEEK WORK');
  await stored(page);
  await fillStore(page, 'luxdmx-versions');
  await page.locator('.top .show').click();
  await expect(manager(page)).toBeVisible();
  await manager(page).getByRole('button', { name: 'Versions of this show…' }).click();
  const v = page.getByRole('dialog', { name: /^Versions of/ });
  await expect(v).toBeVisible();
  await v.locator('li', { hasText: 'Normal Sunday' }).getByRole('button', { name: /^Go back to the version of/ }).click();
  await page.getByRole('dialog', { name: /^Go back to the version of/ }).getByRole('button', { name: 'Go back to it' }).click();
  const ask = page.getByRole('dialog', { name: "Couldn't keep the show as it is now" });
  await expect(ask).toBeVisible();
  await expect(ask).toContainText('Save it as a file first?');
  await ask.getByRole('button', { name: 'Go back anyway' }).click();
  const t = page.locator('.toast', { hasText: 'Back to the version of' });
  await expect(t).toContainText("The show as it was couldn't be kept (the storage is full)");
  await expect(t).not.toContainText('is kept as a version');
  expect(await app(page, (a) => a.show.cueLists[0].cues[0].name)).not.toBe('THIS WEEK WORK');
});

test('R38-6 everything cleared, then Open a backup: the shows, the pinned version, Dim and Stay on this version back, the show that was open opens', async ({ page, context }) => {
  test.setTimeout(120_000);
  await sunday(page);
  await page.evaluate(() => { localStorage.setItem('luxdmx.seq.holdUpdates', JSON.stringify({ v: 1, data: true })); });
  await page.evaluate(() => (window as any).__ui.setDim(true));
  await openManager(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), manager(page).getByRole('button', { name: 'Back up all shows' }).click()]);
  const file = test.info().outputPath('backup.zip');
  await dl.saveAs(file);
  await expect(page.locator('.toast', { hasText: /1 pinned version/ })).toBeVisible();
  // the whole site cleared ("clear browsing data")
  const cdp = await context.newCDPSession(page);
  await page.goto('/manifest.webmanifest');
  await cdp.send('Storage.clearDataForOrigin', { origin: ORIGIN, storageTypes: 'all' });
  await page.addInitScript(() => { if (!localStorage.getItem('luxdmx.seq.startwith')) localStorage.setItem('luxdmx.seq.startwith', JSON.stringify({ v: 1, data: 'last' })); });
  await page.goto('/');
  const w = page.getByRole('dialog', { name: "Let's get some light on stage" });
  await expect(w).toBeVisible();
  await w.getByRole('button', { name: 'Start with an empty stage' }).click();
  await expect(page.locator('html')).not.toHaveClass(/dim/);
  await openManager(page);
  await manager(page).getByLabel('Backup file').setInputFiles(file);
  const t = page.locator('.toast', { hasText: 'Backup opened' });
  await expect(t).toContainText('2 added');
  await expect(t).toContainText('1 pinned version back');
  await expect(t).toContainText('Stay on this version on, Dim on');
  await expect(t).toContainText('"Sunday service" is open, as it was when the backup was made');
  await expect(page.locator('.top .show .name')).toHaveText('Sunday service');
  await expect(page.locator('html')).toHaveClass(/dim/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('luxdmx.seq.holdUpdates')!).data)).toBe(true);
  // the blank show the wipe made isn't left in the list; the pinned version is in Versions
  expect(await app(page, async (a) => { await a.refreshShows(); return a.shows.map((s: any) => s.name).sort(); })).toEqual(['Bar', 'Sunday service']);
  expect(await app(page, async (a) => { await a.versions.refresh(); return a.versions.list.filter((v: any) => v.pinned).map((v: any) => v.label); })).toEqual(['Normal Sunday']);
});

test('R38-7 the browser asked again: Shows says whether the shows are kept for good, opening it an hour later asks again, so does installing; the note offers Back up all shows', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).__persistAsked = 0;
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { ...navigator.storage, estimate: () => Promise.resolve({ usage: 0, quota: 1e9 }),
      persisted: () => Promise.resolve(false), persist: () => { (window as any).__persistAsked++; return Promise.resolve(false); } } });
  });
  await fresh(page);
  await expect.poll(() => page.evaluate(() => (window as any).__persistAsked)).toBe(1);
  await openManager(page);
  const storage = manager(page).getByRole('group', { name: 'Storage' });
  await expect(storage).toContainText('Not kept for good: this browser may clear these one day.');
  expect(await page.evaluate(() => (window as any).__persistAsked)).toBe(1);       // (asked a moment ago)
  await storage.getByRole('button', { name: 'Ask the browser again' }).click();
  await expect(page.locator('.toast', { hasText: 'The browser still says it may clear them' })).toBeVisible();
  expect(await page.evaluate(() => (window as any).__persistAsked)).toBe(2);
  // an hour later, Shows opened again: asked again
  await page.keyboard.press('Escape');
  await page.evaluate(() => localStorage.setItem('luxdmx.seq.persistAsked', JSON.stringify({ v: 1, data: { at: Date.now() - 2 * 3600e3, starts: 0 } })));
  await openManager(page);
  await expect.poll(() => page.evaluate(() => (window as any).__persistAsked)).toBe(3);
  await page.keyboard.press('Escape');
  // installed as an app: asked again
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await expect.poll(() => page.evaluate(() => (window as any).__persistAsked)).toBe(4);
});

test('R38-11 Back up all shows names a show it could not read, and leaves it out', async ({ page }) => {
  const ids = await sunday(page);
  await page.evaluate((id) => {
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (k: any) { if (k === id && this.name === 'shows') throw new DOMException('read failed', 'UnknownError'); return (get as any).call(this, k); };
  }, ids.bar);
  await openManager(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), manager(page).getByRole('button', { name: 'Back up all shows' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^luxdmx-backup-/);
  await expect(page.locator('.toast', { hasText: 'Not in the backup: "Bar" couldn\'t be read from this browser' })).toBeVisible();
  expect(await app(page, (a) => Object.keys(a.fileSaved).includes(a.shows.find((s: any) => s.name === 'Bar').id))).toBe(false);
});

// R46-12: past about 5 M characters (the browser's real localStorage limit, nothing faked) the quick
// copy is refused. The show is still saved; it's said once, and in Shows, with the backup.
test('R46-12 a show too big for the quick copy: saved, said once and in Shows, no old copy left', async ({ page }) => {
  test.setTimeout(120_000);
  await fresh(page);
  await app(page, (a) => { a.addFixtures('gen-drgb', '', 4, 0, 'PAR'); a.checkpoint(); });
  await stored(page);
  expect(await page.evaluate(() => localStorage.getItem('luxdmx.seq.show')?.includes('PAR 1'))).toBe(true);
  // (6 M characters of client name: more than the browser keeps for the whole site)
  await app(page, (a) => { a.checkpoint(); a.show.meta.client = 'x'.repeat(6_000_000); a.markDirty(0); });
  await stored(page);
  await expect(page.locator('.top .saved')).toHaveText('saved');
  const warn = page.locator('.toast', { hasText: "This show is too big for the browser's quick copy (6.0 MB, about 5 fit)" });
  await expect(warn).toBeVisible();
  await expect(warn.getByRole('button', { name: 'Back up all shows' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('luxdmx.seq.show'))).toBeNull();
  // another edit: not said again
  await app(page, (a) => { a.checkpoint(); a.show.fixtures[0].name = 'Big PAR'; a.markDirty(0); });
  await stored(page);
  await expect(page.locator('.toast', { hasText: 'too big for the browser' })).toHaveCount(1);
  await openManager(page);
  await expect(manager(page).locator('.quickbig')).toContainText("This show is too big for the browser's quick copy");
  await expect(manager(page).locator('.quickbig').getByRole('button', { name: 'Back up all shows' })).toBeVisible();
  // a reload opens it from the store, as it is
  await page.reload();
  await expect.poll(() => app(page, (a) => a.started && a.show.fixtures[0].name)).toBe('Big PAR');
});
