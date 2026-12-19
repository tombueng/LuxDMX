// Light this song for me: the show's looks on the song's parts, another way of it, what a hand placed kept or asked about.
import type { Page } from '@playwright/test';
import { test, expect, openConnected, patch, channels } from './helpers';

const items = (page: Page) => page.evaluate(() => { const a = (window as any).__luxdmx; return a.show.timeline.items.map((i: any) => [Math.round(i.at * 10) / 10, i.lane.split(':')[0], i.do.do, i.do.cue && a.show.cueLists.flatMap((l: any) => l.cues).find((c: any) => c.id === i.do.cue)?.name]); });

test('four PARs and the demo beat: looks are made and placed, they play; another way; a fog burst stays, a cue placed by hand is asked about', async ({ page }) => {
  test.setTimeout(150_000);
  await openConnected(page);
  await patch(page, 'gen-rgb', 4, 0, 'Par');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.view = 'timeline'; });
  await page.getByRole('button', { name: 'Demo songs…' }).click();
  await page.getByRole('dialog', { name: 'Demo songs' }).getByRole('button', { name: 'Use Demo beat' }).click();
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.timeline.items.push({ id: 'mine', at: 5, lane: 'special', do: { do: 'burst', attr: 'fog', seconds: 2 } }); });
  await page.getByRole('button', { name: 'Light this song for me' }).click();
  await expect(page.locator('.toast').filter({ hasText: /Made 10 looks, and .* on the song's \d+ parts/ })).toBeVisible({ timeout: 15000 });
  const first = await items(page);
  expect(first.filter((i: any) => i[2] === 'goto').length).toBeGreaterThan(5);
  expect(first).toContainEqual([5, 'special', 'burst', undefined]);
  expect(first.at(-1)[2]).toBe('release');
  // it plays: the look of the part is on the lights
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(() => page.evaluate(() => { const a = (window as any).__luxdmx; return a.show.fixtures.filter((f: any) => (a.look[f.id]?.intensity ?? 0) > 0.1).length; }), { timeout: 10000 }).toBe(4);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Light it another way' }).click();
  await expect.poll(async () => JSON.stringify(await items(page)) !== JSON.stringify(first)).toBe(true);
  // one placed by hand: asked, "no" leaves it all as it is
  await page.evaluate(() => { const a = (window as any).__luxdmx, l = a.show.cueLists[0]; a.show.timeline.items.push({ id: 'hand', at: 9, lane: `list:${l.id}`, do: { do: 'goto', list: l.id, cue: l.cues[0].id } }); });
  await page.getByRole('button', { name: 'Light it another way' }).click();
  const ask = page.getByRole('dialog', { name: 'Light this song for me' });
  await expect(ask).toContainText('1 cue or effect is placed on this song already');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  expect((await items(page)).some((i: any) => i[0] === 9)).toBe(true);
  await page.getByRole('button', { name: 'Light it another way' }).click();
  await ask.getByRole('button', { name: 'Start afresh' }).click();
  await expect.poll(async () => (await items(page)).some((i: any) => i[0] === 9)).toBe(false);
  // one of its own dragged elsewhere or removed: that's asked about too
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.timeline.items.splice(2, 1); });
  await page.getByRole('button', { name: 'Light it another way' }).click();
  await expect(ask).toContainText('1 of the ones it placed was moved, stretched or removed by hand');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  // a chorus comes on at once; its menu changes that, and leads to its look in Program
  const hard = await page.evaluate(() => { const a = (window as any).__luxdmx; const i = a.show.timeline.items.find((x: any) => x.do.fade === 0); return { id: i.id, at: i.at, cue: i.do.cue }; });
  const block = page.locator('.tlv .it').nth(await page.evaluate((id) => { const a = (window as any).__luxdmx; return a.show.timeline.items.filter((x: any) => x.lane.startsWith('list:')).findIndex((x: any) => x.id === id); }, hard.id));
  await block.click({ button: 'right', position: { x: 5, y: 8 } });
  await expect(page.getByRole('menu')).toContainText('at once');
  await page.getByRole('menuitem', { name: 'Change this look' }).click();
  await expect(page.getByRole('tab', { name: 'Program', exact: true })).toHaveAttribute('aria-selected', 'true');
  expect(await page.evaluate(() => { const a = (window as any).__luxdmx; return a.cueSel; })).toEqual([hard.cue]);
  // changed there and Update: the song's effect isn't in the look, and Undo is on the stage
  const red = () => page.evaluate(() => { const a = (window as any).__luxdmx; return a.look[a.show.fixtures[0].id]?.color?.b; });
  const was = await red();
  await page.evaluate(async () => { const a = (window as any).__luxdmx; a.selectAll(); a.set({ color: { r: 0.1, g: 0.2, b: 0.33 } }); await new Promise((r) => setTimeout(r, 300)); a.updateCue(a.cueSel[0]); });
  await expect.poll(red).toBeCloseTo(0.33, 2);
  await page.evaluate(() => (window as any).__luxdmx.undo());
  await expect.poll(red).toBeCloseTo(was, 2);
});

// A few lights and a friend on the sofa: Show it off puts looks on the demo beat, shows the 3D stage
// and plays; the lights change on the wire with it; one undo takes the looks away again.
test('Show it off: a show on whatever is patched, playing at once on the demo beat', async ({ page }) => {
  test.setTimeout(90_000);
  await openConnected(page);
  await patch(page, 'gen-rgb', 3, 0, 'P');
  // (it sits in the row with 2D / 3D, one line of words, as tall as they are)
  const so = (await page.locator('.stage-wrap').getByRole('button', { name: 'Show it off' }).boundingBox())!;
  const d2 = (await page.locator('.stage-wrap').getByRole('button', { name: '2D', exact: true }).boundingBox())!;
  expect(Math.abs(so.y + so.height / 2 - (d2.y + d2.height / 2))).toBeLessThan(3);
  expect(so.height).toBeLessThanOrEqual(d2.height + 4);
  await page.locator('.stage-wrap').getByRole('button', { name: 'Show it off' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.timeline.playing), { timeout: 20_000 }).toBe(true);
  const st = await page.evaluate(() => { const a = (window as any).__luxdmx, w = window as any; return { demo: !!a.show.timeline.demo, items: a.show.timeline.items.length, d3: w.__ui.stage3d, room: a.show.settings.stage3d?.room }; });
  expect(st.room).toBe('pub');
  expect(st.demo).toBe(true); expect(st.items).toBeGreaterThan(3); expect(st.d3).toBe(true);
  await expect.poll(async () => (await channels(0, 9)).some((v) => v > 0), { timeout: 15_000 }).toBe(true);
  await expect(page.locator('.stage-wrap').getByRole('button', { name: 'Show it off' })).toHaveCount(0);
});

// A look pressed by hand while the song plays: it says the song's next look takes it back, and
// Pause the song keeps it (the show stays the same at every moment of the song)
test('a look pressed while the song plays says when the song takes over; Pause the song keeps it', async ({ page }) => {
  test.setTimeout(90_000);
  await openConnected(page);
  await patch(page, 'gen-rgb', 3, 0, 'P');
  await page.locator('.stage-wrap').getByRole('button', { name: 'Show it off' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.timeline.playing), { timeout: 20_000 }).toBe(true);
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  // a look of the song's list, one it isn't on now
  const name = await page.evaluate(() => { const a = (window as any).__luxdmx, id = a.show.timeline.items[0].lane.slice(5), l = a.show.cueLists.find((x: any) => x.id === id); return l.cues[l.cues.length - 1].name; });
  const tile = page.locator('.live .tile').filter({ hasText: name }).first();
  await expect(tile).toBeVisible();
  await tile.click();
  const t = page.locator('.toast').filter({ hasText: 'takes over' });
  await expect(t).toBeVisible();
  await t.getByRole('button', { name: 'Pause the song' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.timeline.playing)).toBe(false);
});
