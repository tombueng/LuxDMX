// These are my lights: how many of what, and there's a show to play. From the empty stage, with an
// address of its own and a model from the library; the looks light the stage on Live.
import type { Page } from '@playwright/test';
import { test, expect, openConnected } from './helpers';

const show = (page: Page) => page.evaluate(() => { const a = (window as any).__luxdmx; return {
  lights: a.show.fixtures.map((f: any) => [f.name, f.universe, f.address]), groups: a.show.groups.map((g: any) => g.name),
  looks: a.show.cueLists[0]?.cues.length ?? 0, room: a.show.settings.stage3d?.size?.w, name: a.show.meta.name, view: a.view }; });

test('four PARs, two heads and fog: a show with addresses, groups and looks; a look lights them on Live, and the box gets it', async ({ page }) => {
  test.setTimeout(150_000);
  await openConnected(page);
  await page.locator('.stage-wrap').getByRole('button', { name: 'Tell it what I have' }).click();
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await expect(d.getByLabel('How many LED PARs')).toHaveValue('4');
  await d.getByRole('button', { name: 'One more: Moving heads' }).click(); await d.getByRole('button', { name: 'One more: Moving heads' }).click();
  await d.getByRole('button', { name: 'One more: Fog or haze' }).click();
  // the heads sit on the PARs' channels: said, and nothing is made
  await d.getByLabel('First address of the Moving heads').fill('10'); await d.getByLabel('First address of the Moving heads').blur();
  await expect(d.getByRole('alert')).toContainText('share channel');
  await expect(d.getByRole('button', { name: 'Make my show' })).toBeDisabled();
  await d.getByLabel('First address of the Moving heads').fill('101'); await d.getByLabel('First address of the Moving heads').blur();
  await expect(d.getByRole('alert')).toHaveCount(0);
  await d.getByRole('radio', { name: /Small/ }).click();
  await d.getByLabel('Name of the show').fill('Friday');
  await d.getByRole('button', { name: 'Make my show' }).click();
  const done = page.getByRole('dialog', { name: 'Your show is ready' });
  await expect(done).toBeVisible();
  await expect(done.getByRole('row', { name: /Head 2/ })).toContainText('109');
  expect(await show(page)).toMatchObject({ lights: [['PAR 1', 0, 1], ['PAR 2', 0, 8], ['PAR 3', 0, 15], ['PAR 4', 0, 22], ['Head 1', 0, 101], ['Head 2', 0, 109], ['Fog', 0, 117]], groups: ['PAR', 'Head'], looks: 8, room: 4, name: 'Friday' });
  await done.getByRole('button', { name: 'Try the looks' }).click();
  expect((await show(page)).view).toBe('live');
  await page.getByRole('button', { name: /Warm wash/ }).first().click();
  const lit = () => page.evaluate(() => { const a = (window as any).__luxdmx; return a.show.fixtures.filter((f: any) => (a.look[f.id]?.intensity ?? 0) > 0.5).map((f: any) => f.name); });
  await expect.poll(lit, { timeout: 10000 }).toEqual(['PAR 1', 'PAR 2', 'PAR 3', 'PAR 4', 'Head 1', 'Head 2']);
});

test('a head by its maker and model: its own channels; then Set up the heads', async ({ page }) => {
  test.setTimeout(150_000);
  await openConnected(page);
  await page.locator('.stage-wrap').getByRole('button', { name: 'Tell it what I have' }).click();
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  // (the library's one light, from here: nothing from the internet)
  const entry = await page.evaluate(async () => (await (await fetch('/ofl/index.json')).json()).fixtures.find((f: any) => f.c.includes('Moving Head') && f.modes.length > 1));
  await page.route(/githubusercontent|jsdelivr/, (r) => r.fulfill({ json: { name: entry.n, categories: ['Moving Head'], availableChannels: {
    Pan: { capability: { type: 'Pan', angleStart: '0deg', angleEnd: '540deg' } }, Tilt: { capability: { type: 'Tilt', angleStart: '0deg', angleEnd: '270deg' } }, Dimmer: { capability: { type: 'Intensity' } },
    Red: { capability: { type: 'ColorIntensity', color: 'Red' } }, Green: { capability: { type: 'ColorIntensity', color: 'Green' } }, Blue: { capability: { type: 'ColorIntensity', color: 'Blue' } } },
    modes: [{ name: '6-channel', channels: ['Pan', 'Tilt', 'Dimmer', 'Red', 'Green', 'Blue'] }] } }));
  await d.getByLabel('How many Moving heads').fill('2'); await d.getByLabel('How many Moving heads').blur();
  await d.getByRole('group', { name: 'Moving heads' }).getByRole('button', { name: 'Find my model' }).click();
  await d.getByLabel('Find the model of the Moving heads').fill(`${entry.m} ${entry.n}`);
  await d.locator('.hit').first().click();
  await expect(d.getByRole('group', { name: 'Moving heads' })).toContainText('6 channels', { timeout: 15000 });
  await d.getByRole('button', { name: 'Make my show' }).click();
  const done = page.getByRole('dialog', { name: 'Your show is ready' });
  await expect(done.getByRole('row', { name: /Head 2/ })).toContainText('35');
  await done.getByRole('button', { name: 'Set up the heads' }).click();
  await expect(page.getByRole('dialog', { name: /Set up/ })).toBeVisible();
});

test('on a phone all of it fits across', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto('/');
  await page.evaluate(async () => { const { ui } = await import('/src/ui/ui.svelte.ts' as string); ui.modal = 'myLights'; });
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await d.getByRole('button', { name: 'One more: Moving heads' }).click();
  const wide = await d.evaluate((el) => [...el.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > innerWidth + 1).length);
  expect(wide).toBe(0);
});
