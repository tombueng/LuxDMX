// Live by hand: colours and positions of a group over whatever look plays, until tapped again; the
// page of them made from the show; on a phone the looks come up on the first screen.
import type { Page } from '@playwright/test';
import { channels, expect, openConnected, patch, resetFake, test } from './helpers';

test.beforeEach(async () => { await resetFake(); });
const rig = async (page: Page) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 2, 0, 'Par');                        // 1..3, 4..6
  await patch(page, 'gen-mover16', 1, 0, 'Head');                   // 7..
  await page.evaluate(async () => {
    const a = (window as any).__luxdmx, f = a.show.fixtures, w = () => new Promise((r) => setTimeout(r, 120));
    a.selected = [f[0].id, f[1].id]; a.groupFromSelection('Pars'); a.selected = [f[2].id]; a.groupFromSelection('Heads');
    const red = a.show.presets.find((p: any) => p.name === 'Red').id;
    a.selectAll(); a.applyPreset(red); a.set({ intensity: 1 }); await w(); a.record(undefined, { name: 'Verse', fade: 0 }); await w();
    a.selectAll(); a.set({ intensity: 0.5 }); await w(); a.record(undefined, { name: 'Chorus', fade: 0 }); await w();
    a.selectNone();
  });
  await page.getByRole('tab', { name: 'Live' }).click();
};
const par = async () => (await channels(0, 6)).slice(0, 3).join();

test('a page of colours and positions by group: tapped over the look, kept through the next one, tapped again it lets go', async ({ page }) => {
  await rig(page);
  const live = page.locator('.live');
  await live.getByRole('button', { name: /^Verse/ }).first().click();
  await expect.poll(par).toBe('255,0,0');
  await live.getByRole('button', { name: 'New page' }).click();
  await page.getByRole('menuitem', { name: 'Colours and positions by group' }).click();
  await expect(live.getByRole('tab', { name: 'By hand' })).toHaveAttribute('aria-selected', 'true');
  const ids = await page.evaluate(() => { const a = (window as any).__luxdmx, p = a.show.pages.at(-1), g = (n: string) => a.show.groups.find((x: any) => x.name === n).id, pre = (n: string) => a.show.presets.find((x: any) => x.name === n).id, w = (n: string, gr: string) => p.widgets.find((x: any) => x.type === 'preset' && x.preset === pre(n) && x.group === g(gr))?.id; return { blue: w('Blue', 'Pars'), green: w('Green', 'Pars'), pos: p.widgets.filter((x: any) => x.type === 'preset' && x.group === g('Pars') && a.show.presets.find((y: any) => y.id === x.preset).kind === 'position').length, headPos: p.widgets.filter((x: any) => x.type === 'preset' && a.show.presets.find((y: any) => y.id === x.preset).kind === 'position').length }; });
  expect(ids.pos).toBe(0);                                          // (PARs don't point anywhere)
  expect(ids.headPos).toBeGreaterThan(0);
  const tile = (id: string) => live.locator(`[data-widget="${id}"]`);
  await tile(ids.blue).click();
  await expect.poll(par).toBe('0,0,255');
  await expect(live.locator('.held')).toContainText('2 lights keep what you tapped here');
  // the next look changes the level, the colour stays; the head follows the look
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.jump(a.list.id, 1); });
  await expect.poll(async () => (await channels(0, 6)).slice(0, 3).map((v) => Math.round(v / 10)).join()).toBe('0,0,13');
  // another colour takes its place; tapped again, the look has its colour back
  await tile(ids.green).click();
  await expect.poll(async () => (await channels(0, 3))[1]).toBeGreaterThan(100);
  expect((await channels(0, 3))[2]).toBe(0);
  await tile(ids.green).click();
  await expect.poll(async () => { const c = await channels(0, 3); return c[0] > 100 && c[1] === 0 && c[2] === 0; }).toBe(true);
  await expect(live.locator('.held')).toHaveCount(0);
  // a preset deleted: its buttons go with it
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.removePresets([a.show.presets.find((p: any) => p.name === 'Blue').id]); });
  await expect(tile(ids.blue)).toHaveCount(0);
});

test('one by hand: Add, its preset and its lights', async ({ page }) => {
  await rig(page);
  const live = page.locator('.live');
  await live.getByRole('button', { name: 'Edit', exact: true }).click();
  await live.getByRole('button', { name: 'Add', exact: true }).first().click();
  await page.getByRole('menuitem', { name: 'Colour or position of a group' }).click();
  const ed = page.getByRole('complementary', { name: 'Control settings' });
  await ed.getByLabel('Preset').selectOption({ label: 'Blue' });
  await ed.getByLabel('On which lights').selectOption({ label: 'every light that can' });
  const w = await page.evaluate(() => { const a = (window as any).__luxdmx; return a.show.pages[0].widgets.find((x: any) => x.type === 'preset'); });
  expect(w.group).toBeUndefined();
});

test("on a phone the song's buttons share a row and the first looks are on the first screen", async ({ page }) => {
  await rig(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'More for this page' }).click();
  await page.getByRole('menuitem', { name: 'Hide the stage' }).click();      // (off by itself on a phone; this window was wide)
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.timeline = { bpm: 120, duration: 60, items: [{ id: 'i1', at: 1, do: { do: 'goto', list: a.list.id, cue: a.list.cues[0].id } }] }; a.checkpoint(); });
  const song = page.locator('.live .cell.song');
  // (Play, Next song, Next part, Hold part since R40-7)
  await expect(song).toHaveCount(4);
  const ys = await song.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().y)));
  expect(new Set(ys).size).toBe(1);
  const look = (await page.locator('.live').getByRole('button', { name: /^Verse/ }).first().boundingBox())!;
  expect(look.y + look.height).toBeLessThan(844);
});

// R45-4, R45-11: the By hand page's first row on the keyboard (colours on Q to O, positions on A to L),
// reached from the main page too; no "Nothing to play yet" over its buttons
test('By hand on the keyboard: the first group\'s colours on the Q row, from the main page too', async ({ page }) => {
  await rig(page);
  const live = page.locator('.live');
  await live.getByRole('button', { name: /^Verse/ }).first().click();
  await expect.poll(par).toBe('255,0,0');
  await live.getByRole('button', { name: 'New page' }).click();
  await page.getByRole('menuitem', { name: 'Colours and positions by group' }).click();
  await expect(live.locator('.empty', { hasText: 'Nothing to play yet' })).toHaveCount(0);
  const keys = await page.evaluate(() => { const a = (window as any).__luxdmx, p = a.show.pages.at(-1), pre = (id: string) => a.show.presets.find((x: any) => x.id === id); return p.widgets.filter((w: any) => w.type === 'preset' && w.key).map((w: any) => [pre(w.preset).name, pre(w.preset).kind, w.key]); });
  const colours = keys.filter((k: string[]) => k[1] === 'color');
  expect(colours.map((k: string[]) => k[2]).join('')).toBe('qwertyuio'.slice(0, colours.length));
  expect(keys.filter((k: string[]) => k[1] === 'position').every((k: string[]) => 'asdfgl'.includes(k[2]))).toBe(true);
  const blue = colours.find((k: string[]) => k[0] === 'Blue')!;
  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press(blue[2]);
  await expect.poll(par).toBe('0,0,255');
  await page.keyboard.press(blue[2]);
  await expect.poll(par).toBe('255,0,0');
  // from the first page, which has none of these letters
  await live.getByRole('tab').first().click();
  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press(blue[2]);
  await expect.poll(par).toBe('0,0,255');
});
