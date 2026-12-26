// Play only, the Sunday volunteer (review 38, R38-9): the person in charge switches it on from the
// padlock on Live with a PIN and their name; the volunteer gets Live only (no Program, Timeline or
// Console, no Edit, no Record, no Ctrl+K), big buttons, a line that says who to ask, GO that plays on
// the box, Shows without New, Open, Delete or Duplicate; it survives a reload; the PIN ends it and
// leaves the show as it is. (The app talks to the box over its web socket: Art-Net and sACN are the
// box's side and the same for all of this; the wire is checked on the fake box.)
import type { Page } from '@playwright/test';
import { channels, openConnected, patch, resetFake, test, expect, stored, dialogsLoaded } from './helpers';

test.beforeEach(async () => { await resetFake(); });
const app = <T>(page: Page, f: (a: any) => T | Promise<T>) => page.evaluate((src) => (0, eval)(src)((window as any).__luxdmx), f.toString()) as Promise<T>;

// two dimmers, a service list of two looks: both at half, then the first full
async function service(page: Page) {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await app(page, (a) => {
    const [x, y] = a.show.fixtures.map((f: any) => f.id);
    a.show.cueLists.push({ id: 'SV', name: 'Service', end: 'stop', cues: [
      { id: 's1', name: 'Welcome', values: { [x]: { intensity: 0.5 }, [y]: { intensity: 0.5 } }, fade: 0, advance: { mode: 'manual' } },
      { id: 's2', name: 'Sermon', values: { [x]: { intensity: 1 }, [y]: { intensity: 0 } }, fade: 0, advance: { mode: 'manual' } },
    ] });
    a.currentList = 'SV'; a.checkpoint();
  });
  await stored(page);
}

test('R38-9 play only for the Sunday volunteer: Live only, nothing edited, big buttons, GO on the box, the PIN ends it', async ({ page }) => {
  test.setTimeout(90_000);
  await service(page);
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  // the person in charge: the padlock, Sunday volunteer
  await page.locator('.live').getByRole('button', { name: 'Lock page' }).click();
  await page.getByRole('menuitem', { name: 'Sunday volunteer: play only…' }).click();
  const dlg = page.getByRole('dialog', { name: 'Sunday volunteer: play only' });
  await expect(dlg.getByRole('radio', { name: /A volunteer who plays the service/ })).toBeChecked();
  await expect(dlg.getByLabel('Record their own cues and lists')).toHaveCount(0);
  await dlg.getByLabel('Who to ask for changes').fill('Tom');
  await dlg.getByLabel('PIN to end play only').fill('2468');
  await dlg.getByRole('button', { name: 'Start play only' }).click();
  await expect(dlg).toBeHidden();
  // what the volunteer sees
  const top = page.locator('.top');
  await expect(top.getByRole('button', { name: 'Play only' })).toBeVisible();
  for (const t of ['Program', 'Timeline', 'Console']) await expect(top.locator('.modes').getByRole('tab', { name: t })).toHaveCount(0);
  await expect(page.locator('.live .playonly')).toContainText('Ask Tom for changes.');
  await expect(page.locator('.live').getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
  await expect(top.getByRole('button', { name: 'Take a note (Alt+N)' })).toHaveCount(0);
  expect(await page.locator('.live .grid').evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue('--tile')))).toBeGreaterThanOrEqual(180);
  // Ctrl+K opens nothing
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog', { name: /Find anything/ })).toHaveCount(0);
  // GO plays on the box
  const goBtn = page.locator('.live').getByRole('button', { name: 'GO Service' });
  await goBtn.click();
  await expect.poll(() => channels(0, 2)).toEqual([128, 128]);
  await page.waitForTimeout(450);                                        // (GO's double-press guard)
  await goBtn.click();
  await expect.poll(() => channels(0, 2)).toEqual([255, 0]);
  // Shows: open and save, nothing changed or brought in
  await top.locator('.show').click();
  const shows = page.getByRole('dialog', { name: 'Shows' });
  await expect(shows.getByText(/^Play only: shows can be opened and saved as files here/)).toContainText('Ask Tom for changes.');
  for (const b of ['New show…', 'Open a show file…', 'Open a backup…', 'Versions of this show…']) await expect(shows.getByRole('button', { name: b })).toHaveCount(0);
  await expect(shows.locator('.card').first().getByRole('button', { name: /^Delete / })).toHaveCount(0);
  await expect(shows.locator('.card').first().getByRole('button', { name: /^Duplicate / })).toHaveCount(0);
  await expect(shows.getByRole('button', { name: 'Back up all shows' })).toBeVisible();
  await page.keyboard.press('Escape');
  // a change from anywhere else goes back, said
  const a0 = await app(page, (a) => a.show.fixtures[0].address);
  await app(page, (a) => { a.checkpoint(); a.show.fixtures[0].address = 300; a.checkpoint(); });
  await expect(page.locator('.toast', { hasText: 'Play only: the patch stays as it is. Ask Tom for changes.' })).toBeVisible();
  expect(await app(page, (a) => a.show.fixtures[0].address)).toBe(a0);
  // a reload (the laptop restarted): still play only, on Live
  await stored(page);
  await page.reload();
  await expect(top.getByRole('button', { name: 'Play only' })).toBeVisible();
  await expect(page.locator('.live .playonly')).toBeVisible();
  await expect(top.locator('.modes').getByRole('tab', { name: 'Program' })).toHaveCount(0);
  // the person in charge ends it: a wrong PIN, then the right one
  await top.getByRole('button', { name: 'Play only' }).click();
  let q = page.getByRole('dialog', { name: 'End play only' });
  await q.getByLabel('PIN').fill('1111');
  await q.getByRole('button', { name: 'End play only' }).click();
  await expect(page.locator('.toast', { hasText: "That isn't the PIN: play only goes on" })).toBeVisible();
  await top.getByRole('button', { name: 'Play only' }).click();
  q = page.getByRole('dialog', { name: 'End play only' });
  await q.getByLabel('PIN').fill('2468');
  await q.getByRole('button', { name: 'End play only' }).click();
  await expect(page.locator('.toast', { hasText: 'Play only ended: the show can be changed again' })).toBeVisible();
  await expect(top.locator('.modes').getByRole('tab', { name: 'Program' })).toBeVisible();
  await expect(page.locator('.live').getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
  expect(await app(page, (a) => a.show.cueLists.find((l: any) => l.id === 'SV').cues.length)).toBe(2);
});

test('R38-9 guest mode stays the festival guest: the dialog offers both, a guest still records by default', async ({ page }) => {
  await service(page);
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: 'Lock page' }).click();
  await page.getByRole('menuitem', { name: 'Guest mode…' }).click();
  await dialogsLoaded(page);
  const dlg = page.getByRole('dialog', { name: 'Guest mode' });
  await expect(dlg.getByRole('radio', { name: /A guest lighting person/ })).toBeChecked();
  await expect(dlg.getByLabel('Record their own cues and lists')).toBeChecked();
  // switching to the volunteer: nothing to tick, the dialog says it
  await dlg.getByRole('radio', { name: /A volunteer who plays the service/ }).check();
  const vol = page.getByRole('dialog', { name: 'Sunday volunteer: play only' });
  await expect(vol.getByLabel('Record their own cues and lists')).toHaveCount(0);
  await expect(vol).toContainText('Nothing can be recorded or edited');
});
