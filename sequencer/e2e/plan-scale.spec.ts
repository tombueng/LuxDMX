// A big rig on the 2D plan (R39-6): from 150 lights the symbols are painted on one canvas instead of
// hundreds of SVG elements (512 heads were 8000 DOM changes a second and the page blocked half the
// time). Clicking, dragging, the menu, the names and the screen reader's words work as before; a
// small rig stays SVG. The load chip counts the main thread's long tasks, not only the page's own work.
import { channels, openConnected, patch, test, expect } from './helpers';

const plan = (page: import('@playwright/test').Page) => page.locator('.stage-wrap');

test('200 heads: one canvas, and every light can still be picked, dragged and read', async ({ page }) => {
  test.setTimeout(180_000);
  await openConnected(page);
  await patch(page, 'gen-mover8', 200, 0, 'Head');
  await page.evaluate(() => { (window as any).__ui.stage3d = false; });
  const cv = plan(page).locator('canvas.plancv');
  await expect(cv).toHaveAttribute('data-lights', '200');
  // each light keeps its hit area with its name (no symbol of its own, no beams as SVG)
  await expect(plan(page).locator('.fx')).toHaveCount(200);
  await expect(plan(page).locator('.fx[data-name="Head 7"]')).toHaveAttribute('aria-label', 'Head 7');
  expect(await plan(page).locator('svg .beam').count()).toBe(0);
  // the names stay
  await expect(plan(page).locator('text.lbl[data-for="Head 7"]')).toHaveCount(1);
  // lit: the canvas shows it where the light is (the light's middle on the canvas not dark)
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.programmer = { [a.show.fixtures[6].id]: { intensity: 1 } }; });
  const f7 = await page.evaluate(() => { const f = (window as any).__luxdmx.show.fixtures[6]; return { u: f.universe, a: f.address }; });
  await expect.poll(() => channels(f7.u, f7.a + 15).then((c) => Math.max(...c.slice(f7.a - 1)))).toBe(255);
  const lit = () => page.evaluate(() => {
    const c = document.querySelector('canvas.plancv') as HTMLCanvasElement, hit = document.querySelector('.stage-wrap .fx[data-name="Head 7"] rect') as SVGRectElement;
    const cr = c.getBoundingClientRect(), hr = hit.getBoundingClientRect();
    const x = Math.round((hr.x + hr.width / 2 - cr.x) * (c.width / cr.width)), y = Math.round((hr.y + hr.height / 2 - cr.y) * (c.height / cr.height));
    const d = c.getContext('2d')!.getImageData(x, y, 1, 1).data;
    return [d[0], d[1], d[2]];
  });
  await expect.poll(async () => Math.max(...await lit()), { timeout: 5000 }).toBeGreaterThan(150);
  // a click selects it (and it shows as its own symbol, picked out)
  const h7 = plan(page).locator('.fx[data-name="Head 7"]');
  await h7.click();
  await expect(h7).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => { const a = (window as any).__luxdmx; return a.selected.map((id: string) => a.show.fixtures.find((f: any) => f.id === id).name); })).toEqual(['Head 7']);
  await expect(h7.locator('circle').first()).toBeVisible();
  // dragged: it moves on the plan
  const before = await page.evaluate(() => (window as any).__luxdmx.show.fixtures[6].x);
  const b = (await h7.locator('rect.hitbox').boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(b.x + b.width / 2 + i * 15, b.y + b.height / 2);
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.show.fixtures[6].x)).toBeGreaterThan(before + 0.01);
  // its menu
  await plan(page).locator('.fx[data-name="Head 9"]').click({ button: 'right' });
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Escape');
  // the words for a screen reader
  await expect(page.locator('#stage-said')).toContainText(/1 of 200 lights on/);
});

test('a small rig stays SVG, each light its own symbol', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover8', 12, 0, 'Head');
  await page.evaluate(() => { (window as any).__ui.stage3d = false; });
  await expect(plan(page).locator('.fx')).toHaveCount(12);
  await expect(plan(page).locator('canvas.plancv')).toHaveCount(0);
  await expect(plan(page).locator('.fx[data-name="Head 1"] circle').first()).toBeVisible();
});

test('the load chip counts the main thread blocked by long tasks', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 4, 0, 'PAR');
  // the page held up for 300 ms at a time, five times: a quarter of the last seconds blocked
  // (something playing: the output runs, and with it the figures)
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.programmer = { [a.show.fixtures[0].id]: { intensity: 1 } }; });
  await expect.poll(async () => (await channels(0, 1))[0]).toBe(255);
  const chip = plan(page).getByRole('button', { name: 'Load and drawing quality' });
  await chip.click();
  const split = page.getByRole('dialog', { name: 'Load and quality' }).getByTestId('load-split');
  await expect(split).toContainText(/blocked 0%/);
  // (each in a task of its own, as the browser's drawing would be: a script run from outside isn't one)
  await page.evaluate(() => new Promise<void>((done) => { let k = 0; const hold = () => { const t = performance.now(); while (performance.now() - t < 300) { /* busy */ } if (++k < 5) setTimeout(hold, 100); else done(); }; setTimeout(hold, 0); }));
  await expect.poll(() => page.evaluate(() => (window as any).__luxload.blocked), { timeout: 5000 }).toBeGreaterThanOrEqual(15);
  await expect(split).toContainText(/blocked [1-9]\d*%/);
});
