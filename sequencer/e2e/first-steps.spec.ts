// From the first visit to a show of one's own, and back to it the next day; a preset's colour
// changed everywhere; the stage's buttons with many groups.
import type { Page } from '@playwright/test';
import { test, expect, openConnected, patch } from './helpers';

const asVisitor = (page: Page) => page.addInitScript(() => { if (!sessionStorage.getItem('intro.e2e')) { sessionStorage.setItem('intro.e2e', '1'); localStorage.removeItem('luxdmx.seq.startwith'); } });
const show = (page: Page) => page.evaluate(() => { const a = (window as any).__luxdmx; return { id: a.showId as string, lights: a.show.fixtures.length as number, groups: a.show.groups.map((g: any) => [g.name, g.fixtures.length]) }; });

test("the intro's button starts a show of one's own; in the demo Add asks first and leads to These are my lights, the library one click on; the next visit opens the own show", async ({ browser }) => {
  test.setTimeout(240_000);
  const ctx = await browser.newContext();
  await ctx.route(/jamendo\.com/, (r) => r.abort());
  let page = await ctx.newPage();
  await asVisitor(page);
  await page.goto('/');
  const intro = page.getByRole('status', { name: 'Intro' });
  await expect(intro).toBeVisible({ timeout: 60000 });
  await expect.poll(async () => (await show(page)).lights, { timeout: 20000 }).toBeGreaterThan(100);
  // Add in the untouched demo: asked first, and "no" goes on in the demo
  await page.evaluate(() => { (window as any).__luxdmx.view = 'program'; });
  await page.getByRole('tab', { name: 'Fixtures' }).click();
  await page.locator('.fl').getByRole('button', { name: 'Add', exact: true }).click();
  const ask = page.getByRole('dialog', { name: 'This is the demo show' });
  await ask.getByRole('button', { name: 'Start my own show' }).click();
  // (These are my lights, the wizard for a first show; the library is one click from it, R32-8)
  const mineDlg = page.getByRole('dialog', { name: 'These are my lights' });
  await expect(mineDlg).toBeVisible({ timeout: 15000 });
  await mineDlg.getByRole('button', { name: 'One by one from the library instead' }).click();
  const add = page.getByRole('dialog', { name: 'Add fixtures' });
  await expect(add).toBeVisible({ timeout: 15000 });
  expect((await show(page)).lights).toBe(0);
  await add.locator('[data-type="gen-rgb"]').click();
  await add.getByLabel('How many').fill('4'); await add.getByLabel('Name', { exact: true }).fill('PAR');
  await add.getByRole('button', { name: 'Add 4 × PAR' }).click();
  const mine = await show(page);
  expect(mine).toMatchObject({ lights: 4, groups: [['PAR', 4]] });
  await page.waitForTimeout(2500);               // (saved)
  await page.close();
  page = await ctx.newPage();
  await page.goto('/');
  await expect.poll(async () => (await show(page)).lights, { timeout: 30000 }).toBe(4);
  await page.waitForTimeout(2000);
  expect((await show(page)).id).toBe(mine.id);
  await ctx.close();
});

test('a preset gets another colour on the wheel: every cue with it follows, one whose level was updated too', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 3, 0, 'Par');
  await page.evaluate(async () => {
    const a = (window as any).__luxdmx, w = () => new Promise((r) => setTimeout(r, 150));
    a.selectAll(); a.applyPreset(a.show.presets.find((p: any) => p.name === 'Red').id); await w(); a.record(); await w();
    a.selectAll(); a.set({ intensity: 0.5 }); await w(); a.updateCue(a.list.cues[0].id); await w();
  });
  await page.getByRole('tab', { name: 'Presets' }).click();
  await page.getByRole('button', { name: 'Preset Red', exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Change colour…' }).click();
  const dlg = page.getByRole('dialog', { name: 'Change the colour of Red' });
  await expect(dlg).toContainText('Used in 1 cue: it changes with it.');
  const wheel = (await dlg.getByRole('slider', { name: 'Colour wheel' }).boundingBox())!;
  await page.mouse.click(wheel.x + wheel.width * 0.2, wheel.y + wheel.height * 0.6);
  await dlg.getByLabel('Name').fill('Verse'); await dlg.getByRole('button', { name: 'Done' }).click();
  const got = () => page.evaluate(() => { const a = (window as any).__luxdmx, p = a.show.presets.find((x: any) => x.name === 'Verse'), hex = (c: any) => [c.r, c.g, c.b].map((v: number) => Math.round(v * 50)).join(); return { c: hex(p.values.color), ref: a.list.cues[0].values[a.show.fixtures[0].id].color, look: hex(a.look[a.show.fixtures[0].id].color) }; });
  await expect.poll(async () => { const g = await got(); return g.look === g.c; }).toBe(true);
  expect((await got()).ref).toHaveProperty('preset');
  expect((await got()).c).not.toBe('50,0,0');
});

test('with many groups All, None and Invert stay on the stage, to be clicked', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1366, height: 768 });
  await openConnected(page);
  // (the big demo's groups)
  await page.evaluate(async () => { const a = (window as any).__luxdmx, m = await import('/src/ui/startDemo.ts' as string); await m.startDemo(m.DEMO_SONG, undefined, undefined, undefined, 'festival', false); a.view = 'program'; });
  // (what's under the middle of each button, rather than a click: the 3D hall without a graphics card
  // takes seconds a picture)
  const free = () => page.evaluate(() => ['All', 'None', 'Invert'].map((t) => {
    const b = [...document.querySelectorAll('.stage-wrap .toolbar button')].find((x) => x.textContent === t)!, r = b.getBoundingClientRect();
    return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) ? '' : t;
  }).join(''));
  for (const three of [false, true]) {
    await page.evaluate((on) => { const b = [...document.querySelectorAll<HTMLElement>('.stage-wrap .dims button')].find((x) => x.textContent === (on ? '3D' : '2D')); b!.click(); }, three);
    for (const w of [1366, 1440]) {
      await page.setViewportSize({ width: w, height: 768 });
      await expect.poll(free, { timeout: 15000 }).toBe('');
    }
  }
});

test('the command line takes a preset by name, and typing after a mistake replaces it', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 4, 0, 'Par');
  await page.evaluate(() => { (window as any).__luxdmx.view = 'console'; });
  const line = page.getByLabel('Command', { exact: true });
  await line.fill('1 thru 4 purpleish'); await line.press('Enter');
  await page.waitForTimeout(100);
  await page.keyboard.type('1 thru 2 red'); await page.keyboard.press('Enter');
  await expect(page.locator('.cmd')).toContainText('2 lights: Red');
});
