// From the first visit to a show of one's own, and back to it the next day; a preset's colour
// changed everywhere; the stage's buttons with many groups.
import type { Page } from '@playwright/test';
import { test, expect, openConnected, patch } from './helpers';

const asVisitor = (page: Page) => page.addInitScript(() => { if (!sessionStorage.getItem('intro.e2e')) { sessionStorage.setItem('intro.e2e', '1'); localStorage.removeItem('luxdmx.seq.startwith'); } });
const show = (page: Page) => page.evaluate(() => { const a = (window as any).__luxdmx; return { id: a.showId as string, lights: a.show.fixtures.length as number, groups: a.show.groups.map((g: any) => [g.name, g.fixtures.length]) }; });

// (with R32-8, which had its own visit to the demo in round32b: the way to a show of one's own
// stays in the top bar after the intro until it's picked, R37-10)
test("the intro's button starts a show of one's own and stays in the top bar until it's picked; in the demo Add asks first; an empty show's Add opens These are my lights, the library one click on; the next visit opens the own show", async ({ browser }) => {
  test.setTimeout(240_000);
  const ctx = await browser.newContext();
  await ctx.route(/jamendo\.com/, (r) => r.abort());
  let page = await ctx.newPage();
  await asVisitor(page);
  await page.goto('/');
  const intro = page.getByRole('status', { name: 'Intro' });
  await expect(intro).toBeVisible({ timeout: 60000 });
  await expect.poll(async () => (await show(page)).lights, { timeout: 20000 }).toBeGreaterThan(100);
  // (during the intro its own button; one, not two)
  await expect(page.getByRole('button', { name: /Start my own show|My show/ })).toHaveCount(1);
  await intro.getByRole('button', { name: 'End the intro' }).click();
  await expect(intro).toBeHidden();
  const chip = page.locator('.top').getByRole('button', { name: /Start my own show|My show/ });
  await expect(chip).toBeVisible();
  // (still there a while later: nothing takes it away but a choice)
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  await expect(chip).toBeVisible();
  // Add in the untouched demo: asked first, and "no" goes on in the demo (the library, the demo stays)
  await page.getByRole('tab', { name: 'Fixtures' }).click();
  await page.locator('.fl').getByRole('button', { name: 'Add', exact: true }).click();
  const ask = page.getByRole('dialog', { name: 'This is the demo show' });
  await expect(ask.getByRole('button', { name: 'Start my own show' })).toBeVisible();
  await page.keyboard.press('Escape');
  const add = page.getByRole('dialog', { name: 'Add fixtures' });
  await expect(add).toBeVisible({ timeout: 15000 });
  await page.keyboard.press('Escape');
  await expect(add).toBeHidden();
  expect((await show(page)).lights).toBeGreaterThan(100);
  await expect(chip).toBeVisible();
  // the chip: These are my lights, the wizard for a first show, on an empty stage; the chip has done its job
  // (the ask's Start my own show is the same myOwnShow as the chip and the intro's button)
  await chip.click();
  const mine = page.getByRole('dialog', { name: 'These are my lights' });
  await expect(mine).toBeVisible({ timeout: 15000 });
  expect((await show(page)).lights).toBe(0);
  await expect(chip).toHaveCount(0);
  // the words have their meaning on them (R32-11): a count of PARs shows Channels and From address
  await mine.getByRole('button', { name: /^One more: .*PAR/ }).first().click();
  await expect(mine.locator('.term[title^="Channel:"]').first()).toBeVisible();
  await expect(mine.locator('.term[title^="Address:"]').first()).toBeVisible();
  // closed, the empty show's Add opens it again; the library is one click from there (R32-8)
  await page.keyboard.press('Escape');
  await expect(mine).toBeHidden();
  await page.getByRole('tab', { name: 'Fixtures' }).click();
  await page.locator('.fl').getByRole('button', { name: 'Add', exact: true }).first().click();
  await expect(mine).toBeVisible();
  await mine.getByRole('button', { name: 'One by one from the library instead' }).click();
  await expect(add).toBeVisible({ timeout: 15000 });
  expect((await show(page)).lights).toBe(0);
  await add.locator('[data-type="gen-rgb"]').click();
  await add.getByLabel('How many').fill('4'); await add.getByLabel('Name', { exact: true }).fill('PAR');
  await add.getByRole('button', { name: 'Add 4 × PAR' }).click();
  const own = await show(page);
  expect(own).toMatchObject({ lights: 4, groups: [['PAR', 4]] });
  // (saved: the next visit finds it)
  await expect.poll(() => page.evaluate(async () => { const a = (window as any).__luxdmx; await a.refreshShows(); return a.saved && !a.savePending && a.shows.find((m: any) => m.id === a.showId)?.fixtures; }), { timeout: 15000 }).toBe(4);
  await page.close();
  page = await ctx.newPage();
  await page.goto('/');
  await expect.poll(async () => (await show(page)).lights, { timeout: 30000 }).toBe(4);
  await expect.poll(async () => (await show(page)).id, { timeout: 5000 }).toBe(own.id);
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
