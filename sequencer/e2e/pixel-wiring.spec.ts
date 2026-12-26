// Pixel shows go by where each LED is (R39-3): a library strip hung the other way round is set so in
// its LEDs tab and the effects follow on the wire; a bar too, and the stage draws it that way; a
// zigzag panel from the library gets a rainbow across it, column by column, not snaking.
import type { Page } from '@playwright/test';
import { openConnected, patch, channels, pixelPorts, resetFake, tab, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });
async function ledsTab(page: Page, name: string) {
  await tab(page, 'Fixtures');
  await page.locator(`.fl li[data-fixture="${name}"]`).dblclick();
  const dlg = page.getByRole('dialog', { name: `Patch: ${name}` });
  await dlg.getByRole('tab', { name: 'LEDs' }).click();
  return dlg;
}
// the same effect on each light by itself, both started in the same moment, the lights lit white
async function sameOnEach(page: Page, kind: string, names: string[]) {
  await page.evaluate(({ kind, names }) => {
    const a = (window as any).__luxdmx;
    const ids = names.map((n: string) => a.show.fixtures.find((f: any) => f.name === n).id);
    for (const id of ids) a.programmer[id] = { intensity: 1, color: { r: 1, g: 1, b: 1 } };
    for (const e of a.show.effects) a.engine.stopEffect(e.id, 0);
    ids.forEach((id: string, k: number) => a.show.effects.push({ id: `${kind}${k}`, name: `${kind} ${k}`, kind, fixtures: [id], params: {} }));
    a.markDirty(0);
    ids.forEach((_: string, k: number) => a.engine.startEffect(`${kind}${k}`));
  }, { kind, names });
}
const cellsOf = (c: number[], from: number, n: number) => Array.from({ length: n }, (_, i) => c.slice(from + i * 3, from + i * 3 + 3).join(','));

test('a library strip hung the other way round: one tick in its LEDs tab, and a rainbow and a chase run the other way on the wire', async ({ page }) => {
  await pixelPorts([[12, 1]]);
  await openConnected(page);
  await patch(page, 'gen-strip30', 1, 12, 'Left');
  await patch(page, 'gen-strip30', 1, 12, 'Right');                 // (addresses 91 to 180: the same frame)
  const dlg = await ledsTab(page, 'Right');
  await expect(dlg.getByRole('heading', { name: 'Which way it runs' })).toBeVisible();
  await dlg.getByLabel('It runs the other way: LED 1 is at the right').check();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.fixtures.find((f: any) => f.name === 'Right').reversed)).toBe(true);
  await dlg.getByRole('button', { name: 'Done' }).click();
  for (const kind of ['rainbow', 'chase']) {
    await sameOnEach(page, kind, ['Left', 'Right']);
    // (the frame on the wire once the one before has gone: not the same all along, and the right
    // strip's the left one's the other way round)
    await expect.poll(async () => {
      const c = await channels(12, 180), l = cellsOf(c, 0, 30), r = cellsOf(c, 90, 30);
      return new Set(l).size > 1 && r.join('|') === [...l].reverse().join('|');
    }, { timeout: 8000, message: kind }).toBe(true);
  }
  // unticked: both the same way again
  const again = await ledsTab(page, 'Right');
  await again.getByLabel('It runs the other way: LED 1 is at the right').uncheck();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.fixtures.find((f: any) => f.name === 'Right').reversed)).toBeUndefined();
  await again.getByRole('button', { name: 'Done' }).click();
  await expect.poll(async () => { const c = await channels(12, 180); return cellsOf(c, 90, 30).join('|') === cellsOf(c, 0, 30).join('|'); }, { timeout: 8000 }).toBe(true);
});

test('a DMX pixel bar: the LEDs tab says which way it runs, the stage draws cell 1 at the right and the chase comes from there', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-bar8', 1, 0, 'Bar');
  await patch(page, 'gen-bar8', 1, 0, 'Bar B');
  const dlg = await ledsTab(page, 'Bar B');
  await expect(dlg.getByRole('heading', { name: 'How the LEDs light' })).toHaveCount(0);       // (not a pixel light: no LED curve)
  await dlg.getByLabel('It runs the other way: cell 1 is at the right').check();
  await dlg.getByRole('button', { name: 'Done' }).click();
  // (on the 2D plan: its cell 1 drawn right of its cell 8; the other bar as before)
  await page.evaluate(() => { (window as any).__ui.stage3d = false; });
  const xOf = (name: string, cell: number) => page.locator(`.stage-wrap g.fx[data-name="${name}"] rect.px[data-cell="${cell}"]`).first().getAttribute('x').then(Number);
  expect(await xOf('Bar B', 0)).toBeGreaterThan(await xOf('Bar B', 7));
  expect(await xOf('Bar', 0)).toBeLessThan(await xOf('Bar', 7));
  await sameOnEach(page, 'chase', ['Bar', 'Bar B']);
  await expect.poll(async () => cellsOf(await channels(0, 48), 0, 8).filter((v) => v !== '0,0,0').length, { timeout: 8000 }).toBeGreaterThan(0);
  const c = await channels(0, 48);
  expect(cellsOf(c, 24, 8)).toEqual(cellsOf(c, 0, 8).reverse());
});

test('a zigzag panel from the library: a rainbow across it, every column one colour (not snaking along the data)', async ({ page }) => {
  await pixelPorts([[12, 1]]);
  await openConnected(page);
  await patch(page, 'gen-matrix8x8', 1, 12, 'Panel');
  await sameOnEach(page, 'rainbow', ['Panel']);
  await expect.poll(async () => (await channels(12, 192)).filter((v) => v > 0).length, { timeout: 8000 }).toBeGreaterThan(20);
  const c = await channels(12, 192), led = cellsOf(c, 0, 64);
  // (data in at the top left, along the rows, zigzag: row r's LED for column x)
  const col = (x: number) => Array.from({ length: 8 }, (_, r) => led[r * 8 + (r % 2 ? 7 - x : x)]);
  for (let x = 0; x < 8; x++) expect(new Set(col(x)).size, `column ${x}`).toBe(1);
  expect(new Set(Array.from({ length: 8 }, (_, x) => col(x)[0])).size).toBeGreaterThan(3);
});
