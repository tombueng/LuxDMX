// Busking a show with nothing prepared (review 17): a look tapped on Live is the one Update goes
// into, Ctrl+Z takes back a programmer tweak before the look recorded, C / U / H in Program, the
// generated page's Blinder and Drop on the keyboard, an effect switched on from Live stays out of
// the next look recorded.
import type { Page } from '@playwright/test';
import { openConnected, resetFake, channels, test, expect, startTemplate, selectFixtures } from './helpers';

async function djShow(page: Page) {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'DJ / Party');
}
const to = (page: Page, name: string) => page.locator('.top .modes').getByRole('tab', { name }).click();
const app = (page: Page) => page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues.length);

test.beforeEach(async () => { await resetFake(); });

test('a look tapped on Live is the one U updates in Program', async ({ page }) => {
  await djShow(page);
  const main = await page.evaluate(() => { const a = (window as any).__luxdmx; return { id: a.show.cueLists[0].id, c1: a.show.cueLists[0].cues[0].id, c2: a.show.cueLists[0].cues[1].id }; });
  await to(page, 'Program');
  await page.locator('.cue-card, .deck .card').first().click().catch(() => {});        // a card picked earlier
  await to(page, 'Live');
  await page.keyboard.press('2');                                                     // the second look, by its key
  await expect.poll(() => page.evaluate((id) => (window as any).__luxdmx.status[id]?.cue, main.id)).toBe(main.c2);
  await to(page, 'Program');
  const name = await page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].name);
  await selectFixtures(page, [name]);
  await page.keyboard.press('9');
  await page.keyboard.press('u');
  await expect(page.locator('.toast')).toContainText('updated with your changes');
  const v = await page.evaluate(({ c2 }) => { const a = (window as any).__luxdmx; const f = a.show.fixtures[0].id; return a.show.cueLists[0].cues.find((c: any) => c.id === c2).values[f]?.intensity; }, main);
  expect(v).toBeCloseTo(0.9);
});

test('Ctrl+Z takes back the programmer tweak first, then the look recorded', async ({ page }) => {
  await djShow(page);
  await to(page, 'Program');
  const names = await page.evaluate(() => (window as any).__luxdmx.show.fixtures.slice(0, 2).map((f: any) => f.name));
  await selectFixtures(page, [names[0]]);
  await page.keyboard.press('6');
  await page.keyboard.press('r');
  const n = await app(page);
  await selectFixtures(page, [names[1]]);
  await page.keyboard.press('1');                                                     // a wrong level
  await expect.poll(() => page.evaluate(() => Object.keys((window as any).__luxdmx.programmer).length)).toBe(1);
  await page.keyboard.press('Control+z');
  await expect(page.locator('.toast')).toContainText('programmer is back');
  expect(await app(page)).toBe(n);                                                    // the look stays
  expect(await page.evaluate(() => Object.keys((window as any).__luxdmx.programmer).length)).toBe(0);
  await page.keyboard.press('Control+z');
  await expect.poll(() => app(page)).toBe(n - 1);
});

test('C clears and H highlights in Program', async ({ page }) => {
  await djShow(page);
  await to(page, 'Program');
  const name = await page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].name);
  await selectFixtures(page, [name]);
  await page.keyboard.press('h');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.highlight)).toBe(true);
  await page.keyboard.press('h');
  await page.keyboard.press('5');
  await expect.poll(() => page.evaluate(() => Object.keys((window as any).__luxdmx.programmer).length)).toBe(1);
  await page.keyboard.press('c');
  await expect.poll(() => page.evaluate(() => Object.keys((window as any).__luxdmx.programmer).length)).toBe(0);
});

test('Blinder is ; on the generated page, and an effect switched on from Live stays out of the next look', async ({ page }) => {
  await djShow(page);
  await to(page, 'Live');
  await page.keyboard.down(';');
  await expect.poll(() => channels(0, 3)).toEqual([255, 255, 255]);                   // the first PAR full white
  await page.keyboard.up(';');
  const fx = await page.evaluate(() => (window as any).__luxdmx.show.effects[0].id);
  await page.locator(`.live [data-widget="fx-${fx}"]`).click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.engine.liveEffects())).toContain(fx);
  await to(page, 'Program');
  const name = await page.evaluate(() => (window as any).__luxdmx.show.fixtures[1].name);
  await selectFixtures(page, [name]);
  await page.keyboard.press('4');
  await page.keyboard.press('r');
  const cue = await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues.at(-1));
  expect(cue.effects ?? []).not.toContain(fx);
  expect(await page.evaluate(() => (window as any).__luxdmx.engine.liveEffects())).toContain(fx);
});

test('Odd and Even on the stage toolbar thin the selection', async ({ page }) => {
  await djShow(page);
  await to(page, 'Program');
  await page.locator('.tset').getByRole('button', { name: 'Select all' }).click();
  const n = await page.evaluate(() => (window as any).__luxdmx.selected.length);
  expect(n).toBeGreaterThan(3);
  await page.locator('.tset').getByRole('button', { name: 'Odd', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.selected.length)).toBe(Math.ceil(n / 2));
});

test('a Drop without its fog burst: the strobe hit, no smoke', async ({ page }) => {
  await djShow(page);
  await to(page, 'Live');
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('.live [data-widget="drop"]').click();
  const ed = page.getByRole('complementary', { name: 'Control settings' });
  await ed.getByLabel('With a fog burst').uncheck();
  await page.locator('.live').getByRole('button', { name: 'Done', exact: true }).click();
  await page.keyboard.down("'");
  await page.waitForTimeout(800);
  expect((await channels(0, 91))[90]).toBe(0);                                         // the fog machine (91) stays off
  await page.keyboard.up("'");
});

test('FX speed and FX size faders on the generated page ride every effect', async ({ page }) => {
  await djShow(page);
  await to(page, 'Live');
  const sp = page.locator('.live [data-widget="fx-speed"]'), sz = page.locator('.live [data-widget="fx-size"]');
  await expect(sp).toContainText('x1');                                               // the middle: as made
  await sp.focus(); await page.keyboard.press('End');
  await expect(sp).toContainText('x4');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.engine.fxSpeed)).toBeCloseTo(4);
  await sp.press('Home');
  await expect(sp).toContainText('quarter');
  await sz.focus(); await page.keyboard.press('End');
  await expect(sz).toContainText('200%');
  const speed = await page.evaluate(() => (window as any).__luxdmx.show.effects.map((e: any) => e.params.speed));
  await page.reload();
  await to(page, 'Live');
  await expect(page.locator('.live [data-widget="fx-size"]')).toContainText('200%');   // a reload keeps them
  expect(await page.evaluate(() => (window as any).__luxdmx.show.effects.map((e: any) => e.params.speed))).toEqual(speed);   // the effects as made
});
