// Round 28, batch B (review 28: a big pixel rig on a weak laptop, and a church's rotating volunteer
// team in a dim booth). Rings and matrices on the 2D plan as one little picture each; the locked
// staff page's way back, its faders, the church template's safer start, asking before many looks
// go at once, and the booth's dim screen. (The app talks to the box over its web socket: Art-Net and
// sACN are the box's side, the same for all of this; the wire is checked on the fake box.)
import type { Page } from '@playwright/test';
import { channels, full, openConnected, patch, resetFake, selectAll, swatch, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });

// ---------------------------------------------------------------- R28-3 rings and matrices on the plan
// (what each shape's canvas shows lit, and where LED k is on the page)
const litOnPlan = (page: Page) => page.evaluate(async () => {
  const m = await import(/* @vite-ignore */ `${location.origin}/src/ui/shapeImage.ts`), a = (window as any).__luxdmx;
  return [...document.querySelectorAll('.stage-wrap .fx [data-shape]')].map((el) => m.litCells(el.querySelector('canvas'), a.placesOf(el.getAttribute('data-fx'))));
});
const ledXY = (page: Page, name: string, k: number) => page.evaluate(async ([name, k]) => {
  const m = await import(/* @vite-ignore */ `${location.origin}/src/ui/shapeImage.ts`), el = document.querySelector(`.stage-wrap .fx[data-name="${name}"] [data-shape]`)!;
  const r = el.getBoundingClientRect(), c = m.cellPoint((window as any).__luxdmx.placesOf(el.getAttribute('data-fx')), k);
  return { x: r.left + c.fx * r.width, y: r.top + c.fy * r.height };
}, [name, k] as const);

test('R28-3: a disc and a matrix are one little picture each on the 2D plan, lit as on the wire; Alt-click still picks a cell', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-matrix16x16', 1, 0, 'Wall');
  await patch(page, 'gen-disc37', 1, 2, 'Disc');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.fixtures[1].x = 0.15; a.show.fixtures[0].x = 0.6; });     // (side by side)
  // no shape per LED any more: a canvas per light
  await expect(page.locator('.stage-wrap .fx [data-shape] canvas')).toHaveCount(2);
  await expect(page.locator('.stage-wrap .fx circle.px')).toHaveCount(0);
  await expect.poll(() => litOnPlan(page)).toEqual([0, 0]);
  await selectAll(page);
  await full(page);
  await swatch(page, 'Red');
  await expect.poll(() => litOnPlan(page)).toEqual([256, 37]);
  await expect.poll(async () => (await channels(0, 6))).toEqual([255, 0, 0, 255, 0, 0]);
  // Alt-click LED 20 of the matrix: that cell is picked, ringed on the plan, and only it turns blue
  await page.locator('.stage-wrap .fx[data-name="Wall"]').click();
  const p = await ledXY(page, 'Wall', 20);
  await page.keyboard.down('Alt'); await page.mouse.click(p.x, p.y); await page.keyboard.up('Alt');
  await expect(page.locator('.prog #pg-cells')).toContainText('1 of 256 picked');
  await expect(page.locator('.stage-wrap .fx circle.px.picked[data-cell="20"]')).toHaveCount(1);
  await swatch(page, 'Blue');
  await expect.poll(async () => { const c = await channels(0, 66); return [c.slice(60, 63), c.slice(57, 60)]; }).toEqual([[0, 0, 255], [255, 0, 0]]);
});
