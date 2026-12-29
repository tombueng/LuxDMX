// Round 22: a new look built off stage while another one plays (R17-5), the presses on Live recorded
// onto the song (R21-13), every Blackout put back by As it was, and library fixtures kept for
// offline in one go from the Add dialog.
import type { Page } from '@playwright/test';
import fs from 'node:fs';
import { openConnected, resetFake, channels, patch, selectAll, full, swatch, record, cues, jumpTo, tab, test, expect, openLibrary } from './helpers';

test.beforeEach(async () => { await resetFake(); });

const seen = (page: Page) => page.evaluate(() => { const a = (window as any).__luxdmx, s = a.stageNow[a.show.fixtures[0].id]; return !s || s.intensity < 0.01 ? 'off' : [s.color.r, s.color.g, s.color.b].map(Math.round).join(); });
async function twoLooks(page: Page) {
  await openConnected(page);
  await patch(page, 'gen-rgb', 1, 0, 'P');
  await selectAll(page); await full(page); await swatch(page, 'Red'); await record(page);
  await selectAll(page); await swatch(page, 'Blue'); await record(page);
  await page.evaluate(() => { for (const l of (window as any).__luxdmx.show.cueLists) for (const c of l.cues) c.fade = 0; });
  await jumpTo(page, 0);
  await expect.poll(() => channels(0, 3)).toEqual([255, 0, 0]);
}

test('New off stage: a look built from dark while another plays; Record saves it as a new cue, the lights only get it when it is fired', async ({ page }) => {
  await twoLooks(page);
  await page.locator('.deck').getByRole('button', { name: 'New look off stage' }).click();
  const bar = page.getByRole('region', { name: 'Editing off stage' });
  await expect(bar).toContainText('New look off stage');
  await expect(bar).toContainText("the lights don't: they go on with");
  await expect.poll(() => seen(page)).toBe('off');                         // (it starts dark here)
  await expect(bar.getByRole('button', { name: 'Save as a new look' })).toBeDisabled();
  // Update can't go into another look from here
  await expect(page.locator('.deck').getByRole('button', { name: /^Update/ })).toBeDisabled();
  await selectAll(page); await full(page); await swatch(page, 'Green');
  await expect.poll(() => seen(page)).toBe('0,1,0');
  await page.waitForTimeout(400);
  expect(await channels(0, 3)).toEqual([255, 0, 0]);
  // a reload in the middle of it: still building, the stage still red
  await page.waitForTimeout(600);
  await page.reload();
  await expect(bar).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Still building a new look off stage, as before the reload')).toBeVisible();
  await expect.poll(() => seen(page)).toBe('0,1,0');
  expect(await channels(0, 3)).toEqual([255, 0, 0]);
  // Record is Save here
  await record(page);
  await expect(bar).toBeHidden();
  await expect(page.getByText(/saved as a new look in .*The stage didn't change/)).toBeVisible();
  await expect(cues(page)).toHaveCount(3);
  await page.waitForTimeout(400);
  expect(await channels(0, 3)).toEqual([255, 0, 0]);
  await expect.poll(() => seen(page)).toBe('1,0,0');
  // Show it now fires it
  await page.getByRole('button', { name: 'Show it now' }).click();
  await expect.poll(() => channels(0, 3)).toEqual([0, 255, 0]);
});

test('New look off stage from Ctrl+K; Save as a new look; Leave and Get it back', async ({ page }) => {
  await twoLooks(page);
  await page.keyboard.press('Control+k');
  await page.keyboard.type('new look off stage');
  await page.keyboard.press('Enter');
  const bar = page.getByRole('region', { name: 'Editing off stage' });
  await expect(bar).toContainText('New look off stage');
  await selectAll(page); await full(page); await swatch(page, 'White');
  await expect.poll(() => seen(page)).toBe('1,1,1');
  await bar.getByRole('button', { name: 'Leave' }).click();
  await expect(bar).toBeHidden();
  await expect.poll(() => seen(page)).toBe('1,0,0');
  await page.getByRole('button', { name: 'Get it back' }).click();
  await expect(bar).toContainText('New look off stage');
  await expect.poll(() => seen(page)).toBe('1,1,1');
  await bar.getByRole('button', { name: 'Save as a new look' }).click();
  await expect(bar).toBeHidden();
  await expect(cues(page)).toHaveCount(3);
  await page.waitForTimeout(400);
  expect(await channels(0, 3)).toEqual([255, 0, 0]);
  await jumpTo(page, 2);
  await expect.poll(() => channels(0, 3)).toEqual([255, 255, 255]);
});

// (what's on the timeline: the show's, and a take's still recording, R49-6)
const items = (page: Page) => page.evaluate(() => { const a = (window as any).__luxdmx; return [...(a.show.timeline?.items ?? []), ...a.takes.items].map((i: any) => ({ at: i.at, lane: i.lane, do: i.do })) as any; });
const songAt = (page: Page) => page.evaluate(() => (window as any).__luxdmx.timeline.position as number);

test('Record presses: looks pressed on Live while the song plays land on it where they were pressed, play back on its clock, and one Ctrl+Z takes the take back', async ({ page }) => {
  test.setTimeout(120_000);
  await twoLooks(page);
  const ids = await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues.map((c: any) => c.id));
  await page.locator('.top .modes').getByRole('tab', { name: 'Timeline' }).click();
  await expect(page.locator('.tlv')).toBeVisible();
  const rec = page.locator('.transport').getByRole('button', { name: 'Record presses' });
  await page.keyboard.press('r');                                           // (R arms it, as the button does)
  await expect(rec).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Space');                                       // (Space plays)
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.timeline.playing)).toBe(true);
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.live')).toBeVisible();
  await expect(page.locator('.live').getByRole('button', { name: 'Stop recording presses' })).toContainText('Recording presses');
  const tile = (name: string) => page.locator('.live .grid [data-widget]').filter({ hasText: name }).first();
  const names = await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues.map((c: any) => c.name));
  await page.waitForTimeout(700);
  const t1 = await songAt(page);
  await tile(names[1]).click();
  await expect.poll(() => channels(0, 3)).toEqual([0, 0, 255]);
  await page.waitForTimeout(1200);
  const t2 = await songAt(page);
  await tile(names[0]).click();
  await expect.poll(() => channels(0, 3)).toEqual([255, 0, 0]);
  const got = await items(page);
  expect(got.map((i) => i.do.cue)).toEqual([ids[1], ids[0]]);
  expect(got.every((i) => i.lane.startsWith('list:') && i.do.do === 'goto')).toBe(true);
  expect(Math.abs(got[0].at - t1)).toBeLessThan(0.5);
  expect(Math.abs(got[1].at - t2)).toBeLessThan(0.5);
  expect(got[1].at - got[0].at).toBeGreaterThan(0.8);
  // stop it, back to the start: played again, the song puts the looks on at those times
  await page.locator('.live').getByRole('button', { name: 'Stop recording presses' }).click();
  await page.locator('.top .modes').getByRole('tab', { name: 'Timeline' }).click();
  await expect(rec).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Space');                                       // (Space pauses)
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.timeline.playing)).toBe(false);
  await page.locator('.transport').getByRole('button', { name: 'Back to the start' }).click();
  await page.locator('.transport').getByRole('button', { name: 'Play' }).click();
  await expect.poll(() => channels(0, 3), { timeout: 10_000 }).toEqual([0, 0, 255]);
  await expect.poll(() => channels(0, 3), { timeout: 10_000 }).toEqual([255, 0, 0]);
  await page.locator('.transport').getByRole('button', { name: 'Pause' }).click();
  // the whole take is one undo step
  await page.keyboard.press('Control+z');
  await expect.poll(() => items(page)).toEqual([]);
});

test('Record presses: a Blinder held is a moment as long as it was held, Blackout goes on as itself, not armed nothing lands', async ({ page }) => {
  test.setTimeout(120_000);
  await twoLooks(page);
  // a page of our own: Blinder and Blackout
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.pages.push({ id: 'pg', name: 'Hits', widgets: [{ id: 'wbl', type: 'special', do: 'blinder', label: 'Blinder' }, { id: 'wbo', type: 'special', do: 'blackout', label: 'Blackout' }] }); a.page = 'pg'; a.markDirty(0); });
  await page.locator('.top .modes').getByRole('tab', { name: 'Timeline' }).click();
  await page.locator('.transport').getByRole('button', { name: 'Play' }).click();
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const bl = page.locator('.live [data-widget="wbl"]'), bo = page.locator('.live [data-widget="wbo"]');
  await bl.click();                                                         // (not armed: nothing lands)
  expect(await items(page)).toEqual([]);
  await page.locator('.top .modes').getByRole('tab', { name: 'Timeline' }).click();
  await page.locator('.transport').getByRole('button', { name: 'Record presses' }).click();
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const box = (await bl.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(() => channels(0, 3)).toEqual([255, 255, 255]);
  await page.waitForTimeout(800);
  await page.mouse.up();
  await expect.poll(() => channels(0, 3)).toEqual([255, 0, 0]);
  await bo.click();
  await expect.poll(() => channels(0, 3)).toEqual([0, 0, 0]);
  const got = await items(page);
  const hit = got.find((i) => i.do.do === 'burst');
  expect(hit).toMatchObject({ lane: 'special', do: { attr: 'blinder' } });
  expect(hit.do.seconds).toBeGreaterThan(0.5); expect(hit.do.seconds).toBeLessThan(2);
  expect(got.find((i) => i.do.do === 'blackout')).toMatchObject({ lane: 'special', do: { on: true } });
  expect(got.find((i) => i.do.do === 'blackout').at).toBeGreaterThan(hit.at);
  await page.evaluate(() => (window as any).__luxdmx.timeline.pause());
});

test('Blackout from Ctrl+K and the command line is put back by As it was, like the buttons', async ({ page }) => {
  await twoLooks(page);
  await jumpTo(page, 1);
  await expect.poll(() => channels(0, 3)).toEqual([0, 0, 255]);
  await page.keyboard.press('Control+k');
  await page.keyboard.type('blackout on');
  await page.keyboard.press('Enter');
  await expect.poll(() => channels(0, 3)).toEqual([0, 0, 0]);
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.keyboard.press('Backspace');                                   // (As it was before)
  await expect.poll(() => channels(0, 3)).toEqual([0, 0, 255]);
  expect(await page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(false);
});

// ---- library fixtures kept for offline from the Add dialog
async function libraries(page: Page) {
  await page.route('https://cdn.jsdelivr.net/gh/OpenLightingProject/**', (r) => {
    const key = decodeURIComponent(new URL(r.request().url()).pathname.split('/fixtures/')[1]).replace('.json', '');
    const f = `test/fixtures/ofl/${key.replace('/', '__')}.json`;
    return fs.existsSync(f) ? r.fulfill({ path: f, contentType: 'application/json' }) : r.fulfill({ status: 404 });
  });
  await page.route('https://raw.githubusercontent.com/mcallegari/qlcplus/**', (r) => {
    const f = `test/fixtures/qxf/${decodeURIComponent(r.request().url().split('/').pop()!)}`;
    return fs.existsSync(f) ? r.fulfill({ path: f, contentType: 'text/xml' }) : r.fulfill({ status: 404 });
  });
}
const addDialog = (page: Page) => page.getByRole('dialog', { name: 'Add fixtures' });
async function openAdd(page: Page) {
  await tab(page, 'Fixtures');
  await openLibrary(page);
  await expect(addDialog(page)).toBeVisible();
}

test('Keep these for offline: the lights found come down now, and offline the first pick of one comes from this browser', async ({ page, context }) => {
  await openConnected(page);
  await libraries(page);
  await openAdd(page);
  const dlg = addDialog(page);
  await dlg.getByLabel('Search fixtures').fill('cameo flat pro 18');
  const keep = dlg.getByRole('button', { name: /^Keep (this one|these \d+) for offline$/ });
  await expect(keep).toBeVisible();
  await keep.click();
  await expect(dlg.getByText('all kept for offline').or(dlg.getByRole('button', { name: /for offline$/ }))).toBeVisible();
  const kept = await page.evaluate(async () => { const c = await caches.open('luxdmx-fixtures'); return (await c.keys()).map((r) => r.url); });
  expect(kept.some((u) => /flat-pro-18\.json$/.test(u))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  // offline, never picked before: it comes in from the kept copy
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  const downloads: string[] = [];
  page.on('request', (r) => { if (/jsdelivr|githubusercontent/.test(r.url())) downloads.push(r.url()); });
  await context.setOffline(true);
  try {
    await openAdd(page);
    await dlg.getByLabel('Search fixtures').fill('cameo flat pro 18');
    const card = dlg.locator('.tcard.lib').filter({ has: page.locator('b', { hasText: /^Flat Pro 18$/ }) }).filter({ hasText: 'OFL' }).first();
    await expect(card).toBeEnabled();
    await card.click();
    await expect(dlg.locator('.side h2')).toContainText('Flat Pro 18');
    await expect(dlg.locator('.err')).toHaveCount(0);
    expect(downloads).toEqual([]);
  } finally { await context.setOffline(false); }
});

test('a library that does not answer (Wi-Fi without internet): the pick says so, and the never-picked tiles grey out with a way to try again', async ({ page }) => {
  await openConnected(page);
  await page.route('https://cdn.jsdelivr.net/gh/OpenLightingProject/**', (r) => r.abort('internetdisconnected'));
  await page.route('https://raw.githubusercontent.com/mcallegari/qlcplus/**', (r) => r.abort('internetdisconnected'));
  await openAdd(page);
  const dlg = addDialog(page);
  await dlg.getByLabel('Search fixtures').fill('cameo flat pro 18');
  await dlg.locator('.tcard.lib').first().click();
  await expect(dlg.locator('.err')).toContainText("can't be reached");
  await expect(dlg.getByRole('status').filter({ hasText: 'Offline' })).toBeVisible();
  await expect(dlg.locator('.tcard.lib.away').first()).toBeDisabled();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await libraries(page);
  await dlg.getByRole('button', { name: 'Try the internet again' }).click();
  await expect(dlg.getByRole('status').filter({ hasText: 'Offline' })).toHaveCount(0);
  await dlg.locator('.tcard.lib').first().click();
  await expect(dlg.locator('.err')).toHaveCount(0);
});
