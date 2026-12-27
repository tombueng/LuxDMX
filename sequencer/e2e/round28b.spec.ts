// Round 28, batch B (review 28: a big pixel rig on a weak laptop, and a church's rotating volunteer
// team in a dim booth). Rings and matrices on the 2D plan as one little picture each; the locked
// staff page's way back, its faders, the church template's safer start, asking before many looks
// go at once, and the booth's dim screen. (The app talks to the box over its web socket: Art-Net and
// sACN are the box's side, the same for all of this; the wire is checked on the fake box.)
import type { Page } from '@playwright/test';
import fs from 'node:fs';
import { channels, cues, full, keptValue, lockPage, openConnected, patch, resetFake, selectAll, startTemplate, swatch, test, expect } from './helpers';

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

// ---------------------------------------------------------------- the church: a volunteer's Sunday
// The Church template on a connected box, the Live page on screen
async function church(page: Page) {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Church');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
}
const status = (page: Page) => page.evaluate(() => { const a = (window as any).__luxdmx; return a.status[a.show.cueLists[0].id]?.running ? a.show.cueLists[0].cues[a.status[a.show.cueLists[0].id].at].name : null; });

test("R28-6: the Church starts quiet: Drop and All white on no key (the ' next to Enter does nothing), held to fire, a strobe limit of 2 flashes a second", async ({ page }) => {
  await church(page);
  const s = await page.evaluate(() => (window as any).__luxdmx.show.settings);
  expect([s.quiet, s.strobeMax]).toEqual([true, 0.1]);
  const drop = page.locator('.live .tile', { hasText: 'Drop' }), white = page.locator('.live .tile', { hasText: 'All white' });
  await expect(drop).toBeVisible();
  await expect(drop).not.toHaveAttribute('aria-keyshortcuts', /./);
  await expect(white.first()).not.toHaveAttribute('aria-keyshortcuts', /./);
  // the key that was Drop: nothing on the wire (nothing plays yet, all of universe 0 dark)
  await page.locator('.live .grid').click({ position: { x: 2, y: 2 } });
  await page.keyboard.down("'"); await page.waitForTimeout(700);
  expect((await channels(0, 40)).every((v) => v === 0)).toBe(true);
  await page.keyboard.up("'");
  // a tap on Drop: it wants holding, and says so
  await drop.click();
  await expect(page.locator('.toast', { hasText: 'hold it a moment' })).toBeVisible();
  // the looks keep their number keys
  await page.keyboard.press('1');
  await expect.poll(() => status(page)).toBe('Welcome');
});

test('R28-5 + R28-7: the locked staff page says what was on before, Backspace and As it was put it back; the house fader picked for it still works', async ({ page }) => {
  await church(page);
  await page.locator('.live').getByRole('button', { name: 'Lock page' }).click();
  await page.getByRole('menuitem', { name: /^First, a page with just the looks/ }).click();
  const d = page.getByRole('dialog', { name: 'Which looks go on the page' });
  await expect(d).toBeVisible();
  // the faders that work while locked: the Grand master picked
  await d.getByRole('list', { name: 'Faders that work while locked' }).getByLabel('Grand master').check();
  await d.getByRole('button', { name: /^Make the page with/ }).click();
  await lockPage(page);
  const strip = page.getByRole('region', { name: 'Playback' });
  await expect(strip.getByRole('button', { name: 'As it was' })).toBeDisabled();
  await page.keyboard.press('1');
  await expect.poll(() => status(page)).toBe('Welcome');
  await page.keyboard.press('3');                                        // the wrong one
  await expect.poll(() => status(page)).toBe('Sermon');
  await expect(page.getByTestId('before')).toHaveText('Before Welcome');
  // Backspace: Welcome again, the show not changed (it's locked)
  const show = await page.evaluate(() => JSON.stringify((window as any).__luxdmx.show.cueLists));
  await page.keyboard.press('Backspace');
  await expect.poll(() => status(page)).toBe('Welcome');
  await expect(page.locator('.toast', { hasText: 'Back as it was: Sermon' }).or(page.locator('.toast', { hasText: 'Back as it was' })).first()).toBeVisible();
  // the button does the same
  await page.keyboard.press('4');
  await expect.poll(() => status(page)).toBe('Prayer');
  await strip.getByRole('button', { name: 'As it was' }).click();
  await expect.poll(() => status(page)).toBe('Welcome');
  expect(await page.evaluate(() => JSON.stringify((window as any).__luxdmx.show.cueLists))).toBe(show);
  // Ctrl+Z while locked: says where the way back is, changes nothing
  await page.keyboard.press('Control+z');
  await expect(page.locator('.toast', { hasText: 'Locked: the show stays as it is' })).toBeVisible();
  // the Grand master fader works while locked (every other level stays out of reach)
  const gm = page.getByRole('slider', { name: 'Grand master level' });
  await expect(gm).not.toHaveAttribute('aria-disabled', 'true');
  await gm.focus();
  await page.keyboard.press('PageDown');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.grandMaster)).toBeCloseTo(0.75, 2);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.pages.at(-1).widgets.at(-1).whileLocked)).toBe(true);
});

test('R28-7: a fader set to Works while locked in its settings; without it the fader is greyed while locked', async ({ page }) => {
  await church(page);
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  const gm = page.locator('.live .tile.fader', { hasText: 'Grand master' });
  await gm.click();
  const ed = page.getByRole('complementary', { name: 'Control settings' });
  await expect(ed.getByLabel('Hold to fire')).toHaveCount(0);           // (a fader: nothing to hold)
  await ed.getByLabel('Works while locked').check();
  await page.locator('.live').getByRole('button', { name: 'Done', exact: true }).click();
  await lockPage(page);
  await expect(page.getByRole('slider', { name: 'Grand master level' })).not.toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByRole('slider', { name: /^Service level/ })).toHaveAttribute('aria-disabled', 'true');
});

test('R28-8: Ctrl+A, Delete on the playing Service list asks first; Cancel keeps all 15, Delete takes them, Ctrl+Z brings them back', async ({ page }) => {
  await church(page);
  await page.keyboard.press('1');
  await expect.poll(() => status(page)).toBe('Welcome');
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  await expect(cues(page)).toHaveCount(15);
  await cues(page).first().click();
  await page.locator('.deck .cards').press('Control+a');
  await page.locator('.deck .cards').press('Delete');
  const ask = page.getByRole('dialog', { name: 'Delete all 15 cues of Service?' });
  await expect(ask).toContainText('Service is playing right now');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(cues(page)).toHaveCount(15);
  await page.locator('.deck .cards').press('Delete');
  await page.getByRole('dialog', { name: 'Delete all 15 cues of Service?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(cues(page)).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(cues(page)).toHaveCount(15);
  // two of them: no question, as before
  await cues(page).nth(3).click();
  await cues(page).nth(4).click({ modifiers: ['Shift'] });
  await page.locator('.deck .cards').press('Delete');
  await expect(cues(page)).toHaveCount(13);
});

const AXE = fs.readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
async function contrast(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || (a.effect?.getComputedTiming().iterations ?? 1) === Infinity), undefined, { timeout: 3000 }).catch(() => {});
  await page.evaluate(AXE);   // (through DevTools: the page's CSP allows no inline script tag, R34-2)
  return page.evaluate(async () => (await (window as any).axe.run(document, { resultTypes: ['violations'] })).violations.map((v: any) => `${v.id}: ${v.nodes.slice(0, 3).map((n: any) => n.target.join(' ')).join(' | ')}`));
}

test('R28-11: the moon dims the whole screen for the booth, kept in this browser after a reload, readable (axe) on Live and in Program', async ({ page }) => {
  await church(page);
  const moon = page.locator('.live').getByRole('button', { name: 'Dim the screen' });
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const was = await bg();
  await moon.click();
  await expect(moon).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveClass(/\bdim\b/);
  expect(await bg()).not.toBe(was);
  expect(await page.locator('.live .tile .pic img').first().evaluate((el) => getComputedStyle(el).filter)).toContain('brightness');
  expect(await keptValue(page, 'luxdmx.seq.dim')).toBe(true);
  expect(await contrast(page), 'live, dimmed').toEqual([]);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/\bdim\b/);
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  expect(await contrast(page), 'program, dimmed').toEqual([]);
  // locked too: the moon is there, and switches it back
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await lockPage(page);
  await page.locator('.live').getByRole('button', { name: 'Dim the screen' }).click();
  await expect(page.locator('html')).not.toHaveClass(/\bdim\b/);
  expect(await keptValue(page, 'luxdmx.seq.dim')).toBe(false);
});
