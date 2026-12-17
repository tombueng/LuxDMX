// A look that leaves lights as they are says so: on Record, on its tile; one click has them dark.
import { test, expect, openConnected, patch } from './helpers';

test('a look with two of four lights: Record says it, the tile says 2 of 4, "Dark in it" makes it the same picture after any look', async ({ page }) => {
  test.setTimeout(120_000);
  await openConnected(page);
  await patch(page, 'gen-rgb', 4, 0, 'Par');
  await page.evaluate(async () => {
    const a = (window as any).__luxdmx, w = () => new Promise((r) => setTimeout(r, 200));
    a.selectAll(); a.set({ intensity: 1, color: { r: 0, g: 0, b: 1 } }); await w(); a.record(undefined, { name: 'All blue' }); await w();
    a.selected = a.show.fixtures.slice(0, 2).map((f: any) => f.id); a.set({ intensity: 1, color: { r: 1, g: 0, b: 0 } }); await w();
  });
  await page.getByRole('button', { name: 'Record', exact: true }).first().click();
  const toast = page.locator('.toast', { hasText: '2 lights are in it, the other 2 stay as they are' });
  await expect(toast).toBeVisible();
  const second = () => page.evaluate(() => { const a = (window as any).__luxdmx, c = a.list.cues[1]; return { id: c.id, n: Object.keys(c.values).length }; });
  expect((await second()).n).toBe(2);
  await page.getByRole('tab', { name: 'Live', exact: true }).click();
  const tiles = page.locator('.tile');
  await expect(tiles.filter({ hasText: /2 of 4 lights/i })).toHaveCount(1);
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.jump(a.list.id, 0); a.jump(a.list.id, 1); });
  const lit = () => page.evaluate(() => { const a = (window as any).__luxdmx; return a.show.fixtures.filter((f: any) => (a.look[f.id]?.intensity ?? 0) > 0.5).length; });
  await expect.poll(lit, { timeout: 10000 }).toBe(4);
  // in its menu on Program: the others dark
  await page.getByRole('tab', { name: 'Program', exact: true }).click();
  await page.locator(`.cards [data-id="${(await second()).id}"]`).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'The 2 lights it leaves as they are: dark' }).click();
  expect((await second()).n).toBe(4);
  await expect.poll(lit, { timeout: 10000 }).toBe(2);                   // (it's on stage: at once)
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.jump(a.list.id, 0); a.jump(a.list.id, 1); });
  await expect.poll(lit, { timeout: 10000 }).toBe(2);
});

test('Record says the name it gave; "Name it" opens it in the list, with the usual names to pick from', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 2, 0, 'Par');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.selected = a.show.fixtures.map((f: any) => f.id); a.set({ intensity: 1 }); });
  await page.locator('.deck').getByRole('button', { name: /^Record/ }).first().click();
  const toast = page.locator('.toast').filter({ hasText: 'Recorded: "' });
  await toast.getByRole('button', { name: 'Name it' }).click();
  const field = page.getByRole('combobox', { name: 'Cue name' });
  await expect(field).toBeFocused();
  expect(await page.locator('#cue-names option').count()).toBeGreaterThan(10);
  await field.fill('Chorus');
  await field.press('Enter');
  expect(await page.evaluate(() => (window as any).__luxdmx.list.cues.map((c: any) => c.name))).toEqual(['Chorus']);
});

test('a look that brings new lights: the ones before leave them on, one tap has them dark there', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 4, 0, 'Par');
  await page.evaluate(async () => {
    const a = (window as any).__luxdmx, w = () => new Promise((r) => setTimeout(r, 200)), ids = a.show.fixtures.map((f: any) => f.id);
    for (const b of [0.2, 1]) { a.selected = ids.slice(0, 3); a.set({ intensity: 1, color: { r: 0, g: 0, b } }); await w(); a.record(); await w(); }
    a.selected = ids; a.set({ intensity: 1 }); await w();
  });
  await page.getByRole('button', { name: 'Record', exact: true }).first().click();
  const toast = page.locator('.toast', { hasText: 'Par 4 is new in this list: the other 2 looks leave it on' });
  await toast.getByRole('button', { name: 'Dark in those' }).click();
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.jump(a.list.id, 0); });
  await expect.poll(() => page.evaluate(() => { const a = (window as any).__luxdmx; return a.show.fixtures.map((f: any) => Math.round(a.look[f.id]?.intensity ?? 0)); }), { timeout: 10000 }).toEqual([1, 1, 1, 0]);
});
