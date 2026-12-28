// Round 23 (review 22, a theatre show): U during a fade keeps the cue's own levels, cue numbers stay
// through a delete and a move on the deck, a reload mid-fade carries the fade on, a jump onto a
// follow cue in a play holds, haze recorded into a play says it stops at the next GO (and Keep it
// running moves it to a Haze list), and U is one quick save.
import type { Page } from '@playwright/test';
import { openConnected, resetFake, channels, history, patch, selectAll, swatch, record, cues, go, test, expect, boxReady } from './helpers';

test.beforeEach(async () => { await resetFake(); });

// (a look at the app: `f` runs in the page with it)
const app = (page: Page, f: (a: any) => unknown) => page.evaluate(`(${f.toString()})(window.__luxdmx)`);
// a play on the deck: cues given as [name, { light index: values }, fade, advance?]
async function play(page: Page, cueDefs: [string, Record<number, any>, number, any?][]) {
  await page.evaluate((defs) => {
    const a = (window as any).__luxdmx, ids = a.show.fixtures.map((f: any) => f.id);
    const l = a.newList('Act 1'); l.play = true;
    for (const [name, vals, fade, adv] of defs) l.cues.push({ id: `q-${name}`, name, values: Object.fromEntries(Object.entries(vals).map(([k, v]) => [ids[+k], v])), fade, advance: adv ?? { mode: 'manual' } });
    a.currentList = l.id; a.checkpoint();
  }, cueDefs);
  await expect(cues(page)).toHaveCount(cueDefs.length);
}

test('U in the middle of a 10 s fade: the cue keeps its full level, takes the new colour, and the next run reaches full', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 1, 0, 'P');
  await play(page, [['Dark', { 0: { intensity: 0 } }, 0], ['Sunrise', { 0: { intensity: 1, color: { r: 0, g: 0, b: 1 } } }, 10]]);
  await cues(page).nth(0).dblclick();
  await go(page);
  await page.waitForTimeout(3000);
  const mid = (await channels(0, 3))[2];
  expect(mid).toBeGreaterThan(30); expect(mid).toBeLessThan(200);
  await selectAll(page); await swatch(page, 'Red');
  await page.keyboard.press('u');
  await expect(page.getByRole('status').filter({ hasText: '"Sunrise" updated with your changes' }).first()).toBeVisible();
  expect(await app(page, (a) => a.list.cues[1].values[a.show.fixtures[0].id].intensity)).toBe(1);
  await expect.poll(() => channels(0, 3), { timeout: 12_000 }).toEqual([255, 0, 0]);
  // the next run of it fades to full red, not to the 30 % it was at
  await cues(page).nth(0).dblclick();
  await expect.poll(() => channels(0, 3)).toEqual([0, 0, 0]);
  await go(page);
  await expect.poll(() => channels(0, 3), { timeout: 14_000 }).toEqual([255, 0, 0]);
});

test('delete and move a cue on the deck: the cards keep their numbers (only Renumber renumbers)', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await play(page, Array.from({ length: 8 }, (_, i) => [`Q${i + 1}`, { [i % 2]: { intensity: (i + 1) / 10 } }, 0] as [string, Record<number, any>, number]));
  const nums = () => page.locator('.deck .card .num').allTextContents();
  await expect.poll(nums).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
  await cues(page).nth(2).click();
  await page.keyboard.press('Delete');
  await expect(cues(page)).toHaveCount(7);
  await expect.poll(nums).toEqual(['1', '2', '4', '5', '6', '7', '8']);
  // Alt+Right moves the picked card one later, with its number
  await cues(page).nth(2).click();
  await page.keyboard.press('Alt+ArrowRight');
  await expect.poll(nums).toEqual(['1', '2', '5', '4', '6', '7', '8']);
  // the GO bar says the cue by its number too
  await cues(page).nth(3).dblclick();
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.strip .now')).toContainText('4. Q4');
});

test('a reload 3 s into a 10 s fade: the fade carries on from where it was, no snap to the end', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  await play(page, [['Before', { 0: { intensity: 0.1 } }, 0], ['Slow sunrise', { 0: { intensity: 1 } }, 10]]);
  await cues(page).nth(0).dblclick();
  await expect.poll(async () => (await channels(0, 1))[0]).toBe(26);
  await go(page);
  const t0 = Date.now();
  await page.waitForTimeout(3000);
  await page.reload();
  await expect(boxReady(page)).toBeVisible({ timeout: 8000 });
  await expect(page.getByRole('status')).toContainText('Picked up where it was');
  // the wire after the reload: still rising, small steps, full only at the end of the 10 s
  await expect.poll(async () => (await channels(0, 1))[0], { timeout: 12_000 }).toBe(255);
  const h = (await history(0, 1)).filter(([t]) => t >= t0 - 200);
  const reachedFull = h.find(([, v]) => v === 255)![0];
  expect(reachedFull - t0).toBeGreaterThan(9000);                  // not snapped at the reload
  // the biggest step is the time the reload took (the fade made up for it in one step, ~23 values a
  // second of the 0.1 to 1 over 10 s), never the rest of the fade at once
  let worst = 0, gap = 0;
  for (let i = 1; i < h.length; i++) { const step = h[i][1] - h[i - 1][1], dt = h[i][0] - h[i - 1][0]; if (step > worst) { worst = step; gap = dt; } }
  test.info().annotations.push({ type: 'biggest step', description: `${worst} after ${gap} ms without frames` });
  expect(worst).toBeLessThanOrEqual(Math.ceil(gap / 10000 * 229) + 8);
  expect(worst).toBeLessThan(120);
});

test('a jump onto a follow cue in a play holds there; the GO bar says so; GO plays on', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 3, 0, 'D');
  await play(page, [
    ['One', { 0: { intensity: 1 } }, 0],
    ['Two', { 1: { intensity: 1 } }, 0, { mode: 'follow', time: 0 }],
    ['Three', { 2: { intensity: 1 } }, 0],
  ]);
  await cues(page).nth(1).dblclick();
  await page.waitForTimeout(1500);
  expect(await app(page, (a) => a.engine.status(a.currentList).index)).toBe(1);
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.strip .nxt')).toContainText('held here, GO plays on');
  await page.keyboard.press('Space');
  await expect.poll(() => app(page, (a) => a.engine.status(a.currentList).index)).toBe(2);
  await expect(page.locator('.strip .now')).toContainText('3. Three');
  // GO into the follow cue runs on as programmed
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  await cues(page).nth(0).dblclick();
  await expect.poll(() => app(page, (a) => a.engine.status(a.currentList).index)).toBe(0);
  await page.waitForTimeout(400);                                        // (a GO 0.3 s after the last one is a double press)
  await go(page);
  await expect.poll(() => app(page, (a) => a.engine.status(a.currentList).index)).toBe(2);
});

test('haze recorded into a play: Record says the next GO stops it; Keep it running puts it on a Haze list that runs through the play', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  await patch(page, 'gen-hazer', 1, 0, 'Hazer');
  await page.evaluate(() => { const a = (window as any).__luxdmx, l = a.newList('Act 1'); l.play = true; a.currentList = l.id; a.checkpoint(); });
  const [dim, hz] = await app(page, (a) => a.show.fixtures.map((f: any) => f.id)) as string[];
  const hazeCh = await app(page, (a) => { const f = a.show.fixtures[1], m = a.modeOf(f.id); return f.address + m.channels.findIndex((c: any) => c.attr === 'haze'); }) as number;
  await page.evaluate(([d, h]) => { const a = (window as any).__luxdmx; a.selected = [d]; a.set({ intensity: 1 }); a.selected = [h]; a.set({ haze: 0.4 }); }, [dim, hz]);
  await record(page);
  const toast = page.getByRole('status').filter({ hasText: 'The haze runs only in this cue: the next GO stops it' });
  await expect(toast).toBeVisible();
  await page.evaluate(([d]) => { const a = (window as any).__luxdmx; a.selected = [d]; a.set({ intensity: 0.3 }); }, [dim]);
  await toast.getByRole('button', { name: 'Keep it running' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Haze runs on its own list "Haze" now' })).toBeVisible();
  expect(await app(page, (a) => a.show.cueLists.map((l: any) => l.name))).toEqual(['Act 1', 'Haze']);
  await expect.poll(async () => (await channels(0, hazeCh))[hazeCh - 1]).toBe(102);
  await record(page);                                                    // cue 2: just the dimmer
  await expect(cues(page)).toHaveCount(2);
  await cues(page).nth(0).dblclick();
  await go(page);
  await page.waitForTimeout(2600);
  expect(await app(page, (a) => a.engine.status(a.currentList).index)).toBe(1);
  expect((await channels(0, hazeCh))[hazeCh - 1]).toBe(102);           // still hazing in cue 2
});

test('U on a play: one save, no long compare after its keyup', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 4, 0, 'P');
  await play(page, Array.from({ length: 80 }, (_, i) => [`Q${i + 1}`, { [i % 4]: { intensity: ((i % 9) + 1) / 10, color: { r: 1, g: 1, b: 1 } } }, 0] as [string, Record<number, any>, number]));
  await cues(page).nth(10).dblclick();
  await page.waitForTimeout(600);
  await selectAll(page); await swatch(page, 'Blue');
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, real = JSON.stringify, w = window as any;
    // (the show's text from its pieces, R46-1: counted at app.showJson; the live show through its proxies never)
    w.__n = 0; w.__whole = 0; w.__real = real; w.__own = a.showJson;
    a.showJson = () => { w.__n++; return w.__own.call(a); };
    JSON.stringify = ((v: unknown, ...r: unknown[]) => { if (v === a.show) w.__whole++; return (real as any)(v, ...r); }) as any;
  });
  await page.keyboard.press('u');
  await page.waitForTimeout(900);                                         // (past the keyup's compare, had it been booked)
  const [n, whole] = await page.evaluate(() => { const w = window as any; JSON.stringify = w.__real; w.__luxdmx.showJson = w.__own; return [w.__n, w.__whole] as number[]; });
  expect(n).toBe(1);
  expect(whole).toBe(0);
  expect(JSON.stringify(await app(page, (a) => a.list.cues[10].values[a.show.fixtures[2].id].color))).toMatch(/blue|"b":1/);
});
