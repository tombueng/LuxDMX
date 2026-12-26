// Several pixel lights as one surface (review 39, R39-5), strips named and put up as strips
// (R39-10), pixels a universe (R39-11). On the fake box: a pixel port on universe 10 over 24.
import type { Page } from '@playwright/test';
import { openConnected, openLibrary, frames, pixelPorts, resetFake, tab, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });
const dlg = (page: Page) => page.getByRole('dialog', { name: 'Add fixtures' });
const app = (page: Page) => page.evaluate(() => { const a = (window as any).__luxdmx; return { fixtures: a.show.fixtures.map((f: any) => ({ id: f.id, name: f.name, u: f.universe, a: f.address, rot: f.rot, ppu: f.pxPerUni })), groups: a.show.groups.map((g: any) => ({ id: g.id, name: g.name, n: g.fixtures.length, surface: g.surface })), effects: a.show.effects.map((e: any) => ({ name: e.name, group: e.group })) }; });

// each strip's 180 channels as they are on the wire
async function strips(page: Page) {
  const fx = (await app(page)).fixtures, f = await frames();
  return fx.map((x: any) => (f[String(x.u)]?.ch ?? []).slice(x.a - 1, x.a - 1 + 180));
}
const lit = (s: number[][]) => s.some((c) => c.some((v) => v > 0));
const same = (s: number[][]) => s.every((c) => c.join() === s[0].join());

async function addStrips(page: Page, n: number) {
  await tab(page, 'Fixtures');
  await openLibrary(page);
  await dlg(page).locator('[data-type="gen-strip60"]').click();
  await dlg(page).getByLabel('How many').fill(String(n));
}

test('eight strips put up as a wall: named Strip, standing side by side, one surface; text runs across them on the wire', async ({ page }) => {
  await pixelPorts([[10, 24]]);
  await openConnected(page);
  await addStrips(page, 8);
  // named by what they are, put up standing side by side (a wall) by default, one surface
  await expect(dlg(page).getByLabel('Name', { exact: true })).toHaveValue('Strip');
  await expect(dlg(page).getByLabel('Put them up')).toHaveValue('wall');
  await expect(dlg(page).getByLabel('Apart (cm)')).toHaveValue('30');
  await expect(dlg(page).getByLabel('…one surface for the effects')).toBeChecked();
  await dlg(page).getByRole('button', { name: /^Add 8 × / }).click();
  await expect(dlg(page)).toBeHidden();
  const a = await app(page);
  expect(a.fixtures.map((f: any) => f.name)).toEqual(Array.from({ length: 8 }, (_, i) => `Strip ${i + 1}`));
  expect(a.fixtures.every((f: any) => f.rot?.yaw === 90 && f.rot?.roll === 90)).toBe(true);
  const g = a.groups.find((x: any) => x.n === 8)!;
  expect(Object.values(g.surface.at).map((p: any) => p.x).sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  // the groups list says it
  await tab(page, 'Groups');
  await expect(page.locator('.side')).toContainText('8 lights · one surface');
  // text on the group: a letter across the eight, not the same on each
  await page.evaluate((gid) => { const x = (window as any).__luxdmx; x.addEffect('scrollText', { group: gid }, { params: { text: 'LUX', speed: 6 } }); }, g.id);
  await expect.poll(async () => { const s = await strips(page); return lit(s) && !same(s); }, { timeout: 10_000 }).toBe(true);
  // the surface off (the group's dialog): the text plays on as before the surface (the plan's row)
  await page.locator('.side').getByRole('button', { name: `More for ${g.name}` }).click();
  await page.getByRole('menuitem', { name: 'Surface (pixel map)…' }).click();
  const sd = page.getByRole('dialog', { name: `One surface: ${g.name}` });
  await expect(sd.getByTestId('surface-size')).toHaveText(/^8 × 60 pixels, 8 lights/);
  await sd.getByLabel('These lights are one surface').uncheck();
  await expect.poll(async () => (await app(page)).groups.find((x: any) => x.id === g.id)!.surface).toBeUndefined();
  await expect.poll(async () => lit(await strips(page)), { timeout: 10_000 }).toBe(true);
});

test('the surface dialog: a light moved and turned by hand, laid out from the stage again', async ({ page }) => {
  await openConnected(page);
  await addStrips(page, 4);
  await dlg(page).getByRole('button', { name: /^Add 4 × / }).click();
  const g = (await app(page)).groups.find((x: any) => x.n === 4)!;
  await tab(page, 'Groups');
  await page.locator('.side').getByRole('button', { name: `More for ${g.name}` }).click();
  await page.getByRole('menuitem', { name: 'Surface (pixel map)…' }).click();
  const sd = page.getByRole('dialog', { name: `One surface: ${g.name}` });
  await expect(sd.getByLabel('These lights are one surface')).toBeChecked();
  await expect(sd.getByTestId('surface-size')).toHaveText(/^4 × 60 pixels, 4 lights/);
  // Strip 1 to column 9 (x 8, counted from 0 in the file), a quarter right (lying): the surface grows
  await sd.getByLabel('Column of Strip 1').fill('9'); await sd.getByLabel('Column of Strip 1').blur();
  await sd.getByLabel('How Strip 1 is turned').selectOption({ label: 'a quarter right' });
  await expect(sd.getByTestId('surface-size')).toHaveText(/^\d+ × \d+ pixels/);
  const at = async () => (await app(page)).groups.find((x: any) => x.id === g.id)!.surface.at;
  const s1 = (await app(page)).fixtures[0].id;
  await expect.poll(async () => (await at())[s1]).toEqual({ x: 8, y: 0, turn: 90 });
  await sd.getByRole('button', { name: 'Lay out from the stage again' }).click();
  await expect.poll(async () => (await at())[s1]).toEqual({ x: 0, y: 0, turn: 270 });   // (standing, cell 0 at the bottom: a quarter left)
  await expect(sd.getByTestId('surface-size')).toHaveText(/^4 × 60 pixels, 4 lights/);
});

test('lying across, one above the other; pixels a universe for a matrix goes to the wire', async ({ page }) => {
  await pixelPorts([[10, 24]]);
  await openConnected(page);
  await addStrips(page, 3);
  await dlg(page).getByLabel('Put them up').selectOption('rows');
  await dlg(page).getByLabel('Apart (cm)').fill('50');
  await dlg(page).getByRole('button', { name: /^Add 3 × / }).click();
  const a = await app(page);
  expect(a.fixtures.every((f: any) => f.rot?.pitch === 90)).toBe(true);
  const g = a.groups.find((x: any) => x.n === 3)!;
  expect(Object.values(g.surface.at).map((p: any) => p.y).sort()).toEqual([0, 1, 2]);
  // a 16x16 matrix at 128 pixels a universe: pixel 129 is channel 1 of the second universe
  await openLibrary(page);
  await dlg(page).locator('[data-type="gen-matrix16x16"]').click();
  await dlg(page).getByLabel('Pixels a universe').selectOption('128');
  await expect(dlg(page)).toContainText('128 pixels a universe, so each runs on over the next ones (2 universes');
  await dlg(page).getByLabel('Name', { exact: true }).fill('Mat');
  await dlg(page).getByRole('button', { name: /^Add 1 × / }).click();
  const m = (await app(page)).fixtures.find((f: any) => f.name === 'Mat')!;
  expect(m.ppu).toBe(128);
  await page.evaluate((id) => { const x = (window as any).__luxdmx; x.programmer = { [id]: { intensity: 1, cells: { 128: { intensity: 1, color: { r: 0, g: 1, b: 0 } } } } }; }, m.id);
  await expect.poll(async () => { const f = await frames(); return (f[String(m.u + 1)]?.ch ?? []).slice(0, 3); }).toEqual([0, 255, 0]);
  // (and the last pixel of the first universe is channel 382..384, nothing after it there)
  const f = await frames();
  expect((f[String(m.u)]?.ch ?? []).slice(384, 512).every((v) => v === 0)).toBe(true);
});

test('twenty strips added with nothing lit: no "Late frames" in the next seconds', async ({ page }) => {
  await openConnected(page);
  await addStrips(page, 20);
  await dlg(page).getByRole('button', { name: /^Add 20 × / }).click();
  await expect(dlg(page)).toBeHidden();
  const chip = page.locator('.stage-wrap').getByRole('button', { name: 'Load and drawing quality' });
  for (let i = 0; i < 12; i++) { await expect(chip).not.toHaveText('⚠ Late frames'); await page.waitForTimeout(400); }
});
