// Seasonal copies (review 38, R38-10): a Christmas copy made with Duplicate knows its main show; an
// address fixed in the main show afterwards is said when the copy opens and in Shows, Bring the patch
// over lists it first and takes it as one Undo, the copy's own light and its cue stay, and the box
// gets the light at its new address. (The app talks to the box over its web socket: Art-Net and sACN
// are the box's side and the same for all of this; the wire is checked on the fake box.)
import type { Page } from '@playwright/test';
import { channels, openConnected, patch, resetFake, test, expect, stored, dialogsLoaded } from './helpers';

test.beforeEach(async () => { await resetFake(); });
const app = <T>(page: Page, f: (a: any) => T | Promise<T>) => page.evaluate((src) => (0, eval)(src)((window as any).__luxdmx), f.toString()) as Promise<T>;
const manager = (page: Page) => page.getByRole('dialog', { name: 'Shows' });
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');   // (a show name as plain text in a RegExp)
const card = (page: Page, name: string) => manager(page).locator('.card').filter({ has: page.locator('.title', { hasText: new RegExp(`^${esc(name)}$`) }) });
async function openManager(page: Page) {
  await dialogsLoaded(page);
  if (!(await manager(page).isVisible())) await page.locator('.top .show').click();
  await expect(manager(page)).toBeVisible();
}
async function openFromShows(page: Page, name: string) {
  await openManager(page);
  await card(page, name).locator('.title').click();
  const q = page.getByRole('dialog', { name: 'This show is on stage' });
  if (await q.isVisible().catch(() => false)) await q.getByRole('button', { name: 'On stage' }).click();
  await expect(manager(page)).toBeHidden();
  await expect.poll(() => app(page, (a) => a.show.meta.name)).toBe(name);
}

test('R38-10 a Christmas copy takes the address fixed in the main show: said, listed first, one Undo, the box at the new address', async ({ page }) => {
  test.setTimeout(120_000);
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await app(page, (a) => {
    a.show.meta.name = 'Sunday service';
    const [x, y] = a.show.fixtures.map((f: any) => f.id);
    a.show.cueLists.push({ id: 'SV', name: 'Service', end: 'stop', cues: [{ id: 's1', name: 'All up', values: { [x]: { intensity: 1 }, [y]: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } }] });
    a.currentList = 'SV'; a.checkpoint();
  });
  await stored(page);
  // the Christmas copy: Duplicate, renamed, its own tree light
  await openManager(page);
  await card(page, 'Sunday service').getByRole('button', { name: 'Duplicate Sunday service' }).click();
  await expect(card(page, 'Sunday service (copy)')).toBeVisible();
  await page.keyboard.press('Escape');
  await openFromShows(page, 'Sunday service (copy)');
  expect(await app(page, (a) => a.show.meta.basedOn?.name)).toBe('Sunday service');
  await app(page, (a) => { a.show.meta.name = 'Christmas Eve'; a.checkpoint(); a.show.fixtures.push({ id: 'tree', name: 'Tree', typeId: 'gen-dimmer', mode: '', universe: 0, address: 20, x: 0.9, y: 0.9 }); a.show.cueLists.find((l: any) => l.id === 'SV').cues[0].values.tree = { intensity: 1 }; a.checkpoint(); });
  await stored(page);
  // a week later, in the main show: D 2's address fixed (it's really on 10)
  await openFromShows(page, 'Sunday service');
  await app(page, (a) => { a.checkpoint(); a.show.fixtures[1].address = 10; a.checkpoint(); });
  await stored(page);
  // the copy, opened: said once, with Look…
  await openFromShows(page, 'Christmas Eve');
  const toast = page.locator('.toast', { hasText: '"Sunday service" has 1 patch change this copy hasn\'t got' });
  await expect(toast).toBeVisible();
  // Shows says it too, and the card says what it's a copy of
  await openManager(page);
  await expect(manager(page).locator('.variant')).toContainText('“Sunday service” has 1 patch change this copy hasn\'t got.');
  await expect(card(page, 'Christmas Eve')).toContainText('copy of “Sunday service”');
  await manager(page).getByRole('button', { name: 'See them and bring them over…' }).click();
  const dlg = page.getByRole('dialog', { name: 'Bring the patch over' });
  await expect(dlg.getByLabel('Bring the patch over from')).toHaveValue(await app(page, (a) => a.shows.find((s: any) => s.name === 'Sunday service').id));
  const list = dlg.getByRole('list', { name: 'What would change' });
  await expect(list).toContainText('address 0.2 → 0.10');
  await expect(list.locator('li')).toHaveCount(1);
  await dlg.getByRole('button', { name: 'Bring 1 change over' }).click();
  await expect(page.locator('.toast', { hasText: 'The patch of "Sunday service" is here now: 1 light set up as there' })).toBeVisible();
  // the copy: D 2 on 10, the tree and its part of the cue still there
  expect(await app(page, (a) => a.show.fixtures.map((f: any) => `${f.name}@${f.address}`))).toEqual(['D 1@1', 'D 2@10', 'Tree@20']);
  expect(await app(page, (a) => Object.keys(a.show.cueLists.find((l: any) => l.id === 'SV').cues[0].values).length)).toBe(3);
  // the box: the look on the new address
  await app(page, (a) => a.jump('SV', 0));
  await expect.poll(async () => { const c = await channels(0, 20); return [c[0], c[1], c[9], c[19]]; }).toEqual([255, 0, 255, 255]);
  // nothing more to bring: Shows says nothing; one Undo puts it back
  await openManager(page);
  await expect(manager(page).locator('.variant')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await expect.poll(() => app(page, (a) => a.show.fixtures[1].address)).toBe(2);
});

test('R38-10 bring the patch over from any show (a copy made before the link): nothing to bring says so', async ({ page }) => {
  test.setTimeout(90_000);
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await app(page, (a) => { a.show.meta.name = 'Main'; a.checkpoint(); });
  await stored(page);
  await openManager(page);
  await card(page, 'Main').getByRole('button', { name: 'Duplicate Main' }).click();
  await expect(card(page, 'Main (copy)')).toBeVisible();
  await page.keyboard.press('Escape');
  await openFromShows(page, 'Main (copy)');
  // an older copy: no link
  await app(page, (a) => { delete a.show.meta.basedOn; a.checkpoint(); });
  await openManager(page);
  await manager(page).getByRole('button', { name: 'Bring the patch over…' }).click();
  const dlg = page.getByRole('dialog', { name: 'Bring the patch over' });
  await dlg.getByLabel('Bring the patch over from').selectOption({ label: 'Main' });
  await expect(dlg.getByRole('status')).toHaveText('The patch here is the same as in “Main”: nothing to bring over.');
  await expect(dlg.getByRole('button', { name: /^Bring .* over$/ })).toBeDisabled();
});
